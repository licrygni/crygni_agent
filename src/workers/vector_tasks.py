"""MySQL 记录构建进度。只有完整的新集合可以取代当前集合。"""

import asyncio
from datetime import timedelta
from uuid import uuid4

from loguru import logger
from sqlalchemy import func, select, update

from src.core.authorization import permission_codes
from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.infra.milvus import Milvus
from src.modules.document.model import Chunk, Document
from src.modules.knowledge.model import KnowledgeBase, VectorCleanup
from src.modules.knowledge.service import KnowledgeService
from src.modules.model_provider.embedding import BATCH_SIZE, embed_texts, model_space
from src.modules.retrieval.service import spans
from src.modules.user.model import User


def retire(db, collection, doc_id=None):
    if collection:
        db.add(VectorCleanup(collection=collection, document_id=doc_id))


def queue_build(db, kb):
    """调用者持有库行锁。每次改动都使尚未完成的旧任务失效。"""
    retire(db, kb.build_id)
    kb.vector_done = kb.vector_total = 0
    kb.vector_error = None
    if kb.embedding_model_id:
        kb.build_id = "cg_" + uuid4().hex
        kb.vector_status = "queued"
    else:
        retire(db, kb.active_index)
        kb.active_index = kb.active_space = kb.active_model_id = kb.index_kind = None
        kb.build_id = None
        kb.vector_status = "off"


async def document_change(db, doc, removed=False):
    kb = await db.get(KnowledgeBase, doc.kb_id, with_for_update=True, populate_existing=True)
    if not kb or not kb.embedding_model_id:
        return
    if removed:
        retire(db, kb.active_index, doc.id)
        doc.vector_version = None
        if not kb.build_id:
            return
    queue_build(db, kb)


async def authorized(db, kb):
    owner = await db.get(User, kb.owner_id)
    if not owner or not owner.is_active or "kb:read" not in permission_codes(owner):
        raise BizException(409, "负责人不可用")
    svc = KnowledgeService(db, owner)
    await svc.get(kb.id, manage=True)
    eligible = list(
        await db.scalars(select(Document).filter_by(kb_id=kb.id, enabled=True, status="ready"))
    )
    if any(not svc.allowed(d.access) for d in eligible):
        raise BizException(409, "负责人无权读取全部待索引文档")
    return {d.id for d in eligible}


async def process_build(kb_id, generation):
    async with SessionLocal() as db, db.begin():
        kb = await db.get(KnowledgeBase, kb_id, with_for_update=True)
        if not kb or kb.build_id != generation or kb.vector_status != "queued":
            return
        kb.vector_status = "processing"
        model_id, space = kb.embedding_model_id, kb.embedding_space
    store = Milvus(generation)
    kind = settings.MILVUS_INDEX
    try:
        async with SessionLocal() as db:
            kb = await db.get(KnowledgeBase, kb_id)
            if not kb or kb.build_id != generation:
                return
            model, current = await model_space(db, model_id)
            if current != space:
                raise BizException(409, "模型版本已变更，请确认后重新绑定")
            docs = await authorized(db, kb)
            chunks = list(
                await db.scalars(
                    select(Chunk).where(Chunk.document_id.in_(docs)).order_by(Chunk.id)
                )
            )
        # 正文与向量分开存放。即使服务调用失败，关键词检索仍然可用。
        if chunks:
            await store.create(model.dimension, kind)
        units = [
            (c.id, c.document_id, part, text) for c in chunks for part, text in enumerate(spans(c))
        ]
        for offset in range(0, len(units), BATCH_SIZE):
            async with SessionLocal() as db, db.begin():
                kb = await db.get(KnowledgeBase, kb_id, with_for_update=True)
                if not kb or kb.build_id != generation:
                    retire(db, generation)
                    return
                if await authorized(db, kb) != docs:
                    raise BizException(409, "待索引文档已变化，请重建")
                kb.vector_done, kb.vector_total = offset, len(units)
            batch = units[offset : offset + BATCH_SIZE]
            vectors = await embed_texts(model_id, [u[3] for u in batch], space=space)
            await store.write(
                [
                    {"id": offset + i + 1, "chunk": c, "doc": d, "part": p, "vector": v}
                    for i, ((c, d, p, _), v) in enumerate(zip(batch, vectors, strict=True))
                ]
            )
        if units and await store.count() != len(units):
            raise BizException(503, "索引条数校验失败")
        async with SessionLocal() as db, db.begin():
            kb = await db.get(KnowledgeBase, kb_id, with_for_update=True)
            if not kb or kb.build_id != generation:
                retire(db, generation)
                return
            _, current = await model_space(db, model_id)
            if current != space or await authorized(db, kb) != docs:
                raise BizException(409, "资料或模型已变化，请重新构建")
            retire(db, kb.active_index)
            kb.active_index = generation if units else None
            kb.active_model_id = model_id if units else None
            kb.active_space = space if units else None
            kb.index_kind = kind if units else None
            kb.vector_done = kb.vector_total = len(units)
            kb.vector_status = "ready" if units else "idle"
            kb.build_id = None
            if docs:
                await db.execute(
                    update(Document).where(Document.id.in_(docs)).values(vector_version=generation)
                )
    except Exception as exc:  # noqa: BLE001 任务边界统一记录失败并保留可用版本
        logger.warning("索引构建失败 kb={} type={}", kb_id, type(exc).__name__)
        async with SessionLocal() as db, db.begin():
            kb = await db.get(KnowledgeBase, kb_id, with_for_update=True)
            if not kb or kb.active_index != generation:
                retire(db, generation)
            if kb and kb.build_id == generation:
                kb.build_id = None
                kb.vector_status = "failed"
                kb.vector_error = (
                    exc.message
                    if isinstance(exc, BizException)
                    else "向量化失败，请检查模型或 Milvus"
                )


async def drain_cleanup():
    async with SessionLocal() as db:
        pending = list(await db.scalars(select(VectorCleanup).order_by(VectorCleanup.id).limit(20)))
    for item in pending:
        try:
            await Milvus(item.collection).drop(item.document_id)
        except BizException:
            logger.warning("索引清理将在下轮重试，任务 {}", item.id)
            continue
        async with SessionLocal() as db, db.begin():
            record = await db.get(VectorCleanup, item.id, with_for_update=True)
            if record:
                await db.delete(record)


async def recover_vectors():
    while True:
        try:
            async with SessionLocal() as db, db.begin():
                cutoff = await db.scalar(select(func.now()))
                stale = await db.scalars(
                    select(KnowledgeBase)
                    .where(
                        KnowledgeBase.vector_status == "processing",
                        KnowledgeBase.updated_at < cutoff - timedelta(minutes=15),
                    )
                    .with_for_update()
                )
                for kb in stale:
                    retire(db, kb.build_id)
                    kb.build_id = None
                    kb.vector_status = "failed"
                    kb.vector_error = "构建中断，可重新提交"
                jobs = (
                    await db.execute(
                        select(KnowledgeBase.id, KnowledgeBase.build_id)
                        .where(KnowledgeBase.vector_status == "queued")
                        .limit(10)
                    )
                ).all()
            for job in jobs:
                await process_build(*job)
            await drain_cleanup()
        except Exception as exc:  # noqa: BLE001 数据库短时不可用时保留轮询
            logger.warning("向量任务稍后重试 {}", type(exc).__name__)
        await asyncio.sleep(3)
