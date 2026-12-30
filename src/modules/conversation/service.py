from src.core.authorization import permission_codes
from src.core.exceptions import BizException
from src.modules.conversation.model import Conversation, Message
from src.modules.conversation.repository import ConversationRepository
from src.modules.conversation.schema import ConversationRead, MessageRead


class ConversationService:
    def __init__(self, agents):
        self.agents = agents
        self.db = agents.db
        self.user = agents.user
        self.repo = ConversationRepository(self.db)

    async def create(self, data):
        version = await self.agents.available(data.agent_id)
        return await self.repo.create(
            Conversation(
                owner_id=self.user.id,
                agent_id=data.agent_id,
                title=data.title or version.config["name"],
            )
        )

    async def conversations(self, agent_id, keyword):
        visible = {
            v.agent_id
            for v in await self.agents.repo.live()
            if self.agents.kb.allowed(v.config["access"])
        }
        return [
            ConversationRead.model_validate(c)
            for c in await self.repo.list_mine(self.user.id, agent_id, keyword)
            if c.agent_id in visible
        ]

    async def get(self, conversation_id, lock=False):
        chat = await self.db.get(Conversation, conversation_id, with_for_update=lock)
        if not chat or chat.deleted or chat.owner_id != self.user.id:
            raise BizException(404, "会话不存在")
        return chat, await self.agents.published(chat.agent_id)

    async def readable_ids(self, version):
        if "kb:read" not in permission_codes(self.user):
            return set()
        return {d.id for d in await self.agents.kb.visible_docs(version.config["kb_ids"])}

    @staticmethod
    def readable_message(msg, allowed):
        result = MessageRead.model_validate(msg)
        if msg.state != "completed":
            result.citations = []
        if not allowed.issuperset(msg.source_ids):
            result.state = "redacted"
            result.content = ""
            result.citations = []
        return result

    async def messages(self, conversation_id, params, latest=False, before_id=None):
        chat, version = await self.get(conversation_id)
        allowed = await self.readable_ids(version)
        rows, total = await self.repo.history_page(chat.id, params, latest, before_id)
        return [self.readable_message(msg, allowed) for msg in rows], total

    async def citation(self, message_id, index):
        msg = await self.db.get(Message, message_id)
        if msg and index >= 1:
            _, version = await self.get(msg.conversation_id)
            item = self.readable_message(msg, await self.readable_ids(version))
            if index <= len(item.citations):
                return item.citations[index - 1]
        raise BizException(404, "引用不可访问")
