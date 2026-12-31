"""用 python -m test.integration_qa 运行。仅使用随机命名的本机测试库和桶。"""

import asyncio
import json
import os
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from uuid import uuid4

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import create_async_engine


async def verify_chat_boundaries(
    request, admin, staff, uid, route, ids, custom, private, kid, public, m
):
    real_client = httpx.AsyncClient
    from src.core.exceptions import BizException
    from src.infra.database import SessionLocal
    from src.modules.agent.service import AgentService
    from src.modules.chat.service import events, finish, prepare
    from src.modules.conversation.schema import Ask
    from src.modules.conversation.service import ConversationService
    from src.modules.user.model import User

    def service(db, u):
        return ConversationService(AgentService(db, u))

    dual = await request("POST", "/conversations", staff, json={"agent_id": custom["id"]})
    async with SessionLocal() as a, SessionLocal() as b:
        user1 = await a.get(User, uid)
        user2 = await b.get(User, uid)
        # 两个事务在第一轮提交前都读过用户，模拟鉴权建立的快照。
        turn1 = await prepare(service(a, user1), dual["id"], Ask(content="年假申请"), uuid4())
        try:
            await prepare(service(b, user2), dual["id"], Ask(content="年假怎么申请"), uuid4())
        except BizException as e:
            assert e.code == 409
            await b.rollback()
        else:
            raise AssertionError("同一会话同时生成了两条回答")
        await finish(turn1, "", "cancelled")
    await request("PUT", route, admin, json={"role_ids": [ids["employee"], ids["hr_admin"]]})
    tempchat = await request("POST", "/conversations", staff, json={"agent_id": custom["id"]})

    async def simulated_generator(*args, **kwargs):
        yield "first-part"
        yield "last-part"

    async with SessionLocal() as a:
        turn = await prepare(
            service(a, await a.get(User, uid)),
            tempchat["id"],
            Ask(content="年终奖金系数是多少"),
            uuid4(),
        )
        assert private in turn.reply.source_ids
        with patch("src.modules.chat.service.generate", simulated_generator):
            chunks = events(turn)
            assert (await anext(chunks)).startswith("event: start")
            assert "first-part" in (await anext(chunks))
            await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
            rest = [s async for s in chunks]
            assert (
                len(rest) == 1
                and rest[0].startswith("event: error")
                and turn.reply.state == "failed"
            )
    new = await request(
        "POST",
        "/agents",
        admin,
        json=dict(
            name="model check", model_id=1, kb_ids=[kid], system_prompt="依据原文", access=public
        ),
    )
    draftpath = f"/agents/{new['id']}"
    await request(
        "POST", draftpath + "/publish", admin, json={"expected_revision": 1}, key=str(uuid4())
    )
    c = await request("POST", "/conversations", staff, json={"agent_id": new["id"]})
    local = await request(
        "POST",
        f"/conversations/{c['id']}/messages",
        staff,
        json={"content": "年假如何申请 LOCALONLY"},
        key=str(uuid4()),
    )
    assert local["outcome"] == "answered"
    new["config"]["model_id"] = m["id"]
    await request("PUT", draftpath, admin, json={"expected_revision": 1, "config": new["config"]})
    await request(
        "POST", draftpath + "/publish", admin, json={"expected_revision": 2}, key=str(uuid4())
    )
    await request(
        "POST",
        f"/conversations/{c['id']}/messages",
        staff,
        409,
        json={"content": "申请年假", "expected_agent_version": 1},
        key=str(uuid4()),
    )
    captured = []

    def record_mock(req):
        captured.append(json.loads(req.content)["messages"])
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    with patch.object(
        httpx,
        "AsyncClient",
        lambda **kw: real_client(transport=httpx.MockTransport(record_mock), **kw),
    ):
        await request(
            "POST",
            f"/conversations/{c['id']}/messages",
            staff,
            json={"content": "申请年假"},
            key=str(uuid4()),
        )
        await request(
            "POST",
            f"/conversations/{c['id']}/messages",
            staff,
            json={"content": "年假申请"},
            key=str(uuid4()),
        )
    assert len(captured) == 2 and "LOCALONLY" not in str(captured)
    assert len(captured[0]) == 2 and len(captured[1]) == 4
    path = f"/conversations/{c['id']}/messages?latest=true&page_size=2"
    recent = await request("GET", path, staff)
    earlier = await request("GET", path + "&before_id=" + str(recent["items"][0]["id"]), staff)
    assert recent["total"] == 6 and earlier["total"] == 4
    assert earlier["items"][-1]["id"] < recent["items"][0]["id"]
    print("PASS  会话互斥 / 中途撤权 / 跨模型历史隔离 / 版本校验 / 历史分页")
    await request("POST", draftpath + "/unpublish", admin)


