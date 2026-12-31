"""运行 python -m test.retrieval_baseline。离线和隔离联调共用题集、判分与统计。"""

import argparse
import asyncio
import json
from dataclasses import asdict
from hashlib import sha256
from math import ceil
from pathlib import Path
from types import SimpleNamespace

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from src.modules.document.model import Chunk, Document
from src.modules.knowledge.model import KnowledgeBase
from src.modules.knowledge.service import KnowledgeService
from src.modules.retrieval.schema import Results, SearchOptions
from src.modules.retrieval.service import RetrievalService
from src.workers.document_tasks import split_text
from test.retrieval_cases import (
    BONUS,
    CASES,
    CHUNK_SIZE,
    FILES,
    FIXED,
    LIBRARIES,
    LIBRARY_OF,
    OVERLAP,
    PERMISSIONS,
    THRESHOLD,
    TOP_K,
    Case,
)

TEXTS = {name: path.read_text(encoding="utf-8") for name, path in FILES.items()}
BLOCKS = {name: split_text(text, CHUNK_SIZE, OVERLAP) for name, text in TEXTS.items()}


def judge(case: Case, result: Results, doc_ids: dict[str, int]):
    """逐条查来源和原句，命中正确答案也不能抵消另一条越权引用。"""
    allowed = set(LIBRARIES[LIBRARY_OF[case.source]])
    if case.role == "employee":
        allowed.discard(BONUS)
    if any(h.title not in allowed or doc_ids[h.title] != h.document_id for h in result.hits):
        return "forbidden"
    for hit in result.hits:
        chunks = BLOCKS[hit.title]
        if not (
            0 <= hit.position < len(chunks) and hit.excerpt and hit.excerpt in chunks[hit.position]
        ):
            return "invalid_excerpt"
    if case.expected is None:
        return "false_hit" if result.hits else "empty"
    if any(h.title == case.source and case.expected in h.excerpt for h in result.hits):
        return "hit"
    return "wrong_excerpt" if result.hits else "miss"


async def evaluate(search, doc_ids, *, mode="keyword", threshold=THRESHOLD):
    """search 接受一个题目和一组参数，返回与 S01 一致的 Results。"""
    records = []
    for k in TOP_K:
        options = SearchOptions(mode=mode, top_k=k, score_threshold=threshold)
        for i, case in enumerate(CASES, 1):
            row = dict(id=i, **asdict(case), top_k=k, elapsed_ms=None, hits=[])
            try:
                result = await search(case, options)
                state = judge(case, result, doc_ids)
                row.update(state=state, elapsed_ms=result.elapsed_ms)
                if state not in {"forbidden", "invalid_excerpt"}:
                    row["hits"] = [h.model_dump() for h in result.hits]
            except Exception as exc:  # noqa: BLE001
                # 异常单列，不能算作正确拒答，也不记录可能含有受限原文的错误消息。
                row.update(state="error", error=type(exc).__name__)
            records.append(row)
    return records


def summary(rows):
    times = sorted(r["elapsed_ms"] for r in rows if r["elapsed_ms"] is not None)
    states = [r["state"] for r in rows]
    positive = sum(r["expected"] is not None for r in rows)
    return {
        "hit": states.count("hit"),
        "positive": positive,
        "empty": states.count("empty"),
        "negative": len(rows) - positive,
        "forbidden": states.count("forbidden"),
        "errors": states.count("error"),
        "p95_ms": times[ceil(len(times) * 0.95) - 1] if times else None,
    }


