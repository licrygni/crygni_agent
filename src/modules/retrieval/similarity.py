"""小样本精确检索的数值基准。原始余弦范围 [-1, 1]，不应用关键词阈值。"""

import numpy as np
from numpy.typing import ArrayLike, NDArray


def _unit_rows(values: ArrayLike, ndim: int) -> NDArray[np.float64]:
    """沿最后一维归一化。先缩放再平方，避免极大或极小的有限数溢出或下溢。"""
    try:
        array = np.asarray(values)
    except ValueError as exc:
        raise ValueError("同一批向量的维度必须一致") from exc
    if array.ndim != ndim or array.shape[-1] == 0:
        raise ValueError("需要非空一维向量" if ndim == 1 else "需要每行非空的二维向量矩阵")
    if array.dtype.kind not in "iuf":
        raise ValueError("向量只能包含实数")
    array = array.astype(np.float64, copy=False)
    if not np.isfinite(array).all():
        raise ValueError("向量不能包含 NaN 或无穷值")

    scale = np.max(np.abs(array), axis=-1, keepdims=True)
    if np.any(scale == 0):
        raise ValueError("零向量没有方向，无法计算余弦相似度")
    scaled = array / scale
    length = np.sqrt(np.sum(scaled * scaled, axis=-1, keepdims=True))
    return scaled / length


def normalize(vector: ArrayLike) -> NDArray[np.float64]:
    """返回单位向量，不修改输入。"""
    return _unit_rows(vector, ndim=1)


def cosine_scores(query: ArrayLike, vectors: ArrayLike) -> NDArray[np.float64]:
    """每行对应一个候选向量，与输入顺序相同。任一坏向量都会使本次计算失败。"""
    direction = normalize(query)
    matrix = _unit_rows(vectors, ndim=2)
    if matrix.shape[1] != direction.size:
        raise ValueError("问题和候选向量的维度不一致")
    # 两边都已归一化，逐行点积就是余弦。排序前保留精度。
    scores = np.clip(np.sum(matrix * direction, axis=1), -1.0, 1.0)
    # 相同单位向量的点积有时略小于 1，不能让阈值 1 错过它们。
    scores[np.all(matrix == direction, axis=1)] = 1.0
    scores[np.all(matrix == -direction, axis=1)] = -1.0
    return scores


def cosine_similarity(left: ArrayLike, right: ArrayLike) -> float:
    """单对向量与批量检索共用同一条计算路径。"""
    return float(cosine_scores(left, [right])[0])
