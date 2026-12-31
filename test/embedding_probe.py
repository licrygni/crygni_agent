"""用独立的虚构文本比较真实向量与 NumPy 精确排序，仅读取模型目录。"""

import asyncio
from types import SimpleNamespace
from urllib.parse import urlsplit

from src.core.config import settings
from src.infra.database import SessionLocal, engine
from src.modules.model_provider.catalog import ENV_EMBEDDING_ID
from src.modules.model_provider.embedding import embed_texts, model_space
from src.modules.retrieval.service import spans
from src.modules.retrieval.similarity import cosine_scores

DOCUMENTS = [
    "新生办理借阅证需要携带身份证和录取通知书。",
    "图书逾期后请到一楼柜台办理归还手续。",
    "自习室每天晚上九点关闭。",
    "每人可以免费打印二十页黑白资料。",
]
PROBES = [
    ("办借书卡要带什么材料", 0),
    ("借的书超期了怎么还", 1),
    ("晚上几点不能去自习室了", 2),
    ("能免费印多少张纸", 3),
    ("今天的食堂有什么菜单", None),
    ("能在这里寄快递吗", None),
    ("在哪里看电影", None),
    ("办公室如何报销差旅费用", None),
]


async def probe():
    if urlsplit(settings.EMBEDDING_BASE_URL).hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise RuntimeError("请先配置本机验收模型")
    async with SessionLocal() as db:
        model, space = await model_space(db, ENV_EMBEDDING_ID)
    print(model.remote_name, model.dimension, settings.EMBEDDING_REVISION, space[:12])
    docs = [text for s in DOCUMENTS for text in spans(SimpleNamespace(content=s))]
    vectors = await embed_texts(model.id, docs + [q for q, _ in PROBES], space=space)
    for (query, target), q in zip(PROBES, vectors[len(docs) :], strict=True):
        scores = cosine_scores(q, vectors[: len(docs)])
        print(query, "目标", target, "首位分块", scores.argmax(), round(scores.max().item(), 4))


if __name__ == "__main__":

    async def main():
        try:
            await probe()
        finally:
            await engine.dispose()

    asyncio.run(main())
