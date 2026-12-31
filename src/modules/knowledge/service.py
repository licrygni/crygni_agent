from collections import defaultdict

from sqlalchemy import select

from src.core.authorization import permission_codes
from src.core.exceptions import BizException
from src.modules.knowledge.access import can_read_policy
from src.modules.knowledge.model import KnowledgeBase
from src.modules.knowledge.repository import KnowledgeRepository
from src.modules.knowledge.schema import AccessPolicy, KbRead
from src.modules.model_provider.embedding import model_space
from src.modules.role.model import Role
from src.modules.user.model import User


class KnowledgeService:
    def __init__(self, db, user: User, *, persona_role=None):
        self.persona_role = persona_role
        self.db = db
        self.user = user
        self.roles = {r.id for r in user.roles}
        self.can_manage = "kb:manage" in permission_codes(user)
        self.repo = KnowledgeRepository(db)

    def allowed(self, policy: dict):
        return can_read_policy(self.roles, policy)

    def can_read_base(self, base):
        if getattr(base, "evaluation_only", False):
            return (
                self.owns(base)
                and "evaluation:manage" in permission_codes(self.user)
                and self.allowed(base.access)
            )
        return self.persona_role is None and self.allowed(base.access)

    async def fresh(self, db):
        user = await db.get(User, self.user.id)
        if not user or not user.is_active or "kb:read" not in permission_codes(user):
            raise BizException(403, "当前账号已无知识库访问权")
        if self.persona_role is not None:
            role = await db.get(Role, self.persona_role)
            if not role or "kb:read" not in {p.code for p in role.permissions}:
                raise BizException(409, "评测身份已变化")
        return KnowledgeService(db, user, persona_role=self.persona_role)

    async def validate_policy(self, policy: AccessPolicy):
        ids = policy.role_ids
        if ids:
            found = await self.db.scalars(select(Role.id).where(Role.id.in_(ids)))
            if set(found) != set(ids):
                raise BizException(422, "角色不存在")
        if not self.allowed(policy.model_dump()):
            raise BizException(409, "请保留自己的访问权，或先给负责人分配所需角色")

    async def get(self, kb_id: int, manage=False):
        kb = await self.repo.get_by_id(kb_id)
        if not kb or not self.can_read_base(kb) or (manage and not self.owns(kb)):
            raise BizException(404, "知识库不存在或无权访问")
        return kb

    def owns(self, kb):
        return self.can_manage and kb.owner_id == self.user.id

    async def visible_docs(self, kb_ids, include_pending=False):
        # 两层都要满足，先选出准入的库，再检查每个文档。
        readable = {k.id: k for k in await self.repo.list_bases(kb_ids) if self.can_read_base(k)}
        docs = await self.repo.documents(list(readable))
        return [
            d
            for d in docs
            if self.allowed(d.access)
            and (self.persona_role is None or can_read_policy({self.persona_role}, d.access))
            and (
                (d.enabled and d.status == "ready")
                or (include_pending and self.owns(readable[d.kb_id]))
            )
        ]

    async def summaries(self, bases):
        by_kb = defaultdict(list)
        for doc in await self.visible_docs([k.id for k in bases], include_pending=True):
            by_kb[doc.kb_id].append(doc)
        result = []
        for kb in bases:
            item = KbRead.model_validate(kb)
            item.can_manage = self.owns(kb)
            if not item.can_manage:
                item.vector_error = None
                item.vector_done = item.vector_total = 0
            item.document_count = len(by_kb[kb.id])
            item.chunk_count = sum(d.chunk_count for d in by_kb[kb.id])
            result.append(item)
        return result

    async def create(self, data):
        await self.validate_policy(data.access)
        kb = KnowledgeBase(owner_id=self.user.id, **data.model_dump())
        if data.evaluation_only:
            managers = [
                r.id
                for r in self.user.roles
                if "evaluation:manage" in {p.code for p in r.permissions}
            ]
            if not managers:
                raise BizException(403, "需要评测管理权限")
            # 旧版后端只认识角色策略，避免它将专用库视为公开库。
            kb.access = {"visibility": "restricted", "role_ids": managers}
        if kb.embedding_model_id:
            _, kb.embedding_space = await model_space(self.db, kb.embedding_model_id)
            kb.vector_status = "idle"
        kb = await self.repo.create(kb)
        return (await self.summaries([kb]))[0]

    async def update(self, kb_id, data):
        kb = await self.get(kb_id, manage=True)
        from src.workers.vector_tasks import authorized, queue_build

        fields = data.model_dump(exclude_none=True, exclude={"rebuild", "embedding_model_id"})
        binding = "embedding_model_id" in data.model_fields_set
        if binding or data.rebuild:
            kb = await self.db.get(
                KnowledgeBase, kb_id, with_for_update=True, populate_existing=True
            )
            target = data.embedding_model_id if binding else kb.embedding_model_id
            if not target and data.rebuild:
                raise BizException(409, "请先选择向量模型")
            space = None
            if target:
                _, space = await model_space(self.db, target)
                if kb.embedding_space and space != kb.embedding_space and not data.rebuild:
                    raise BizException(409, "更换向量模型需要确认重建")
                await authorized(self.db, kb)
            if data.rebuild or kb.embedding_model_id != target:
                kb.embedding_model_id, kb.embedding_space = target, space
                queue_build(self.db, kb)
        elif not fields:
            raise BizException(422, "没有可更新字段")
        for key, val in fields.items():
            setattr(kb, key, val)
        await self.repo.update(kb)
        return (await self.summaries([kb]))[0]

    async def delete(self, kb_id):
        from src.modules.agent.model import Agent, AgentVersion

        kb = await self.get(kb_id, manage=True)
        if await self.repo.documents([kb.id]):
            raise BizException(409, "请先移除文档")
        configs = list(await self.db.scalars(select(Agent.config)))
        configs.extend(
            await self.db.scalars(
                select(AgentVersion.config)
                .join(Agent)
                .where(Agent.published_version == AgentVersion.version)
            )
        )
        if any(kb.id in c["kb_ids"] for c in configs):
            raise BizException(409, "请先解除 Agent 绑定")
        from src.workers.vector_tasks import retire

        kb = await self.db.get(KnowledgeBase, kb_id, with_for_update=True, populate_existing=True)
        retire(self.db, kb.active_index)
        retire(self.db, kb.build_id)
        await self.repo.delete(kb)
