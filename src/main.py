import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from loguru import logger

from src.core import models  # noqa: F401
from src.core.config import get_settings
from src.core.exceptions import register_exception_handlers
from src.core.logger import setup_logger
from src.infra.database import engine
from src.infra.minin_client import ensure_bucket_exists
from src.infra.redis_cache import redis_pool
from src.middlewares.logging import LoggingMiddleware
from src.modules.agent.api import router as agent_router
from src.modules.auth.api import router as auth_router
from src.modules.captcha.api import router as captcha_router
from src.modules.chat.api import router as chat_router
from src.modules.conversation.api import router as conversation_router
from src.modules.document.api import router as document_router
from src.modules.evaluation.api import router as evaluation_router
from src.modules.file.api import router as file_router
from src.modules.knowledge.api import router as knowledge_router
from src.modules.model_provider.api import router as model_provider_router
from src.modules.permission.api import legacy as old_permission_router
from src.modules.permission.api import router as permission_router
from src.modules.retrieval.api import router as retrieval_router
from src.modules.role.api import legacy as old_role_router
from src.modules.role.api import router as role_router
from src.modules.user.api import router as user_router
from src.workers.document_tasks import recover_tasks
from src.workers.evaluation_tasks import recover_evaluations
from src.workers.vector_tasks import recover_vectors

# ========================================
# 1. 应用生命周期管理
# ========================================


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    FastAPI 应用生命周期管理。

    yield 之前：应用启动时执行
    yield 之后：应用关闭时执行
    """

    # 初始化日志系统
    setup_logger()

    # 获取项目配置
    settings = get_settings()

    logger.info(f"{settings.APP_NAME} 启动... | 使用环境: {settings.APP_ENV}")

    workers = []
    try:
        # ================================
        # 应用启动阶段
        # ================================

        # 确保桶的存在
        try:
            await asyncio.to_thread(ensure_bucket_exists)
        except Exception as e:
            logger.error(f"minio 桶创建失败：{e}")

        workers = [
            asyncio.create_task(run())
            for run in (recover_tasks, recover_vectors, recover_evaluations)
        ]
        yield

    finally:
        # ================================
        # 应用关闭阶段
        # ================================

        logger.info("正在关闭数据库连接池...")

        for worker in workers:
            worker.cancel()
        for worker in workers:
            with suppress(asyncio.CancelledError):
                await worker
        await redis_pool.disconnect()
        # 释放异步数据库连接池
        await engine.dispose()

        logger.info(f"{settings.APP_NAME} 关闭...")


# ========================================
# 2. 创建 FastAPI 应用
# ========================================


def create_app() -> FastAPI:
    """
    创建并配置 FastAPI 应用实例。
    """

    settings = get_settings()

    # 创建应用
    app = FastAPI(
        title=settings.APP_NAME,
        version="3.0.0",
        debug=False,
        lifespan=lifespan,
    )

    # ================================
    # 注册中间件
    # ================================

    app.add_middleware(LoggingMiddleware)

    # ================================
    # 注册异常处理器
    # ================================

    register_exception_handlers(app)

    # ================================
    # 注册业务路由
    # ================================

    # 首版业务路由，每个模块只维护自己的资源路径。
    app.include_router(user_router, prefix="/api/v1")
    app.include_router(captcha_router, prefix="/api/v1")
    app.include_router(captcha_router, prefix="/api/v1/captcha", include_in_schema=False)
    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(auth_router, prefix="/api/v1/auth", include_in_schema=False)
    app.include_router(permission_router, prefix="/api/v1")
    app.include_router(old_permission_router, prefix="/api/v1")
    app.include_router(role_router, prefix="/api/v1")
    app.include_router(old_role_router, prefix="/api/v1")

    app.include_router(file_router, prefix="/api/v1")
    app.include_router(knowledge_router, prefix="/api/v1")
    app.include_router(document_router, prefix="/api/v1")
    app.include_router(evaluation_router, prefix="/api/v1")
    app.include_router(retrieval_router, prefix="/api/v1")
    app.include_router(model_provider_router, prefix="/api/v1")
    app.include_router(agent_router, prefix="/api/v1")
    app.include_router(conversation_router, prefix="/api/v1")
    app.include_router(chat_router, prefix="/api/v1")

    # ================================
    # 根路由
    # ================================

    @app.get("/")
    async def root():
        return {"message": "Hello World"}

    return app


# ========================================
# 3. 创建应用实例
# ========================================

app = create_app()
