from typing import Literal

from fastapi import APIRouter, Depends
from sqlalchemy import select

from src.core.authorization import require_permissions
from src.core.base_schema import PageResult, ResponseSchema
from src.core.deps import PageParams
from src.core.exceptions import BizException
from src.core.idempotency import RequestKey
from src.core.paging import page_result
from src.infra.database import get_db
from src.modules.document.model import Chunk
from src.modules.evaluation.model import CaseResult, Dataset, EvalCase, Run
from src.modules.evaluation.schema import (
    CaseRead,
    CaseWrite,
    DatasetCreate,
    DatasetRead,
    Experiment,
    ResultRead,
    RunRead,
)
from src.modules.evaluation.service import (
    cases_for,
    dataset_for,
    describe,
    enqueue,
    run_for,
)
from src.modules.knowledge.service import KnowledgeService

router = APIRouter(tags=["检索评测"])


def evaluator(
    db=Depends(get_db),
    user=Depends(require_permissions("evaluation:manage", "kb:manage", "kb:read")),
):
    return KnowledgeService(db, user)


@router.post("/evaluation-datasets", response_model=ResponseSchema[DatasetRead])
async def create_dataset(payload: DatasetCreate, kb=Depends(evaluator)):
    base = await kb.get(payload.kb_id, manage=True)
    if not base.evaluation_only:
        raise BizException(409, "请先创建评测专用知识库")
    row = Dataset(owner_id=kb.user.id, **payload.model_dump())
    kb.db.add(row)
    await kb.db.flush()
    return ResponseSchema(data=DatasetRead.model_validate(row))


@router.get("/evaluation-datasets", response_model=ResponseSchema[PageResult[DatasetRead]])
async def list_datasets(params: PageParams = Depends(), kb=Depends(evaluator)):
    bases = [b.id for b in await kb.repo.list_bases() if b.evaluation_only and kb.can_read_base(b)]
    rows = await kb.db.scalars(
        select(Dataset)
        .where(Dataset.owner_id == kb.user.id, Dataset.kb_id.in_(bases))
        .order_by(Dataset.id.desc())
    )
    return ResponseSchema(
        data=page_result(
            [
                DatasetRead.model_validate(d)
                for d in rows
                if (params.keyword or "").casefold() in d.name.casefold()
            ],
            params,
        )
    )


@router.post("/evaluation-datasets/{dataset_id}/cases", response_model=ResponseSchema[CaseRead])
async def add_case(dataset_id: int, payload: CaseWrite, kb=Depends(evaluator)):
    data, base = await dataset_for(kb, dataset_id, lock=True)
    docs = {d.id for d in await kb.visible_docs([base.id])}
    if not set(payload.expected_document_ids + payload.forbidden_document_ids) <= docs:
        raise BizException(422, "请选择本库中可读且已就绪的文档")
    if payload.expected_excerpt:
        texts = await kb.db.scalars(
            select(Chunk.content).where(Chunk.document_id.in_(payload.expected_document_ids))
        )
        if not any(payload.expected_excerpt in t for t in texts):
            raise BizException(422, "预期原句必须来自指定文档")
    row = EvalCase(dataset_id=data.id, spec=payload.model_dump())
    kb.db.add(row)
    data.case_count += 1
    data.revision += 1
    await kb.db.flush()
    return ResponseSchema(data=CaseRead.model_validate(row))


@router.get(
    "/evaluation-datasets/{dataset_id}/cases", response_model=ResponseSchema[PageResult[CaseRead]]
)
async def list_cases(dataset_id: int, params: PageParams = Depends(), kb=Depends(evaluator)):
    _, base = await dataset_for(kb, dataset_id)
    rows = await cases_for(kb.db, dataset_id)
    visible = {d.id for d in await kb.visible_docs([base.id])}
    cases = []
    for row in rows:
        if (params.keyword or "").casefold() not in row.spec["query"].casefold():
            continue
        case = CaseRead.model_validate(row)
        # The quote may come from any one of the expected sources.
        if not set(case.spec.expected_document_ids) <= visible:
            case.spec.expected_excerpt = None
        cases.append(case)
    return ResponseSchema(data=page_result(cases, params))


@router.post("/evaluation-runs", response_model=ResponseSchema[RunRead])
async def start_run(payload: Experiment, key: RequestKey, kb=Depends(evaluator)):
    return ResponseSchema(data=describe(await enqueue(kb, payload, key)))


@router.get("/evaluation-runs/{run_id}", response_model=ResponseSchema[RunRead])
async def get_run(run_id: int, kb=Depends(evaluator)):
    return ResponseSchema(data=describe(await run_for(kb, run_id)))


@router.get(
    "/evaluation-runs/{run_id}/results", response_model=ResponseSchema[PageResult[ResultRead]]
)
async def results(
    run_id: int,
    state: Literal["passed", "failed", "error"] | None = None,
    params: PageParams = Depends(),
    kb=Depends(evaluator),
):
    await run_for(kb, run_id)
    stmt = select(CaseResult).filter_by(run_id=run_id).order_by(CaseResult.case_id)
    if state:
        stmt = stmt.filter_by(state=state)
    rows = await kb.db.scalars(stmt)
    return ResponseSchema(data=page_result([ResultRead.model_validate(r) for r in rows], params))


@router.get("/evaluation-runs", response_model=ResponseSchema[PageResult[RunRead]])
async def list_runs(
    dataset_id: int,
    group_key: str | None = None,
    params: PageParams = Depends(),
    kb=Depends(evaluator),
):
    await dataset_for(kb, dataset_id)
    stmt = select(Run).filter_by(dataset_id=dataset_id).order_by(Run.id.desc())
    if group_key:
        stmt = stmt.filter_by(group_key=group_key)
    return ResponseSchema(
        data=page_result([describe(r) for r in await kb.db.scalars(stmt)], params)
    )
