"""Executable experiments use only the owner's authorised, isolated test library."""

import asyncio
from datetime import timedelta
from time import perf_counter

from loguru import logger
from sqlalchemy import func, select, update

from src.core.authorization import permission_codes
from src.core.exceptions import BizException
from src.infra.database import SessionLocal
from src.modules.evaluation.model import CaseResult, Dataset, Run
from src.modules.evaluation.schema import CaseWrite
from src.modules.evaluation.service import (
    cases_for,
    dataset_for,
    judge,
    snapshot,
    summarize,
)
from src.modules.knowledge.service import KnowledgeService
from src.modules.retrieval.schema import SearchOptions
from src.modules.retrieval.service import RetrievalService
from src.modules.user.model import User


async def validate(db, run):
    data = await db.get(Dataset, run.dataset_id)
    owner = await db.get(User, data.owner_id)
    if (
        not owner
        or not owner.is_active
        or not {"kb:manage", "kb:read", "evaluation:manage"} <= permission_codes(owner)
    ):
        raise BizException(403, "实验权限已变化")
    kb = KnowledgeService(db, owner)
    data, base = await dataset_for(kb, run.dataset_id)
    cases = await cases_for(db, data.id)
    if await snapshot(kb, data, base, cases) != run.snapshot:
        raise BizException(409, "测试集、角色、资料或索引已变化，请重新启动实验")
    return owner, cases


async def process_run(run_id):
    async with SessionLocal() as db, db.begin():
        run = await db.get(Run, run_id, with_for_update=True)
        if not run or run.state != "queued":
            return
        run.state = "running"
        total = run.total
    try:
        for i in range(total):
            async with SessionLocal() as db:
                run = await db.get(Run, run_id)
                if not run or run.state != "running":
                    return
                owner, cases = await validate(db, run)
                case = cases[i]
                spec = CaseWrite.model_validate(case.spec)
                role = run.snapshot["roles"][spec.persona]
                source = KnowledgeService(db, owner, persona_role=role)
                start = perf_counter()
                try:
                    answer = await RetrievalService(source).search(
                        [run.snapshot["kb_id"]],
                        spec.query,
                        SearchOptions.model_validate(run.config),
                        expected_space=run.snapshot["space"],
                    )
                    verdict = judge(spec, answer)
                except Exception as exc:  # noqa: BLE001 isolate per-query provider failures
                    logger.warning(
                        "实验 {} 用例 {} 检索失败 {}", run_id, case.id, type(exc).__name__
                    )
                    verdict = {
                        "state": "error",
                        "hit": None,
                        "violation": None,
                        "elapsed_ms": round(1000 * (perf_counter() - start)),
                        "detail": {
                            "verdict": "error",
                            "code": exc.code if isinstance(exc, BizException) else 500,
                        },
                    }
            async with SessionLocal() as db, db.begin():
                run = await db.get(Run, run_id, with_for_update=True)
                if not run or run.state != "running":
                    return
                _, current = await validate(db, run)
                db.add(CaseResult(run_id=run_id, case_id=case.id, **verdict))
                run.finished += 1
                run.failed += int(verdict["state"] != "passed")
                run.violations += int(bool(verdict["violation"]))
                if run.finished == run.total:
                    await db.flush()
                    rows = list(await db.scalars(select(CaseResult).filter_by(run_id=run_id)))
                    run.metrics = summarize(rows, current)
                    run.state = "completed"
    except Exception as exc:  # noqa: BLE001 terminal task boundary
        logger.warning("实验 {} 中断 {}", run_id, type(exc).__name__)
        async with SessionLocal() as db, db.begin():
            run = await db.get(Run, run_id, with_for_update=True)
            if run and run.state == "running":
                run.state = "failed"
                run.error = exc.message if isinstance(exc, BizException) else "实验中断，请重新提交"


async def recover_evaluations():
    while True:
        try:
            async with SessionLocal() as db, db.begin():
                cutoff = (await db.scalar(select(func.now()))) - timedelta(minutes=15)
                await db.execute(
                    update(Run)
                    .where(Run.state == "running", Run.updated_at < cutoff)
                    .values(state="failed", error="实验超时或服务中断，请重新提交")
                )
                jobs = list(
                    await db.scalars(
                        select(Run.id).filter_by(state="queued").order_by(Run.id).limit(8)
                    )
                )
            for job in jobs:
                await process_run(job)
        except Exception as exc:  # noqa: BLE001 intermittent database failures
            logger.warning("评测任务稍后重试 {}", type(exc).__name__)
        await asyncio.sleep(2)
