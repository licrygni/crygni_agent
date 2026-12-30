from pathlib import PureWindowsPath
from urllib.parse import quote
from uuid import uuid4

from fastapi import Response
from loguru import logger
from sqlalchemy import select
from starlette.concurrency import run_in_threadpool

from src.core.exceptions import BizException
from src.core.idempotency import begin_operation
from src.infra import minin_client
from src.modules.file.model import File

MAX_SIZE = 10 * 1024 * 1024


async def storage(fn, *args):
    try:
        return await run_in_threadpool(fn, *args)
    except Exception as exc:
        logger.error("对象存储异常 {}", type(exc).__name__)
        raise BizException(503, "文件存储暂不可用") from exc


async def download(file):
    raw = await storage(minin_client.download_file, file.object_key)
    return Response(
        raw,
        media_type="application/octet-stream",
        headers={
            "Content-Disposition": "attachment; filename*=UTF-8''" + quote(file.name, safe=""),
            "Cache-Control": "private, no-store",
        },
    )


async def cleanup_file(file_id: int):
    """先记录删除意图，删除失败保留 deleting 状态供重试。"""
    from src.infra.database import SessionLocal

    async with SessionLocal() as db, db.begin():
        file = await db.get(File, file_id, with_for_update=True)
        if file and file.state == "deleting":
            await storage(minin_client.delete_object, file.object_key)
            await db.delete(file)


class FileService:
    def __init__(self, db, user):
        self.db = db
        self.user = user

    async def staged(self, file_id, lock=False):
        stmt = select(File).filter_by(id=file_id, owner_id=self.user.id)
        file = await self.db.scalar(stmt.with_for_update() if lock else stmt)
        if not file or file.state == "deleting":
            raise BizException(404, "文件不存在")
        if file.state != "staged":
            raise BizException(409, "文件已绑定，请通过文档访问")
        return file

    async def upload(self, file, key):
        name = PureWindowsPath(file.filename or "").name
        ext = PureWindowsPath(name).suffix.lower()
        if len(name) > 255 or ext not in (".txt", ".md"):
            raise BizException(415, "目前支持 UTF-8 编码的 .txt 和 .md 文件")
        raw = await file.read(MAX_SIZE + 1)
        if len(raw) > MAX_SIZE:
            raise BizException(413, "单个文件上限 10 MiB")
        try:
            content = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            raise BizException(415, "请将文本另存为 UTF-8 编码")
        if not content.strip() or "\x00" in content:
            raise BizException(422, "文件为空或包含二进制内容")
        op = await begin_operation(self.db, self.user.id, "file", key, name.encode() + b"\0" + raw)
        if op.result_id:
            return await self.staged(op.result_id)
        item = File(
            name=name,
            owner_id=self.user.id,
            object_key=f"originals/{uuid4().hex}{ext}",
            size_bytes=len(raw),
            media_type="text/plain" if ext == ".txt" else "text/markdown",
        )
        self.db.add(item)
        await self.db.flush()
        await self.db.refresh(item)
        op.result_id = item.id
        await storage(minin_client.upload_file, item.object_key, raw, item.media_type)
        try:
            await self.db.commit()
        except Exception:
            await storage(minin_client.delete_object, item.object_key)
            raise
        return item
