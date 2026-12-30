from fastapi import APIRouter, Depends

from src.core.base_schema import ResponseSchema
from src.modules.knowledge.api import reader
from src.modules.retrieval.schema import Results, Search
from src.modules.retrieval.service import RetrievalService

router = APIRouter(tags=["知识检索"])


@router.post("/knowledge-bases/{kb_id}/search", response_model=ResponseSchema[Results])
async def search(kb_id: int, data: Search, kb=Depends(reader)):
    await kb.get(kb_id)
    return ResponseSchema(data=await RetrievalService(kb).search([kb_id], data.query, data))
