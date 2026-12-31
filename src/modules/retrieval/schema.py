from typing import Literal

from pydantic import BaseModel, Field, PositiveInt, model_validator


class SearchOptions(BaseModel, extra="forbid", str_strip_whitespace=True):
    top_k: int = Field(4, ge=1, le=20)
    score_threshold: float = Field(
        default_factory=lambda: 0.55,
        ge=0,
        le=1,
        description="默认关键词 0.55，BM25 0.20，向量 0.54，混合 0.40。",
    )
    mode: Literal["keyword", "bm25", "vector", "hybrid"] = "keyword"
    rerank_model_id: PositiveInt | None = None
    rewrite: bool = False
    parent_context: bool = False

    @model_validator(mode="after")
    def mode_default(self):
        if "score_threshold" not in self.model_fields_set:
            self.score_threshold = {"vector": 0.54, "hybrid": 0.40, "bm25": 0.2}.get(
                self.mode, 0.55
            )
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
    evidence: str | None = None
    ranks: dict[str, int] = Field(default_factory=dict)
    rerank_score: float | None = None


class Results(BaseModel):
    hits: list[Hit]
    elapsed_ms: int
    timings_ms: dict[str, int] = Field(default_factory=dict)
    rerank_pairs: int = 0
    cost: float | None = None
