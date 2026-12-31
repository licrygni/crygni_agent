"""固定评测题使用项目示例文档，离线运行，不调用大模型。"""

import asyncio
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.modules.retrieval.schema import SearchOptions
from src.modules.retrieval.service import RetrievalService, score_fragment, terms
from src.workers.document_tasks import split_text
from test.retrieval_cases import BONUS, CHUNK_SIZE, FILES, FIXED, HANDBOOK, OVERLAP


def search(question, chunks, **options):
    # 仅替代权限查询和数据库游标，检索、排序和阈值使用真实实现。
    async def rows():
        for i, content in enumerate(chunks):
            yield SimpleNamespace(id=i + 1, document_id=1, content=content, position=i)

    kb = SimpleNamespace(
        visible_docs=AsyncMock(return_value=[SimpleNamespace(id=1, title="测试")]),
        db=SimpleNamespace(stream_scalars=AsyncMock(return_value=rows())),
    )
    result = asyncio.run(RetrievalService(kb).search([1], question, SearchOptions(**options)))
    return result.hits


@pytest.fixture(scope="module")
def samples():
    return [
        chunk
        for name in (HANDBOOK, BONUS)
        for chunk in split_text(FILES[name].read_text(encoding="utf-8"), CHUNK_SIZE, OVERLAP)
    ]


@pytest.mark.parametrize("question,expected", [(c.question, c.expected) for c in FIXED])
def test_sample_retrieval(samples, question, expected):
    hits = search(question, samples)
    if expected is None:
        assert hits == []
    else:
        assert hits and expected in hits[0].excerpt
        assert all(h.score == score_fragment(terms(question), h.excerpt) for h in hits)
        assert all(h.excerpt in samples[h.position] for h in hits)


@pytest.mark.parametrize("separator", ["\n", "。", "；", "，", "。\n\n"])
def test_nearby_facts_do_not_share_an_identifier(separator):
    text = "P7 的年终奖系数为 1.35" + separator + "P8 的办公地点是上海。"
    assert not search("P8 的年终奖系数是多少", [text], score_threshold=0)
    hits = search("P7 的年终奖系数是多少", [text])
    assert "1.35" in hits[0].excerpt and "上海" not in hits[0].excerpt


def test_real_evidence_wins_before_top_k():
    wrong = "P7 的年终奖系数为 1.35。\nP8 的办公地点是上海。"
    correct = "P8 的年终奖系数为 1.8。"
    question = "P8 的年终奖系数是多少"
    hits = search(question, [wrong, correct], top_k=1, score_threshold=0.95)
    assert len(hits) == 1 and hits[0].excerpt == correct and hits[0].score == 1
    assert not search(question, [wrong], score_threshold=0.95)


@pytest.mark.parametrize(
    "question,include_duration,expected",
    [
        ("会议室能预约几小时？", False, None),
        ("会议室能预约几小时？", True, "会议室每次最多可用 2 小时。"),
        ("会议室可提前几天预约？", True, "会议室可提前 7 天预约。"),
    ],
)
def test_booking_lead_time_and_duration(question, include_duration, expected):
    text = "会议室可提前 7 天预约。"
    if include_duration:
        text += "会议室每次最多可用 2 小时。"
    hits = search(question, [text], top_k=1)
    assert [hit.excerpt for hit in hits] == ([] if expected is None else [expected])


@pytest.mark.parametrize("quantity", ["几小时", "几个小时", "多少小时", "多少个小时"])
def test_duration_requires_number_and_unit_before_top_k(quantity):
    question = f"录音棚能预约{quantity}？"
    wrong = ["录音棚可提前 3 天预约。", "录音棚按小时预约。", "录音棚每次可用 30 分钟。"]
    correct = "录音棚每次最多可用两个小时。"
    assert not search(question, wrong, score_threshold=0)
    hits = search(question, [*wrong, correct], top_k=1)
    assert [hit.excerpt for hit in hits] == [correct]
    assert hits[0].score == score_fragment(terms(question), correct)


