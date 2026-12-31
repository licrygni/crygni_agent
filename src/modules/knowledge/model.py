from sqlalchemy import JSON, BigInteger, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel


class KnowledgeBase(BaseModel):
    __tablename__ = "knowledge_bases"
    __table_args__ = (UniqueConstraint("owner_id", "name"),)

    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    description: Mapped[str] = mapped_column(String(500), default="")
    access: Mapped[dict] = mapped_column(JSON)
    evaluation_only: Mapped[bool] = mapped_column(default=False, server_default="0")
    embedding_model_id: Mapped[int | None]
    embedding_space: Mapped[str | None] = mapped_column(String(64))
    active_model_id: Mapped[int | None]
    active_space: Mapped[str | None] = mapped_column(String(64))
    active_index: Mapped[str | None] = mapped_column(String(40))
    index_kind: Mapped[str | None] = mapped_column(String(16))
    build_id: Mapped[str | None] = mapped_column(String(40))
    vector_status: Mapped[str] = mapped_column(String(16), default="off", server_default="off")
    vector_done: Mapped[int] = mapped_column(default=0, server_default="0")
    vector_total: Mapped[int] = mapped_column(default=0, server_default="0")
    vector_error: Mapped[str | None] = mapped_column(String(200))


class VectorCleanup(BaseModel):
    """与切换或删除一起提交。即使原文已经删除，也能继续回收 Milvus 数据。"""
    __tablename__ = "vector_cleanup"

    collection: Mapped[str] = mapped_column(String(40))
    document_id: Mapped[int | None] = mapped_column(BigInteger)
