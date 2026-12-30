from pydantic import BaseModel, Field, model_validator


# 创建权限 请求模型
class PermissionCreate(BaseModel, extra="forbid", str_strip_whitespace=True):
    code: str = Field(min_length=1, max_length=100)  # 权限标识，如 "user:list"
    name: str = Field(min_length=1, max_length=100)  # 权限名称，如 "用户列表"
    description: str | None = Field(None, max_length=200)


# 更新权限 请求模型，code不允许修改
class PermissionUpdate(BaseModel, extra="forbid", str_strip_whitespace=True):
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=200)

    @model_validator(mode="after")
    def check_update(self):
        if not self.model_fields_set or ("name" in self.model_fields_set and not self.name):
            raise ValueError("请提供有效的名称或描述")
        return self


# 查询返回 响应模型
class PermissionRead(BaseModel):
    id: int
    code: str
    name: str
    description: str | None

    model_config = {"from_attributes": True}
