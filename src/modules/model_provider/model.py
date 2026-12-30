from sqlalchemy import Boolean, ForeignKey, LargeBinary, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from src.core.base_model import BaseModel


# 1、2 预留给内置原文检索和部署方通过环境变量配置的服务。
class Provider(BaseModel):
    __tablename__ = "model_providers"
    __table_args__ = {"mysql_auto_increment": "3"}
    name: Mapped[str] = mapped_column(String(100), unique=True)
    base_url: Mapped[str] = mapped_column(String(500), unique=True)
    vendor: Mapped[str] = mapped_column(String(50))
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)


class Credential(BaseModel):
    __tablename__ = "model_credentials"
    provider_id: Mapped[int] = mapped_column(ForeignKey("model_providers.id"), unique=True)
    ciphertext: Mapped[bytes] = mapped_column(LargeBinary)


class AIModel(BaseModel):
    __tablename__ = "ai_models"
    __table_args__ = (UniqueConstraint("provider_id", "remote_name"), {"mysql_auto_increment": "3"})
    provider_id: Mapped[int] = mapped_column(ForeignKey("model_providers.id"))
    name: Mapped[str] = mapped_column(String(100))
    remote_name: Mapped[str] = mapped_column(String(200))
    kind: Mapped[str] = mapped_column(String(20))
    context_window: Mapped[int | None]
    dimension: Mapped[int | None]
    input_price: Mapped[str | None] = mapped_column(String(32))
    output_price: Mapped[str | None] = mapped_column(String(32))
