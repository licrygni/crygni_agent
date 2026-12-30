from datetime import datetime

from pydantic import BaseModel, Field, PositiveInt


class NewConversation(BaseModel, extra="forbid", str_strip_whitespace=True):
    agent_id: PositiveInt
    title: str | None = Field(default=None, min_length=1, max_length=100)


class ConversationRead(BaseModel, from_attributes=True):
    id: int
    agent_id: int
    title: str
    updated_at: datetime


class Citation(BaseModel):
    index: int
    document_id: int
    chunk_id: int
    title: str
    excerpt: str


class MessageRead(BaseModel, from_attributes=True):
    id: int
    conversation_id: int
    role: str
    content: str
    state: str
    agent_version: int
    citations: list[Citation]
    trace_id: str | None
    feedback: None = None
    created_at: datetime


class Ask(BaseModel, extra="forbid", str_strip_whitespace=True):
    expected_agent_version: PositiveInt | None = None
    content: str = Field(min_length=1, max_length=4000)


class Turn(BaseModel):
    user_message_id: int
    assistant: MessageRead
    outcome: str
