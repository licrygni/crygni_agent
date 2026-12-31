"""Offline regression tests for V2. External transports are simulated."""

import asyncio
import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from pydantic import SecretStr

from src.core.exceptions import BizException
from src.infra.milvus import Milvus
from src.modules.model_provider import embedding
from src.modules.retrieval.schema import SearchOptions
from src.modules.retrieval.semantic import check_space
from src.modules.retrieval.service import KeywordQuery, terms
from src.workers.vector_tasks import queue_build


def test_order_and_normalization():
    rows = [{"index": 1, "embedding": [3, 4]}, {"index": 0, "embedding": [0, 5]}]
    assert embedding.parse_vectors({"data": rows}, 2, 2) == [[0, 1], [0.6, 0.8]]


@pytest.mark.parametrize(
    "value",
    [
        [0, 0],
        [1],
        [1, True],
        [0, "1"],
        [float("nan"), 1],
        [float("inf"), 1],
        [None, 1],
        [1, 1, 1],
        None,
    ],
)
def test_malformed_vectors(value):
    with pytest.raises(BizException) as exc:
        embedding.parse_vectors({"data": [{"index": 0, "embedding": value}]}, 1, 2)
    assert exc.value.code == 502


@pytest.mark.parametrize("idx", [[0, 0], [1], [-1, 0], [1, 2], [True, 0]])
def test_no_missing_duplicate_or_invalid_index(idx):
    with pytest.raises(BizException):
        embedding.parse_vectors({"data": [{"index": i, "embedding": [1, 1]} for i in idx]}, 2, 2)


def run_with_transport(handler, texts):
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    model = SimpleNamespace(dimension=2)
    connection = ("https://fake.invalid/v1", "test-embedding", SecretStr("sample-key"))
    with (
        patch.object(embedding, "model_space", return_value=(model, "v1")),
        patch.object(embedding, "connection", return_value=connection),
        patch.object(embedding.httpx, "AsyncClient", return_value=client),
    ):
        return asyncio.run(embedding.embed_texts(42, texts, space="v1"))


def test_compatible_transport_and_batch_boundaries():
    batches = []

    def handler(request):
        assert request.url.path == "/v1/embeddings"
        assert request.headers["Authorization"] == "Bearer sample-key"
        body = json.loads(request.content)
        assert body["model"] == "test-embedding" and body["dimensions"] == 2
        batches.append(body["input"])
        return httpx.Response(
            200,
            json={"data": [{"index": i, "embedding": [1, 0]} for i in range(len(body["input"]))]},
        )

    texts = [str(i) for i in range(23)]
    assert run_with_transport(handler, texts) == [[1, 0]] * 23
    assert batches == [texts[:10], texts[10:20], texts[20:]]


@pytest.mark.parametrize("timeout", [True, False])
def test_provider_errors_hide_details(timeout):
    def handler(request):
        if timeout:
            raise httpx.ReadTimeout("sample-key")
        return httpx.Response(429, text="sample-key")

    with pytest.raises(BizException) as exc:
        run_with_transport(handler, ["q"])
    assert "sample-key" not in str(exc.value)
    assert exc.value.code == (504 if timeout else 502)


def test_threshold_and_identifier_evidence():
    assert SearchOptions().score_threshold == 0.55
    assert SearchOptions(mode="vector").score_threshold == 0.54
    assert SearchOptions(mode="vector", score_threshold=0).score_threshold == 0
    for question, sentence in [
        ("产假多少天", "请病假超过 2 天"),
        ("P8 的系数", "P7 的系数为 1.35"),
    ]:
        assert not KeywordQuery(question).supports(sentence, terms(sentence), semantic=True)


def test_unready_or_incompatible_index():
    a = SimpleNamespace(active_index="idx", active_space="a", active_model_id=2)
    b = SimpleNamespace(active_index="idx2", active_space="b", active_model_id=3)
    for bases in ([], [a, b], [SimpleNamespace(active_index=None)]):
        with pytest.raises(BizException) as exc:
            asyncio.run(check_space(None, bases))
        assert exc.value.code == 409
    with (
        patch("src.modules.retrieval.semantic.model_space", return_value=(None, "b")),
        pytest.raises(BizException),
    ):
        asyncio.run(check_space(None, [a]))


def test_queue_preserves_active_index_and_retires_superseded_jobs():
    pending = []
    db = SimpleNamespace(add=pending.append)
    kb = SimpleNamespace(active_index="published", embedding_model_id=42, build_id="stale")
    queue_build(db, kb)
    assert kb.vector_status == "queued" and kb.active_index == "published"
    new = kb.build_id
    kb.embedding_model_id = None
    queue_build(db, kb)
    assert kb.vector_status == "off" and kb.active_index is None
    assert [job.collection for job in pending] == ["stale", new, "published"]


def test_milvus_prefilter_and_safe_identifier():
    with pytest.raises(ValueError):
        Milvus("user-provided")
    m = Milvus("cg_" + "a" * 32)
    m._post = AsyncMock(return_value=[])
    asyncio.run(m.search([1, 0], [], 10))
    m._post.assert_not_awaited()
    asyncio.run(m.search([1, 0], {5, 3}, 10))
    assert m._post.await_args.kwargs["filter"] == "doc in [3, 5]"
