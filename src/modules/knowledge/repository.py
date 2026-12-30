from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from src.core.base_repository import BaseRepository
from src.modules.document.model import Document
from src.modules.knowledge.model import KnowledgeBase


class KnowledgeRepository(BaseRepository[KnowledgeBase]):
    def __init__(self, db: AsyncSession):
        super().__init__(KnowledgeBase, db)

    async def list_bases(self, ids=None):
        stmt = select(KnowledgeBase).order_by(KnowledgeBase.id.desc())
        if ids is not None:
            stmt = stmt.where(KnowledgeBase.id.in_(ids))
        return (await self.db.scalars(stmt)).all()

    async def documents(self, kb_ids):
        stmt = select(Document).where(Document.kb_id.in_(kb_ids)).order_by(Document.id.desc())
        return (await self.db.scalars(stmt)).all()
