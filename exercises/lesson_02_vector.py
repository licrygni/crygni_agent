"""在项目根目录运行 python -X utf8 -m exercises.lesson_02_vector。"""

import numpy as np

from src.modules.retrieval.similarity import cosine_scores, cosine_similarity, normalize


def run_lesson() -> None:
    query = np.array([3.0, 4.0])
    candidate = np.array([4.0, 3.0])

    # 先按公式拆开计算，再和检索模块中的归一化实现核对。
    dot = sum(a * b for a, b in zip(query, candidate, strict=True))
    length_a = np.sqrt(sum(a * a for a in query))
    length_b = np.sqrt(sum(b * b for b in candidate))
    manual = dot / (length_a * length_b)
    print(f"点积 = {dot:g}，两个向量的长度分别为 {length_a:g} 和 {length_b:g}")
    print(f"余弦 = {dot:g} / ({length_a:g} × {length_b:g}) = {manual:.4f}")
    print(f"归一化后，问题向量为 {normalize(query)}，候选向量为 {normalize(candidate)}")
    np.testing.assert_allclose(cosine_similarity(query, candidate), manual)

    examples = [
        ("同方向，长度翻倍", [6, 8], 1.0),
        ("方向接近", [4, 3], 0.96),
        ("垂直", [-4, 3], 0.0),
        ("相反方向", [-3, -4], -1.0),
    ]
    scores = cosine_scores(query, [v for _, v, _ in examples])
    for (label, vector, expected), score in zip(examples, scores, strict=True):
        np.testing.assert_allclose(score, expected, atol=1e-15)
        print(f"{label} {vector} → {score:.4f}")
    print("试着把 candidate 改成 [40, 30]，先预测点积和余弦各会怎样变化。")


if __name__ == "__main__":
    run_lesson()
