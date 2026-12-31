"""调用 OpenAI 兼容的对话接口。"""

import json
from time import perf_counter

import httpx

from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.modules.model_provider.catalog import connection, get_model


async def generate(messages, temperature=0.2, top_p=1.0, stream=True, *, model_id=2):
    base, remote_name, token = await connection(model_id)
    headers = {}
    if token.get_secret_value():
        headers["Authorization"] = "Bearer " + token.get_secret_value()
    body = {
        "model": remote_name,
        "messages": messages,
        "temperature": temperature,
        "top_p": top_p,
        "stream": stream,
        "max_tokens": 1024,
    }
    if httpx.URL(base).host == "api.deepseek.com":
        # 知识库原文问答只展示答案，避免思考过程占用回答的输出额度。
        body["thinking"] = {"type": "disabled"}
    try:
        async with httpx.AsyncClient(timeout=settings.LLM_TIMEOUT, trust_env=False) as client:
            async with client.stream(
                "POST", base + "/chat/completions", headers=headers, json=body
            ) as response:
                response.raise_for_status()
                if not stream or "application/json" in response.headers.get("content-type", ""):
                    await response.aread()
                    text = response.json()["choices"][0]["message"]["content"]
                    if not isinstance(text, str) or not text.strip():
                        raise ValueError
                    yield text
                    return
                async for line in response.aiter_lines():
                    if not line.startswith("data:"):
                        continue
                    payload = line[5:].strip()
                    if payload == "[DONE]":
                        return
                    choices = json.loads(payload)["choices"]
                    if choices and (text := choices[0]["delta"].get("content")):
                        yield text
                raise ValueError("上游提前断开")
    except httpx.TimeoutException:
        raise BizException(504, "模型响应超时")
    except (httpx.HTTPError, ValueError, KeyError, AttributeError, TypeError, IndexError):
        raise BizException(502, "请检查服务地址、模型名称和凭证")


async def ping(model_id):
    from src.modules.model_provider.embedding import embed_query, model_space

    start = perf_counter()
    async with SessionLocal() as db:
        model = await get_model(db, model_id, kinds=("llm", "extractive", "embedding", "rerank"))
        if model.kind == "embedding":
            _, space = await model_space(db, model_id)
    if model.kind == "embedding":
        await embed_query(model_id, "向量连接测试", space=space)
    if model.kind == "rerank":
        from src.modules.model_provider.rerank import score_pairs

        await score_pairs(model_id, "连接测试", ["重排测试样本"])
    if model.kind == "llm":
        async for _ in generate(
            [{"role": "user", "content": "请只回答 OK"}], stream=False, model_id=model_id
        ):
            pass
    return {"ok": True, "model_id": model_id, "latency_ms": round(1000 * (perf_counter() - start))}