async def verify_example_retrieval(request, upload, admin, staff, public, restricted, route, ids, vector_json=None):
    from src.modules.retrieval.schema import Results
    from test.retrieval_baseline import BLOCKS, TEXTS, evaluate
    from test.retrieval_cases import BONUS, HANDBOOK, LIBRARIES

    kb_ids, doc_ids = {}, {}
    for library, names in LIBRARIES.items():
        base = await request(
            "POST", "/knowledge-bases", admin, json={"name": library, "access": public}
        )
        for name in names:
            kb_ids[name] = base["id"]
            policy = restricted if name == BONUS else public
            doc_ids[name] = await upload(
                name, TEXTS[name], policy, target=f"/knowledge-bases/{base['id']}/documents"
            )
            chunks = await request("GET", f"/documents/{doc_ids[name]}/chunks", admin)
            assert [c["content"] for c in chunks["items"]] == BLOCKS[name]

    # 同一名测试用户始终沿用原令牌。授予及撤销 HR 后，下一次 S01 就应使用新权限。
    current = "employee"

    async def search(case, options):
        nonlocal current
        if current != case.role:
            await request("PUT", route, admin, json={"role_ids": [ids[case.role]]})
            current = case.role
        data = await request(
            "POST", f"/knowledge-bases/{kb_ids[case.source]}/search", staff,
            json={"query": case.question, **options.model_dump()},
        )
        return Results.model_validate(data)

    records = await evaluate(search, doc_ids)
    await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})

    path = f"/knowledge-bases/{kb_ids[HANDBOOK]}"
    config = {
        "name": "云杉制度助手", "model_id": 1, "kb_ids": [kb_ids[HANDBOOK]],
        "system_prompt": "引用原文", "access": public, "top_k": 1,
    }
    agent = await request("POST", "/agents", admin, json=config)
    draft = f"/agents/{agent['id']}"
    await request("POST", draft + "/publish", admin, json={"expected_revision": 1}, key=str(uuid4()))
    for user, question, expected in (
        (staff, "年假有多少天", "带薪年假 8 天"),
        (staff, "会议室能预约几个小时？", "单次预约时长上限为 2 小时"),
        (staff, "P7 的年终奖系数是多少", None),
        (admin, "P7 的年终奖系数是多少", "1.35"),
        (admin, "P8 的年终奖系数是多少", None),
        (admin, "P8 的复核地点在哪里", "上海办公室"),
        (admin, "年假可以折现吗", None),
    ):
        result = await request("POST", path + "/search", user, json={"query": question, "top_k": 1})
        chat = await request("POST", "/conversations", user, json={"agent_id": agent["id"]})
        turn = await request(
            "POST", f"/conversations/{chat['id']}/messages", user,
            json={"content": question}, key=str(uuid4()),
        )
        hits, citations = result["hits"], turn["assistant"]["citations"]
        if expected is None:
            assert not hits and not citations and turn["outcome"] == "no_evidence"
        else:
            assert len(hits) == len(citations) == 1 and turn["outcome"] == "answered"
            assert expected in hits[0]["excerpt"] == citations[0]["excerpt"]
            assert hits[0]["chunk_id"] == citations[0]["chunk_id"]
    await request("POST", draft + "/unpublish", admin)
    print("PASS  云杉示例 / 分块入库 / 员工与管理员 / 相邻职级 / 检索与问答一致")
    if vector_json:
        from test.vector_qa import exercise

        current = "employee"
        await exercise(request, upload, admin, staff, public, search, kb_ids, doc_ids, vector_json)
        await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
    return records


