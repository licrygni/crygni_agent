from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, PositiveInt, model_validator

from src.modules.retrieval.schema import SearchOptions


class DatasetCreate(BaseModel, extra="forbid", str_strip_whitespace=True):
    name: str = Field(min_length=1, max_length=100)
    kb_id: PositiveInt


class DatasetRead(DatasetCreate, from_attributes=True):
    id: int
    revision: int
    case_count: int


class CaseWrite(BaseModel, extra="forbid", str_strip_whitespace=True):
    query: str = Field(min_length=1, max_length=2000)
    persona: Literal["employee", "hr_admin"]
    expected_document_ids: list[PositiveInt] = Field(max_length=100)
    forbidden_document_ids: list[PositiveInt] = Field(max_length=100)
    expect_empty: bool = False
    expected_excerpt: str | None = Field(None, min_length=1, max_length=900)

    @model_validator(mode="after")
    def validate_sources(self):
        ids = self.expected_document_ids + self.forbidden_document_ids
        if self.expect_empty and self.expected_document_ids:
            raise ValueError("空结果题不能选择正例")
        if (not ids and not self.expect_empty) or len(set(ids)) != len(ids):
            raise ValueError("至少选择一个来源且正负集合不能重复")
        if self.expected_excerpt and not self.expected_document_ids:
            raise ValueError("空结果题不能指定预期摘录")
        return self


class CaseRead(BaseModel, from_attributes=True):
    id: int
    dataset_id: int
    spec: CaseWrite


class Experiment(SearchOptions):
    dataset_id: PositiveInt
    expected_revision: PositiveInt


class RunRead(BaseModel, from_attributes=True):
    id: int
    dataset_id: int
    revision: int
    group_key: str
    config: SearchOptions
    state: str
    total: int
    finished: int
    failed: int
    violations: int
    error: str | None
    created_at: datetime
    hit_rate: float | None = None
    empty_pass_rate: float | None = None
    metrics: dict
    index_version: str | None = None


class ResultRead(BaseModel, from_attributes=True):
    case_id: int
    state: str
    hit: bool | None
    violation: bool | None
    elapsed_ms: int
    detail: dict
