"""检索入口。先确定用户能看到的原文，再对实际引用的句子打分。"""

import heapq
import re
import unicodedata
from time import perf_counter

from sqlalchemy import select

from src.core.exceptions import BizException
from src.modules.document.model import Chunk
from src.modules.retrieval.schema import Hit, Results

_STOP = re.compile(
    r"请问|请告诉我|想问一下|怎么办|怎么|如何|多少|为什么|什么|可以|是否|请介绍|有关|规定|"
    r"哪些|能否|能不能|在哪里|在哪儿|哪里|关于|这个|需要|怎样|应该|几天|天数|几次|"
    r"多久|多长时间|的|吗|呢|了|是|有|我"
)
_IDENTIFIER = re.compile(r"[a-z]+-?[0-9]+[a-z0-9_]*")
_WORDS = re.compile(r"[一-鿿]+|[a-z]+-[0-9]+[a-z0-9_]*|[a-z0-9_]+")
# 保留小数点；逗号后开始讲另一个编号时也要断开。
_BOUNDARY = re.compile(
    r"(?<=[。！？；;!?])|(?<=\.)\s+|(?<=[，,])(?=\s*[A-Za-zＡ-Ｚａ-ｚ]+-?[0-9０-９])"
)
_NUMBER = r"(?:[0-9]+(?:\.[0-9]+)?|[一二三四五六七八九十百两半]+)\s*个?\s*"
_DAYS = re.compile(_NUMBER + r"(?:工作日|天)")
_DURATION = re.compile(_NUMBER + r"(?:工作日|天|年|月|周|小时|分钟)")
_ASK_TIME = re.compile(r"(?:几|多少)\s*个?\s*(小时|分钟)")
_TIME_VALUE = re.compile(r"(?P<lead>提前\s*(?:至少|最多)?\s*)?" + _NUMBER + r"(?P<unit>小时|分钟)")
_FIELDS = re.compile(r"系数|因子|编号|地点|日期|折现|结转|提前|撤销|遗失")
_QUALIFIED_FIELD = re.compile(r"[一-鿿]{2}(?:编号|地点|日期|时长)")


def _normalize(text: str) -> str:
    text = unicodedata.normalize("NFKC", text).casefold()
    return text.replace("年休假", "年假").replace("年终奖金", "年终奖").replace("丢了", "遗失")


def _clean(text: str) -> str:
    # “几小时”和“多少个小时”都只保留“小时”，避免把“约几”“个小”计入分母。
    return _STOP.sub(" ", _ASK_TIME.sub(r" \1", _normalize(text)))


def terms(text: str) -> set[str]:
    words = set()
    for part in _WORDS.findall(_clean(text)):
        if part.isascii() or len(part) <= 2:
            words.add(part)
        else:
            words.update(part[i : i + 2] for i in range(len(part) - 1))
    phrases = {w for w in words if w.isascii() or len(w) > 1}
    return phrases or words


def _score(query, tokens, required):
    if not required.issubset(tokens):
        return 0.0
    matches = query & tokens
    # 只对上职级、产品编号等实体，不能证明摘录回答了对应问题。
    if not matches or (query - required and not matches - required):
        return 0.0
    return round((len(matches) / len(query)) ** 0.5, 4)


def score_fragment(query: set[str], content: str) -> float:
    required = {w for w in query if _IDENTIFIER.fullmatch(w)}
    return _score(query, terms(content), required)


