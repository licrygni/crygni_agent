from sqlalchemy import func, select

from src.core.base_repository import BaseRepository
from src.modules.document.model import Chunk, Document, DocumentTask
from src.modules.document.schema import DocumentRead
from src.modules.file.model import File


class DocumentRepository(BaseRepository[Document]):
    def __init__(self, db):
        super().__init__(Document, db)

    async def summaries(self, docs):
        if not docs:
            return []
        stmt = (
            select(File, DocumentTask.document_id, func.max(DocumentTask.id))
            .join(Document, Document.file_id == File.id)
            .join(DocumentTask, DocumentTask.document_id == Document.id)
            .where(Document.id.in_([d.id for d in docs]))
            .group_by(File.id, DocumentTask.document_id)
        )
        by_doc = {doc_id: (file, task_id) for file, doc_id, task_id in await self.db.execute(stmt)}
        result = []
        for doc in docs:
            file, task_id = by_doc[doc.id]
            result.append(
                DocumentRead(
                    id=doc.id,
                    kb_id=doc.kb_id,
                    title=doc.title,
                    file_id=doc.file_id,
                    status=doc.status,
                    enabled=doc.enabled,
                    chunk_count=doc.chunk_count,
                    vector_version=doc.vector_version,
                    updated_at=doc.updated_at,
                    size_bytes=file.size_bytes,
                    media_type=file.media_type,
                    task_id=task_id,
                )
            )
        return result

    async def chunks(self, doc_id, params):
        stmt = select(Chunk).where(Chunk.document_id == doc_id)
        if params.keyword:
            stmt = stmt.where(Chunk.content.contains(params.keyword, autoescape=True))
        total = await self.db.scalar(select(func.count()).select_from(stmt.subquery()))
        rows = await self.db.scalars(
            stmt.order_by(Chunk.position).offset(params.offset).limit(params.page_size)
        )
        return list(rows), total
