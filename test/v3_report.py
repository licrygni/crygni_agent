"""Build a per-question report, rejecting incomplete or incompatible experiment groups."""

import argparse
import json
from math import ceil
from pathlib import Path
from statistics import mean

from test.retrieval_cases import CASES, LIBRARIES, TOP_K

LABELS = {
    "keyword": "关键词",
    "bm25": "BM25",
    "vector": "向量",
    "hybrid": "混合",
    "rerank": "混合 + 重排",
    "rewrite": "混合 + 改写",
    "parent": "混合 + 父段",
}
STATES = {
    "empty": "空",
    "false_hit": "误命中",
    "miss": "漏检",
    "forbidden": "禁止来源",
    "error": "异常",
}


def render(reports):
    groups = {}
    rows = {(label, k): {} for label in LABELS for k in TOP_K}
    identities = set()
    for item in reports:
        run, library, label, k = item["run"], item["library"], item["label"], item["k"]
        key = (library, label, k)
        if key in identities or run["state"] != "completed" or run["total"] != len(item["results"]):
            raise ValueError("重复或未完成的实验")
        identities.add(key)
        if groups.setdefault(library, run["group_key"]) != run["group_key"]:
            raise ValueError("资料、角色或索引版本不同，不能直接对比")
        for row in item["results"]:
            number = row["number"]
            if number in rows[label, k] or CASES[number - 1].source not in LIBRARIES[library]:
                raise ValueError("重复题号或文档来自其他库")
            rows[label, k][number] = row
    if len(identities) != len(rows) * len(LIBRARIES) or any(
        len(r) != len(CASES) for r in rows.values()
    ):
        raise ValueError("缺少题目或配置")
    lines = [
        "# V3.0 检索实验逐题记录",
        "",
        (
            "同库冻结测试集、角色映射、分块、索引代次。两库共 60 题，分别返回前 1 条和前 3 条。"
            "总耗时按每题服务端检索计算，不含调度和快照校验。API 费用不含机器运行成本。"
        ),
        "",
        "实验分组 " + " · ".join(f"{k} `{v[:12]}`" for k, v in groups.items()),
        "",
        "| 方案 | K | 证据 / 45 | 改写 / 15 | 正确空结果 / 15 | 禁止来源 | 异常 | MRR | P95 ms | 平均 ms | 重排对数 | API 费用 |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for (label, k), data in rows.items():
        entries = list(data.values())
        times = sorted(r["elapsed_ms"] for r in entries)
        ranks = [r["detail"]["rank"] for r in entries if r["detail"].get("rank")]
        rewritten = sum(bool(data[i]["hit"]) for i in range(28, 43))
        empty = sum(r["detail"]["verdict"] == "empty" for r in entries)
        blocked = sum(bool(r["violation"]) for r in entries)
        errors = sum(r["state"] == "error" for r in entries)
        pairs = sum(r["detail"].get("rerank_pairs", 0) for r in entries)
        costs = [r["detail"].get("cost") for r in entries]
        cost = "未知" if None in costs else "¥" + str(sum(costs))
        mrr = sum(1 / x for x in ranks) / 45
        lines.append(
            f"| {LABELS[label]} | {k} | {len(ranks)} | {rewritten} | {empty} | {blocked} | {errors} | {mrr:.3f} | {times[ceil(len(times) * 0.95) - 1]} | {mean(times):.1f} | {pairs} | {cost} |"
        )
    lines += [
        "",
        "## 每种配置的改善与退化",
        "",
        "列出相对于参照组从未通过到通过和从通过到未通过的全部题号。重排、改写与回取父段均独立叠加在混合检索上。",
        "",
        "| 参照 → 实验 | K | 改善 | 退化 |",
        "| --- | --- | --- | --- |",
    ]
    for a, b in [
        ("keyword", "bm25"),
        ("keyword", "vector"),
        ("vector", "hybrid"),
        ("keyword", "hybrid"),
        ("hybrid", "rerank"),
        ("hybrid", "rewrite"),
        ("hybrid", "parent"),
    ]:
        for k in TOP_K:
            passed = [
                {i for i, r in rows[label, k].items() if r["state"] == "passed"} for label in (a, b)
            ]
            gains, losses = [
                "、".join(map(str, sorted(s))) or "无"
                for s in (passed[1] - passed[0], passed[0] - passed[1])
            ]
            lines.append(f"| {LABELS[a]} → {LABELS[b]} | {k} | {gains} | {losses} |")
    lines += [
        "",
        "## 原句命中排名",
        "",
        "数字是第一条正确原句的名次，空表示正确拒答。每格为 K=1 / K=3。所有题目来自既有虚构材料，已知回归集不能代表未见数据。",
        "",
        "| 题 | 身份 | 问题 | " + " | ".join(LABELS.values()) + " |",
        "| --- | --- | --- |" + " --- |" * len(LABELS),
    ]

    def outcome(row):
        d = row["detail"]
        return str(d["rank"]) if d.get("rank") else STATES[d["verdict"]]

    for i, c in enumerate(CASES, 1):
        who = "员工" if c.role == "employee" else "人事"
        cells = [" / ".join(outcome(rows[label, k][i]) for k in TOP_K) for label in LABELS]
        lines.append(f"| {i} | {who} | {c.question} | " + " | ".join(cells) + " |")
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("source", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.write_text(
        render(json.loads(args.source.read_text(encoding="utf-8"))), encoding="utf-8"
    )
