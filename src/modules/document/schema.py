from datetime import datetime

from pydantic import BaseModel, Field, PositiveInt, model_validator

from src.modules.knowledge.schema import AccessPolicy


class DocumentCreate(BaseModel, extra="forbid", str_strip_whitespace=True):
    file_id: PositiveInt
    title: str = Field(min_length=1, max_length=200)
    access: AccessPolicy
    chunk_size: int = Field(500, ge=100, le=4000)
    overlap: int = Field(50, ge=0, le=500)

    @model_validator(mode="after")
    def check_overlap(self):
        if self.overlap >= self.chunk_size:
            raise ValueError("重叠长度必须小于块长")
        return self


class DocumentUpdate(BaseModel, extra="forbid", str_strip_whitespace=True):
    title: str | None = Field(None, min_length=1, max_length=200)
    enabled: bool | None = None


class DocumentRead(BaseModel):
    id: int
    kb_id: int
    file_id: int
    title: str
    size_bytes: int
    media_type: str
    status: str
    enabled: bool
    chunk_count: int
    vector_version: str | None = None
    task_id: int
    updated_at: datetime


class TaskRead(BaseModel, from_attributes=True):
    id: int
    document_id: int
    state: str
    step: str
    attempt: int
    error_message: str | None
    vector_status: str = "off"
    vector_step: str | None = None
    vector_done: int = 0
    vector_total: int = 0
    vector_error: str | None = None


class ChunkRead(BaseModel, from_attributes=True):
    id: int
    document_id: int
    position: int
    content: str
    token_count: int | None = None
