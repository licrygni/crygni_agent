from typing import List

from pydantic import BaseModel, Field, model_validator

from src.modules.permission.schema import PermissionRead


class RoleCreate(BaseModel, extra="forbid", str_strip_whitespace=True):
    code: str = Field(min_length=1, max_length=100)  # 角色标识，如 "admin"
    name: str = Field(min_length=1, max_length=100)  # 角色名称，如 "管理员"
    description: str | None = Field(None, max_length=200)


class RoleUpdate(BaseModel, extra="forbid", str_strip_whitespace=True):
    name: str | None = Field(None, min_length=1, max_length=100)
    description: str | None = Field(None, max_length=200)

    @model_validator(mode="after")
    def check_update(self):
        if not self.model_fields_set or ("name" in self.model_fields_set and not self.name):
            raise ValueError("请提供有效的名称或描述")
        return self


class RoleRead(BaseModel):
    id: int
    code: str
    name: str
    description: str | None
    permissions: List[PermissionRead] = []  # 嵌套返回角色拥有的权限

    model_config = {"from_attributes": True}


class RoleAssignPermissions(BaseModel):
    permission_ids: List[int]  # 要分配给该角色的权限 ID 列表
