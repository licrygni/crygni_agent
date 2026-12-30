"""接口权限来自当前请求查到的角色，不从前端或 JWT 缓存权限。"""

from fastapi import Depends

from src.core.deps import get_current_user
from src.core.exceptions import BizException
from src.modules.user.model import User


def permission_codes(user: User) -> set[str]:
    return {p.code for role in user.roles for p in role.permissions}


def require_permissions(*codes: str):
    """例如 Depends(require_permissions("user:list"))。多个权限需要同时满足。"""

    async def check(user: User = Depends(get_current_user)) -> User:
        if not set(codes).issubset(permission_codes(user)):
            raise BizException(403, "当前账号缺少操作权限")
        return user

    return check


def check_grant(operator: User, codes: set[str]):
    """不能通过调整别人的权限间接取得高于自己的访问范围。"""
    if not codes.issubset(permission_codes(operator)):
        raise BizException(403, "不能管理超出本人授权范围的权限")