async def scenario(client, credentials, *, baseline_json=None, vector_json=None, v3_json=None):
    import re

    from src.main import app
    from test.retrieval_baseline import check_regressions, report

    root = "/api/v1"
    remaining = {
        (m.upper(), p)
        for p, ops in app.openapi()["paths"].items()
        if p.startswith(root)
        for m in ops
    }
    count = len(remaining)

    async def request(method, path, auth=None, status=200, key=None, **kw):
        headers = {"Authorization": "Bearer " + auth} if auth else {}
        if key:
            headers["Idempotency-Key"] = key
        r = await client.request(method, root + path, headers=headers, **kw)
        assert r.status_code == status, (method, path, r.status_code, r.text[:250])
        if status == 200:
            remaining.difference_update(
                {
                    (m, p)
                    for m, p in remaining
                    if method == m
                    and re.fullmatch(
                        re.sub(r"\{[^}]+\}", "[0-9]+", p), root + path.partition("?")[0]
                    )
                }
            )
        if "json" not in r.headers.get("content-type", ""):
            return r
        obj = r.json()
        assert obj["code"] == status, (method, path, obj["message"])
        return obj["data"]

    async def login(username, password):
        from src.modules.captcha.service import CaptchaService

        with patch.object(CaptchaService, "random_code", return_value="TEST"):
            captcha = await request("GET", "/captcha")
        body = dict(
            username=username, password=password, captcha_key=captcha["key"], captcha_code="TEST"
        )
        token = await request("POST", "/auth/login", json=body)
        await request("POST", "/auth/login", status=400, json=body)
        return token["access_token"]

    from src.modules.captcha.service import CaptchaService

    with patch.object(CaptchaService, "random_code", return_value="UNIT"):
        code = await request("GET", "/captcha")
    assert await request("POST", "/captcha", json={"key": code["key"], "code": "unit"})
    admin = await login(**credentials)
    temp = await request(
        "POST",
        "/users",
        admin,
        json=dict(username="temporary", password="only-for-fixture", email="temporary@example.org"),
    )
    await request("DELETE", f"/users/{temp['id']}", admin)
    for resource in ("permissions", "roles"):
        path = "/" + resource
        item = await request("POST", path, admin, json=dict(name="临时", code="temporary"))
        detail = path + "/" + str(item["id"])
        assert (await request("GET", detail, admin))["code"] == "temporary"
        assert (await request("PUT", detail, admin, json={"name": "回归"}))["name"] == "回归"
        await request("DELETE", detail, admin)
    await request("GET", "/permissions/search", admin)
    await request("GET", "/roles", admin)
    me = await request("GET", "/users/me", admin)
    assert "user:assign_role" in me["permission_codes"]
    await request("GET", "/users/search", status=401)
    roles = (await request("GET", "/roles/search", admin))["items"]
    assert await request("GET", "/role/roles/roles", admin)
    ids = {r["code"]: r["id"] for r in roles}
    new = await request(
        "POST",
        "/users",
        admin,
        json=dict(username="employee_test", password="only-for-fixture", email="staff@example.org"),
    )
    uid = new["id"]
    route = f"/users/{uid}/roles"
    await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
    await request("GET", "/users", admin)
    await request("GET", f"/users/{uid}", admin)
    await request("GET", route, admin)
    staff = await login("employee_test", "only-for-fixture")
    await request("GET", "/users/search", staff, 403)
    await request("GET", "/role/roles/roles", staff, 403)
    await request("PUT", route, staff, 403, json={"role_ids": [ids["super_admin"]]})
    await request("PUT", route, admin, 422, json={"role_ids": [ids["hr_admin"], 9999999]})
    assert (await request("GET", "/users/me", staff))["role_codes"] == ["employee"]
    role = await request("POST", "/roles", admin, json={"name": "列表测试", "code": "test_reader"})
    permission = next(
        p for p in await request("GET", "/permissions", admin) if p["code"] == "user:list"
    )
    grant = "/roles/%s/permissions" % role["id"]
    await request("PUT", grant, staff, 403, json={"permission_ids": [permission["id"]]})
    await request("PUT", grant, admin, json={"permission_ids": [permission["id"]]})
    await request("PUT", route, admin, json={"role_ids": [ids["employee"], role["id"]]})
    assert (await request("GET", "/users/search", staff))["total"] == 2
    await request("PUT", grant, admin, json={"permission_ids": []})
    await request("GET", "/users/search", staff, 403)
    await request("PUT", f"/roles/{ids['super_admin']}", admin, 409, json={"name": "重命名"})
    await request("PUT", grant, admin, 422, json={"permission_ids": [-1]})
    print("PASS  I01 / I03 / I04 / U01 / U08 / R07")

    public = dict(visibility="public", role_ids=[])
    restricted = dict(visibility="restricted", role_ids=[ids["super_admin"], ids["hr_admin"]])
    kb = await request(
        "POST", "/knowledge-bases", admin, json={"name": "测试制度", "access": public}
    )
    kid = kb["id"]
    base = f"/knowledge-bases/{kid}"
    await request("GET", "/knowledge-bases", admin)
    await request("GET", base, admin)
    await request("PATCH", base, admin, json={"description": "集成测试"})
    assert (await request("GET", base + "/access", admin)) == public
    await request("PUT", base + "/access", admin, json=restricted)
    await request("GET", base, staff, 404)
    await request("PUT", base + "/access", admin, json=public)
    extra = await request(
        "POST", "/knowledge-bases", admin, json={"name": "空库", "access": public}
    )
    await request("DELETE", f"/knowledge-bases/{extra['id']}", admin)
    files = {"file": ("retry.txt", b"temporary text", "text/plain")}

    async def staged():
        return (await request("POST", "/files", admin, key=str(uuid4()), files=files))["id"]

    from datetime import timedelta

    from sqlalchemy import func, select

    from src.infra.database import SessionLocal
    from src.modules.file.model import File
    from src.modules.file.service import cleanup_file
    from src.workers.document_tasks import expire_staged_files

    old = await staged()
    temp_id = await staged()
    async with SessionLocal() as db, db.begin():
        now = await db.scalar(select(func.now()))
        row = await db.get(File, old)
        row.created_at = now - timedelta(hours=25)
        await db.flush()
        await expire_staged_files(db, now)
        assert row.state == "deleting" and (await db.get(File, temp_id)).state == "staged"
    await cleanup_file(old)
    await request("GET", f"/files/{old}", admin, 404)
    await request("GET", f"/files/{temp_id}", admin)
    await request("DELETE", f"/files/{temp_id}", admin)
    await request("GET", f"/files/{temp_id}", admin, 404)
    file_id = await staged()
    with (
        patch("src.workers.document_tasks.download_file", side_effect=OSError("临时断网")),
        patch("src.workers.document_tasks.logger.error") as logged,
    ):
        temp = await request(
            "POST",
            base + "/documents",
            admin,
            key=str(uuid4()),
            json=dict(file_id=file_id, title="重试", access=public),
        )
    logged.assert_called_once()
    detail = f"/documents/{temp['id']}"
    assert (await request("GET", detail, admin))["status"] == "failed"
    task = await request("POST", detail + "/retry", admin, key=str(uuid4()))
    assert task["attempt"] == 2 and (await request("GET", detail, admin))["status"] == "ready"
    assert (await request("GET", detail + "/content", staff)).content == b"temporary text"
    await request("PUT", detail + "/access", admin, json=restricted)
    assert await request("GET", detail + "/access", admin) == restricted
    await request("GET", detail + "/content", staff, 404)
    await request("DELETE", detail, admin)
    docs = f"/knowledge-bases/{kid}/documents"
    private_text = "年终奖金系数为 7.35，内部标记 ZEBRA"

    async def upload(title, body, policy, target=docs):
        files = {"file": (title + ".md", body.encode(), "text/markdown")}
        k = str(uuid4())
        file = await request("POST", "/files", admin, key=k, files=files)
        assert (await request("POST", "/files", admin, key=k, files=files))["id"] == file["id"]
        raw = await request("GET", f"/files/{file['id']}/content", admin)
        assert raw.content == body.encode()
        k = str(uuid4())
        payload = dict(title=title, file_id=file["id"], access=policy)
        doc = await request("POST", target, admin, key=k, json=payload)
        assert (await request("POST", target, admin, key=k, json=payload))["id"] == doc["id"]
        task = await request("GET", f"/document-tasks/{doc['task_id']}", admin)
        assert task["state"] == "ready", task
        return doc["id"]

    private = await upload("奖金", private_text, restricted)
    await request("DELETE", f"/roles/{ids['hr_admin']}", admin, 409)
    visible = await upload("休假", "试用期员工可提交年假申请。", public)
    assert (await request("GET", docs, staff))["total"] == 1
    for tail in ("", "/content", "/chunks"):
        await request("GET", f"/documents/{private}" + tail, staff, 404)
    assert (await request("GET", f"/documents/{visible}/chunks", staff))["total"] == 1
    search = f"/knowledge-bases/{kid}/search"
    assert not (await request("POST", search, staff, json={"query": "年终奖金系数是多少"}))["hits"]
    await request(
        "POST", search, staff, 422, json={"query": "年终奖", "role_ids": [ids["super_admin"]]}
    )
    assert (await request("POST", search, staff, json={"query": "年假怎么申请"}))["hits"]
    print("PASS  MinIO / MySQL / F01 / D01 / D05 / D06 / S01")
    model = (await request("GET", "/models", admin))["items"][0]
    assert model["kind"] == "extractive"
    await request("GET", "/model-providers", staff, 403)
    body = dict(
        name="Test",
        vendor="openai-compatible",
        base_url="https://denied.invalid/v1",
        api_key="stub",
    )
    await request("POST", "/model-providers", admin, 409, json=body)
    body["base_url"] = "https://model.invalid/v1"
    provider = await request("POST", "/model-providers", admin, json=body)
    pid = provider["id"]
    assert pid >= 3 and "stub" not in str(await request("GET", "/model-providers", admin))
    model_body = dict(name="Test", kind="llm", remote_name="example", provider_id=pid)
    m = await request("POST", "/models", admin, json=model_body)
    assert m["id"] >= 3
    await request("POST", "/models", admin, 409, json=model_body)
    await request("PATCH", f"/model-providers/{pid}", admin, json={"api_key": "rotated"})

    from test.evaluation_qa import verify_rerank

    await verify_rerank(request, admin, staff, search, route, ids, pid)

    model_inputs = []

    def upstream(req):
        assert req.headers["Authorization"] == "Bearer rotated"
        assert str(req.url) == "https://model.invalid/v1/chat/completions"
        data = json.loads(req.content)
        model_inputs.append(data["messages"])
        assert data["model"] == "example"
        assert "ZEBRA" not in str(data)
        if data["stream"]:
            assert "试用期" in str(data)
            return httpx.Response(
                200,
                text='data: {"choices":[{"delta":{"content":"可提交申请 [1]"}}]}\n\ndata: [DONE]\n\n',
            )
        return httpx.Response(200, json={"choices": [{"message": {"content": "OK"}}]})

    transport = httpx.MockTransport(upstream)
    real_client = httpx.AsyncClient
    with patch.object(httpx, "AsyncClient", lambda **kw: real_client(transport=transport, **kw)):
        assert (await request("POST", f"/models/{m['id']}/test", admin))["ok"]
        custom = await request(
            "POST",
            "/agents",
            admin,
            json=dict(
                name="接口测试",
                model_id=m["id"],
                kb_ids=[kid],
                system_prompt="依据原文",
                access=public,
            ),
        )
        await request(
            "POST",
            f"/agents/{custom['id']}/publish",
            admin,
            json={"expected_revision": 1},
            key=str(uuid4()),
        )
        remote = await request("POST", "/conversations", staff, json={"agent_id": custom["id"]})
        before = len(model_inputs)
        missing = await request(
            "POST", f"/conversations/{remote['id']}/messages", staff,
            json={"content": "年假可以折现吗 LOCALONLY"}, key=str(uuid4()),
        )
        assert missing["outcome"] == "no_evidence" and len(model_inputs) == before
        reply = await request(
            "POST",
            f"/conversations/{remote['id']}/messages/stream",
            staff,
            json={"content": "年假如何申请"},
            key=str(uuid4()),
        )
        assert "可提交申请" in reply.text and "event: done" in reply.text, reply.text[:200]
        assert len(model_inputs) == before + 1 and "LOCALONLY" not in str(model_inputs[-1])
    await verify_chat_boundaries(
        request, admin, staff, uid, route, ids, custom, private, kid, public, m
    )
    await request("PATCH", f"/model-providers/{pid}", admin, json={"enabled": False})
    await request("POST", f"/models/{m['id']}/test", admin, 409)
    await request("GET", f"/marketplace/agents/{custom['id']}", staff, 409)
    await request("POST", "/conversations", staff, 409, json={"agent_id": custom["id"]})
    print("PASS  M01–M06 / 轮换凭证 / 模拟上游仅收到授权原文 / 停用供应商")

    agent = await request(
        "POST",
        "/agents",
        admin,
        json=dict(
            name="制度助手", model_id=1, kb_ids=[kid], system_prompt="依据原文", access=public
        ),
    )
    aid = agent["id"]
    await request("GET", "/agents", admin)
    draft = f"/agents/{aid}"
    config = (await request("GET", draft, admin))["config"]
    payload = dict(expected_revision=1, config=config)
    await request("PUT", draft, admin, json=payload)
    await request("PUT", draft, admin, 409, json=payload)
    assert not (await request("GET", "/marketplace/agents", staff))["items"]
    await request(
        "POST", f"/agents/{aid}/publish", admin, json={"expected_revision": 2}, key=str(uuid4())
    )
    assert (await request("GET", "/marketplace/agents", staff))["items"][0]["id"] == aid
    await request("GET", f"/marketplace/agents/{aid}", staff)
    chat = await request("POST", "/conversations", staff, json={"agent_id": aid})
    await request("GET", "/conversations", staff)
    await request("GET", f"/conversations/{chat['id']}", staff)
    path = f"/conversations/{chat['id']}/messages"
    await request("GET", path, admin, 404)
    question = {"content": "年终奖金系数是多少"}
    msg = await request("POST", path, staff, json=question, key=str(uuid4()))
    assert msg["outcome"] == "no_evidence"
    await request("PUT", route, admin, json={"role_ids": [ids["employee"], ids["hr_admin"]]})
    k = str(uuid4())
    turn = await request("POST", path, staff, json=question, key=k)
    mid = turn["assistant"]["id"]
    assert "ZEBRA" in turn["assistant"]["content"]
    repeat = await request("POST", path, staff, json=question, key=k)
    assert repeat["assistant"]["id"] == mid
    cite = f"/messages/{mid}/citations/1"
    assert (await request("GET", cite, staff))["document_id"] == private
    await request("PUT", route, admin, json={"role_ids": [ids["employee"]]})
    await request("GET", cite, staff, 404)
    await request("POST", path, staff, 404, json=question, key=k)
    history = await request("GET", path, staff)
    assert "ZEBRA" not in str(history) and history["items"][-1]["state"] == "redacted"
    reply = await request(
        "POST", path + "/stream", staff, json={"content": "年假如何申请"}, key=str(uuid4())
    )
    assert "event: done" in reply.text and "年假申请" in reply.text and "ZEBRA" not in reply.text
    await request("PATCH", f"/documents/{visible}", admin, json={"enabled": False})
    assert not (await request("POST", search, staff, json={"query": "年假"}))["hits"]
    await request("DELETE", f"/conversations/{chat['id']}", staff)
    await request("GET", path, staff, 404)
    await request("POST", draft + "/unpublish", admin)
    await request("GET", f"/marketplace/agents/{aid}", staff, 404)
    records = await verify_example_retrieval(
        request, upload, admin, staff, public, restricted, route, ids, vector_json
    )
    from test.evaluation_qa import exercise as evaluate_permissions

    await evaluate_permissions(request, upload, admin, staff, public, restricted, kid, visible)
    if v3_json:
        from test.v3_qa import compare

        await compare(request, upload, admin, public, restricted, v3_json)
    print("S01 · MySQL · 真实角色授权与撤权")
    report(records, backend="s01-mysql", output=baseline_json)
    check_regressions(records)
    await request("PATCH", f"/users/{uid}", admin, json={"is_active": False})
    await request("GET", "/users/me", staff, 401)
    assert not remaining, sorted(remaining)
    print("PASS", count, "个公开业务路由均有至少一次成功请求")
    print("PASS  A01 / A05 / A07 / C01 / C06 / C07 / C08 / C09 / 撤权后历史与引用隔离")


