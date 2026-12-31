"""M2 离线精确搜索。调用方负责提供同一模型版本的向量和当前请求可读的文档 ID。"""

from collections.abc import Iterable
from collections.abc import Set as AbstractSet
from dataclasses import dataclass, field

from numpy.typing import ArrayLike

from src.modules.retrieval.similarity import cosine_scores


@dataclass(frozen=True, slots=True, eq=False)
class VectorChunk:
    chunk_id: int
    document_id: int
    text: str = field(repr=False)
    vector: ArrayLike = field(repr=False)


@dataclass(frozen=True, slots=True)
class VectorMatch:
    chunk_id: int
    document_id: int
    cosine: float


def exact_top_k(
    query: ArrayLike,
    chunks: Iterable[VectorChunk],
    *,
    visible_document_ids: AbstractSet[int],
    top_k: int,
    min_cosine: float = -1.0,
) -> list[VectorMatch]:
    """先过滤授权范围，再精确计算余弦。返回待回查的分块编号与分数。"""
    if not isinstance(top_k, int) or isinstance(top_k, bool):
        raise TypeError("top_k 必须是整数")
    if not -1.0 <= min_cosine <= 1.0:
        raise ValueError("余弦阈值必须在 [-1, 1] 内")
    if top_k <= 0 or not visible_document_ids:
        return []

    visible = [c for c in chunks if c.document_id in visible_document_ids]
    if not visible:
        return []
    scores = cosine_scores(query, [c.vector for c in visible])
    # 只排可见候选。同分按分块 ID 升序，输入顺序不会改变结果。
    ranked = sorted(
        (
            (chunk, float(score))
            for chunk, score in zip(visible, scores, strict=True)
            if score >= min_cosine
        ),
        key=lambda item: (-item[1], item[0].chunk_id),
    )
    matches = []
    seen = set()
    for chunk, score in ranked:
        # 同一文档中重复的正文只占一个名额，不合并来源不同的同文摘录。
        key = (chunk.document_id, chunk.text)
        if key in seen:
            continue
        seen.add(key)
        matches.append(VectorMatch(chunk.chunk_id, chunk.document_id, score))
        if len(matches) == top_k:
            break
    return matches
