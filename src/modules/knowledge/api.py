from fastapi import APIRouter, Depends

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.exceptions import BizException
from src.core.paging import page_result
from src.infra.database import get_db
from src.modules.knowledge.schema import AccessPolicy, KbCreate, KbPatch, KbRead
from src.modules.knowledge.service import KnowledgeService

router = APIRouter(prefix="/knowledge-bases", tags=["知识库"])


def reader(db=Depends(get_db), user=Depends(require_permissions("kb:read"))):
    return KnowledgeService(db, user)


def manager(db=Depends(get_db), user=Depends(require_permissions("kb:manage", "kb:read"))):
    return KnowledgeService(db, user)


@router.post("", response_model=ResponseSchema[KbRead])
async def create_kb(data: KbCreate, svc=Depends(manager)):
    return ResponseSchema(data=await svc.create(data))


@router.get("", response_model=ResponseSchema[PageResult[KbRead]])
async def list_kbs(params: PageParams = Depends(), svc=Depends(reader)):
    keyword = (params.keyword or "").casefold()
    bases = [
        b
        for b in await svc.repo.list_bases()
        if svc.can_read_base(b) and keyword in b.name.casefold()
    ]
    return ResponseSchema(data=page_result(await svc.summaries(bases), params))


@router.get("/{kb_id}", response_model=ResponseSchema[KbRead])
async def get_kb(kb_id: int, svc=Depends(reader)):
    return ResponseSchema(data=(await svc.summaries([await svc.get(kb_id)]))[0])


@router.patch("/{kb_id}", response_model=ResponseSchema[KbRead])
async def update_kb(kb_id: int, data: KbPatch, svc=Depends(manager)):
    return ResponseSchema(data=await svc.update(kb_id, data))


@router.delete("/{kb_id}", response_model=ResponseSchema[None])
async def delete_kb(kb_id: int, svc=Depends(manager)):
    await svc.delete(kb_id)
    return ResponseSchema()


@router.get("/{kb_id}/access", response_model=ResponseSchema[AccessPolicy])
async def get_kb_access(kb_id: int, svc=Depends(manager)):
    return ResponseSchema(data=(await svc.get(kb_id, manage=True)).access)


@router.put("/{kb_id}/access", response_model=ResponseSchema[AccessPolicy])
async def set_kb_access(kb_id: int, data: AccessPolicy, svc=Depends(manager)):
    kb = await svc.get(kb_id, manage=True)
    if kb.evaluation_only:
        raise BizException(409, "评测专用库不支持对外共享")
    await svc.validate_policy(data)
    kb.access = data.model_dump()
    await svc.repo.update(kb)
    return ResponseSchema(data=data)
