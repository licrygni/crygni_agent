from fastapi import APIRouter, Depends

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.idempotency import RequestKey
from src.core.paging import page_result
from src.infra.database import get_db
from src.modules.agent.schema import (
    AgentCard,
    AgentDraft,
    AgentWrite,
    Publish,
    SaveDraft,
    VersionRead,
)
from src.modules.agent.service import AgentService

router = APIRouter(tags=["助手编排与发布"])


def editor(db=Depends(get_db), user=Depends(require_permissions("agent:studio", "kb:read"))):
    return AgentService(db, user)


def publisher(
    db=Depends(get_db),
    user=Depends(require_permissions("agent:studio", "agent:publish", "kb:read")),
):
    return AgentService(db, user)


def viewer(db=Depends(get_db), user=Depends(require_permissions("agent:use"))):
    return AgentService(db, user)


@router.post("/agents", response_model=ResponseSchema[AgentDraft])
async def create_agent(data: AgentWrite, svc=Depends(editor)):
    return ResponseSchema(data=AgentDraft.model_validate(await svc.create(data)))


@router.get("/agents", response_model=ResponseSchema[PageResult[AgentDraft]])
async def drafts(
    published: bool | None = None, params: PageParams = Depends(), svc=Depends(editor)
):
    rows = await svc.repo.owned(svc.user.id)
    items = [
        AgentDraft.model_validate(a)
        for a in rows
        if (published is None or published == (a.published_version is not None))
        and (params.keyword or "").casefold() in a.config["name"].casefold()
    ]
    return ResponseSchema(data=page_result(items, params))


@router.get("/agents/{agent_id}", response_model=ResponseSchema[AgentDraft])
async def draft(agent_id: int, svc=Depends(editor)):
    return ResponseSchema(data=AgentDraft.model_validate(await svc.draft(agent_id)))


@router.put("/agents/{agent_id}", response_model=ResponseSchema[AgentDraft])
async def save_draft(agent_id: int, data: SaveDraft, svc=Depends(editor)):
    return ResponseSchema(data=AgentDraft.model_validate(await svc.save(agent_id, data)))


@router.post("/agents/{agent_id}/publish", response_model=ResponseSchema[VersionRead])
async def publish(agent_id: int, data: Publish, key: RequestKey, svc=Depends(publisher)):
    return ResponseSchema(data=VersionRead.model_validate(await svc.publish(agent_id, data, key)))


@router.post("/agents/{agent_id}/unpublish", response_model=ResponseSchema[None])
async def unpublish(agent_id: int, svc=Depends(publisher)):
    agent = await svc.draft(agent_id, lock=True)
    agent.published_version = None
    return ResponseSchema()


@router.get("/marketplace/agents", response_model=ResponseSchema[PageResult[AgentCard]])
async def marketplace(
    params: PageParams = Depends(), category: str | None = None, svc=Depends(viewer)
):
    from src.modules.model_provider.catalog import catalog

    available = {m.id for m in await catalog(svc.db) if m.enabled}
    cards = [
        svc.card(s)
        for s in await svc.repo.live()
        if s.config["model_id"] in available
        and svc.kb.allowed(s.config["access"])
        and (not category or s.config["category"] == category)
        and (params.keyword or "").casefold() in s.config["name"].casefold()
    ]
    return ResponseSchema(data=page_result(cards, params))


@router.get("/marketplace/agents/{agent_id}", response_model=ResponseSchema[AgentCard])
async def agent_card(agent_id: int, svc=Depends(viewer)):
    return ResponseSchema(data=svc.card(await svc.available(agent_id)))
