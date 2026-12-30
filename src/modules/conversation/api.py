from fastapi import APIRouter, Depends

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.exceptions import BizException
from src.core.paging import page_result
from src.modules.agent.api import viewer
from src.modules.conversation.schema import (
    Citation,
    ConversationRead,
    MessageRead,
    NewConversation,
)
from src.modules.conversation.service import ConversationService

router = APIRouter(tags=["我的会话"])


def service(agents=Depends(viewer)):
    return ConversationService(agents)


@router.post("/conversations", response_model=ResponseSchema[ConversationRead])
async def create(data: NewConversation, svc=Depends(service)):
    return ResponseSchema(data=ConversationRead.model_validate(await svc.create(data)))


@router.get("/conversations", response_model=ResponseSchema[PageResult[ConversationRead]])
async def conversations(
    agent_id: int | None = None, params: PageParams = Depends(), svc=Depends(service)
):
    return ResponseSchema(
        data=page_result(await svc.conversations(agent_id, params.keyword), params)
    )


@router.get("/conversations/{conversation_id}", response_model=ResponseSchema[ConversationRead])
async def detail(conversation_id: int, svc=Depends(service)):
    chat, _ = await svc.get(conversation_id)
    return ResponseSchema(data=ConversationRead.model_validate(chat))


@router.delete("/conversations/{conversation_id}", response_model=ResponseSchema[None])
async def remove(conversation_id: int, svc=Depends(service)):
    chat, _ = await svc.get(conversation_id, lock=True)
    if await svc.repo.running(conversation_id):
        raise BizException(409, "回答仍在生成中")
    chat.deleted = True
    return ResponseSchema()


@router.get(
    "/conversations/{conversation_id}/messages",
    response_model=ResponseSchema[PageResult[MessageRead]],
)
async def history(
    conversation_id: int,
    params: PageParams = Depends(),
    latest: bool = False,
    before_id: int | None = None,
    svc=Depends(service),
):
    items, total = await svc.messages(conversation_id, params, latest, before_id)
    return ResponseSchema(
        data=PageResult(items=items, total=total, page=params.page, page_size=params.page_size)
    )


@router.get(
    "/messages/{message_id}/citations/{index}",
    response_model=ResponseSchema[Citation],
    dependencies=[Depends(require_permissions("kb:read"))],
)
async def citation(message_id: int, index: int, svc=Depends(service)):
    return ResponseSchema(data=await svc.citation(message_id, index))
