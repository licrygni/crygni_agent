"""Compare three local Milvus indexes with NumPy under the same document filter."""

import asyncio
import json
from time import perf_counter
from urllib.parse import urlsplit
from uuid import uuid4

import numpy as np

from src.core.config import settings
from src.infra.milvus import Milvus
from src.modules.retrieval.similarity import cosine_scores


async def compare(kind, vectors, queries, expected):
    store = Milvus("cg_" + uuid4().hex)
    started = perf_counter()
    try:
        await store.create(vectors.shape[1], kind)
        for start in range(0, len(vectors), 512):
            await store.write(
                [
                    {
                        "id": i + 1,
                        "doc": (i % 4) + 1,
                        "chunk": i + 1,
                        "part": 0,
                        "vector": v.tolist(),
                    }
                    for i, v in enumerate(vectors[start : start + 512], start)
                ]
            )
        await store._post("collections/flush")
        for _ in range(120):
            index = (await store._post("indexes/describe", indexName="by_cosine"))[0]
            assert index["indexType"] == kind and index["metricType"] == "COSINE", index
            if index["indexedRows"] == len(vectors) and index["indexState"] == "Finished":
                break
            await asyncio.sleep(1)
        else:
            raise RuntimeError(f"索引尚未全部完成 {index}")
        # 重新加载已建完索引的密封段，避免在增长段上测到暴力检索结果。
        await store._post("collections/release")
        await store._post("collections/load")
        for _ in range(60):
            state = await store._post("collections/get_load_state")
            if state["loadState"] == "LoadStateLoaded":
                break
            await asyncio.sleep(0.5)
        else:
            raise RuntimeError("重新加载超时")
        build = round(perf_counter() - started, 2)
        timings, recall = [], []
        for query, gold in zip(queries, expected, strict=True):
            t = perf_counter()
            hits = await store.search(query.tolist(), [1, 2, 3], 10, kind)
            timings.append(1000 * (perf_counter() - t))
            assert all(int(h["doc"]) in {1, 2, 3} for h in hits)
            ranked = [int(h["chunk"]) for h in hits]
            recall.append(len(set(ranked) & set(gold)) / 10)
            if kind == "FLAT":
                assert ranked == gold, (ranked, gold)
        print(
            json.dumps(
                {
                    "kind": kind,
                    "indexed": index["indexedRows"],
                    "build_seconds": build,
                    "recall_at_10": round(float(np.mean(recall)), 4),
                    "p95_ms": round(float(np.percentile(timings, 95)), 2),
                }
            ),
            flush=True,
        )
    finally:
        await store.drop()


async def main():
    if urlsplit(settings.MILVUS_URL).hostname not in {"127.0.0.1", "localhost", "::1"}:
        raise RuntimeError("该实验只允许本机 Milvus")
    rng = np.random.default_rng(205)
    vectors = rng.standard_normal((4096, 64)).astype("float32")
    queries = rng.standard_normal((32, 64)).astype("float32")
    allowed = np.flatnonzero(np.arange(len(vectors)) % 4 != 3)
    gold = []
    for query in queries:
        scores = cosine_scores(query, vectors[allowed])
        gold.append((allowed[np.argsort(-scores)[:10]] + 1).tolist())
    for kind in ("FLAT", "IVF_FLAT", "HNSW"):
        await compare(kind, vectors, queries, gold)


if __name__ == "__main__":
    asyncio.run(main())
