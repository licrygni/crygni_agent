from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from src.core.authorization import check_grant, permission_codes
from src.core.exceptions import BizException
from src.modules.role.repository import RoleRepository
from src.modules.user.model import User
from src.modules.user.repository import UserRepository
from src.modules.user.schema import UserCreate, UserUpdate
from src.utils.password_utils import hash_password


class UserService:
    def __init__(self, db: AsyncSession):
        self.repo = UserRepository(db)
        self.role_repo = RoleRepository(db)

    async def create_user(self, data: UserCreate) -> User:
        if len(data.password.encode()) > 72 or not data.username.strip():
            raise BizException(422, "用户名不能为空，密码最多 72 字节")
        if await self.repo.get_by_username(data.username):
            raise BizException(code=409, message="用户名已存在")
        if await self.repo.get_by_email(data.email):
            raise BizException(code=409, message="邮箱已存在")

        user = User(
            username=data.username,
            email=data.email,
            hashed_password=await run_in_threadpool(
                hash_password, data.password
            ),  # 项目开发时用 bcrypt 等加密
        )
        return await self.repo.create(user)

    async def get_user(self, user_id: int) -> User:
        user = await self.repo.get_by_id(user_id)
        if not user:
            raise BizException(code=404, message="用户不存在")
        return user

    async def list_users(self, offset: int = 0, limit: int = 100):
        return await self.repo.get_all(offset=offset, limit=limit)

    async def _managed_user(self, user_id: int, operator: User) -> User:
        user = await self.get_user(user_id)
        if user.id == operator.id:
            raise BizException(403, "请由其他管理员修改自己的账号")
        if user.is_superuser:
            raise BizException(409, "不能通过管理接口修改受保护账号")
        check_grant(operator, permission_codes(user))
        return user

    async def update_user(self, user_id: int, data: UserUpdate, operator: User) -> User:
        user = await self._managed_user(user_id, operator)
        for key, value in data.model_dump(exclude_unset=True).items():
            setattr(user, key, value)
        return await self.repo.update(user)

    async def delete_user(self, user_id: int, operator: User) -> None:
        await self.repo.delete(await self._managed_user(user_id, operator))

    async def assign_roles(self, user_id: int, role_ids: list[int], operator: User) -> User:
        user = await self._managed_user(user_id, operator)
        roles = await self.role_repo.get_by_ids(role_ids)
        if len(roles) != len(role_ids):
            raise BizException(422, "存在重复或无效的角色 ID")
        check_grant(operator, {p.code for role in roles for p in role.permissions})
        user.roles = list(roles)
        return await self.repo.update(user)

    async def get_user_with_roles(self, user_id: int) -> User:
        # 和get_user一样，但返回的User对象会自动带上roles
        user = await self.get_user(user_id)
        # 因为User.roles 设置了lazy="selectin"，所以不需要额外操作
        # user.roles# 如果懒加载模式，。一下，触发数据库查询即可
        # 直接复用get_user即可
        return user

    async def search_page(
        self, offset: int, limit: int, keyword: str | None
    ) -> tuple[list[User], int]:
        return await self.repo.search_page(offset, limit, keyword)
