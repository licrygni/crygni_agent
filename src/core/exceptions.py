from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger
from redis.exceptions import RedisError
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException


class BizException(Exception):
    def __init__(self, code: int = 400, message: str = "业务处理失败"):
        super().__init__(message)
        self.code = code
        self.message = message


def error_response(code: int, message: str):
    headers = {"WWW-Authenticate": "Bearer"} if code == 401 else {}
    return JSONResponse(
        status_code=code, headers=headers, content={"code": code, "message": message, "data": None}
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(BizException)
    async def biz_exception_handler(request: Request, exc: BizException):
        return error_response(exc.code, exc.message)

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, exc: HTTPException):
        return error_response(
            exc.status_code, "请先登录" if exc.status_code == 401 else str(exc.detail)
        )

    @app.exception_handler(RequestValidationError)
    async def invalid_input(request: Request, exc: RequestValidationError):
        # 不回显密码、令牌和请求正文
        field = ".".join(map(str, exc.errors()[0]["loc"]))
        return error_response(422, f"请检查请求参数 {field}")

    @app.exception_handler(IntegrityError)
    async def conflict(request: Request, exc: IntegrityError):
        return error_response(409, "数据重复或仍被其他资源引用")

    @app.exception_handler(RedisError)
    async def redis_unavailable(request: Request, exc: RedisError):
        return error_response(503, "验证码服务暂时不可用")

    @app.exception_handler(Exception)
    async def global_exception_handler(request: Request, exc: Exception):
        logger.error("请求失败 {} {}", request.url.path, type(exc).__name__)
        return error_response(500, "服务器内部错误")
