from fastapi import APIRouter, Depends

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.paging import page_result
from src.infra.database import get_db
from src.modules.model_provider.catalog import ProviderService, catalog
from src.modules.model_provider.schema import (
    ModelRead,
    ModelWrite,
    ProviderPatch,
    ProviderRead,
    ProviderWrite,
)
from src.modules.model_provider.service import ping

router = APIRouter(tags=["回答方式与模型"])
manage = Depends(require_permissions("model:manage"))


def service(db=Depends(get_db)):
    return ProviderService(db)


@router.post("/model-providers", response_model=ResponseSchema[ProviderRead], dependencies=[manage])
async def create_provider(data: ProviderWrite, svc=Depends(service)):
    return ResponseSchema(data=await svc.create(data))


@router.get(
    "/model-providers",
    response_model=ResponseSchema[PageResult[ProviderRead]],
    dependencies=[manage],
)
async def providers(params: PageParams = Depends(), svc=Depends(service)):
    return ResponseSchema(data=page_result(await svc.list_providers(params), params))


@router.patch(
    "/model-providers/{provider_id}",
    response_model=ResponseSchema[ProviderRead],
    dependencies=[manage],
)
async def update_provider(provider_id: int, data: ProviderPatch, svc=Depends(service)):
    return ResponseSchema(data=await svc.patch(provider_id, data))


@router.post("/models", response_model=ResponseSchema[ModelRead], dependencies=[manage])
async def create_model(data: ModelWrite, svc=Depends(service)):
    return ResponseSchema(data=await svc.add_model(data))


@router.get(
    "/models",
    response_model=ResponseSchema[PageResult[ModelRead]],
    dependencies=[Depends(require_permissions("model:read"))],
)
async def list_models(
    params: PageParams = Depends(),
    kind: str | None = None,
    enabled: bool | None = None,
    db=Depends(get_db),
):
    rows = [
        m
        for m in await catalog(db)
        if (not kind or kind == m.kind)
        and (enabled is None or enabled == m.enabled)
        and (params.keyword or "").casefold() in m.name.casefold()
    ]
    return ResponseSchema(data=page_result(rows, params))


@router.post("/models/{model_id}/test", dependencies=[manage])
async def test_model(model_id: int):
    return ResponseSchema(data=await ping(model_id))
