"""内置回答方式与平台登记的模型共享一个只读目录。"""

import hashlib
import json

import httpx
from cryptography.fernet import Fernet, InvalidToken
from pydantic import SecretStr
from sqlalchemy import select

from src.core.config import settings
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.modules.model_provider.model import AIModel, Credential, Provider
from src.modules.model_provider.repository import ProviderRepository
from src.modules.model_provider.schema import ModelRead, ProviderRead


ENV_EMBEDDING_ID = 2147483647
LOCAL_RERANK_ID = 2147483646


def endpoint(url: str, managed=True) -> str:
    try:
        parsed = httpx.URL(url)
    except httpx.InvalidURL:
        raise BizException(422, "无效的模型地址")
    if (
        not parsed.host
        or parsed.userinfo
        or parsed.query
        or parsed.fragment
        or "?" in url
        or "#" in url
    ):
        raise BizException(422, "模型地址应只包含协议、主机、端口和路径")
    if parsed.scheme != "https" and not (
        parsed.scheme == "http" and parsed.host in {"localhost", "127.0.0.1", "::1"}
    ):
        raise BizException(409, "远程模型地址必须使用 HTTPS")
    normalized = str(parsed).rstrip("/")
    allowed = {s.strip().rstrip("/") for s in settings.LLM_ALLOWED_BASE_URLS.split(",")}
    if managed and normalized not in allowed:
        raise BizException(409, "请先在服务端 LLM_ALLOWED_BASE_URLS 批准此地址")
    return normalized


def cipher():
    try:
        return Fernet(settings.MODEL_MASTER_KEY.get_secret_value().encode("ascii"))
    except (ValueError, UnicodeError):
        raise BizException(409, "登记供应商前，请配置有效的 MODEL_MASTER_KEY")


def encrypt(secret: SecretStr):
    value = secret.get_secret_value()
    if not value.isascii() or not value.isprintable() or any(c.isspace() for c in value):
        raise BizException(422, "凭证格式错误")
    return cipher().encrypt(value.encode())


class ProviderService:
    def __init__(self, db):
        self.repo = ProviderRepository(db)
        self.db = db

    async def create(self, data):
        base = endpoint(data.base_url)
        ciphertext = encrypt(data.api_key)
        row = await self.repo.create(Provider(name=data.name, base_url=base, vendor=data.vendor))
        self.db.add(Credential(provider_id=row.id, ciphertext=ciphertext))
        await self.db.flush()
        return ProviderRead.model_validate(row)

    async def list_providers(self, params):
        stmt = select(Provider).order_by(Provider.id)
        return [
            ProviderRead.model_validate(p)
            for p in await self.db.scalars(stmt)
            if (params.keyword or "").casefold() in p.name.casefold()
        ]

    async def patch(self, provider_id, data):
        row = await self.db.get(Provider, provider_id, with_for_update=True)
        if not row:
            raise BizException(404, "供应商不存在")
        if data.enabled is not None:
            if data.enabled:
                endpoint(row.base_url)
            row.enabled = data.enabled
        if data.name:
            row.name = data.name
        if data.api_key:
            record = await self.repo.credential(row.id)
            record.ciphertext = encrypt(data.api_key)
        await self.db.flush()
        return ProviderRead.model_validate(row)

    async def add_model(self, data):
        provider = await self.repo.get_by_id(data.provider_id)
        if not provider or not provider.enabled:
            raise BizException(409, "请先登记并启用供应商")
        endpoint(provider.base_url)
        row = AIModel(**data.model_dump())
        self.db.add(row)
        await self.db.flush()
        return ModelRead.model_validate(row)


