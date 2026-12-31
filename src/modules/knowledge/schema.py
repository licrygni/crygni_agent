from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, PositiveInt, model_validator


class AccessPolicy(BaseModel, extra="forbid"):
    visibility: Literal["public", "restricted"]
    role_ids: list[PositiveInt]

    @model_validator(mode="after")
    def validate_roles(self):
        if (self.visibility == "public") != (not self.role_ids) or len(set(self.role_ids)) != len(
            self.role_ids
        ):
            raise ValueError("公开资源不传角色，受限资源至少选择一个角色，不能重复")
        return self


class KbCreate(BaseModel, extra="forbid", str_strip_whitespace=True):
    name: str = Field(min_length=1, max_length=100)
    description: str = Field(default="", max_length=500)
    access: AccessPolicy
    evaluation_only: bool = False
    embedding_model_id: PositiveInt | None = None


class KbPatch(BaseModel, extra="forbid", str_strip_whitespace=True):
    embedding_model_id: PositiveInt | None = None
    rebuild: bool = False
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=500)


class KbRead(BaseModel, from_attributes=True):
    id: int
    name: str
    description: str
    embedding_model_id: int | None = None
    evaluation_only: bool = False
    active_model_id: int | None = None
    active_index: str | None = None
    index_kind: str | None = None
    vector_status: str = "off"
    vector_done: int = 0
    vector_total: int = 0
    vector_error: str | None = None
    document_count: int = 0
    chunk_count: int = 0
    updated_at: datetime
    can_manage: bool = False
