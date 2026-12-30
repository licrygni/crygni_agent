from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.authorization import permission_codes, require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams, get_current_user
from src.infra.database import get_db
from src.modules.role.schema import RoleRead
from src.modules.user.model import User
from src.modules.user.schema import (
    CurrentUserRead,
    UserAssignRoles,
    UserCreate,
    UserRead,
    UserUpdate,
    UserWithRolesRead,
)
from src.modules.user.service import UserService

router = APIRouter(prefix="/users", tags=["User"])


# 依赖注入 UserService
def get_user_service(db: AsyncSession = Depends(get_db)) -> UserService:
    return UserService(db)


# POST /users
@router.post(
    "",
    response_model=ResponseSchema[UserRead],
    summary="创建用户",
    dependencies=[Depends(require_permissions("user:create"))],
)
async def create_user(
    data: UserCreate,
    svc: UserService = Depends(get_user_service),
):
    user = await svc.create_user(data)
    return ResponseSchema[UserRead](data=UserRead.model_validate(user))


# 分页查询用户
@router.get(
    "/search",
    response_model=ResponseSchema[PageResult[UserRead]],
    summary="分页查询用户",
    dependencies=[Depends(require_permissions("user:list"))],
)
async def search_users(
    svc: UserService = Depends(get_user_service), params: PageParams = Depends()
):
    users, total_count = await svc.search_page(params.offset, params.page_size, params.keyword)
    users = [UserRead.model_validate(u) for u in users]

    return ResponseSchema(
        data=PageResult(
            items=users,
            total=total_count,
            page=params.page,
            page_size=params.page_size,
        )
    )


@router.get("/me", response_model=ResponseSchema[CurrentUserRead], summary="获取当前用户信息")
async def get_user_me(
    user_current: User = Depends(get_current_user),
):
    return ResponseSchema(
        data=CurrentUserRead(
            **UserRead.model_validate(user_current).model_dump(),
            role_codes=sorted(r.code for r in user_current.roles),
            permission_codes=sorted(permission_codes(user_current)),
        )
    )


@router.patch("/{user_id}", response_model=ResponseSchema[UserRead])
async def update_user(
    user_id: int,
    data: UserUpdate,
    operator: User = Depends(require_permissions("user:update")),
    svc: UserService = Depends(get_user_service),
):
    user = await svc.update_user(user_id, data, operator)
    return ResponseSchema(data=UserRead.model_validate(user))


@router.get(
    "/{user_id}",
    response_model=ResponseSchema[UserWithRolesRead],
    dependencies=[Depends(require_permissions("user:list"))],
)
async def get_user(
    user_id: int,
    svc: UserService = Depends(get_user_service),
):
    user = await svc.get_user(user_id)
    return ResponseSchema[UserWithRolesRead](data=UserWithRolesRead.model_validate(user))


@router.get(
    "",
    response_model=ResponseSchema[list[UserRead]],
    dependencies=[Depends(require_permissions("user:list"))],
)
async def list_users(
    offset: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
    svc: UserService = Depends(get_user_service),
):
    users = await svc.list_users(offset, limit)
    return ResponseSchema[list[UserRead]](data=[UserRead.model_validate(u) for u in users])


@router.delete("/{user_id}", response_model=ResponseSchema[None], summary="删除用户")
async def delete_user(
    user_id: int,
    svc: UserService = Depends(get_user_service),
    operator: User = Depends(require_permissions("user:delete")),
):
    await svc.delete_user(user_id, operator)
    return ResponseSchema[None](data=None)


@router.put(
    "/{user_id}/roles", response_model=ResponseSchema[UserWithRolesRead], summary="给用户分配角色"
)
async def user_assign_roles(
    user_id: int,
    roles: UserAssignRoles,
    svc: UserService = Depends(get_user_service),
    operator: User = Depends(require_permissions("user:assign_role")),
):
    user = await svc.assign_roles(user_id, roles.role_ids, operator)
    return ResponseSchema[UserWithRolesRead](data=UserWithRolesRead.model_validate(user))


@router.get(
    "/{user_id}/roles",
    response_model=ResponseSchema[list[RoleRead]],
    summary="获取用户角色",
    dependencies=[Depends(require_permissions("user:list"))],
)
async def get_roles_for_user(user_id: int, svc: UserService = Depends(get_user_service)):
    user = await svc.get_user_with_roles(user_id)
    if user:
        return ResponseSchema[list[RoleRead]](data=[RoleRead.model_validate(r) for r in user.roles])

    return ResponseSchema(data=[])