async def catalog(db):
    result = [
        ModelRead(
            id=1,
            name="原文检索",
            kind="extractive",
            provider_id=1,
            remote_name="extractive",
            is_default=True,
        )
    ]
    if settings.LLM_BASE_URL and settings.LLM_MODEL:
        try:
            base = endpoint(settings.LLM_BASE_URL, managed=False)
            enabled = (
                bool(settings.LLM_API_KEY.get_secret_value())
                or httpx.URL(base).host != "api.deepseek.com"
            )
        except BizException:
            enabled = False
        result.append(
            ModelRead(
                id=2,
                enabled=enabled,
                name=settings.LLM_MODEL,
                kind="llm",
                provider_id=2,
                remote_name=settings.LLM_MODEL,
            )
        )
    if settings.EMBEDDING_BASE_URL and settings.EMBEDDING_MODEL:
        try:
            url = endpoint(settings.EMBEDDING_BASE_URL, managed=False)
            enabled = bool(settings.EMBEDDING_API_KEY.get_secret_value()) or httpx.URL(
                url
            ).host in {"localhost", "127.0.0.1", "::1"}
        except BizException:
            enabled = False
        result.append(
            ModelRead(
                id=ENV_EMBEDDING_ID,
                provider_id=ENV_EMBEDDING_ID,
                name=settings.EMBEDDING_MODEL,
                remote_name=settings.EMBEDDING_MODEL,
                dimension=settings.EMBEDDING_DIMENSION,
                kind="embedding",
                enabled=enabled,
            )
        )
    if settings.LOCAL_RERANK:
        result.append(
            ModelRead(
                id=LOCAL_RERANK_ID,
                provider_id=LOCAL_RERANK_ID,
                name="BGE 重排 · 本机",
                remote_name="bge-reranker-base",
                kind="rerank",
            )
        )
    for row, provider in await ProviderRepository(db).models():
        model = ModelRead.model_validate(row)
        model.enabled = provider.enabled
        try:
            endpoint(provider.base_url)
            cipher()
        except BizException:
            model.enabled = False
        result.append(model)
    return result


def context_id(model):
    """切换供应商、模型或环境变量地址时，隔离历史。凭证轮换不会改变接收方。"""
    # 数据库供应商地址不可更改。内置环境变量模型则需要区分具体地址。
    url = settings.LLM_BASE_URL.rstrip("/") if model.id == 2 else ""
    fields = [model.provider_id, model.id, model.remote_name, url]
    return hashlib.sha256(json.dumps(fields).encode()).hexdigest()


async def get_model(db, model_id, *, kinds=("llm", "extractive")):
    for model in await catalog(db):
        if model.id == model_id and model.enabled and model.kind in kinds:
            return model
    raise BizException(409, "模型类型不符、尚未配置或当前不可用")


async def connection(model_id, *, embedding=False, rerank=False):
    if rerank:
        if model_id == LOCAL_RERANK_ID and settings.LOCAL_RERANK:
            return "http://127.0.0.1:18766/v1", "bge-reranker-base", SecretStr("")
        if model_id <= 2 or embedding:
            raise BizException(409, "需要重排模型")
    if embedding and model_id == ENV_EMBEDDING_ID:
        return (
            endpoint(settings.EMBEDDING_BASE_URL, managed=False),
            settings.EMBEDDING_MODEL,
            settings.EMBEDDING_API_KEY,
        )
    if embedding and model_id <= 2:
        raise BizException(409, "需要向量模型")
    if model_id == 2 and settings.LLM_MODEL:
        return (
            endpoint(settings.LLM_BASE_URL, managed=False),
            settings.LLM_MODEL,
            settings.LLM_API_KEY,
        )
    async with SessionLocal() as db:
        model = await get_model(
            db, model_id, kinds=("embedding",) if embedding else ("rerank",) if rerank else ("llm",)
        )
        provider = await db.get(Provider, model.provider_id)
        record = await ProviderRepository(db).credential(model.provider_id)
        if not provider or not record:
            raise BizException(409, "请检查模型配置")
        try:
            token = SecretStr(cipher().decrypt(record.ciphertext).decode())
        except InvalidToken:
            raise BizException(409, "无法读取模型凭证，请检查主密钥")
        return endpoint(provider.base_url), model.remote_name, token
