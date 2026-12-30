"""显式运行 python -m test.deepseek_smoke --live。两次计费请求，只用内置虚构文本。"""

import argparse
import asyncio
import json
import os
from unittest.mock import patch
from uuid import uuid4


async def verify(client, credentials):
    from src.core.config import settings
    from src.modules.captcha.service import CaptchaService

    if (
        settings.LLM_BASE_URL.rstrip("/") != "https://api.deepseek.com"
        or settings.LLM_MODEL != "deepseek-flash"
        or not settings.LLM_API_KEY.get_secret_value()
    ):
        raise RuntimeError("请先在本机 .env 配置 DeepSeek 官方接口、deepseek-flash 和密钥")
    token = ""

    async def call(method, path, *, unique=False, **kwargs):
        headers = {"Authorization": "Bearer " + token} if token else {}
        if unique:
            headers["Idempotency-Key"] = str(uuid4())
        response = await client.request(method, "/api/v1" + path, headers=headers, **kwargs)
        if response.status_code != 200:
            raise RuntimeError(f"{method} {path} 返回 HTTP {response.status_code}")
        if "text/event-stream" in response.headers.get("content-type", ""):
            return response.text
        return response.json()["data"]

    with patch.object(CaptchaService, "random_code", return_value="TEST"):
        captcha = await call("GET", "/captcha")
    login = await call(
        "POST",
        "/auth/login",
        json={**credentials, "captcha_key": captcha["key"], "captcha_code": "TEST"},
    )
    token = login["access_token"]
    policy = {"visibility": "public", "role_ids": []}
    kb = await call("POST", "/knowledge-bases", json={"name": "虚构使用说明", "access": policy})
    manual = "测试工作室的年假为 8 天。出差报销期限为 10 个工作日。"
    file = await call(
        "POST",
        "/files",
        unique=True,
        files={"file": ("sample.md", manual.encode(), "text/markdown")},
    )
    doc = await call(
        "POST",
        f"/knowledge-bases/{kb['id']}/documents",
        unique=True,
        json={"title": "虚构手册", "access": policy, "file_id": file["id"]},
    )
    task = await call("GET", f"/document-tasks/{doc['task_id']}")
    assert task["state"] == "ready"
    agent = await call(
        "POST",
        "/agents",
        json={
            "name": "临时测试助手",
            "access": policy,
            "kb_ids": [kb["id"]],
            "model_id": 2,
            "system_prompt": "只引用测试手册。用一句话和阿拉伯数字回答，句末附上 [1]。",
            "history_turns": 0,
            "temperature": 0.1,
        },
    )
    await call("POST", f"/agents/{agent['id']}/publish", unique=True, json={"expected_revision": 1})
    session = await call("POST", "/conversations", json={"agent_id": agent["id"]})
    url = f"/conversations/{session['id']}/messages"
    turn = await call(
        "POST", url, unique=True, json={"content": "年假有多少天？", "expected_agent_version": 1}
    )
    answer = turn["assistant"]
    assert (
        turn["outcome"] == "answered"
        and "8" in answer["content"]
        and answer["citations"][0]["document_id"] == doc["id"]
    )
    print("PASS DeepSeek JSON", answer["content"][:100])

    stream = await call(
        "POST",
        url + "/stream",
        unique=True,
        json={"content": "出差报销期限为多少个工作日？", "expected_agent_version": 1},
    )
    events = []
    for frame in stream.strip().split("\n\n"):
        name, payload = frame.splitlines()
        events.append((name.removeprefix("event: "), json.loads(payload.removeprefix("data: "))))
    if events[-1][0] != "done":
        raise RuntimeError(f"模型响应未完成，状态码 {events[-1][1].get('code')}")
    result = "".join(item["text"] for kind, item in events if kind == "delta")
    assert "10" in result and events[-2][0] == "citations"
    message_id = events[-1][1]["message_id"]
    cite = await call("GET", f"/messages/{message_id}/citations/1")
    history = await call("GET", url + "?latest=true&page_size=2")
    assert cite["document_id"] == doc["id"] and result == history["items"][-1]["content"]
    print("PASS DeepSeek SSE + 引用 + 历史", result[:100])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--live", action="store_true", required=True, help="授权这次使用虚构资料调用真实模型"
    )
    parser.parse_args()
    if not __debug__:
        raise RuntimeError("本测试需要启用校验，禁止以 -O 模式运行")
    tag = uuid4().hex[:16]
    db = "crygni_test_" + tag
    bucket = "crygni-test-" + tag
    os.environ.update(
        MYSQL_DATABASE=db,
        MINIO_BUCKET_NAME=bucket,
        REDIS_DB="15",
        JWT_SECRET_KEY=uuid4().hex,
        DB_ECHO="false",
        LOG_LEVEL="WARNING",
        LOG_TO_FILE="false",
    )
    from test.integration_qa import run

    asyncio.run(run(db, bucket, verify))


if __name__ == "__main__":
    main()
