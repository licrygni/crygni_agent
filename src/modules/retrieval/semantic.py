"""Milvus 只决定候选顺序。原文、版本及访问权始终由 MySQL 决定。"""

import math

from sqlalchemy import select

from src.core.authorization import permission_codes
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.infra.milvus import Milvus
from src.modules.document.model import Chunk
from src.modules.knowledge.service import KnowledgeService
from src.modules.model_provider.embedding import embed_query, model_space
from src.modules.retrieval.schema import Hit
from src.modules.retrieval.service import KeywordQuery, spans, terms
from src.modules.user.model import User


async def check_space(db, bases):
    if not bases or any(not b.active_index or not b.active_space for b in bases):
        raise BizException(409, "向量索引尚未就绪，请检查知识库模型和构建进度")
    space = bases[0].active_space
    if any(b.active_space != space for b in bases):
        raise BizException(409, "多个知识库须使用同一向量模型、版本及维度")
    _, actual = await model_space(db, bases[0].active_model_id)
    if actual != space:
        raise BizException(409, "向量模型已变更，请重新绑定并重建索引")
    return space


async def verified_hits(user_id, bases, rows, parsed, options):
    # 外部调用期间可能发生撤权、删除、停用或原子切换，重新开启一个读事务。
    async with SessionLocal() as db:
        user = await db.get(User, user_id)
        if not user or not user.is_active or "kb:read" not in permission_codes(user):
            raise BizException(403, "当前账号已无知识库访问权")
        kb = KnowledgeService(db, user)
        versions = {
            b.id: b.active_index
            for b in await kb.repo.list_bases(list(bases))
            if kb.allowed(b.access)
        }
        if any(bases[i].active_index != v for i, v in versions.items()):
            raise BizException(409, "索引刚刚更新，请重新检索")
        docs = {
            d.id: d
            for d in await kb.visible_docs(list(versions))
            if d.vector_version == versions[d.kb_id]
        }
        ids = {chunk for _, chunk, _, doc, base in rows if doc in docs and docs[doc].kb_id == base}
        chunks = {
            c.id: c
            for c in await db.scalars(
                select(Chunk).where(Chunk.id.in_(ids), Chunk.document_id.in_(docs.keys()))
            )
        }
        hits, seen = [], set()
        for score, cid, part, did, bid in sorted(rows, key=lambda r: (-r[0], r[1], r[2])):
            chunk, doc = chunks.get(cid), docs.get(did)
            if not chunk or not doc or chunk.document_id != did or doc.kb_id != bid or cid in seen:
                continue
            excerpts = spans(chunk)
            if not 0 <= part < len(excerpts):
                continue
            excerpt = excerpts[part]
            if (did, excerpt) in seen or not parsed.supports(
                excerpt, terms(excerpt), semantic=True
            ):
                continue
            seen.update([cid, (did, excerpt)])
            hits.append(
                Hit(
                    chunk_id=cid,
                    document_id=did,
                    title=doc.title,
                    position=chunk.position,
                    score=score,
                    excerpt=excerpt,
                )
            )
            if len(hits) >= options.top_k:
                break
        return hits


async def vector_hits(kb, kb_ids, query, options, expected_space):
    bases = {b.id: b for b in await kb.repo.list_bases(kb_ids) if kb.allowed(b.access)}
    if not bases:
        return []
    space = await check_space(kb.db, list(bases.values()))
    if expected_space and expected_space != space:
        raise BizException(409, "助手的向量模型已变化，请重新发布")
    allowed = {i: set() for i in bases}
    for d in await kb.visible_docs(list(bases)):
        if d.vector_version == bases[d.kb_id].active_index:
            allowed[d.kb_id].add(d.id)
    if not any(allowed.values()):
        return []
    vector = await embed_query(next(iter(bases.values())).active_model_id, query, space=space)
    parsed = KeywordQuery(query)
    limit = max(32, options.top_k * 3)
    while True:
        rows, more = [], False
        for bid, base in bases.items():
            found = await Milvus(base.active_index).search(
                vector, allowed[bid], limit, base.index_kind
            )
            for row in found:
                score = float(row["distance"])
                did = int(row["doc"])
                if (
                    did in allowed[bid]
                    and math.isfinite(score)
                    and score >= options.score_threshold
                ):
                    rows.append((min(1.0, score), int(row["chunk"]), int(row["part"]), did, bid))
            if len(found) == limit and float(found[-1]["distance"]) >= options.score_threshold:
                more = True
        hits = await verified_hits(kb.user.id, bases, rows, parsed, options)
        if len(hits) == options.top_k or not more or limit == 16384:
            return hits
        limit = min(limit * 2, 16384)
