import asyncio
from unittest.mock import patch

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from src.core.exceptions import BizException
from src.modules.document.schema import DocumentCreate
from src.modules.knowledge.access import can_read_policy
from src.modules.knowledge.schema import AccessPolicy
from src.modules.model_provider.catalog import endpoint
from src.modules.model_provider.service import generate
from src.modules.retrieval.service import (
    best_excerpt,
    score_fragment,
    supports_question,
    terms,
)
from src.workers.document_tasks import split_text


def test_policy_must_be_explicit():
    assert can_read_policy({1, 2}, {"visibility": "restricted", "role_ids": [2]})
    assert not can_read_policy({1}, {"visibility": "restricted", "role_ids": [2]})
    assert not can_read_policy({1}, {})
    assert not can_read_policy({1}, {"visibility": "public", "role_ids": [1]})
    with pytest.raises(ValidationError):
        AccessPolicy(visibility="restricted", role_ids=[])


def test_overlap_and_single_tail():
    assert split_text("0123456789", 6, 2) == ["012345", "456789"]
    with pytest.raises(ValueError):
        split_text("  ", 6, 2)
    with pytest.raises(ValidationError):
        DocumentCreate(
            title="a",
            file_id=1,
            access=dict(visibility="public", role_ids=[]),
            chunk_size=100,
            overlap=100,
        )


def test_retrieval_normalizes_and_preserves_original():
    question = terms("请问年假有多少天？")
    assert question == {"年假"}
    assert score_fragment(question, "年假为 8 天。") == 1
    assert not score_fragment(question, "试用期为 60 天。")
    assert terms("ＡＰＩ") == {"api"}
    assert "年假" in best_excerpt("其" * 1500 + "年假为 8 天。", question)
    assert best_excerpt("# 年假\n每年 8 天。\n# 事假", question) == "# 年假\n每年 8 天。"


@pytest.mark.parametrize(
    "url",
    ["http://model.example/v1", "https://u:p@model.example", "https://model.example/v1?token=abc"],
)
def test_model_endpoint_rejects_unsafe_url(url):
    with pytest.raises(BizException):
        endpoint(url, managed=False)


@pytest.mark.parametrize("kind,code", [("timeout", 504), ("incomplete", 502), ("upstream", 502)])
def test_model_failure_is_safe(kind, code):
    secret = "private-test-value"

    def server(req):
        if kind == "timeout":
            raise httpx.ReadTimeout(secret)
        if kind == "upstream":
            return httpx.Response(401, text=secret)
        return httpx.Response(200, text='data: {"choices":[]}\n\n')

    client = httpx.AsyncClient(transport=httpx.MockTransport(server))

    async def consume():
        return [chunk async for chunk in generate([])]

    with (
        patch(
            "src.modules.model_provider.service.connection",
            return_value=("https://model.invalid", "test", SecretStr(secret)),
        ),
        patch.object(httpx, "AsyncClient", return_value=client),
    ):
        with pytest.raises(BizException) as error:
            asyncio.run(consume())
    assert error.value.code == code
    assert secret not in str(error.value)


def test_stream_disconnect_after_start_marks_turn_cancelled():
    from types import SimpleNamespace

    from src.modules.chat.service import events

    turn = SimpleNamespace(
        question_id=3,
        replay=False,
        reply=SimpleNamespace(id=4, trace_id="example", agent_version=1, state="generating"),
    )

    async def close():
        stream = events(turn)
        assert (await anext(stream)).startswith("event: start")
        await stream.aclose()

    with patch("src.modules.chat.service.finish") as finish:
        asyncio.run(close())
        finish.assert_awaited_once_with(turn, "", "cancelled")


def test_grade_is_not_interchangeable():
    text = "P7 的年终奖系数为 1.35"
    assert score_fragment(terms("P8 的年终奖系数是多少"), text) == 0
    assert score_fragment(terms("P7 的年终奖系数是多少"), text) > 0.55


def test_partial_match_does_not_answer_different_condition():
    assert not supports_question("年假可以折现吗？", "每年可申请 8 天年假。")
    assert supports_question("年假可以折现吗？", "当年度年假不得折现。")
    assert supports_question("年假有多少天？", "每年可申请 8 天年假。")


def test_model_recipient_changes_history_scope(monkeypatch):
    from src.core.config import settings
    from src.modules.model_provider.catalog import context_id
    from src.modules.model_provider.schema import ModelRead

    model = ModelRead(id=2, provider_id=2, kind="llm", name="demo", remote_name="demo")
    monkeypatch.setattr(settings, "LLM_BASE_URL", "https://a.invalid/v1")
    original = context_id(model)
    monkeypatch.setattr(settings, "LLM_BASE_URL", "https://b.invalid/v1")
    assert context_id(model) != original
