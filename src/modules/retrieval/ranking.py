"""Sentence-level BM25 and reciprocal rank fusion over authorised candidates."""

import math
import re
from collections import Counter

from sqlalchemy import select

from src.modules.document.model import Chunk
from src.modules.retrieval.schema import Hit
from src.modules.retrieval.service import _WORDS, KeywordQuery, _clean, spans, terms


def tokenize(text):
    """Keep frequencies. Treat product codes and numbers as indivisible tokens."""
    for part in _WORDS.findall(_clean(text)):
        if part.isascii() or len(part) <= 2:
            yield part
        else:
            for i in range(len(part) - 1):
                yield part[i : i + 2]


def bm25_scores(query, corpus, *, k1=1.2, b=0.75):
    if not corpus:
        return []
    words = set(query)
    df = Counter(t for doc in corpus for t in words.intersection(doc))
    average = sum(doc.total() for doc in corpus) / len(corpus) or 1
    idf = {t: math.log1p((len(corpus) - n + 0.5) / (n + 0.5)) for t, n in df.items()}
    scores = []
    for doc in corpus:
        norm = k1 * (1 - b + b * doc.total() / average)
        scores.append(
            math.fsum(idf[t] * doc[t] * (k1 + 1) / (doc[t] + norm) for t in words.intersection(doc))
        )
    return scores


def unique(hits):
    chunks, excerpts = set(), set()
    for h in hits:
        key = (h.document_id, h.excerpt)
        if h.chunk_id in chunks or key in excerpts:
            continue
        chunks.add(h.chunk_id)
        excerpts.add(key)
        yield h


async def lexical_hits(kb, kb_ids, query, threshold, limit):
    docs = {d.id: d for d in await kb.visible_docs(kb_ids)}
    parsed = KeywordQuery(query)
    if not docs or not parsed.words:
        return []
    chunks = await kb.db.scalars(
        select(Chunk).where(Chunk.document_id.in_(docs.keys())).order_by(Chunk.id)
    )
    # Hidden documents never affect term frequencies or the average document length.
    candidates, seen = [], set()
    for chunk in chunks:
        for excerpt in spans(chunk):
            key = (chunk.document_id, excerpt)
            if key not in seen:
                seen.add(key)
                candidates.append((chunk, excerpt, Counter(tokenize(excerpt))))
    scores = bm25_scores(tokenize(query), [x[2] for x in candidates])
    hits = []
    for (chunk, text, freq), raw in zip(candidates, scores, strict=True):
        score = raw / (1 + raw)
        if raw <= 0 or score < threshold or not parsed.supports(text, set(freq)):
            continue
        hits.append(
            Hit(
                chunk_id=chunk.id,
                document_id=chunk.document_id,
                title=docs[chunk.document_id].title,
                position=chunk.position,
                excerpt=text,
                score=score,
            )
        )
    hits.sort(key=lambda h: (-h.score, h.chunk_id))
    return list(unique(hits))[:limit]


def rrf(lexical, semantic, *, k=60):
    """Normalise against two first places. Each list gives one vote per document excerpt."""
    candidates, totals = {}, Counter()
    for channel, ranking in (("bm25", lexical), ("vector", semantic)):
        for rank, hit in enumerate(unique(ranking), 1):
            key = (hit.document_id, hit.excerpt)
            if key not in candidates:
                candidates[key] = hit.model_copy(update={"ranks": {}})
            candidates[key].ranks[channel] = rank
            totals[key] += (k + 1) / (2 * (k + rank))
    for key, hit in candidates.items():
        hit.score = totals[key]
    # 同分先用语义名次再用分块编号，避免原句的汉字排序偶然决定答案。
    return sorted(
        candidates.values(),
        key=lambda h: (
            -h.score,
            h.ranks.get("vector", math.inf),
            h.ranks.get("bm25", math.inf),
            h.chunk_id,
            h.excerpt,
        ),
    )


_MONEY_QUERY = re.compile(
    r"(多少钱|多少元|(?:押金|费用|价格|金额|学费|预算|补贴|单价|工资).{0,5}多少)"
)
_MONEY_VALUE = re.compile(
    r"(?:[0-9一二三四五六七八九十百千万]+(?:[.,]\d+)?\s*(?:元|块|美元|人民币)|[¥￥$]\s*\d|免费|免收)"
)
_ACTION = re.compile(r"(?:可以|可否|能否|是否支持)([一-鿿]{2,4})吗?[？?]?$")


def supports_intent(query, text):
    # A relevant subject by itself does not establish a price or permission for an action.
    if _MONEY_QUERY.search(query) and not _MONEY_VALUE.search(text):
        return False
    action = _ACTION.search(query)
    return not (action and not terms(action[1].removesuffix("吗")).intersection(terms(text)))


def rewrite_query(query):
    """Local, deterministic query normalisation. Keep the original question for citations and reranking."""
    value = re.sub(
        r"^(?:您好|你好|麻烦问一下|请帮我查一下|我想了解一下|想咨询一下)[，, ]*", "", query
    )
    for pattern, replacement in (
        (r"带薪休假|有薪假期", "带薪年假"),
        (r"多少个工作日", "几个工作日"),
        (r"遗失|弄丢了|不见了", "丢失"),
        (r"保证金", "押金"),
        (r"办理流程|具体步骤", "如何办理"),
        (r"最少提前|至少提前", "提前"),
    ):
        value = re.sub(pattern, replacement, value)
    return value.strip() or query
