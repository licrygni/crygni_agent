from sqlalchemy import select

from src.core.base_repository import BaseRepository
from src.modules.model_provider.model import AIModel, Credential, Provider


class ProviderRepository(BaseRepository[Provider]):
    def __init__(self, db):
        super().__init__(Provider, db)

    async def credential(self, provider_id):
        return await self.db.scalar(select(Credential).filter_by(provider_id=provider_id))

    async def models(self):
        return await self.db.execute(select(AIModel, Provider).join(Provider).order_by(AIModel.id))
