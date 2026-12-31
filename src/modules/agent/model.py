from datetime import datetime

from sqlalchemy import JSON, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel


class Agent(BaseModel):
    __tablename__ = "agents"
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    config: Mapped[dict] = mapped_column(JSON)
    draft_revision: Mapped[int] = mapped_column(default=1)
    published_version: Mapped[int | None]


class AgentVersion(BaseModel):
    """每次发布写入独立快照，编辑草稿不会修改已发布版本。"""

    __tablename__ = "agent_versions"
    __table_args__ = (UniqueConstraint("agent_id", "version"),)

    agent_id: Mapped[int] = mapped_column(ForeignKey("agents.id"))
    version: Mapped[int]
    revision: Mapped[int]
    config: Mapped[dict] = mapped_column(JSON)
    embedding_space: Mapped[str | None] = mapped_column(String(64))
    note: Mapped[str] = mapped_column(String(200), default="")
    published_at: Mapped[datetime] = mapped_column(server_default=func.now())
