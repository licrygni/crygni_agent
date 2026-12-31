"""与对话模型隔离的 OpenAI 兼容文本向量接口。"""

import hashlib
import json
import math

import httpx

from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.modules.model_provider.catalog import ENV_EMBEDDING_ID, connection, get_model

BATCH_SIZE = 10


async def model_space(db, model_id):
    model = await get_model(db, model_id, kinds=("embedding",))
    if not model.dimension or not 2 <= model.dimension <= 32768:
        raise BizException(409, "向量维度应为 2 至 32768")
    identity = [model.provider_id, model.id, model.remote_name, model.dimension]
    if model.id == ENV_EMBEDDING_ID:
        identity.extend([settings.EMBEDDING_BASE_URL.rstrip("/"), settings.EMBEDDING_REVISION])
    return model, hashlib.sha256(json.dumps(identity).encode()).hexdigest()


def parse_vectors(payload, count, dimension):
    """index 为批内序号。错误响应绝不能把向量配给另一段原文。"""
    try:
        rows = payload["data"]
        if not isinstance(rows, list) or len(rows) != count:
            raise ValueError
        result = [None] * count
        for row in rows:
            i, values = row["index"], row["embedding"]
            if type(i) is not int or not 0 <= i < count or result[i] is not None:
                raise ValueError
            if not isinstance(values, list) or len(values) != dimension or not any(values):
                raise ValueError
            if any(type(v) not in (float, int) or not math.isfinite(v) for v in values):
                raise ValueError
            norm = math.hypot(*values)
            if not math.isfinite(norm) or not norm:
                raise ValueError
            result[i] = [v / norm for v in values]
        return result
    except (KeyError, TypeError, ValueError, OverflowError):
        raise BizException(502, "向量返回异常，请检查条数、序号、数值和维度") from None


async def embed_texts(model_id: int, texts: list[str], *, space: str):
    if not texts:
        return []
    if any(not isinstance(t, str) or not t.strip() for t in texts):
        raise BizException(422, "待编码内容不能为空")
    results = []
    async with httpx.AsyncClient(timeout=settings.LLM_TIMEOUT, trust_env=False) as client:
        for start in range(0, len(texts), BATCH_SIZE):
            async with SessionLocal() as db:
                model, actual = await model_space(db, model_id)
            if actual != space:
                raise BizException(409, "向量模型已变化，请重建索引")
            base, remote, token = await connection(model_id, embedding=True)
            secret = token.get_secret_value()
            headers = {"Authorization": "Bearer " + secret} if secret else {}
            batch = texts[start : start + BATCH_SIZE]
            try:
                response = await client.post(
                    base + "/embeddings",
                    headers=headers,
                    json={
                        "model": remote,
                        "input": batch,
                        "dimensions": model.dimension,
                        "encoding_format": "float",
                    },
                )
                response.raise_for_status()
                results.extend(parse_vectors(response.json(), len(batch), model.dimension))
            except httpx.TimeoutException:
                raise BizException(504, "向量模型响应超时") from None
            except (httpx.HTTPError, ValueError):
                raise BizException(502, "向量调用失败，请检查地址、配额和凭证") from None
    return results


async def embed_query(model_id: int, query: str, *, space: str):
    return (await embed_texts(model_id, [query], space=space))[0]
