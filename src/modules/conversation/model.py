from sqlalchemy import JSON, ForeignKey, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel


class Conversation(BaseModel):
    __tablename__ = "conversations"
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    agent_id: Mapped[int] = mapped_column(ForeignKey("agents.id"))
    title: Mapped[str] = mapped_column(String(100))
    deleted: Mapped[bool] = mapped_column(default=False)


class Message(BaseModel):
    __tablename__ = "messages"

    conversation_id: Mapped[int] = mapped_column(ForeignKey("conversations.id"), index=True)
    role: Mapped[str] = mapped_column(String(20))
    content: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String(20))
    agent_version: Mapped[int]
    # 记录实际的模型与接收方，不记录 API Key。老消息缺少此字段时不作为上下文。
    model_context: Mapped[str | None] = mapped_column(String(64))
    trace_id: Mapped[str | None] = mapped_column(String(36), unique=True)
    citations: Mapped[list] = mapped_column(JSON, default=list)
    # 历史消息也可能携带前几轮的受限知识，保存所有来源的编号
    source_ids: Mapped[list] = mapped_column(JSON, default=list)
    outcome: Mapped[str | None] = mapped_column(String(20))
