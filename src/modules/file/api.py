from fastapi import APIRouter, Depends, UploadFile

from src.core.authorization import require_permissions
from src.core.base_schema import ResponseSchema
from src.core.idempotency import RequestKey
from src.infra.database import get_db
from src.modules.file.schema import FileRead
from src.modules.file.service import FileService, cleanup_file, download

router = APIRouter(prefix="/files", tags=["文件"])


def get_service(db=Depends(get_db), user=Depends(require_permissions("kb:manage"))):
    return FileService(db, user)


@router.post("", response_model=ResponseSchema[FileRead])
async def upload_file(file: UploadFile, key: RequestKey, svc=Depends(get_service)):
    return ResponseSchema(data=FileRead.model_validate(await svc.upload(file, key)))


@router.get("/{file_id}", response_model=ResponseSchema[FileRead])
async def get_file(file_id: int, svc=Depends(get_service)):
    return ResponseSchema(data=FileRead.model_validate(await svc.staged(file_id)))


@router.get("/{file_id}/content")
async def download_file(file_id: int, svc=Depends(get_service)):
    return await download(await svc.staged(file_id))


@router.delete("/{file_id}", response_model=ResponseSchema[None])
async def delete_file(file_id: int, svc=Depends(get_service)):
    file = await svc.staged(file_id, lock=True)
    file.state = "deleting"
    await svc.db.commit()
    await cleanup_file(file_id)
    return ResponseSchema()
