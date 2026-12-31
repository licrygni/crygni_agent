from datetime import datetime

from pydantic import BaseModel, Field, PositiveInt

from src.modules.knowledge.schema import AccessPolicy
from src.modules.retrieval.schema import SearchOptions


class AgentWrite(SearchOptions):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field("", max_length=500)
    category: str = Field("企业知识", max_length=50)
    model_id: PositiveInt
    system_prompt: str = Field(min_length=1, max_length=12000)
    kb_ids: list[PositiveInt] = Field(min_length=1, max_length=50)
    access: AccessPolicy
    temperature: float = Field(0.7, ge=0, le=2)
    top_p: float = Field(1, gt=0, le=1)
    history_turns: int = Field(4, ge=0, le=20)
    opening_message: str = Field("", max_length=500)
    suggested_questions: list[str] = Field(default_factory=list, max_length=10)


class AgentDraft(BaseModel, from_attributes=True):
    id: int
    draft_revision: int
    published_version: int | None
    config: AgentWrite
    updated_at: datetime


class SaveDraft(BaseModel, extra="forbid"):
    expected_revision: PositiveInt
    config: AgentWrite


class Publish(BaseModel, extra="forbid"):
    expected_revision: PositiveInt
    note: str = Field("", max_length=200)


class VersionRead(BaseModel, from_attributes=True):
    agent_id: int
    version: int
    revision: int
    note: str
    published_at: datetime


class AgentCard(BaseModel):
    mode: str = "keyword"
    rerank_model_id: int | None = None
    id: int
    version: int
    name: str
    description: str
    category: str
    opening_message: str
    suggested_questions: list[str]
    model_id: int
