from sqlalchemy import Sequence, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.authorization import check_grant
from src.core.exceptions import BizException
from src.modules.permission.repository import PermissionRepository
from src.modules.role.model import Role, user_roles
from src.modules.role.repository import RoleRepository
from src.modules.role.schema import RoleCreate, RoleUpdate
from src.modules.user.model import User


class RoleService:
    def __init__(self, db: AsyncSession):
        self.repo = RoleRepository(db)
        self.permission_repo = PermissionRepository(db)

    async def create_role(self, data: RoleCreate) -> Role:
        # 检查 code 是否已存在
        exist_role = await self.repo.get_by_code(data.code)
        if exist_role:
            raise BizException(409, message=f"角色标识[{data.code}]已存在")
        role = Role(**data.model_dump())
        return await self.repo.create(role)

    async def get_role(self, role_id: int) -> Role:
        # 查不到抛异常
        role = await self.repo.get_by_id(role_id)
        if not role:
            raise BizException(404, "角色不存在")
        return role

    async def list_roles(self) -> Sequence[Role]:
        # 查询所有角色
        return await self.repo.get_all()

    async def _protect_admin(self, role_id: int):
        stmt = (
            select(User.id)
            .join(user_roles, User.id == user_roles.c.user_id)
            .where(user_roles.c.role_id == role_id, User.is_superuser.is_(True))
            .limit(1)
        )
        if await self.repo.db.scalar(stmt):
            raise BizException(409, "不能修改受保护账号所用的角色")

    async def update_role(self, role_id: int, data: RoleUpdate) -> Role:
        role = await self.get_role(role_id)
        await self._protect_admin(role_id)
        update_dict = data.model_dump(exclude_unset=True)
        for k, v in update_dict.items():
            setattr(role, k, v)
        return await self.repo.update(role)

    async def delete_role(self, role_id: int) -> None:
        await self.get_role(role_id)
        in_use = await self.repo.db.scalar(
            select(user_roles.c.user_id).where(user_roles.c.role_id == role_id).limit(1)
        )
        if in_use:
            raise BizException(409, "请先解除用户与角色的绑定")
        from src.modules.agent.model import Agent, AgentVersion
        from src.modules.document.model import Document
        from src.modules.knowledge.model import KnowledgeBase

        # 策略是 JSON 字段，数据库外键无法阻止删除仍被引用的角色。
        for policy in (
            KnowledgeBase.access,
            Document.access,
            Agent.config["access"],
            AgentVersion.config["access"],
        ):
            from sqlalchemy import func

            if await self.repo.db.scalar(
                select(func.count()).where(
                    func.json_contains(policy, str(role_id), "$.role_ids") == 1
                )
            ):
                raise BizException(409, "知识库、文档或助手仍在使用该角色")
        await self.repo.delete_by_id(role_id)
        return None

    async def assign_permissions(
        self, role_id: int, permission_ids: list[int], operator: User
    ) -> Role:
        # 1.查找角色，不存在抛异常
        role = await self.get_role(role_id)
        if any(r.id == role_id for r in operator.roles):
            raise BizException(403, "不能修改自己所属角色的权限")
        await self._protect_admin(role_id)
        check_grant(operator, {p.code for p in role.permissions})
        # 2.批量查询权限，校验id全部真实存在
        real_permissions = await self.permission_repo.get_by_ids(permission_ids)
        if len(real_permissions) != len(permission_ids):
            raise BizException(422, "存在重复或无效的权限 ID")
        # 3.给角色的relationship赋值，多对多中间表自动维护
        check_grant(operator, {p.code for p in real_permissions})
        role.permissions = list(real_permissions)
        await self.repo.update(role)
        return role

    async def search_page(
        self, offset: int, limit: int, keyword: str | None
    ) -> tuple[list[Role], int]:
        return await self.repo.search_page(offset, limit, keyword)
