from typing import Literal

from pydantic import BaseModel, Field


class SearchOptions(BaseModel, extra="forbid", str_strip_whitespace=True):
    top_k: int = Field(4, ge=1, le=20)
    score_threshold: float = Field(0.55, ge=0, le=1)
    mode: Literal["keyword", "vector", "hybrid"] = "keyword"
    rerank_model_id: int | None = None


class Search(SearchOptions):
    query: str = Field(min_length=1, max_length=2000)


class Hit(BaseModel):
    chunk_id: int
    document_id: int
    title: str
    position: int
    score: float
    excerpt: str


class Results(BaseModel):
    hits: list[Hit]
    elapsed_ms: int