async def run(name, bucket, check=scenario):
    # 这些校验涉及临时数据库清理，即使 Python 禁用了 assert 也不能跳过。
    import re

    from alembic.config import Config

    from alembic import command
    from src.core.config import settings
    from src.infra.database import engine
    from src.infra.minin_client import get_minio_client
    from src.main import app
    from src.scripts import bootstrap

    if (
        not re.fullmatch(r"crygni_test_[0-9a-f]{16}", name)
        or bucket != name.replace("_", "-")
        or settings.MYSQL_DATABASE != name
        or settings.MINIO_BUCKET_NAME != bucket
        or not __debug__
    ):
        raise RuntimeError("请在隔离测试库和测试桶上运行，且不要使用 -O")
    assert settings.MYSQL_HOST in {"127.0.0.1", "localhost"}
    assert settings.REDIS_HOST in {"127.0.0.1", "localhost"}
    assert settings.MINIO_ENDPOINT.split(":")[0] in {"127.0.0.1", "localhost"}
    server = create_async_engine(engine.url.set(database="information_schema"))
    mc = get_minio_client()
    assert not mc.bucket_exists(bucket)
    async with server.begin() as conn:
        await conn.execute(text(f"CREATE DATABASE {name} CHARACTER SET utf8mb4"))
    try:
        await asyncio.to_thread(command.upgrade, Config("alembic.ini"), "head")
        with TemporaryDirectory() as tmp, patch.object(bootstrap, "BASE_DIR", Path(tmp)):
            await bootstrap.bootstrap()
            credentials = dict(
                line.split("=", 1)
                for line in (Path(tmp) / ".local/admin.txt").read_text().splitlines()
            )
            async with app.router.lifespan_context(app):
                async with httpx.AsyncClient(
                    transport=httpx.ASGITransport(app=app), base_url="http://test"
                ) as c:
                    await check(c, credentials)
    finally:
        await engine.dispose()
        async with server.begin() as conn:
            await conn.execute(text(f"DROP DATABASE {name}"))
        await server.dispose()
        if mc.bucket_exists(bucket):
            for item in mc.list_objects(bucket, recursive=True):
                mc.remove_object(bucket, item.object_name)
            mc.remove_bucket(bucket)


