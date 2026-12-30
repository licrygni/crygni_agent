"""幂等表只保存结果主键。重放时重新执行资源授权，不缓存回答正文。"""

import hashlib
from datetime import timedelta
from typing import Annotated
from uuid import UUID

from fastapi import Header
from sqlalchemy import BigInteger, ForeignKey, String, UniqueConstraint, func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel
from src.core.exceptions import BizException

RequestKey = Annotated[UUID, Header(alias="Idempotency-Key")]


class Operation(BaseModel):
    __tablename__ = "request_keys"
    __table_args__ = (UniqueConstraint("user_id", "scope", "request_key"),)

    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"))
    scope: Mapped[str] = mapped_column(String(80))
    request_key: Mapped[str] = mapped_column(String(36))
    fingerprint: Mapped[str] = mapped_column(String(64))
    result_id: Mapped[int | None] = mapped_column(BigInteger)


async def begin_operation(
    db: AsyncSession, user_id: int, scope: str, key: UUID, payload: bytes
) -> Operation:
    fingerprint = hashlib.sha256(payload).hexdigest()
    stmt = select(Operation).filter_by(user_id=user_id, scope=scope, request_key=str(key))
    previous = await db.scalar(stmt)
    if previous:
        if previous.created_at < (await db.scalar(select(func.now()))) - timedelta(days=1):
            await db.delete(previous)
            await db.flush()
        elif previous.fingerprint != fingerprint or previous.result_id is None:
            raise BizException(409, "请求仍在处理或幂等键已用于其他内容")
        else:
            return previous

    op = Operation(user_id=user_id, scope=scope, request_key=str(key), fingerprint=fingerprint)
    db.add(op)
    await db.flush()
    return op
