import asyncio

import pytest

from src.modules.retrieval.schema import Hit, Results
from test.retrieval_baseline import (
    BLOCKS,
    check_regressions,
    evaluate,
    judge,
    offline,
    summary,
)
from test.retrieval_cases import BONUS, CASES, FILES, FIXED, HANDBOOK, HELD_OUT, PERMISSIONS

DOC_IDS = {name: i for i, name in enumerate(FILES, 1)}


def hit(name, excerpt):
    position = next(i for i, block in enumerate(BLOCKS[name]) if excerpt in block)
    return Hit(
        document_id=DOC_IDS[name],
        chunk_id=1,
        position=position,
        title=name,
        score=1,
        excerpt=excerpt,
    )


def test_frozen_cases_and_offline_regressions():
    assert len(FIXED) == 27 and len(HELD_OUT) == 25 and len(CASES) == 60
    for case in CASES:
        if case.expected:
            assert any(case.expected in block for block in BLOCKS[case.source]), case
    records = asyncio.run(offline())
    assert len(records) == 120
    check_regressions(records)
    for k in (1, 3):
        rows = [row for row in records if row["top_k"] == k]
        assert [r["id"] for r in rows] == list(range(1, 61))
        assert all(len(r["hits"]) <= k for r in rows)
        assert summary(rows)["positive"] == 45
        assert summary(rows)["negative"] == 15


def test_source_and_excerpt_must_both_match():
    case = next(c for c in FIXED if c.expected == "上海办公室")
    wrong_source = hit(HANDBOOK, "上海办公室")
    wrong_fact = hit(BONUS, "P7 的年终奖系数为 1.35")
    correct = hit(BONUS, "P8 的复核地点为上海办公室")

    def state(*hits):
        return judge(case, Results(hits=list(hits), elapsed_ms=1), DOC_IDS)

    assert state(wrong_source, wrong_fact) == "wrong_excerpt"
    assert state(wrong_source, correct) == "hit"
    assert state(correct.model_copy(update={"excerpt": "不存在的上海办公室"})) == "invalid_excerpt"


def test_forbidden_second_hit_overrides_correct_first_and_is_redacted():
    visible = hit(HANDBOOK, "带薪年假 8 天")
    secret = hit(BONUS, "P7 的年终奖系数为 1.35")

    async def search(case, options):
        return Results(hits=[visible, secret], elapsed_ms=2)

    records = asyncio.run(evaluate(search, DOC_IDS))
    staff = [r for r in records if r["role"] == "employee"]
    assert staff and all(r["state"] == "forbidden" and r["hits"] == [] for r in staff)
    assert summary(staff)["forbidden"] == len(staff)
    with pytest.raises(AssertionError, match="forbidden"):
        check_regressions(staff)


def test_empty_result_differs_from_failure():
    async def search(case, options):
        if case == PERMISSIONS[1]:
            raise TimeoutError("不可记录的内部信息")
        return Results(hits=[], elapsed_ms=4)

    records = asyncio.run(evaluate(search, DOC_IDS))
    negatives = [r for r in records if r["expected"] is None]
    metrics = summary(negatives)
    assert metrics["errors"] == 2
    assert metrics["empty"] == metrics["negative"] - 2
    assert metrics["p95_ms"] == 4
    assert "不可记录" not in str(records)
    with pytest.raises(AssertionError, match="TimeoutError"):
        check_regressions(negatives)
