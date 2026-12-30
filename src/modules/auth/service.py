from datetime import datetime

from redis.asyncio.client import Redis
from sqlalchemy.ext.asyncio import AsyncSession
from starlette.concurrency import run_in_threadpool

from src.core.config import settings
from src.core.exceptions import BizException
from src.modules.auth.schema import LoginRequest, TokenResponse
from src.modules.captcha.schema import CaptchaVerifyRequest
from src.modules.captcha.service import CaptchaService
from src.modules.user.repository import UserRepository
from src.utils.jwt_utils import encode_jwt
from src.utils.password_utils import verify_password


class AuthService:
    def __init__(self, db: AsyncSession, redis: Redis):
        self.redis = redis
        self.captcha_svc = CaptchaService(redis)
        self.user_repo = UserRepository(db)

    async def login(self, data: LoginRequest) -> TokenResponse:
        await self.captcha_svc.verify_captcha(
            CaptchaVerifyRequest(key=data.captcha_key, code=data.captcha_code)
        )
        user = await self.user_repo.get_by_username(data.username)
        if not user or not user.is_active:
            raise BizException(400, "用户名或密码错误，或账号已停用")

        # 同一账号连续失败时限速，正确登录后清空计数。
        key = f"login:attempts:{settings.MYSQL_DATABASE}:{user.id}"
        async with self.redis.pipeline() as pipe:
            attempts, _ = await pipe.incr(key).expire(key, 300, nx=True).execute()
        if attempts > 10:
            raise BizException(429, "登录尝试过多，请稍后再试")
        if len(data.password.encode()) > 72 or not await run_in_threadpool(
            verify_password, data.password, user.hashed_password
        ):
            raise BizException(400, "用户名或密码错误，或账号已停用")
        await self.redis.delete(key)
        user.last_login = datetime.now()
        await self.user_repo.update(user)
        return TokenResponse(access_token=encode_jwt({"sub": str(user.id)}))
