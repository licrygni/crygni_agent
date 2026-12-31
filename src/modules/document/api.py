from fastapi import APIRouter, BackgroundTasks, Depends

from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.exceptions import BizException
from src.core.idempotency import RequestKey
from src.core.paging import page_result
from src.modules.document.schema import (
    ChunkRead,
    DocumentCreate,
    DocumentRead,
    DocumentUpdate,
    TaskRead,
)
from src.modules.document.service import DocumentService
from src.modules.file.model import File
from src.modules.file.service import download
from src.modules.knowledge.api import manager, reader
from src.modules.knowledge.schema import AccessPolicy

router = APIRouter(tags=["文档"])


def read_docs(kb=Depends(reader)):
    return DocumentService(kb)


def manage_docs(kb=Depends(manager)):
    return DocumentService(kb)


@router.post("/knowledge-bases/{kb_id}/documents", response_model=ResponseSchema[DocumentRead])
async def register_document(
    kb_id: int,
    data: DocumentCreate,
    key: RequestKey,
    tasks: BackgroundTasks,
    svc=Depends(manage_docs),
):
    return ResponseSchema(data=await svc.register(kb_id, data, key, tasks))


@router.get(
    "/knowledge-bases/{kb_id}/documents", response_model=ResponseSchema[PageResult[DocumentRead]]
)
async def list_documents(
    kb_id: int,
    status: str | None = None,
    enabled: bool | None = None,
    params: PageParams = Depends(),
    svc=Depends(read_docs),
):
    await svc.kb.get(kb_id)
    rows = await svc.kb.visible_docs([kb_id], include_pending=True)
    selected = page_result(
        [
            d
            for d in rows
            if (not status or d.status == status)
            and (enabled is None or enabled == d.enabled)
            and (params.keyword or "").casefold() in d.title.casefold()
        ],
        params,
    )
    selected.items = await svc.repo.summaries(selected.items)
    return ResponseSchema(data=selected)


@router.get("/documents/{document_id}", response_model=ResponseSchema[DocumentRead])
async def document_info(document_id: int, svc=Depends(read_docs)):
    return ResponseSchema(data=await svc.info(await svc.get(document_id)))


@router.get("/documents/{document_id}/content")
async def original(document_id: int, svc=Depends(read_docs)):
    doc = await svc.get(document_id, content=True)
    return await download(await svc.db.get(File, doc.file_id))


@router.get("/documents/{document_id}/chunks", response_model=ResponseSchema[PageResult[ChunkRead]])
async def chunks(document_id: int, params: PageParams = Depends(), svc=Depends(read_docs)):
    await svc.get(document_id, content=True)
    rows, total = await svc.repo.chunks(document_id, params)
    return ResponseSchema(
        data=PageResult(
            items=[ChunkRead.model_validate(c) for c in rows],
            total=total,
            page=params.page,
            page_size=params.page_size,
        )
    )


@router.get("/document-tasks/{task_id}", response_model=ResponseSchema[TaskRead])
async def progress(task_id: int, svc=Depends(manage_docs)):
    return ResponseSchema(data=await svc.progress(await svc.task(task_id)))


@router.post("/documents/{document_id}/retry", response_model=ResponseSchema[TaskRead])
async def retry(
    document_id: int, key: RequestKey, tasks: BackgroundTasks, svc=Depends(manage_docs)
):
    return ResponseSchema(data=await svc.progress(await svc.retry(document_id, key, tasks)))


@router.patch("/documents/{document_id}", response_model=ResponseSchema[DocumentRead])
async def update_document(document_id: int, data: DocumentUpdate, svc=Depends(manage_docs)):
    doc = await svc.get(document_id, manage=True, lock=True)
    changes = data.model_dump(exclude_none=True)
    if not changes:
        raise BizException(422, "请提供标题或启用状态")
    if "enabled" in changes and changes["enabled"] != doc.enabled and doc.status == "ready":
        from src.workers.vector_tasks import document_change

        await document_change(svc.db, doc, removed=not changes["enabled"])
    for field, value in changes.items():
        setattr(doc, field, value)
    await svc.repo.update(doc)
    return ResponseSchema(data=await svc.info(doc))


@router.delete("/documents/{document_id}", response_model=ResponseSchema[None])
async def remove_document(document_id: int, svc=Depends(manage_docs)):
    await svc.remove(document_id)
    return ResponseSchema()


@router.get("/documents/{document_id}/access", response_model=ResponseSchema[AccessPolicy])
async def get_policy(document_id: int, svc=Depends(manage_docs)):
    return ResponseSchema(data=(await svc.get(document_id, manage=True)).access)


@router.put("/documents/{document_id}/access", response_model=ResponseSchema[AccessPolicy])
async def set_policy(document_id: int, data: AccessPolicy, svc=Depends(manage_docs)):
    doc = await svc.get(document_id, manage=True, lock=True)
    await svc.kb.validate_policy(data)
    doc.access = data.model_dump()
    await svc.repo.update(doc)
    return ResponseSchema(data=data)
