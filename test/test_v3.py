"""Offline checks for the retrieval and evaluation contract, without a running database."""

from collections import Counter
from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from src.core.exceptions import BizException
from src.modules.evaluation.schema import CaseWrite
from src.modules.evaluation.service import judge, summarize
from src.modules.model_provider.rerank import parse_scores
from src.modules.retrieval.pipeline import parent_excerpt
from src.modules.retrieval.ranking import (
    bm25_scores,
    rewrite_query,
    rrf,
    supports_intent,
    tokenize,
    unique,
)
from src.modules.retrieval.schema import Hit, Results, SearchOptions
from test.v3_report import render


def row(chunk, excerpt, document=1, evidence=None):
    return Hit(
        chunk_id=chunk,
        document_id=document,
        title="手册",
        position=chunk,
        excerpt=excerpt,
        score=0.7,
        evidence=evidence,
    )


def test_tokenize_and_bm25():
    assert list(tokenize("AX-32 年假天数 领用登记")) == ["ax-32", "年假", "领用", "用登", "登记"]
    assert bm25_scores(["a"], []) == []
    corpus = [Counter(value) for value in ("ax", "aa", "axxxxx", "xy")]
    once, twice, long, missing = bm25_scores("a", corpus)
    assert twice > once > long > missing == 0
    rare, common, _ = bm25_scores("ab", [Counter(value) for value in ("a", "b", "b")])
    assert rare > common


def test_rrf_votes_and_duplicates():
    first, second = row(1, "甲"), row(2, "乙")
    fused = rrf([first, row(3, "甲"), second], [row(4, "甲"), row(5, "乙", 2)])
    assert len(fused) == 3
    assert fused[0].score == 1 and fused[0].ranks == {"bm25": 1, "vector": 1}
    assert first.score == 0.7 and first.ranks == {}
    assert fused[1].ranks == {"vector": 2}
    assert fused[2].score == pytest.approx(61 / 124)


def test_vector_breaks_rrf_tie_within_chunk():
    ranked = rrf([row(1, "乙")], [row(1, "甲")])
    assert [h.excerpt for h in unique(ranked)] == ["甲"]
    assert ranked[0].score == 0.5


def test_query_and_evidence_guards():
    assert rewrite_query("你好，AX-32 的保证金是多少") == "AX-32 的押金是多少"
    assert not supports_intent("押金多少钱", "押金于次月退还。")
    assert supports_intent("押金多少钱", "押金为 500 元。")
    assert not supports_intent("设备可以转卖吗？", "设备提供两年保修。")
    assert supports_intent("设备可以转卖吗？", "不得转卖设备。")


@pytest.mark.parametrize("pos", [0, 70, 930, 1080])
def test_parent_contains_original_child(pos):
    full = "左" * pos + "原文" + "右" * (1080 - pos)
    context = parent_excerpt(full, "原文")
    assert len(context) == 900 and context in full and "原文" in context
    with pytest.raises(BizException):
        parent_excerpt(full, "失效内容")


def test_restore_provider_order():
    data = {"results": [{"index": 1, "relevance_score": 0.8}, {"index": 0, "relevance_score": 0.2}]}
    assert parse_scores(data, 2) == [0.2, 0.8]
    with pytest.raises(BizException):
        parse_scores(data, 1)
    data["results"][0]["index"] = 0
    with pytest.raises(BizException):
        parse_scores(data, 2)


@pytest.mark.parametrize(
    "index,score",
    [(True, 1), (-1, 0), (1, 1), (0, False), (0, float("nan")), (0, "1"), (0, float("inf"))],
)
def test_invalid_provider_result(index, score):
    with pytest.raises(BizException):
        parse_scores({"results": [{"index": index, "relevance_score": score}]}, 1)


def test_mode_defaults_allow_explicit_zero():
    assert SearchOptions().mode == "keyword"
    for mode, floor in {"keyword": 0.55, "bm25": 0.2, "hybrid": 0.4, "vector": 0.54}.items():
        assert SearchOptions(mode=mode).score_threshold == floor
        assert SearchOptions(mode=mode, score_threshold=0).score_threshold == 0


def case(**values):
    return CaseWrite.model_validate(
        {
            "query": "如何登记",
            "persona": "employee",
            "expected_document_ids": [],
            "forbidden_document_ids": [],
        }
        | values
    )


@pytest.mark.parametrize(
    "args",
    [
        {},
        {"persona": "root", "expect_empty": True},
        {"expected_document_ids": [1], "forbidden_document_ids": [1]},
        {"expected_document_ids": [1], "expect_empty": True},
        {"expected_excerpt": "登记", "expect_empty": True},
    ],
)
def test_reject_inconsistent_case(args):
    with pytest.raises(ValidationError):
        case(**args)


def test_judge_checks_original_and_forbidden_sources():
    spec = case(expected_document_ids=[1], forbidden_document_ids=[3], expected_excerpt="登记")
    parent = row(1, "可领取。请登记。", evidence="可领取。")
    good = row(2, "请登记。")
    assert not judge(spec, Results(hits=[parent], elapsed_ms=2))["hit"]
    success = judge(spec, Results(hits=[parent, good], elapsed_ms=2))
    assert success["detail"]["rank"] == 2 and "请登记" not in str(success)
    violation = judge(spec, Results(hits=[good, row(3, "受限", 3)], elapsed_ms=2))
    assert violation["violation"] and not violation["hit"]
    assert violation["detail"]["rank"] is None and not violation["detail"]["ranking"]


def test_errors_stay_in_both_denominators():
    positive = case(expected_document_ids=[1])
    negative = case(expect_empty=True)
    error = SimpleNamespace(state="error", hit=None, elapsed_ms=20, detail={"verdict": "error"})
    hit = SimpleNamespace(**judge(positive, Results(hits=[row(1, "登记")], elapsed_ms=4, cost=0)))
    empty = SimpleNamespace(**judge(negative, Results(hits=[], elapsed_ms=3, cost=0)))
    cases = [SimpleNamespace(spec=c.model_dump()) for c in (positive, negative)] * 2
    overview = summarize([hit, empty, error, error], cases)
    assert overview["hit_rate"] == overview["empty_pass_rate"] == overview["mrr"] == 0.5
    assert overview["errors"] == 2 and overview["p95_ms"] == 20 and overview["cost"] is None


def test_report_requires_complete_groups():
    with pytest.raises(ValueError):
        render([])
