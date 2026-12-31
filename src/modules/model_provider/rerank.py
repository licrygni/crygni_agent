"""OpenAI-compatible providers with a /rerank endpoint, or the local CPU service."""

import math

import httpx

from src.core.config import settings
from src.core.exceptions import BizException
from src.modules.model_provider.catalog import connection


def parse_scores(payload, count):
    try:
        rows = payload["results"]
        if not isinstance(rows, list) or len(rows) != count:
            raise ValueError
        scores = [None] * count
        for item in rows:
            i, score = item["index"], item["relevance_score"]
            if type(i) is not int or not 0 <= i < count or scores[i] is not None:
                raise ValueError
            if type(score) not in (float, int) or not math.isfinite(score):
                raise ValueError
            scores[i] = float(score)
        return scores
    except (ValueError, TypeError, KeyError, OverflowError):
        raise BizException(502, "重排响应数量、序号或评分无效") from None


async def score_pairs(model_id, query, documents):
    if not documents:
        return []
    base, name, secret = await connection(model_id, rerank=True)
    token = secret.get_secret_value()
    headers = {"Authorization": "Bearer " + token} if token else {}
    try:
        async with httpx.AsyncClient(timeout=settings.LLM_TIMEOUT, trust_env=False) as client:
            response = await client.post(
                base + "/rerank",
                headers=headers,
                json={
                    "model": name,
                    "query": query,
                    "documents": documents,
                    "top_n": len(documents),
                },
            )
            response.raise_for_status()
            return parse_scores(response.json(), len(documents))
    except httpx.TimeoutException:
        raise BizException(504, "重排服务超时") from None
    except (httpx.HTTPError, ValueError):
        raise BizException(502, "重排服务不可用，请检查模型和地址") from None
