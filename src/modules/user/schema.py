from pydantic import BaseModel, EmailStr, Field, model_validator

from src.modules.role.schema import RoleRead


class UserCreate(BaseModel, extra="forbid"):
    username: str = Field(min_length=1, max_length=50)
    email: EmailStr = Field(max_length=100)
    password: str = Field(min_length=1, max_length=72)


class UserUpdate(BaseModel, extra="forbid"):
    email: EmailStr | None = Field(None, max_length=100)
    is_active: bool | None = None

    @model_validator(mode="after")
    def check_fields(self):
        if not self.model_fields_set or any(
            getattr(self, k) is None for k in self.model_fields_set
        ):
            raise ValueError("请提供邮箱或启用状态")
        return self


class UserRead(BaseModel, from_attributes=True):
    id: int
    username: str
    email: str
    is_active: bool


class CurrentUserRead(UserRead):
    role_codes: list[str]
    permission_codes: list[str]


class UserWithRolesRead(UserRead):
    roles: list[RoleRead]


class UserAssignRoles(BaseModel, extra="forbid"):
    role_ids: list[int]
