from typing import Literal

from pydantic import BaseModel, Field, model_validator


class SearchOptions(BaseModel, extra="forbid", str_strip_whitespace=True):
    top_k: int = Field(4, ge=1, le=20)
    score_threshold: float = Field(0.55, ge=0, le=1)
    mode: Literal["keyword", "vector", "hybrid"] = "keyword"
    rerank_model_id: int | None = None

    @model_validator(mode="after")
    def mode_default(self):
        if self.mode == "vector" and "score_threshold" not in self.model_fields_set:
            self.score_threshold = 0.54
        return self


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
