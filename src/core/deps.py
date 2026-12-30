from fastapi import Depends
from fastapi.params import Query
from fastapi.security import HTTPAuthorizationCredentials
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.exceptions import BizException
from src.infra.database import get_db
from src.modules.user.model import User
from src.utils.jwt_utils import decode_jwt, oauth2_scheme

# oauth2_scheme 是 fastapi 自带的功能，从 Authorization 头中提取 bearer token 格式
# 每次请求到达后端时，从请求头中提取令牌，然后调用此函数验证令牌的有效性。
# 返回当时用户的信息（payload里面不要放敏感数据）


async def get_current_user(
    token: HTTPAuthorizationCredentials | None = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """从 JWT token 中解析当前登录用户，用于保护接口"""
    if token is None:
        raise BizException(401, "请先登录")
    try:
        payload = decode_jwt(token.credentials)
        user_id = int(payload.get("sub"))
    except (ValueError, TypeError, BizException):
        raise BizException(code=401, message="未登录或 token 已过期")

    if not 0 < user_id < 2**63:
        raise BizException(401, "无效账号")
    user: User | None = await db.get(User, user_id)
    if not user:
        raise BizException(code=401, message="用户不存在")
    if not user.is_active:
        raise BizException(code=401, message="账号已被禁用")

    return user


# /api/v1/users/search?page=1&page_size=10&keyword=张三
class PageParams:
    """通用分页参数，通过 Depends 注入到接口中"""

    def __init__(
        self,
        page: int = Query(1, ge=1, description="页码，从1开始"),
        page_size: int = Query(10, ge=1, le=100, description="每页条数"),
        keyword: str | None = Query(None, description="搜索关键词"),
    ):
        self.page = page
        self.page_size = page_size
        self.keyword = keyword

    @property
    def offset(self) -> int:
        """计算 SQL OFFSET"""
        return (self.page - 1) * self.page_size