class KeywordQuery:
    """每次检索只解析一次问题。所有候选都用同一套编号、条件和单位约束。"""

    def __init__(self, question: str, keywords: set[str] | None = None):
        self.words = terms(question) if keywords is None else keywords
        self.ids = {w for w in self.words if _IDENTIFIER.fullmatch(w)}
        cleaned = _clean(question)
        self.phrase = cleaned.replace(" ", "").strip("?。")
        asked = _ASK_TIME.search(question)
        self.time_unit = asked.group(1) if asked else None
        if self.time_unit:
            # “能预约”参与打分，但核对主体时必须匹配“会议室”，不能仅靠“能预约”命中休息室。
            cleaned = re.sub(r"(?<=[一-鿿])(?:能|可)?\s*预约(?=\s+(?:小时|分钟))", " ", cleaned)
        # “年假可以折现吗”需要同时找到“年假”和“折现”。
        self.groups = [
            terms(p)
            for p in _WORDS.findall(cleaned)
            if len(p) >= 2 and not p.isascii() and p != "员工"
        ]
        self.fields = set(_FIELDS.findall(cleaned))
        self.qualified = _QUALIFIED_FIELD.findall(cleaned)
        self.unit = None
        if re.search(r"几天|多少天|几个工作日|多少个工作日|天数", question):
            self.unit = _DAYS
        elif re.search(r"多久|多长时间", question):
            self.unit = _DURATION
        self.asks_location = re.search("哪里|哪儿|何处", question)
        self.asks_process = re.search("怎么|如何|怎样", question)

    def supports(self, excerpt: str, tokens: set[str], *, semantic=False) -> bool:
        if not self.ids.issubset(tokens) or not self.fields.issubset(tokens):
            return False
        # 只问单个明确对象的时长时，不能把另一对象的天数作为证据。
        if semantic and self.unit and len(self.words) == 1 and not self.words.issubset(tokens):
            return False
        # 较长的词组只命中一个双字，可能是“设备编号”只命中“编号”。
        if not semantic and any(len(group & tokens) < min(2, len(group)) for group in self.groups):
            return False
        # “发放”和“入职日期”同时出现，仍然不能回答“发放日期”。
        if any(field not in excerpt for field in self.qualified):
            return False
        if self.time_unit:
            # 同一句可能同时给出提前量和使用时长，检查“提前”修饰的是哪个数值。
            return any(
                m["unit"] == self.time_unit and bool(m["lead"]) == ("提前" in self.fields)
                for m in _TIME_VALUE.finditer(_normalize(excerpt))
            )
        return self.unit is None or bool(self.unit.search(excerpt))

    def best_match(self, text: str) -> tuple[float, str]:
        best = (0.0, 0, "")
        for excerpt in _excerpts(text):
            tokens = terms(excerpt)
            score = _score(self.words, tokens, self.ids)
            if not score or score < best[0] or not self.supports(excerpt, tokens):
                continue
            # 分块内部同分时，优先选连续匹配、符合所问位置或办理流程的原句。
            adjacent = bool(self.phrase and self.phrase in _normalize(excerpt))
            location = bool(self.asks_location and re.search("位于|地点|位置|入口|设在", excerpt))
            process = bool(self.asks_process and re.search("→|提交|填写|登录|打开|选择", excerpt))
            preference = int(adjacent) + int(location) + int(process)
            if (score, preference) > best[:2]:
                best = score, preference, excerpt
        return best[0], best[2]


def supports_question(question: str, excerpt: str) -> bool:
    return KeywordQuery(question).supports(excerpt, terms(excerpt))


def _excerpts(text):
    """以原文中的句子为候选。短标题可限定下方内容，但不能串联不同编号。"""
    heading = ""
    for line in text.splitlines():
        line = line.strip()
        if not line:
            heading = ""
            continue
        if line.startswith("#"):
            heading = line
            continue
        for sentence in _BOUNDARY.split(line):
            sentence = sentence.strip()
            if not sentence:
                continue
            if heading:
                ids = {w for w in terms(heading) if _IDENTIFIER.fullmatch(w)}
                others = {w for w in terms(sentence) if _IDENTIFIER.fullmatch(w)}
                if not (ids and others and ids.isdisjoint(others)):
                    joined = heading + "\n" + sentence
                    if joined in text and len(joined) <= 900:
                        yield joined
                heading = ""
            for i in range(0, len(sentence), 450):
                yield sentence[i : i + 900]
                if i + 900 >= len(sentence):
                    break


def spans(chunk):
    # 将句子在分块中的顺序写入 Milvus，查询时从同一份 MySQL 原文恢复摘录。
    return list(_excerpts(chunk.content)) or [chunk.content[:900]]


def best_excerpt(text: str, query: set[str]) -> str:
    return KeywordQuery("", query).best_match(text)[1]


class RetrievalService:
    def __init__(self, kb_service):
        self.kb = kb_service

    async def search(self, kb_ids, query, options, *, expected_space=None):
        if options.mode == "hybrid" or options.rerank_model_id is not None:
            raise BizException(409, "暂未开放混合检索和重排")
        start = perf_counter()
        if options.mode == "vector":
            from src.modules.retrieval.semantic import vector_hits

            hits = await vector_hits(self.kb, kb_ids, query, options, expected_space)
            return Results(hits=hits, elapsed_ms=round((perf_counter() - start) * 1000))
        docs = {d.id: d for d in await self.kb.visible_docs(kb_ids)}
        parsed = KeywordQuery(query)
        best = []
        selected = set()
        if docs and parsed.words:
            # 只查询可见文档。按 ID 升序扫描，重叠分块引用同一句时保留较早的一条。
            stmt = (
                select(Chunk)
                .where(Chunk.document_id.in_(docs.keys()))
                .order_by(Chunk.id)
                .execution_options(yield_per=100)
            )
            rows = await self.kb.db.stream_scalars(stmt)
            async for chunk in rows:
                score, excerpt = parsed.best_match(chunk.content)
                key = (chunk.document_id, excerpt)
                if not score or score < options.score_threshold or key in selected:
                    continue
                hit = Hit(
                    chunk_id=chunk.id,
                    document_id=chunk.document_id,
                    title=docs[chunk.document_id].title,
                    position=chunk.position,
                    score=score,
                    excerpt=excerpt,
                )
                selected.add(key)
                heapq.heappush(best, (score, -chunk.id, hit))
                if len(best) > options.top_k:
                    _, _, removed = heapq.heappop(best)
                    selected.remove((removed.document_id, removed.excerpt))
        hits = [hit for _, _, hit in sorted(best, reverse=True)]
        return Results(hits=hits, elapsed_ms=round((perf_counter() - start) * 1000))
