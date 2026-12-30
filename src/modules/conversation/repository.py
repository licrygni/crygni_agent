from sqlalchemy import func, select

from src.core.base_repository import BaseRepository
from src.modules.conversation.model import Conversation, Message


class ConversationRepository(BaseRepository[Conversation]):
    def __init__(self, db):
        super().__init__(Conversation, db)

    async def list_mine(self, user_id, agent_id, keyword):
        stmt = select(Conversation).filter_by(owner_id=user_id, deleted=False)
        if agent_id is not None:
            stmt = stmt.where(Conversation.agent_id == agent_id)
        if keyword:
            stmt = stmt.where(Conversation.title.contains(keyword, autoescape=True))
        return await self.db.scalars(
            stmt.order_by(Conversation.updated_at.desc(), Conversation.id.desc())
        )

    async def history(self, conversation_id, limit=None):
        stmt = select(Message).filter_by(conversation_id=conversation_id)
        if limit is not None:
            rows = await self.db.scalars(stmt.order_by(Message.id.desc()).limit(limit))
            return list(reversed(rows.all()))
        return list(await self.db.scalars(stmt.order_by(Message.id)))

    async def history_page(self, conversation_id, params, latest=False, before_id=None):
        filters = [Message.conversation_id == conversation_id]
        if before_id is not None:
            filters.append(Message.id < before_id)
        count = await self.db.scalar(select(func.count(Message.id)).where(*filters))
        stmt = select(Message).where(*filters).order_by(Message.id.desc() if latest else Message.id)
        rows = list(await self.db.scalars(stmt.limit(params.page_size).offset(params.offset)))
        return (list(reversed(rows)) if latest else rows), count

    async def running(self, conversation_id):
        # 调用方已经锁定会话。用当前读看到其他事务刚提交的生成记录。
        return await self.db.scalar(
            select(Message)
            .filter_by(conversation_id=conversation_id, state="generating")
            .with_for_update()
        )
