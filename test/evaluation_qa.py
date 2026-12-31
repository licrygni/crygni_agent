"""Exercise E01–E08 in the disposable MySQL integration environment."""

import asyncio
from uuid import uuid4


async def wait_run(request, admin, rid, *, expected_state="completed"):
    for _ in range(600):
        run = await request("GET", f"/evaluation-runs/{rid}", admin)
        if run["state"] not in ("queued", "running"):
            assert run["state"] == expected_state, run
            return run
        await asyncio.sleep(0.3)
    raise AssertionError("评测超时")


async def exercise(request, upload, admin, staff, public, restricted, production_id, other_doc):
    root = "/evaluation-datasets"
    runs = "/evaluation-runs"
    await request("GET", root, staff, 403)
    await request("POST", root, admin, 409, json={"kb_id": production_id, "name": "禁止生产库"})
    base = await request(
        "POST",
        "/knowledge-bases",
        admin,
        json={"name": "评测专用", "access": public, "evaluation_only": True},
    )
    path = f"/knowledge-bases/{base['id']}"
    await request("GET", path, staff, 404)
    await request("PUT", path + "/access", admin, 409, json=public)
    await request(
        "POST",
        "/agents",
        admin,
        409,
        json={
            "name": "评测助手",
            "model_id": 1,
            "kb_ids": [base["id"]],
            "system_prompt": "引用原文",
            "access": public,
        },
    )
    doc = await upload("公开资料", "假期可以通过办公系统申请。", public, target=path + "/documents")
    hr = await upload("受限资料", "定岗补贴为 1200 元。", restricted, target=path + "/documents")
    ds = await request("POST", root, admin, json={"name": "合成权限题", "kb_id": base["id"]})
    url = f"{root}/{ds['id']}/cases"
    payload = {"dataset_id": ds["id"], "expected_revision": 1}
    await request("POST", runs, admin, 409, key=str(uuid4()), json=payload)
    case = {
        "query": "定岗补贴",
        "persona": "employee",
        "expected_document_ids": [],
        "forbidden_document_ids": [hr],
    }
    for invalid in (
        {"persona": "super_admin"},
        {"expected_document_ids": [hr]},
        {"expected_document_ids": [other_doc]},
        {"forbidden_document_ids": []},
    ):
        await request("POST", url, admin, 422, json={**case, **invalid})
    await request("POST", url, admin, json=case)
    await request(
        "POST",
        url,
        admin,
        json={
            **case,
            "persona": "hr_admin",
            "expected_document_ids": [hr],
            "expected_excerpt": "1200 元",
            "forbidden_document_ids": [],
        },
    )
    await request(
        "POST", url, admin, json={**case, "query": "假期", "expected_document_ids": [doc]}
    )
    assert (await request("GET", url + "?keyword=假期", admin))["total"] == 1
    ds = (await request("GET", root, admin))["items"][0]
    assert ds["revision"] == 4 and ds["case_count"] == 3
    await request("POST", runs, admin, 409, key=str(uuid4()), json=payload)
    payload["expected_revision"] = 4
    key = str(uuid4())
    created = await request("POST", runs, admin, key=key, json=payload)
    rid = created["id"]
    assert (await request("POST", runs, admin, key=key, json=payload))["id"] == rid
    await request("POST", runs, admin, 409, key=key, json={**payload, "top_k": 1})
    await request("GET", f"{runs}/{rid}", staff, 403)
    run = await wait_run(request, admin, rid)
    assert run["metrics"]["positives"] == 2 and run["metrics"]["negatives"] == 1, run
    assert run["hit_rate"] == run["empty_pass_rate"] == 1 and run["violations"] == 0, run
    results = await request("GET", f"{runs}/{rid}/results?state=passed", admin)
    assert results["total"] == 3 and "1200 元" not in str(results)
    assert (
        await request("GET", f"{runs}?dataset_id={ds['id']}&group_key={run['group_key']}", admin)
    )["total"] == 1
    from unittest.mock import patch

    from src.core.exceptions import BizException
    from src.modules.retrieval.service import RetrievalService

    with patch.object(RetrievalService, "search", side_effect=BizException(503, "模拟服务故障")):
        failed = await request("POST", runs, admin, key=str(uuid4()), json=payload)
        failure = await wait_run(request, admin, failed["id"])
        assert failure["metrics"]["errors"] == 3 and failure["failed"] == 3
        assert failure["empty_pass_rate"] == 0 and failure["hit_rate"] == 0
    assert "1200 元" in str(await request("GET", url, admin))
    original_search = RetrievalService.search

    async def revoke_after_search(*args, **kwargs):
        answer = await original_search(*args, **kwargs)
        await request("PATCH", f"/documents/{hr}", admin, json={"enabled": False})
        return answer

    with patch.object(RetrievalService, "search", revoke_after_search):
        started = await request("POST", runs, admin, key=str(uuid4()), json=payload)
        stopped = await wait_run(request, admin, started["id"], expected_state="failed")
        assert stopped["finished"] == 0 and stopped["hit_rate"] is None
        assert (await request("GET", f"{runs}/{started['id']}/results", admin))["total"] == 0
    assert "1200 元" not in str(await request("GET", url, admin))
    await request("POST", runs, admin, 409, key=str(uuid4()), json=payload)
    print("PASS  E01–E08 专用库、角色隔离、拒答、版本、幂等键、逐题与分组")


async def verify_rerank(request, admin, staff, search, route, ids, pid):
    import json
    from unittest.mock import patch

    import httpx

    from src.modules.retrieval import pipeline

    model = await request(
        "POST",
        "/models",
        admin,
        json={"provider_id": pid, "name": "Test ranker", "remote_name": "ranker", "kind": "rerank"},
    )
    args = {
        "query": "年终奖系数",
        "mode": "bm25",
        "rerank_model_id": model["id"],
        "parent_context": True,
    }
    calls = []

    async def upstream(req):
        assert req.headers["Authorization"] == "Bearer rotated"
        assert str(req.url) == "https://model.invalid/v1/rerank"
        data = json.loads(req.content)
        calls.append(data)
        if data["query"] == "年终奖系数":
            assert data["documents"] == ["年终奖金系数为 7.35，内部标记 ZEBRA"]
            # 用户在重排期间失去 HR，返回时也不允许回取该父段。
            await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
        return httpx.Response(200, json={"results": [{"index": 0, "relevance_score": 0.8}]})

    transport = httpx.MockTransport(upstream)
    real = httpx.AsyncClient
    with patch.object(httpx, "AsyncClient", lambda **kw: real(transport=transport, **kw)):
        await request("POST", f"/models/{model['id']}/test", admin)
        assert not (await request("POST", search, staff, json=args))["hits"]
        assert len(calls) == 1
        await request("PUT", route, admin, json={"role_ids": [ids["hr_admin"]]})
        original = pipeline.refresh

        async def revoke(*a, **kw):
            await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
            return await original(*a, **kw)

        with patch.object(pipeline, "refresh", revoke):
            assert not (await request("POST", search, staff, json=args))["hits"]
        assert len(calls) == 1
        await request("PUT", route, admin, json={"role_ids": [ids["hr_admin"]]})
        assert not (await request("POST", search, staff, json=args))["hits"]
        assert len(calls) == 2
    print("PASS  外部重排前撤权不发送、重排期间撤权不返回、父段复核")