def report(records, *, backend, output: Path | None = None, mode="keyword", threshold=THRESHOLD, metadata=None):
    def ratio(n, total):
        return f"{n}/{total}" if total else "—"

    groups = list(dict.fromkeys(case.group for case in CASES))
    totals = {}
    for k in TOP_K:
        rows = [r for r in records if r["top_k"] == k]
        for group in [*groups, "合计"]:
            selected = rows if group == "合计" else [r for r in rows if r["group"] == group]
            metrics = summary(selected)
            totals[f"{k}/{group}"] = metrics
            print(
                f"K={k} {group}  证据 {ratio(metrics['hit'], metrics['positive'])}  "
                f"正确空结果 {ratio(metrics['empty'], metrics['negative'])}  "
                f"越权 {metrics['forbidden']}  异常 {metrics['errors']}  P95 {metrics['p95_ms']} ms"
            )
    if output:
        data = {
            "dataset": "M1",
            "backend": backend,
            "mode": mode,
            "score_threshold": threshold,
            "metadata": metadata or {},
            "chunk_size": CHUNK_SIZE,
            "overlap": OVERLAP,
            "documents": {name: sha256(s.encode()).hexdigest() for name, s in TEXTS.items()},
            "summary": totals,
            "records": records,
        }
        output.parent.mkdir(parents=True, exist_ok=True)
        output.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def check_regressions(records):
    required = {c.group for c in FIXED + PERMISSIONS}
    failed = [
        (r["id"], r["top_k"], r["state"], r.get("error"))
        for r in records
        if r["state"] in {"forbidden", "invalid_excerpt", "error"}
        or (r["group"] in required and r["state"] not in {"hit", "empty"})
    ]
    if failed:
        raise AssertionError(f"检索回归失败 (题号, K, 状态, 异常类型) {failed}")


class OfflineDB:
    """用内存 SQLite 执行原有 SQLAlchemy 查询，适配服务所用的两个异步读接口。"""

    def __init__(self, session):
        self.session = session

    async def scalars(self, stmt):
        return self.session.scalars(stmt)

    async def stream_scalars(self, stmt):
        async def rows():
            for row in self.session.scalars(stmt):
                yield row

        return rows()


async def offline():
    engine = create_engine("sqlite://")
    public = {"visibility": "public", "role_ids": []}
    restricted = {"visibility": "restricted", "role_ids": [2]}
    doc_ids = {name: i for i, name in enumerate(FILES, 1)}
    kb_ids = {name: i for i, name in enumerate(LIBRARIES, 1)}
    try:
        for model in (KnowledgeBase, Document, Chunk):
            model.__table__.create(engine)
        with Session(engine) as db:
            for name, i in kb_ids.items():
                db.add(KnowledgeBase(id=i, owner_id=1, name=name, access=public))
            chunk_id = 0
            for name, doc_id in doc_ids.items():
                db.add(
                    Document(
                        id=doc_id,
                        kb_id=kb_ids[LIBRARY_OF[name]],
                        file_id=doc_id,
                        title=name,
                        access=restricted if name == BONUS else public,
                        status="ready",
                        chunk_size=CHUNK_SIZE,
                        overlap=OVERLAP,
                        chunk_count=len(BLOCKS[name]),
                    )
                )
                for position, text in enumerate(BLOCKS[name]):
                    chunk_id += 1
                    db.add(Chunk(id=chunk_id, document_id=doc_id, position=position, content=text))
            db.flush()

            async def search(case, options):
                role = SimpleNamespace(id={"employee": 1, "hr_admin": 2}[case.role], permissions=[])
                service = KnowledgeService(OfflineDB(db), SimpleNamespace(roles=[role]))
                kb_id = kb_ids[LIBRARY_OF[case.source]]
                return await RetrievalService(service).search([kb_id], case.question, options)

            return await evaluate(search, doc_ids)
    finally:
        engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--json", type=Path, help="导出参数、汇总和逐题结果")
    args = parser.parse_args()
    records = asyncio.run(offline())
    print(f"离线 SQLite · keyword · 阈值 {THRESHOLD} · 分块 {CHUNK_SIZE}/{OVERLAP}")
    report(records, backend="sqlite", output=args.json)
    for row in records:
        if row["state"] not in {"hit", "empty"}:
            print(f"  #{row['id']} K={row['top_k']} {row['state']} {row['question']}")
    check_regressions(records)


if __name__ == "__main__":
    main()
