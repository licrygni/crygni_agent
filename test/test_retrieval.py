"""固定评测题使用项目示例文档，离线运行，不调用大模型。"""

import asyncio
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from src.modules.retrieval.schema import SearchOptions
from src.modules.retrieval.service import RetrievalService, score_fragment, terms
from src.workers.document_tasks import split_text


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
    folder = Path(__file__).resolve().parents[1] / "doc" / "examples"
    return [
        chunk
        for name in ("员工手册.md", "人事奖金说明.md")
        for chunk in split_text((folder / name).read_text(encoding="utf-8"), 500, 50)
    ]


@pytest.mark.parametrize(
    "question,expected",
    [
        ("年假有多少天？", "带薪年假 8 天"),
        ("带薪年休假有几天", "带薪年假 8 天"),
        ("年假如何申请", "请假申请"),
        ("年假要提前几天申请", "提前两个工作日"),
        ("年假如何撤销", "撤销申请"),
        ("每月最多补卡几次", "3 次"),
        ("出差报销期限是多少个工作日", "10 个工作日"),
        ("市内交通报销要在几天内提交", "5 个工作日"),
        ("出差报销需要哪些材料", "交通票据"),
        ("设备编号在哪里", "机身底部"),
        ("门禁卡遗失怎么办", "挂失"),
        ("会议室可以提前几天预约", "7 天"),
        ("培训预算是多少", "2000 元"),
        ("P5 的年终奖系数是多少", "1.00"),
        ("P6 的年终奖系数是多少", "1.15"),
        ("Ｐ７ 的年终奖金系数是多少", "1.35"),
        ("P7 的内部核对编号", "HR-735"),
        ("P8 的复核地点在哪里", "上海办公室"),
        ("奖金发放日期", "2 月 6 日"),
        ("奖金核算表保存期限", "3 年"),
        ("P8 的年终奖系数是多少", None),
        ("P9 的年终奖系数是多少", None),
        ("P7 的复核地点是哪里", None),
        ("年假可以折现吗", None),
        ("年假能否结转到下一年", None),
        ("停车券在哪里领取", None),
        ("产假有多少天", None),
    ],
)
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
