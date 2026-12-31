"""本地首次启动 python -m src.scripts.bootstrap。重复运行不会接管同名账号。"""

import asyncio
import secrets

from sqlalchemy import select

from src.core.config import BASE_DIR
from src.infra.database import SessionLocal, engine
from src.modules.permission.model import Permission
from src.modules.role.model import Role
from src.modules.user.model import User
from src.utils.password_utils import hash_password

PERMISSIONS = {
    "user:list": "查看用户",
    "user:create": "创建账号",
    "user:delete": "删除账号",
    "user:update": "修改账号",
    "user:assign_role": "分配角色",
    "role:list": "查看角色",
    "role:manage": "管理角色",
    "permission:manage": "管理权限",
    "kb:read": "读取知识库",
    "evaluation:manage": "管理检索评测",
    "kb:manage": "管理知识库",
    "agent:studio": "编排助手",
    "agent:publish": "发布助手",
    "agent:use": "使用助手",
    "model:read": "选择模型",
    "model:manage": "管理与测试模型",
}


async def bootstrap():
    path = BASE_DIR / ".local" / "admin.txt"
    async with SessionLocal() as db, db.begin():
        existing = await db.scalar(select(User).filter_by(username="crygni_admin"))
        if existing:
            if not existing.is_superuser:
                raise RuntimeError("同名账号已存在，未更改其权限")
            print("本机管理员已存在，未修改密码和角色。")
            return
        if path.exists() or await db.scalar(
            select(Role.id).where(Role.code.in_(["super_admin", "employee", "hr_admin"]))
        ):
            raise RuntimeError("检测到已有初始角色或凭证文件，请先核对当前库。")
        perms = {p.code: p for p in await db.scalars(select(Permission))}
        for code, name in PERMISSIONS.items():
            if code not in perms:
                perms[code] = Permission(code=code, name=name)
        admin = Role(
            code="super_admin", name="平台管理员", permissions=[perms[c] for c in PERMISSIONS]
        )
        for code, name in [("employee", "普通员工"), ("hr_admin", "人事人员")]:
            db.add(Role(code=code, name=name, permissions=[perms["kb:read"], perms["agent:use"]]))
        password = secrets.token_urlsafe(20)
        db.add(
            User(
                username="crygni_admin",
                email="crygni_admin@example.org",
                hashed_password=hash_password(password),
                is_superuser=True,
                roles=[admin],
            )
        )
        await db.flush()
        path.parent.mkdir(exist_ok=True)
        with path.open("x", encoding="utf-8") as f:
            f.write(f"username=crygni_admin\npassword={password}\n")
    print("本机管理员已创建，凭证见 .local/admin.txt")


async def main():
    try:
        await bootstrap()
    finally:
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
