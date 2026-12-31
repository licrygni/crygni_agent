from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

Name = Annotated[str, Field(min_length=1, max_length=100)]
Token = Annotated[SecretStr, Field(min_length=1, max_length=4096)]
Price = Annotated[str, Field(pattern=r"^\d{1,12}(\.\d{1,8})?$")]
Size = Annotated[int, Field(gt=0, le=2147483647)]


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ProviderWrite(Input):
    name: Name
    vendor: Literal["openai", "openai-compatible"]
    base_url: str = Field(max_length=500)
    api_key: Token


class ProviderPatch(Input):
    name: Name | None = None
    enabled: bool | None = None
    api_key: Token | None = None

    @model_validator(mode="after")
    def check_changes(self):
        if not self.model_fields_set or any(
            getattr(self, k) is None for k in self.model_fields_set
        ):
            raise ValueError("请至少提供一个非空字段")
        return self


class ProviderRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    vendor: str
    base_url: str
    enabled: bool
    configured: bool = True


class ModelWrite(Input):
    provider_id: Size
    name: Name
    remote_name: str = Field(min_length=1, max_length=200)
    kind: Literal["llm", "embedding", "rerank"]
    context_window: Size | None = None
    dimension: Size | None = None
    input_price: Price | None = None
    output_price: Price | None = None

    @model_validator(mode="after")
    def ensure_dimension(self):
        if self.kind == "embedding" and not 2 <= (self.dimension or 0) <= 32768:
            raise ValueError("向量维度应为 2 至 32768")
        return self


class ModelRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    kind: str
    provider_id: int
    remote_name: str
    enabled: bool = True
    is_default: bool = False
    context_window: int | None = None
    dimension: int | None = None
    input_price: str | None = None
    output_price: str | None = None
