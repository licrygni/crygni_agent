"""Retrieval stages shared by S01, published assistants and E05."""

from time import perf_counter
from urllib.parse import urlsplit

from sqlalchemy import select

from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.modules.document.model import Chunk
from src.modules.model_provider.catalog import (
    ENV_EMBEDDING_ID,
    LOCAL_RERANK_ID,
    get_model,
)
from src.modules.model_provider.rerank import score_pairs
from src.modules.retrieval.ranking import (
    lexical_hits,
    rewrite_query,
    rrf,
    supports_intent,
    unique,
)
from src.modules.retrieval.schema import Results
from src.modules.retrieval.semantic import vector_hits


def parent_excerpt(chunk, child, limit=900):
    """Return a contiguous window in the same immutable parent chunk."""
    pos = chunk.find(child)
    if pos < 0:
        raise BizException(409, "分块已变更，请重新检索")
    start = max(0, min(pos - (limit - len(child)) // 2, len(chunk) - limit))
    return chunk[start : start + limit]


async def refresh(kb, kb_ids, hits, *, parents=False, versions=None):
    if not hits:
        return []
    async with SessionLocal() as db:
        current = await kb.fresh(db)
        docs = {d.id: d for d in await current.visible_docs(kb_ids)}
        if versions is not None:
            for base in await current.repo.list_bases(kb_ids):
                if current.can_read_base(base) and versions.get(base.id) != base.active_index:
                    raise BizException(409, "索引已变化，请重新检索")
        chunks = {
            c.id: c
            for c in await db.scalars(
                select(Chunk).where(
                    Chunk.id.in_([h.chunk_id for h in hits]), Chunk.document_id.in_(docs.keys())
                )
            )
        }
        checked = []
        for h in hits:
            doc, chunk = docs.get(h.document_id), chunks.get(h.chunk_id)
            if (
                not doc
                or not chunk
                or chunk.document_id != doc.id
                or h.excerpt not in chunk.content
            ):
                continue
            h.title = doc.title
            if parents:
                h.evidence = h.excerpt
                h.excerpt = parent_excerpt(chunk.content, h.excerpt)
            checked.append(h)
        return checked


async def retrieve(service, kb_ids, question, options, expected_space):
    kb = service.kb
    started = perf_counter()
    timings = {}

    def record(name, t):
        timings[name] = round(1000 * (perf_counter() - t))

    query = question
    if options.rewrite:
        query = rewrite_query(question)
        record("rewrite", started)
    top, mode = options.top_k, options.mode
    reranker = options.rerank_model_id
    depth = min(60, max(10, top * 3)) if reranker or mode == "hybrid" else top
    if reranker:
        await get_model(kb.db, reranker, kinds=("rerank",))
    versions = None
    cost = 0.0
    if mode in ("vector", "hybrid"):
        bases = [b for b in await kb.repo.list_bases(kb_ids) if kb.can_read_base(b)]
        versions = {b.id: b.active_index for b in bases}
        if any(b.active_model_id != ENV_EMBEDDING_ID for b in bases) or urlsplit(
            settings.EMBEDDING_BASE_URL
        ).hostname not in {"127.0.0.1", "localhost", "::1"}:
            cost = None
    if mode == "keyword":
        t = perf_counter()
        hits = await service.keyword_hits(
            kb_ids, query, options.model_copy(update={"top_k": depth})
        )
        record(mode, t)
    if mode in ("bm25", "hybrid"):
        t = perf_counter()
        floor = 0.20 if mode == "hybrid" else options.score_threshold
        lexical = await lexical_hits(kb, kb_ids, query, floor, depth)
        hits = lexical
        record("bm25", t)
    if mode in ("vector", "hybrid"):
        t = perf_counter()
        params = options.model_copy(
            update={
                "top_k": depth,
                "score_threshold": 0.54 if mode == "hybrid" else options.score_threshold,
            }
        )
        semantic = await vector_hits(kb, kb_ids, query, params, expected_space)
        hits = semantic
        record("vector", t)
    if mode == "hybrid":
        t = perf_counter()
        fused = rrf(lexical, semantic)
        hits = [
            h
            for h in fused
            if h.score >= options.score_threshold and supports_intent(question, h.excerpt)
        ]
        hits = await refresh(kb, kb_ids, hits, versions=versions)
        record("fusion", t)
    else:
        for i, h in enumerate(hits, 1):
            h.ranks = {mode: i}
    pairs = 0
    if reranker and hits:
        t = perf_counter()
        candidates = await refresh(kb, kb_ids, hits[:depth], versions=versions)
        pairs = len(candidates)
        if pairs and reranker != LOCAL_RERANK_ID:
            cost = None
        ratings = await score_pairs(reranker, question, [h.excerpt for h in candidates])
        for hit, rating in zip(candidates, ratings, strict=True):
            hit.rerank_score = rating
        hits = await refresh(
            kb, kb_ids, sorted(candidates, key=lambda h: -h.rerank_score), versions=versions
        )
        record("rerank", t)
    hits = list(unique(hits))[:top]
    if options.parent_context:
        t = perf_counter()
        hits = await refresh(kb, kb_ids, hits, parents=True, versions=versions)
        record("parent", t)
    return Results(
        hits=hits,
        elapsed_ms=round((perf_counter() - started) * 1000),
        timings_ms=timings,
        rerank_pairs=pairs,
        cost=cost,
    )
