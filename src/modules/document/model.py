from sqlalchemy import JSON, ForeignKey, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel


class Document(BaseModel):
    __tablename__ = "knowledge_documents"

    kb_id: Mapped[int] = mapped_column(ForeignKey("knowledge_bases.id"), index=True)
    file_id: Mapped[int] = mapped_column(ForeignKey("files.id"), unique=True)
    title: Mapped[str] = mapped_column(String(200))
    access: Mapped[dict] = mapped_column(JSON)
    enabled: Mapped[bool] = mapped_column(default=True)
    status: Mapped[str] = mapped_column(String(20), default="queued")
    chunk_size: Mapped[int]
    overlap: Mapped[int]
    vector_version: Mapped[str | None] = mapped_column(String(40))
    chunk_count: Mapped[int] = mapped_column(default=0)


class DocumentTask(BaseModel):
    __tablename__ = "document_tasks"
    __table_args__ = (UniqueConstraint("document_id", "attempt"),)

    document_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_documents.id", ondelete="CASCADE")
    )
    state: Mapped[str] = mapped_column(String(20), default="queued", index=True)
    step: Mapped[str] = mapped_column(String(20), default="queued")
    attempt: Mapped[int] = mapped_column(default=1)
    error_message: Mapped[str | None] = mapped_column(String(200))


class Chunk(BaseModel):
    __tablename__ = "document_chunks"
    __table_args__ = (UniqueConstraint("document_id", "position"),)

    document_id: Mapped[int] = mapped_column(
        ForeignKey("knowledge_documents.id", ondelete="CASCADE")
    )
    position: Mapped[int]
    content: Mapped[str] = mapped_column(Text)
