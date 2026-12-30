from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse

from src.core.authorization import require_permissions
from src.core.base_schema import ResponseSchema
from src.core.idempotency import RequestKey
from src.modules.chat.service import answer, events, prepare
from src.modules.conversation.api import service
from src.modules.conversation.schema import Ask, Turn

router = APIRouter(
    prefix="/conversations", tags=["问答"], dependencies=[Depends(require_permissions("kb:read"))]
)


@router.post("/{conversation_id}/messages", response_model=ResponseSchema[Turn])
async def send_message(conversation_id: int, data: Ask, key: RequestKey, svc=Depends(service)):
    turn = await prepare(svc, conversation_id, data, key)
    return ResponseSchema(data=await answer(turn))


@router.post(
    "/{conversation_id}/messages/stream",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {"schema": {"type": "string"}}}}},
)
async def send_stream(conversation_id: int, data: Ask, key: RequestKey, svc=Depends(service)):
    turn = await prepare(svc, conversation_id, data, key)
    return StreamingResponse(
        events(turn),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
    )
