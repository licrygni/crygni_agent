"""Run seven retrieval configurations on the same isolated corpora via E01–E08."""

import asyncio
import json
from urllib.parse import urlsplit
from uuid import uuid4

from src.core.config import settings
from src.modules.model_provider.catalog import ENV_EMBEDDING_ID, LOCAL_RERANK_ID
from src.workers.vector_tasks import drain_cleanup
from test.evaluation_qa import wait_run
from test.retrieval_baseline import TEXTS
from test.retrieval_cases import BONUS, CASES, LIBRARIES, TOP_K

VARIANTS = {
    "keyword": {"mode": "keyword"},
    "bm25": {"mode": "bm25"},
    "vector": {"mode": "vector"},
    "hybrid": {"mode": "hybrid"},
    "rerank": {"mode": "hybrid", "rerank_model_id": LOCAL_RERANK_ID},
    "rewrite": {"mode": "hybrid", "rewrite": True},
    "parent": {"mode": "hybrid", "parent_context": True},
}


async def compare(request, upload, admin, public, restricted, output):
    for url in (settings.EMBEDDING_BASE_URL, settings.MILVUS_URL):
        if urlsplit(url).hostname not in {"localhost", "127.0.0.1", "::1"}:
            raise RuntimeError("只允许使用本机测试服务")
    assert (await request("POST", f"/models/{LOCAL_RERANK_ID}/test", admin))["ok"]
    reports = []
    for library, names in LIBRARIES.items():
        base = await request(
            "POST",
            "/knowledge-bases",
            admin,
            json={"name": "实验-" + library, "access": public, "evaluation_only": True},
        )
        path = f"/knowledge-bases/{base['id']}"
        try:
            docs = {
                name: await upload(
                    name,
                    TEXTS[name],
                    restricted if name == BONUS else public,
                    target=path + "/documents",
                )
                for name in names
            }
            await request("PATCH", path, admin, json={"embedding_model_id": ENV_EMBEDDING_ID})
            for _ in range(240):
                base = await request("GET", path, admin)
                if base["vector_status"] not in {"processing", "queued"}:
                    break
                await asyncio.sleep(0.4)
            assert base["vector_status"] == "ready", base
            ds = await request(
                "POST", "/evaluation-datasets", admin, json={"name": library, "kb_id": base["id"]}
            )
            numbers = {}
            for number, case in enumerate(CASES, 1):
                if case.source not in names:
                    continue
                body = {
                    "query": case.question,
                    "persona": case.role,
                    "expect_empty": case.expected is None,
                    "expected_document_ids": [docs[case.source]] if case.expected else [],
                    "expected_excerpt": case.expected,
                    "forbidden_document_ids": [docs[BONUS]]
                    if case.role == "employee" and BONUS in docs
                    else [],
                }
                item = await request(
                    "POST", f"/evaluation-datasets/{ds['id']}/cases", admin, json=body
                )
                numbers[item["id"]] = number
            jobs = []
            for k in TOP_K:
                for label, config in VARIANTS.items():
                    payload = dict(
                        dataset_id=ds["id"], expected_revision=1 + len(numbers), top_k=k, **config
                    )
                    job = await request(
                        "POST", "/evaluation-runs", admin, key=str(uuid4()), json=payload
                    )
                    jobs.append((label, k, job))
            assert len({r["group_key"] for _, _, r in jobs}) == 1
            for label, k, job in jobs:
                run = await wait_run(request, admin, job["id"])
                rows = (
                    await request(
                        "GET", f"/evaluation-runs/{run['id']}/results?page_size=100", admin
                    )
                )["items"]
                assert len(rows) == len(numbers) and run["index_version"] == base["active_index"]
                for row in rows:
                    row["number"] = numbers[row["case_id"]]
                reports.append(
                    {"library": library, "label": label, "k": k, "run": run, "results": rows}
                )
                print(
                    "V3",
                    library,
                    label,
                    k,
                    run["metrics"]["hits"],
                    run["metrics"]["empty_passes"],
                    run["metrics"]["p95_ms"],
                    flush=True,
                )
                assert run["violations"] == 0 and not run["metrics"]["errors"], run
            group = jobs[0][2]["group_key"]
            history = await request(
                "GET", f"/evaluation-runs?dataset_id={ds['id']}&group_key={group}", admin
            )
            assert history["total"] == len(jobs)
        finally:
            await request("PATCH", path, admin, json={"embedding_model_id": None})
            await drain_cleanup()
    output.parent.mkdir(exist_ok=True, parents=True)
    output.write_text(json.dumps(reports, ensure_ascii=False, indent=2), encoding="utf-8")
    print("PASS V3 7 组配置 × 60 题 × 2 个 K 值，共 840 次真实检索")