def test_minutes_do_not_match_hours_or_unrelated_services():
    question = "设备试用时长是多少分钟？"
    wrong = ["设备试用时长为 2 小时。", "设备维修时长为 30 分钟。"]
    assert not search(question, wrong, score_threshold=0)
    correct = "设备试用时长为 15 分钟。"
    assert search(question, [*wrong, correct], top_k=1)[0].excerpt == correct


@pytest.mark.parametrize("lead_hours", ["6", "1.5"])
def test_booking_times_with_the_same_unit(lead_hours):
    lead = f"会议室可提前 {lead_hours} 小时预约。"
    duration = "会议室每次最多可用 2 小时。"
    for question, expected in (
        ("会议室能预约几小时？", duration),
        ("会议室可提前几小时预约？", lead),
    ):
        hits = search(question, [lead + duration], top_k=1)
        assert [h.excerpt for h in hits] == [expected]


@pytest.mark.parametrize("verb", ["能预约", "可以预约", "可预约"])
def test_booking_duration_must_belong_to_the_requested_room(verb):
    question = f"会议室{verb}几小时？"
    wrong = "会议室可提前 7 天预约。休息室能预约 3 小时。"
    correct = "会议室每次最多可用 2 小时。"
    assert not search(question, [wrong], top_k=1)
    assert search(question, [wrong + correct], top_k=1)[0].excerpt == correct


def test_duration_in_handbook_stays_verbatim(samples):
    hits = search("会议室能预约几个小时？", samples, top_k=1)
    assert "单次预约时长上限为 2 小时" in hits[0].excerpt
    assert hits[0].excerpt in samples[hits[0].position]
    assert not search("会议室可提前几小时预约？", samples)


def test_condition_checked_before_ranking_and_overlap_deduplicated():
    hits = search("年假可以折现吗", ["年假为 8 天。", "年假不得折现。", "年假不得折现。"])
    assert [(hit.chunk_id, hit.excerpt) for hit in hits] == [(2, "年假不得折现。")]
    assert not search("年假可以折现吗", ["年假为 8 天。\n积分可以折现。"])


def test_header_must_not_join_different_identifiers():
    assert not search("P8 年终奖系数", ["# P8\nP7 的年终奖系数为 1.35。"])
    assert search("P8 年终奖系数", ["# P8\n年终奖系数为 1.35。"])


def test_partial_scores_use_only_the_visible_excerpt():
    text = "服务器迁移计划。\n网络维护计划。"
    query = "服务器迁移网络维护"
    assert not search(query, [text], score_threshold=0.9)
    hit = search(query, [text], score_threshold=0.55)[0]
    assert hit.score == score_fragment(terms(query), hit.excerpt) < 0.9


def test_overlapping_blocks_preserve_whole_sentences():
    text = "甲" * 11 + "。事项一。事项二。"
    chunks = split_text(text, 18, 5)
    assert chunks == ["甲" * 11 + "。事项一。", "事项一。事项二。"]
    assert all(len(c) <= 18 for c in chunks)


def test_every_citation_must_match_the_requested_attribute(samples):
    hits = search("奖金发放日期", samples)
    assert hits and all("发放日期" in hit.excerpt for hit in hits)
    assert not search("P8 的办公地点在哪里", samples)
    assert not search("试用期是多久", samples)


def test_question_wording_and_nearby_instructions(samples):
    assert "请假申请" in search("如何申请年假", samples)[0].excerpt
    assert "挂失" in search("门禁卡丢了怎么办", samples)[0].excerpt
    assert "10 个工作日" in search("出差报销需要多长时间", samples)[0].excerpt


def test_filtered_hits_do_not_take_up_the_top_k():
    chunks = ["出差报销申请。", "年假申请。", "年假申请。", "请在系统里提交年假申请。"]
    hits = search("年假怎么申请", chunks, top_k=2)
    assert [h.chunk_id for h in hits] == [2, 4]
