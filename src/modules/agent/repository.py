from sqlalchemy import func, select

from src.core.base_repository import BaseRepository
from src.modules.agent.model import Agent, AgentVersion


class AgentRepository(BaseRepository[Agent]):
    def __init__(self, db):
        super().__init__(Agent, db)

    async def owned(self, owner_id):
        return await self.db.scalars(
            select(Agent).filter_by(owner_id=owner_id).order_by(Agent.id.desc())
        )

    async def live(self, agent_id=None):
        stmt = (
            select(AgentVersion).join(Agent).where(Agent.published_version == AgentVersion.version)
        )
        if agent_id is not None:
            stmt = stmt.where(Agent.id == agent_id)
        return await self.db.scalars(stmt.order_by(Agent.id.desc()))

    async def next_version(self, agent_id):
        current = await self.db.scalar(
            select(func.max(AgentVersion.version)).filter_by(agent_id=agent_id)
        )
        return (current or 0) + 1
