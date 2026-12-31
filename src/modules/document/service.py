from sqlalchemy import func, select

from src.core.exceptions import BizException
from src.core.idempotency import begin_operation
from src.modules.document.model import Document, DocumentTask
from src.modules.document.repository import DocumentRepository
from src.modules.file.model import File
from src.modules.file.service import FileService, cleanup_file


class DocumentService:
    def __init__(self, kb):
        self.kb = kb
        self.db = kb.db
        self.repo = DocumentRepository(self.db)

    async def get(self, doc_id, manage=False, content=False, lock=False):
        doc = await self.db.get(Document, doc_id, with_for_update=lock)
        if not doc or not self.kb.allowed(doc.access):
            raise BizException(404, "无法访问该文档")
        base = await self.kb.get(doc.kb_id, manage)
        if (content or not self.kb.owns(base)) and (not doc.enabled or doc.status != "ready"):
            raise BizException(404, "无法访问该文档")
        return doc

    async def task(self, task_id):
        task = await self.db.get(DocumentTask, task_id)
        if not task:
            raise BizException(404, "任务不存在")
        await self.get(task.document_id, manage=True)
        return task

    async def progress(self, task):
        from src.modules.document.schema import TaskRead

        doc = await self.get(task.document_id, manage=True)
        base = await self.kb.get(doc.kb_id, manage=True)
        result = TaskRead.model_validate(task)
        result.vector_status = base.vector_status
        result.vector_step = {
            "queued": "waiting",
            "processing": "embedding_and_upsert",
            "ready": "complete",
            "failed": "failed",
        }.get(base.vector_status)
        result.vector_done, result.vector_total = base.vector_done, base.vector_total
        result.vector_error = base.vector_error
        return result

    async def info(self, doc):
        return (await self.repo.summaries([doc]))[0]

    async def register(self, kb_id, data, key, tasks):
        from src.workers.document_tasks import process_task

        await self.kb.get(kb_id, manage=True)
        await self.kb.validate_policy(data.access)
        op = await begin_operation(
            self.db, self.kb.user.id, f"register:{kb_id}", key, data.model_dump_json().encode()
        )
        if op.result_id:
            return await self.info(await self.get(op.result_id, manage=True))
        file = await FileService(self.db, self.kb.user).staged(data.file_id, lock=True)
        file.state = "bound"
        doc = await self.repo.create(Document(kb_id=kb_id, **data.model_dump()))
        task = DocumentTask(document_id=doc.id)
        self.db.add(task)
        op.result_id = doc.id
        await self.db.flush()
        result = await self.info(doc)
        await self.db.commit()
        tasks.add_task(process_task, task.id)
        return result

    async def retry(self, doc_id, key, tasks):
        from src.workers.document_tasks import process_task

        doc = await self.get(doc_id, manage=True, lock=True)
        op = await begin_operation(self.db, self.kb.user.id, f"retry:{doc_id}", key, b"")
        if op.result_id:
            return await self.task(op.result_id)
        if doc.status == "ready" and doc.enabled:
            from src.modules.knowledge.model import KnowledgeBase
            from src.workers.vector_tasks import queue_build

            kb = await self.db.get(
                KnowledgeBase, doc.kb_id, with_for_update=True, populate_existing=True
            )
            if kb.vector_status == "failed" and kb.embedding_model_id:
                queue_build(self.db, kb)
                op.result_id = await self.db.scalar(
                    select(func.max(DocumentTask.id)).where(DocumentTask.document_id == doc_id)
                )
                await self.db.commit()
                return await self.task(op.result_id)
        if doc.status != "failed":
            raise BizException(409, "只有失败的任务可以重新提交")
        last = await self.db.scalar(
            select(func.max(DocumentTask.attempt)).where(DocumentTask.document_id == doc_id)
        )
        task = DocumentTask(document_id=doc_id, attempt=last + 1)
        self.db.add(task)
        doc.status = "queued"
        await self.db.flush()
        op.result_id = task.id
        await self.db.commit()
        tasks.add_task(process_task, task.id)
        return task

    async def remove(self, doc_id):
        doc = await self.get(doc_id, manage=True, lock=True)
        file = await self.db.get(File, doc.file_id)
        from src.workers.vector_tasks import document_change

        await document_change(self.db, doc, removed=True)
        file.state = "deleting"
        await self.repo.delete(doc)
        await self.db.commit()
        await cleanup_file(file.id)
