"""Owner-scoped, append-only cases and reproducible retrieval snapshots."""

import hashlib
import json
import math

from sqlalchemy import select

from src.core.exceptions import BizException
from src.core.idempotency import begin_operation
from src.modules.document.model import Chunk
from src.modules.evaluation.model import Dataset, EvalCase, Run
from src.modules.evaluation.schema import RunRead
from src.modules.model_provider.catalog import get_model
from src.modules.retrieval.schema import SearchOptions
from src.modules.retrieval.semantic import check_space
from src.modules.role.model import Role


def fingerprint(value):
    return hashlib.sha256(
        json.dumps(value, sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


async def dataset_for(kb, dataset_id, *, lock=False):
    data = await kb.db.get(Dataset, dataset_id, with_for_update=lock)
    if not data or data.owner_id != kb.user.id:
        raise BizException(404, "测试集不存在")
    base = await kb.get(data.kb_id, manage=True)
    if not base.evaluation_only:
        raise BizException(404, "需要评测专用库")
    return data, base


async def run_for(kb, run_id):
    run = await kb.db.get(Run, run_id)
    if not run:
        raise BizException(404, "实验不存在")
    await dataset_for(kb, run.dataset_id)
    return run


async def snapshot(kb, data, base, cases):
    # Document content is immutable through the API. Include chunk digests to detect out-of-band edits.
    docs = {d.id: d for d in await kb.visible_docs([base.id])}
    chunks = (
        await kb.db.execute(
            select(Chunk.id, Chunk.document_id, Chunk.content)
            .where(Chunk.document_id.in_(docs.keys()))
            .order_by(Chunk.id)
        )
    ).all()
    roles = {
        r.code: r.id
        for r in await kb.db.scalars(
            select(Role).where(Role.code.in_({c.spec["persona"] for c in cases}))
        )
        if "kb:read" in {p.code for p in r.permissions}
    }
    for c in cases:
        spec = c.spec
        ids = set(spec["expected_document_ids"] + spec["forbidden_document_ids"])
        if not ids <= docs.keys() or spec["persona"] not in roles:
            raise BizException(409, "用例引用的文档或评测角色不可用")
    return {
        "engine": "3.0.0",
        "dataset_id": data.id,
        "revision": data.revision,
        "cases": fingerprint([(c.id, c.spec) for c in cases]),
        "roles": roles,
        "kb_id": base.id,
        "policy": base.access,
        "index": base.active_index,
        "space": base.active_space,
        "kind": base.index_kind,
        "documents": fingerprint(
            [(i, d.file_id, d.title, d.access, d.vector_version) for i, d in sorted(docs.items())]
        ),
        "chunks": fingerprint([(i, d, fingerprint(text)) for i, d, text in chunks]),
    }


async def cases_for(db, dataset_id):
    return list(
        await db.scalars(select(EvalCase).filter_by(dataset_id=dataset_id).order_by(EvalCase.id))
    )


async def enqueue(kb, payload, key):
    db = kb.db
    data, base = await dataset_for(kb, payload.dataset_id, lock=True)
    op = await begin_operation(
        db, kb.user.id, "evaluation", key, payload.model_dump_json().encode()
    )
    if op.result_id:
        return await run_for(kb, op.result_id)
    if not data.case_count or data.revision != payload.expected_revision:
        raise BizException(409, "测试集为空或版本已变更，请刷新后重试")
    if payload.mode in ("hybrid", "vector"):
        await check_space(db, [base])
    if payload.rerank_model_id:
        await get_model(db, payload.rerank_model_id, kinds=("rerank",))
    cases = await cases_for(db, data.id)
    snap = await snapshot(kb, data, base, cases)
    config = payload.model_dump(include=set(SearchOptions.model_fields))
    run = Run(
        dataset_id=data.id,
        revision=data.revision,
        snapshot=snap,
        group_key=fingerprint(snap),
        config=config,
        total=len(cases),
    )
    db.add(run)
    await db.flush()
    op.result_id = run.id
    await db.refresh(run)
    return run


def describe(run):
    read = RunRead.model_validate(run)
    read.index_version = run.snapshot["index"]
    if run.state == "completed":
        read.hit_rate = run.metrics["hit_rate"]
        read.empty_pass_rate = run.metrics["empty_pass_rate"]
    return read


def judge(spec, results):
    expected = set(spec.expected_document_ids)
    forbidden = set(spec.forbidden_document_ids)
    violation = any(h.document_id in forbidden for h in results.hits)
    rank = next(
        (
            i
            for i, h in enumerate(results.hits, 1)
            if h.document_id in expected
            and (not spec.expected_excerpt or spec.expected_excerpt in (h.evidence or h.excerpt))
        ),
        None,
    )
    correct = (rank is not None if expected else not results.hits) and not violation
    # A forbidden result cannot be counted as a success, even if another candidate is correct.
    verdict = (
        "forbidden"
        if violation
        else "hit"
        if expected and correct
        else "miss"
        if expected
        else "empty"
        if correct
        else "false_hit"
    )
    return {
        "state": "passed" if correct else "failed",
        "hit": correct if expected else None,
        "violation": violation,
        "elapsed_ms": results.elapsed_ms,
        "detail": {
            "verdict": verdict,
            "rank": rank if correct else None,
            "ranking": []
            if violation
            else [
                {
                    "document_id": h.document_id,
                    "chunk_id": h.chunk_id,
                    "score": round(h.score, 5),
                    "ranks": h.ranks,
                    "rerank_score": h.rerank_score,
                }
                for h in results.hits
            ],
            "timings_ms": results.timings_ms,
            "rerank_pairs": results.rerank_pairs,
            "cost": results.cost,
        },
    }


def summarize(rows, cases):
    n = len(rows)
    positive = sum(bool(c.spec["expected_document_ids"]) for c in cases)
    hits = sum(r.hit is True for r in rows)
    empty = sum(r.detail["verdict"] == "empty" for r in rows)
    ms = sorted(r.elapsed_ms for r in rows)
    stages = {k for r in rows for k in r.detail.get("timings_ms", {})}
    costs = [r.detail.get("cost") for r in rows]
    return {
        "hits": hits,
        "positives": positive,
        "empty_passes": empty,
        "negatives": n - positive,
        "hit_rate": hits / positive if positive else None,
        "empty_pass_rate": empty / (n - positive) if n > positive else None,
        "errors": sum(r.state == "error" for r in rows),
        "mrr": sum(1 / r.detail["rank"] for r in rows if r.detail.get("rank")) / positive
        if positive
        else None,
        "p95_ms": ms[math.ceil(n * 0.95) - 1],
        "mean_stage_ms": {
            k: round(sum(r.detail.get("timings_ms", {}).get(k, 0) for r in rows) / n, 2)
            for k in stages
        },
        "rerank_pairs": sum(r.detail.get("rerank_pairs", 0) for r in rows),
        "cost": sum(costs) if None not in costs else None,
    }
