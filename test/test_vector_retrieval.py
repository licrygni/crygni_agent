"""M2 用手工向量验证数学边界、精确排序和权限。无需网络、模型或 Milvus。"""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import numpy as np
import pytest

from exercises.lesson_03_topk import CHUNKS, QUERY
from src.modules.knowledge.service import KnowledgeService
from src.modules.retrieval.similarity import cosine_scores, cosine_similarity, normalize
from src.modules.retrieval.vector import VectorChunk, VectorMatch, exact_top_k


@pytest.mark.parametrize(
    "other,expected",
    [([3, 4], 1), ([6, 8], 1), ([-4, 3], 0), ([-3, -4], -1), ([4, 3], 0.96)],
)
def test_cosine_geometry(other, expected):
    assert cosine_similarity([3, 4], other) == pytest.approx(expected)
    assert cosine_similarity(other, [3, 4]) == pytest.approx(expected)


def test_normalization_preserves_input_and_direction():
    original = np.array([3.0, 4.0])
    unit = normalize(original)
    np.testing.assert_allclose(unit, [0.6, 0.8])
    assert np.linalg.norm(unit) == pytest.approx(1.0)
    np.testing.assert_array_equal(original, [3, 4])


@pytest.mark.parametrize("scale", [1e-300, 1e300])
def test_large_and_small_finite_vectors(scale):
    np.testing.assert_allclose(normalize([3 * scale, 4 * scale]), [0.6, 0.8])


@pytest.mark.parametrize(
    "bad", [[], 1, [[1, 2]], [0, 0], [np.nan, 1], [1, np.inf], [-np.inf], [1j], ["1"]]
)
def test_invalid_vector_fails_without_a_score(bad):
    with pytest.raises(ValueError):
        normalize(bad)


@pytest.mark.parametrize("bad", [[[0, 0]], [[1, 2, 3]], [[1, 2], [1]], [[1, np.nan]], [1, 2]])
def test_invalid_candidate_matrix_fails_the_batch(bad):
    with pytest.raises(ValueError):
        cosine_scores([1, 0], bad)


def test_batch_matches_independent_reference_at_embedding_dimension():
    rng = np.random.default_rng(2026)
    q = rng.normal(size=1024)
    matrix = rng.normal(size=(20, 1024)).astype(np.float32)
    expected = [
        np.dot(q, row) / (np.linalg.norm(q) * np.linalg.norm(row))
        for row in matrix.astype(np.float64)
    ]
    np.testing.assert_allclose(cosine_scores(q, matrix), expected, atol=1e-14)


def test_filter_then_deduplicate_before_top_k():
    # 最高分的分块属于受限文档，次高分有两份重复的正文。
    for chunks in (CHUNKS, reversed(CHUNKS)):
        result = exact_top_k(QUERY, chunks, visible_document_ids={10}, top_k=2, min_cosine=0.6)
        assert result == [VectorMatch(101, 10, 0.8), VectorMatch(103, 10, 0.6)]
    hr = exact_top_k(QUERY, CHUNKS, visible_document_ids={10, 20}, top_k=1)
    assert hr == [VectorMatch(201, 20, 1.0)]


def test_tie_and_same_text_in_different_documents():
    docs = [
        VectorChunk(9, 20, "原文", [1, 1]),
        VectorChunk(2, 10, "原文", [2, 2]),
        VectorChunk(4, 10, "另一段", [1, 1]),
    ]
    hits = exact_top_k([1, 1], docs, visible_document_ids={10, 20}, top_k=9, min_cosine=1)
    assert [h.chunk_id for h in hits] == [2, 4, 9]


def test_scores_are_signed_and_not_rounded_before_ranking():
    docs = [
        VectorChunk(1, 1, "接近", [1, 0.001]),
        VectorChunk(2, 1, "更接近", [1, 0.0001]),
        VectorChunk(3, 1, "反方向", [-1, 0]),
    ]
    hits = exact_top_k(QUERY, docs, visible_document_ids={1}, top_k=3)
    assert [h.chunk_id for h in hits] == [2, 1, 3]
    assert hits[-1].cosine == -1.0
    assert exact_top_k(QUERY, docs, visible_document_ids={1}, top_k=3, min_cosine=1) == []


