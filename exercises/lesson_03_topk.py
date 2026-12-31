"""在项目根目录运行 python -X utf8 -m exercises.lesson_03_topk --top-k 1。"""

import argparse

from src.modules.knowledge.access import can_read_policy
from src.modules.retrieval.vector import VectorChunk, exact_top_k

# 手工指定坐标以便验算。这里没有用模型理解文字，返回的候选仍需核对原文。
QUERY = [1, 0]
POLICIES = {
    10: {"visibility": "public", "role_ids": []},
    20: {"visibility": "restricted", "role_ids": [2]},
}
CHUNKS = [
    VectorChunk(201, 20, "奖金发放日期暂定为 2 月 6 日。", [1, 0]),
    VectorChunk(102, 10, "奖金发放进度可在员工系统查看。", [4, 3]),
    VectorChunk(101, 10, "奖金发放进度可在员工系统查看。", [4, 3]),
    VectorChunk(103, 10, "奖金异议可提交复核申请。", [3, 4]),
    VectorChunk(104, 10, "设备编号位于机身底部。", [0, 1]),
]


def run_lesson(top_k: int, min_cosine: float) -> None:
    print(f"问题「奖金哪天发？」  手工向量 {QUERY}  K={top_k}  最低余弦={min_cosine}")
    by_id = {c.chunk_id: c for c in CHUNKS}
    for name, roles in (("员工", {1}), ("授予 HR 后", {1, 2}), ("撤销 HR 后", {1})):
        # 这里只演示同一个公开知识库。实际请求必须使用 KnowledgeService.visible_docs。
        visible = {doc for doc, policy in POLICIES.items() if can_read_policy(roles, policy)}
        hits = exact_top_k(
            QUERY, CHUNKS, visible_document_ids=visible, top_k=top_k, min_cosine=min_cosine
        )
        print(f"\n{name}，可读文档 {sorted(visible)}")
        if not hits:
            print("无候选")
        for hit in hits:
            print(f"  分块 {hit.chunk_id}  {hit.cosine:.4f}  {by_id[hit.chunk_id].text}")
    print("\n思考：分块 101 与奖金相关，但它能证明具体的发放日期吗？")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--top-k", type=int, default=1, help="最多保留的分块数")
    parser.add_argument("--min-cosine", type=float, default=0.6, help="余弦阈值，范围 [-1, 1]")
    args = parser.parse_args()
    try:
        run_lesson(args.top_k, args.min_cosine)
    except ValueError as exc:
        parser.error(str(exc))
