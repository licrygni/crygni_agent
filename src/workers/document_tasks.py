"""首版以数据库为持久化队列。任务按行加锁，分块及状态一起提交。"""

import asyncio
import re
from datetime import timedelta

from loguru import logger
from sqlalchemy import delete, func, select

from src.infra.database import SessionLocal
from src.infra.minin_client import download_file
from src.modules.document.model import Chunk, Document, DocumentTask
from src.modules.file.model import File
from src.modules.file.service import cleanup_file

_BREAK = re.compile(r"[。！？；\n]")


def split_text(text: str, size: int, overlap: int) -> list[str]:
    if not 0 <= overlap < size:
        raise ValueError("分块参数无效")
    text = text.replace("\r\n", "\n").strip()
    # 优先在完整句子或段落之间切分，避免将金额、日期或否定词切到下一块。
    blocks = []
    start = 0
    while start < len(text):
        end = min(start + size, len(text))
        if end < len(text):
            # 只在当前窗口后半段找切点，且下一块必须能前进。
            lower = start + max(size // 2, overlap)
            end = max((m.end() for m in _BREAK.finditer(text, lower, end)), default=end)
        fragment = text[start:end].strip()
        if fragment:
            blocks.append(fragment)
        if len(blocks) > 10000:
            raise ValueError("分块超过 10000 段，请减少重叠或拆分文件")
        if end == len(text):
            break
        # 重叠区尽量只保留完整句子。无自然边界的长行仍使用固定窗口。
        start = end - overlap
        boundary = _BREAK.search(text, start - 1, end)
        if boundary:
            start = boundary.end()
    if not blocks:
        raise ValueError("没有可用文本")
    return blocks


async def process_task(task_id: int):
    async with SessionLocal() as db, db.begin():
        task = await db.get(DocumentTask, task_id, with_for_update=True)
        if not task or task.state != "queued":
            return
        doc = await db.get(Document, task.document_id)
        file = await db.get(File, doc.file_id)
        task.state = doc.status = "processing"
        task.step = "parse"
        object_key, size, overlap = file.object_key, doc.chunk_size, doc.overlap
    # 对象存储和文本处理不占用数据库连接。
    step = "parse"
    try:
        raw = await asyncio.to_thread(download_file, object_key)
        step = "split"
        blocks = await asyncio.to_thread(split_text, raw.decode("utf-8-sig"), size, overlap)
        step = "index"
        async with SessionLocal() as db, db.begin():
            task = await db.get(DocumentTask, task_id, with_for_update=True)
            if not task or task.state != "processing":
                return
            doc = await db.get(Document, task.document_id)
            await db.execute(delete(Chunk).where(Chunk.document_id == doc.id))
            for start in range(0, len(blocks), 200):
                db.add_all(
                    Chunk(document_id=doc.id, position=i, content=blocks[i])
                    for i in range(start, min(start + 200, len(blocks)))
                )
                await db.flush()
            doc.chunk_count = len(blocks)
            task.state = doc.status = "ready"
            task.step = "complete"
            if doc.enabled:
                from src.workers.vector_tasks import document_change

                await document_change(db, doc)
    except Exception as exc:
        logger.error("文档任务 {} 在 {} 失败 {}", task_id, step, type(exc).__name__)
        async with SessionLocal() as db, db.begin():
            task = await db.get(DocumentTask, task_id, with_for_update=True)
            if task and task.state == "processing":
                doc = await db.get(Document, task.document_id)
                task.state = doc.status = "failed"
                task.step = step
                task.error_message = "请检查存储服务、文本编码及分块参数后重试"


async def expire_staged_files(db, now):
    """与登记文档共用文件行锁，跳过其他事务正在绑定的文件。"""
    expired = await db.scalars(
        select(File)
        .where(File.state == "staged", File.created_at < now - timedelta(hours=24))
        .order_by(File.id)
        .limit(30)
        .with_for_update(skip_locked=True)
    )
    for file in expired:
        file.state = "deleting"
    await db.flush()


async def recover_tasks():
    """每分钟重新领取排队任务，超时任务标记为可重试。"""
    while True:
        try:
            async with SessionLocal() as db, db.begin():
                now = await db.scalar(select(func.now()))
                await expire_staged_files(db, now)
                cutoff = now - timedelta(minutes=15)
                stale = await db.scalars(
                    select(DocumentTask)
                    .where(DocumentTask.state == "processing", DocumentTask.updated_at < cutoff)
                    .with_for_update()
                )
                for task in stale:
                    doc = await db.get(Document, task.document_id)
                    task.state = doc.status = "failed"
                    task.error_message = "任务中断，可重新处理"
                ids = list(
                    await db.scalars(
                        select(DocumentTask.id).where(DocumentTask.state == "queued").limit(30)
                    )
                )
                pending = list(
                    await db.scalars(select(File.id).where(File.state == "deleting").limit(30))
                )
            for task_id in ids:
                await process_task(task_id)
            for file_id in pending:
                await cleanup_file(file_id)
        except Exception as exc:
            logger.warning("后台任务暂不可用 {}", type(exc).__name__)
        await asyncio.sleep(60)