def test_zero_threshold_includes_orthogonal_vectors():
    chunk = VectorChunk(1, 1, "正交", [-4, 3])
    hits = exact_top_k([3, 4], [chunk], visible_document_ids={1}, top_k=1, min_cosine=0)
    assert hits == [VectorMatch(1, 1, 0.0)]


@pytest.mark.parametrize("k", [-1, 0])
def test_non_positive_k(k):
    assert exact_top_k(QUERY, CHUNKS, visible_document_ids={10}, top_k=k) == []


@pytest.mark.parametrize("k", [True, 1.5])
def test_k_must_be_an_integer(k):
    with pytest.raises(TypeError):
        exact_top_k(QUERY, CHUNKS, visible_document_ids={10}, top_k=k)


@pytest.mark.parametrize("threshold", [1.01, -1.01, np.nan, np.inf])
def test_invalid_threshold(threshold):
    with pytest.raises(ValueError, match="阈值"):
        exact_top_k(QUERY, CHUNKS, visible_document_ids={10}, top_k=2, min_cosine=threshold)


def test_no_visible_chunks():
    assert not exact_top_k(QUERY, [], visible_document_ids={10}, top_k=1)
    assert not exact_top_k(QUERY, CHUNKS, visible_document_ids=set(), top_k=1)
    assert not exact_top_k(QUERY, CHUNKS, visible_document_ids={99}, top_k=1)


def test_ranking_matches_independent_reference_with_a_document_allowlist():
    rng = np.random.default_rng(42)
    query = rng.normal(size=1024)
    chunks = [VectorChunk(i, i % 5, str(i), rng.normal(size=1024)) for i in range(1, 101)]
    allowed = {1, 3}
    reference = sorted(
        (c for c in chunks if c.document_id in allowed),
        key=lambda c: -np.dot(c.vector, query) / np.linalg.norm(c.vector),
    )
    hits = exact_top_k(query, chunks, visible_document_ids=allowed, top_k=5)
    assert [h.chunk_id for h in hits] == [c.chunk_id for c in reference[:5]]


def test_bad_visible_vector_is_an_error_but_hidden_vectors_are_not_scored():
    chunks = [VectorChunk(1, 1, "可见", [1, 2]), VectorChunk(2, 2, "受限", [0, 0])]
    assert exact_top_k(QUERY, chunks, visible_document_ids={1}, top_k=1)[0].chunk_id == 1
    with pytest.raises(ValueError, match="零向量"):
        exact_top_k(QUERY, chunks, visible_document_ids={1, 2}, top_k=1)
    with pytest.raises(ValueError, match="维度"):
        exact_top_k([1], chunks, visible_document_ids={1}, top_k=1)


def test_current_document_policy_and_status_control_candidates():
    public = {"visibility": "public", "role_ids": []}
    hr_only = {"visibility": "restricted", "role_ids": [2]}
    handbook = SimpleNamespace(id=10, access=public, enabled=True, status="ready")
    salary = SimpleNamespace(id=20, access=hr_only, enabled=True, status="ready")

    async def first(role_ids):
        roles = [SimpleNamespace(id=i, permissions=[]) for i in role_ids]
        kb = KnowledgeService(None, SimpleNamespace(roles=roles))
        kb.repo.list_bases = AsyncMock(return_value=[SimpleNamespace(id=1, access=public)])
        kb.repo.documents = AsyncMock(return_value=[handbook, salary])
        visible = {doc.id for doc in await kb.visible_docs([1])}
        hits = exact_top_k(QUERY, CHUNKS, visible_document_ids=visible, top_k=1)
        return [hit.chunk_id for hit in hits]

    assert asyncio.run(first({1})) == [101]
    assert asyncio.run(first({1, 2})) == [201]
    assert asyncio.run(first({1})) == [101]
    salary.enabled = False
    assert asyncio.run(first({1, 2})) == [101]
    handbook.status = "processing"
    assert asyncio.run(first({1, 2})) == []
