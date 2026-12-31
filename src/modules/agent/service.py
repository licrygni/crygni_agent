from src.core.exceptions import BizException
from src.core.idempotency import begin_operation
from src.modules.agent.model import Agent, AgentVersion
from src.modules.agent.repository import AgentRepository
from src.modules.agent.schema import AgentCard, AgentWrite
from src.modules.knowledge.service import KnowledgeService
from src.modules.model_provider.catalog import get_model


class AgentService:
    def __init__(self, db, user):
        self.repo = AgentRepository(db)
        self.kb = KnowledgeService(db, user)
        self.user = user
        self.db = db

    async def draft(self, agent_id, lock=False):
        agent = await self.db.get(Agent, agent_id, with_for_update=lock)
        if not agent or agent.owner_id != self.user.id:
            raise BizException(404, "助手不存在或无权维护")
        return agent

    async def validate(self, config):
        await get_model(self.db, config.model_id)
        if config.rerank_model_id is not None:
            await get_model(self.db, config.rerank_model_id, kinds=("rerank",))
        await self.kb.validate_policy(config.access)
        if len(set(config.kb_ids)) != len(config.kb_ids):
            raise BizException(422, "不能重复绑定知识库")
        for kb_id in config.kb_ids:
            if (await self.kb.get(kb_id)).evaluation_only:
                raise BizException(409, "评测专用库不能绑定正式助手")
        if config.mode in ("vector", "hybrid"):
            from src.modules.retrieval.semantic import check_space

            bases = await self.kb.repo.list_bases(config.kb_ids)
            return await check_space(self.db, bases)

    async def create(self, config):
        await self.validate(config)
        return await self.repo.create(Agent(owner_id=self.user.id, config=config.model_dump()))

    async def save(self, agent_id, data):
        agent = await self.draft(agent_id, lock=True)
        if agent.draft_revision != data.expected_revision:
            raise BizException(409, "草稿已被修改，请刷新后再保存")
        await self.validate(data.config)
        agent.config = data.config.model_dump()
        agent.draft_revision += 1
        return await self.repo.update(agent)

    async def publish(self, agent_id, data, key):
        agent = await self.draft(agent_id, lock=True)
        op = await begin_operation(
            self.db, self.user.id, f"publish:{agent_id}", key, data.model_dump_json().encode()
        )
        if op.result_id:
            return await self.db.get(AgentVersion, op.result_id)
        if agent.draft_revision != data.expected_revision:
            raise BizException(409, "草稿已更新，请刷新")
        config = AgentWrite.model_validate(agent.config)
        space = await self.validate(config)
        if not await self.kb.visible_docs(config.kb_ids):
            raise BizException(409, "请先在知识库中加入可用文档")
        version = await self.repo.next_version(agent_id)
        snap = AgentVersion(
            agent_id=agent_id,
            version=version,
            revision=agent.draft_revision,
            config=agent.config,
            note=data.note,
            embedding_space=space,
        )
        self.db.add(snap)
        agent.published_version = version
        await self.db.flush()
        op.result_id = snap.id
        await self.db.refresh(snap)
        return snap

    async def published(self, agent_id):
        snap = (await self.repo.live(agent_id)).first()
        if not snap or not self.kb.allowed(snap.config["access"]):
            raise BizException(404, "该助手未发布或不可访问")
        return snap

    async def available(self, agent_id):
        snap = await self.published(agent_id)
        await get_model(self.db, snap.config["model_id"])
        return snap

    @staticmethod
    def card(snap):
        return AgentCard(id=snap.agent_id, version=snap.version, **snap.config)
