"""可选真实集成。仅向本机服务发送冻结题集和虚构文本。"""

import asyncio
from unittest.mock import patch
from urllib.parse import urlsplit
from uuid import uuid4

from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.milvus import Milvus
from src.modules.model_provider.catalog import ENV_EMBEDDING_ID
from src.modules.retrieval.schema import SearchOptions
from test.retrieval_baseline import check_regressions, evaluate, report
from test.retrieval_cases import HANDBOOK


async def exercise(request, upload, admin, staff, public, search, kb_ids, doc_ids, output):
    for url in (settings.EMBEDDING_BASE_URL, settings.MILVUS_URL):
        if urlsplit(url).hostname not in {"localhost", "127.0.0.1", "::1"}:
            raise RuntimeError("向量集成测试仅允许本机服务")
    model_id = ENV_EMBEDDING_ID
    assert (await request("POST", f"/models/{model_id}/test", admin))["ok"]
    paths = {kid: f"/knowledge-bases/{kid}" for kid in set(kb_ids.values())}
    base = paths[kb_ids[HANDBOOK]]
    question = {"query": "年假有多少天", "mode": "vector", "top_k": 1}
    await request("POST", base + "/search", admin, 409, json=question)
    await request("PATCH", base, admin, 409, json={"embedding_model_id": 1})

    async def wait(path, state="ready"):
        for _ in range(240):
            info = await request("GET", path, admin)
            if info["vector_status"] not in {"queued", "processing"}:
                assert info["vector_status"] == state, info
                return info
            await asyncio.sleep(0.5)
        raise AssertionError("索引任务超时")

    try:
        for path in paths.values():
            await request("PATCH", path, admin, json={"embedding_model_id": model_id})
        indexes = {kid: await wait(path) for kid, path in paths.items()}
        old = indexes[kb_ids[HANDBOOK]]["active_index"]
        assert len({b["active_index"] for b in indexes.values()}) == len(paths)
        threshold = SearchOptions(mode="vector").score_threshold
        records = await evaluate(search, doc_ids, mode="vector", threshold=threshold)
        report(
            records,
            backend="s01-mysql-milvus",
            output=output,
            mode="vector",
            threshold=threshold,
            metadata={
                "model": settings.EMBEDDING_MODEL,
                "dimension": settings.EMBEDDING_DIMENSION,
                "revision": settings.EMBEDDING_REVISION,
                "kind": settings.MILVUS_INDEX,
                "indexes": {i: b["active_index"] for i, b in indexes.items()},
            },
        )
        check_regressions(records)
        config = {
            "name": "向量问答",
            "kb_ids": list(paths),
            "model_id": 1,
            "system_prompt": "引用原文",
            "access": public,
            "mode": "vector",
            "top_k": 1,
        }
        draft = await request("POST", "/agents", admin, json=config)
        agent = f"/agents/{draft['id']}"
        await request("PUT", agent, admin, json={"config": config, "expected_revision": 1})
        await request(
            "POST", agent + "/publish", admin, json={"expected_revision": 2}, key=str(uuid4())
        )
        chat = await request("POST", "/conversations", staff, json={"agent_id": draft["id"]})
        msg = f"/conversations/{chat['id']}/messages"
        turn = await request(
            "POST", msg, staff, json={"content": question["query"]}, key=str(uuid4())
        )
        assert "带薪年假 8 天" in turn["assistant"]["citations"][0]["excerpt"], turn
        stream = await request(
            "POST", msg + "/stream", staff, json={"content": question["query"]}, key=str(uuid4())
        )
        assert "event: done" in stream.text and "带薪年假" in stream.text
        with patch.object(settings, "EMBEDDING_REVISION", "qa-new-version"):
            await request("POST", base + "/search", staff, 409, json=question)
            await request("PATCH", base, admin, 409, json={"embedding_model_id": model_id})
            for path in paths.values():
                await request("PATCH", path, admin, json={"rebuild": True})
            await wait(base)
            await request(
                "POST", msg, staff, 409, json={"content": question["query"]}, key=str(uuid4())
            )
            for path in paths.values():
                await wait(path)
            # 即使所有索引均已就绪，旧发布版本也不得静默更换问题的接收模型。
            await request(
                "POST", msg, staff, 409, json={"content": question["query"]}, key=str(uuid4())
            )
        for path in paths.values():
            await request("PATCH", path, admin, json={"rebuild": True})
        for path in paths.values():
            await wait(path)
        old = (await wait(base))["active_index"]
        await request("POST", agent + "/unpublish", admin)
        print("PASS  向量 A01/A04/A05、多库 C07/C08 与原文引用")
        doc = f"/documents/{doc_ids[HANDBOOK]}"
        task = (await request("GET", doc, admin))["task_id"]
        with patch.object(Milvus, "write", side_effect=BizException(503, "模拟写入中断")):
            await request("PATCH", base, admin, json={"rebuild": True})
            assert (await wait(base, "failed"))["active_index"] == old
        progress = await request("GET", f"/document-tasks/{task}", admin)
        assert progress["state"] == "ready" and progress["vector_status"] == "failed"
        assert (await request("POST", base + "/search", staff, json=question))["hits"]
        key = str(uuid4())
        for _ in range(2):
            assert (await request("POST", doc + "/retry", admin, key=key))["id"] == task
        assert (await wait(base))["active_index"] != old
        await request("PATCH", doc, admin, json={"enabled": False})
        assert not (await request("POST", base + "/search", staff, json=question))["hits"]
        await request("PATCH", doc, admin, json={"enabled": True})
        await wait(base)
        assert (await request("POST", base + "/search", staff, json=question))["hits"]
        added = await upload(
            "新库测试", "R301 的实验地点在北楼。", public, target=base + "/documents"
        )
        await wait(base)
        probe = dict(question, query="R301 的实验地点", score_threshold=0)
        assert (await request("POST", base + "/search", staff, json=probe))["hits"][0][
            "document_id"
        ] == added
        real_search = Milvus.search

        async def disable_during_search(store, *args):
            rows = await real_search(store, *args)
            await request("PATCH", f"/documents/{added}", admin, json={"enabled": False})
            return rows

        with patch.object(Milvus, "search", disable_during_search):
            assert not (await request("POST", base + "/search", staff, json=probe))["hits"]
        await request("PATCH", f"/documents/{added}", admin, json={"enabled": True})
        await wait(base)
        await request("DELETE", f"/documents/{added}", admin)
        assert not (await request("POST", base + "/search", staff, json=probe))["hits"]
        with patch.object(Milvus, "search", side_effect=BizException(503, "模拟连接中断")):
            await request("POST", base + "/search", staff, 503, json=question)
            assert (await request("POST", base + "/search", staff, json={"query": "年假"}))["hits"]
        print("PASS  构建失败保留旧版、D06、D07 幂等重试、停用、恢复、增删文档")
    finally:
        from src.workers.vector_tasks import drain_cleanup

        for path in paths.values():
            await request("PATCH", path, admin, json={"embedding_model_id": None})
        await drain_cleanup()
