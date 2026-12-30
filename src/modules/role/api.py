from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.infra.database import get_db
from src.modules.permission.schema import PermissionRead
from src.modules.role.schema import (
    RoleAssignPermissions,
    RoleCreate,
    RoleRead,
    RoleUpdate,
)
from src.modules.role.service import RoleService
from src.modules.user.model import User

legacy = APIRouter(prefix="/role/roles", include_in_schema=False)
router = APIRouter(prefix="/roles", tags=["角色"])

# 核心就看
# 1.依赖注入：定义 RoleService 实例的创建，需要 AsyncSession 依赖
# 2.参数位置注入：使用 Depends 注入 Service依赖
# 3.api 调用 service 甩锅式敲代码；api接受请求，交给service处理返回业务数据，api把业务数据封装为前端要用的


def get_role_service(db: AsyncSession = Depends(get_db)) -> RoleService:
    return RoleService(db)


# POST  /roles 创建角色
@legacy.post(
    path="/roles",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:manage"))],
)
@router.post(
    path="",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:manage"))],
)
async def create_role(role: RoleCreate, service: RoleService = Depends(get_role_service)):
    data = await service.create_role(role)
    return ResponseSchema[RoleRead](data=RoleRead.model_validate(data))


# 分页查询角色
@legacy.get(
    "/search",
    response_model=ResponseSchema[PageResult[RoleRead]],
    summary="分页查询角色",
    dependencies=[Depends(require_permissions("role:list"))],
)
@router.get(
    "/search",
    response_model=ResponseSchema[PageResult[RoleRead]],
    summary="分页查询角色",
    dependencies=[Depends(require_permissions("role:list"))],
)
async def search_roles(
    svc: RoleService = Depends(get_role_service), params: PageParams = Depends()
):
    roles, total_count = await svc.search_page(params.offset, params.page_size, params.keyword)
    roles = [RoleRead.model_validate(r) for r in roles]

    return ResponseSchema(
        data=PageResult(
            items=roles,
            total=total_count,
            page=params.page,
            page_size=params.page_size,
        )
    )


# GET  /roles/{role_id} 角色详情(含权限列表)
@legacy.get(
    path="/roles/{role_id}",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:list"))],
)
@router.get(
    path="/{role_id}",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:list"))],
)
async def get_role(role_id: int, service: RoleService = Depends(get_role_service)):
    data = await service.get_role(role_id)
    permissions = [PermissionRead.model_validate(p) for p in data.permissions]
    rd = RoleRead.model_validate(data)
    rd.permissions = permissions
    return ResponseSchema[RoleRead](data=rd)


# GET  /roles 角色列表
@legacy.get(
    path="/roles",
    response_model=ResponseSchema[list[RoleRead]],
    dependencies=[Depends(require_permissions("role:list"))],
)
@router.get(
    path="",
    response_model=ResponseSchema[list[RoleRead]],
    dependencies=[Depends(require_permissions("role:list"))],
)
async def get_roles(service: RoleService = Depends(get_role_service)):
    data = await service.list_roles()
    return ResponseSchema[list[RoleRead]](data=[RoleRead.model_validate(r) for r in data])


# PUT  /roles/{role_id} 更新角色
@legacy.put(
    path="/roles/{role_id}",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:manage"))],
)
@router.put(
    path="/{role_id}",
    response_model=ResponseSchema[RoleRead],
    dependencies=[Depends(require_permissions("role:manage"))],
)
async def update_role(
    role_id: int, role: RoleUpdate, service: RoleService = Depends(get_role_service)
):
    data = await service.update_role(role_id, role)
    return ResponseSchema[RoleRead](data=RoleRead.model_validate(data))


# DELETE  /roles/{role_id} 删除角色
@legacy.delete(
    path="/roles/{role_id}",
    response_model=ResponseSchema[None],
    dependencies=[Depends(require_permissions("role:manage"))],
)
@router.delete(
    path="/{role_id}",
    response_model=ResponseSchema[None],
    dependencies=[Depends(require_permissions("role:manage"))],
)
async def delete_role(role_id: int, service: RoleService = Depends(get_role_service)):
    await service.delete_role(role_id)
    return ResponseSchema[None](data=None)


# PUT  /roles/{role_id}/permissions 给角色分配权限
@legacy.put(path="/{role_id}/permissions", response_model=ResponseSchema[RoleRead])
@router.put(path="/{role_id}/permissions", response_model=ResponseSchema[RoleRead])
async def update_role_permissions(
    role_id: int,
    role_permissions: RoleAssignPermissions,
    service: RoleService = Depends(get_role_service),
    operator: User = Depends(require_permissions("role:manage")),
):
    data = await service.assign_permissions(role_id, role_permissions.permission_ids, operator)
    return ResponseSchema[RoleRead](data=RoleRead.model_validate(data))
