"""Compare two frozen runs. Keep expected evidence, all verdicts and vector errors visible."""

import argparse
import json
from pathlib import Path

VERDICT = {
    "hit": "命中",
    "miss": "漏检",
    "empty": "正确空结果",
    "wrong_excerpt": "错引",
    "false_hit": "误命中",
    "forbidden": "越权",
    "invalid_excerpt": "无法回查",
    "error": "异常",
}


def compare(keyword, vector):
    for key in ("dataset", "documents", "chunk_size", "overlap"):
        if keyword[key] != vector[key]:
            raise ValueError(f"两次评测的 {key} 不一致")
    if (keyword["mode"], vector["mode"]) != ("keyword", "vector"):
        raise ValueError("请按关键词、向量的顺序传入报告")
    meta = vector["metadata"]
    lines = [
        "# V2.0 检索逐题对照",
        "",
        (
            f"同一份 {keyword['dataset']} 题集，块长 {keyword['chunk_size']}，重叠 {keyword['overlap']}。"
            f"关键词阈值 {keyword['score_threshold']}，向量阈值 {vector['score_threshold']}。"
            f"向量模型为 {meta['model']}，{meta['dimension']} 维，版本 {meta['revision']}，索引 {meta['kind']}。"
        ),
        "",
        (
            "每格依次为 K=1 和 K=3 的判分。命中要求原句来自指定文档并含预期依据。"
            "正确空结果要求整组候选为空。分数仅在同一配置内比较。"
        ),
        "",
        "| 题号 | 组别 | 身份 | 问题 | 关键词 | 向量 | 向量首条摘录 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]

    def index(report):
        return {(r["id"], r["top_k"]): r for r in report["records"]}

    a, b = index(keyword), index(vector)
    if set(a) != set(b) or len(a) != 120:
        raise ValueError("要求同一批 60 道题的两组 K 值")
    for key, row in a.items():
        if any(row[k] != b[key][k] for k in ("group", "question", "role", "expected", "source")):
            raise ValueError(f"题目或权限不同 {key}")
        if any(
            result[key]["state"] in {"forbidden", "invalid_excerpt", "error"} for result in (a, b)
        ):
            raise ValueError(f"评测出现权限、引用或服务错误 {key}")
    for i in range(1, 61):
        row = b[i, 1]
        who = "员工" if row["role"] == "employee" else "HR"
        verdicts = [" / ".join(VERDICT[r[i, k]["state"]] for k in (1, 3)) for r in (a, b)]
        first = "—"
        if row["hits"]:
            hit = row["hits"][0]
            first = f"{hit['score']:.3f} · {hit['title']} · {hit['excerpt']}".replace(
                "\n", " "
            ).replace("|", "｜")
        lines.append(
            f"| {i} | {row['group']} | {who} | {row['question']} | {verdicts[0]} | {verdicts[1]} | {first} |"
        )
    return "\n".join(lines) + "\n"


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("keyword", "vector", "output"):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    result = compare(
        *(json.loads(f.read_text(encoding="utf-8")) for f in (args.keyword, args.vector))
    )
    args.output.parent.mkdir(exist_ok=True, parents=True)
    args.output.write_text(result, encoding="utf-8")