if __name__ == "__main__":
    import argparse
    from functools import partial

    from cryptography.fernet import Fernet

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline-json", type=Path, help="导出 S01 检索评测的汇总和逐题结果")
    parser.add_argument(
        "--vector-json", type=Path, help="使用本机 Embedding 和 Milvus 做对照与故障验证"
    )
    parser.add_argument("--v3-json", type=Path, help="运行本机七组检索对照实验")
    args = parser.parse_args()
    os.environ.update(
        MODEL_MASTER_KEY=Fernet.generate_key().decode(),
        LLM_ALLOWED_BASE_URLS="https://model.invalid/v1",
    )
    tag = uuid4().hex[:16]
    name = "crygni_test_" + tag
    bucket = "crygni-test-" + tag
    os.environ.update(
        MYSQL_DATABASE=name,
        MINIO_BUCKET_NAME=bucket,
        DB_ECHO="false",
        LOG_LEVEL="WARNING",
        LOG_TO_FILE="false",
        JWT_SECRET_KEY=uuid4().hex,
        REDIS_DB="15",
        LLM_API_KEY="",
        LLM_MODEL="",
        LLM_BASE_URL="",
    )
    asyncio.run(
        run(
            name,
            bucket,
            partial(
                scenario,
                baseline_json=args.baseline_json,
                vector_json=args.vector_json,
                v3_json=args.v3_json,
            ),
        )
    )
