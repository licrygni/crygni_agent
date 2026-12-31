"""Milvus v2 REST。每代索引独立集合，只存向量与回查所需的数字标识。"""

import re

import httpx

from src.core.config import settings
from src.core.exceptions import BizException


class Milvus:
    def __init__(self, collection: str):
        if not re.fullmatch(r"cg_[a-f0-9]{32}", collection):
            raise ValueError("非法索引版本")
        self.name = collection

    async def _post(self, path, **params):
        token = settings.MILVUS_TOKEN.get_secret_value()
        headers = {"Accept-Type-Allow-Int64": "true"}
        if token:
            headers["Authorization"] = "Bearer " + token
        try:
            async with httpx.AsyncClient(timeout=45, trust_env=False) as client:
                response = await client.post(
                    settings.MILVUS_URL.rstrip("/") + "/v2/vectordb/" + path,
                    headers=headers,
                    json={"collectionName": self.name, **params},
                )
                response.raise_for_status()
                payload = response.json()
                if payload["code"] != 0:
                    raise BizException(503, f"Milvus {path} 失败，错误码 {payload['code']}")
                return payload.get("data")
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            raise BizException(503, "Milvus 不可用，请检查服务和配置") from None

    async def create(self, dimension, kind="FLAT"):
        params = {"FLAT": {}, "IVF_FLAT": {"nlist": 16}, "HNSW": {"M": 16, "efConstruction": 128}}
        if kind not in params:
            raise BizException(409, "仅支持 FLAT、IVF_FLAT 和 HNSW")
        fields = [
            {"fieldName": "id", "dataType": "Int64", "isPrimary": True},
            *[{"fieldName": name, "dataType": "Int64"} for name in ("doc", "chunk", "part")],
            {
                "fieldName": "vector",
                "dataType": "FloatVector",
                "elementTypeParams": {"dim": str(dimension)},
            },
        ]
        await self._post(
            "collections/create",
            schema={"autoId": False, "enableDynamicField": False, "fields": fields},
            indexParams=[
                {
                    "fieldName": "vector",
                    "indexName": "by_cosine",
                    "indexType": kind,
                    "metricType": "COSINE",
                    "params": params[kind],
                }
            ],
            params={"consistencyLevel": "Strong"},
        )
        await self._post("collections/load")

    async def write(self, rows):
        data = await self._post("entities/upsert", data=rows)
        if int(data["upsertCount"]) != len(rows):
            raise BizException(503, "Milvus 写入数量不符")

    async def count(self):
        rows = await self._post(
            "entities/query", filter="", outputFields=["count(*)"], consistencyLevel="Strong"
        )
        return int(rows[0]["count(*)"])

    async def search(self, vector, doc_ids, limit, kind="FLAT"):
        if not doc_ids:
            return []
        allowed = sorted(int(d) for d in doc_ids)
        params = {"FLAT": {}, "IVF_FLAT": {"nprobe": 8}, "HNSW": {"ef": max(128, limit)}}
        return await self._post(
            "entities/search",
            data=[vector],
            annsField="vector",
            limit=limit,
            filter=f"doc in {allowed}",
            outputFields=["doc", "chunk", "part"],
            searchParams={"metricType": "COSINE", "params": params[kind]},
            consistencyLevel="Strong",
        )

    async def drop(self, doc_id=None):
        if not (await self._post("collections/has"))["has"]:
            return
        if doc_id is None:
            await self._post("collections/drop")
        else:
            await self._post("entities/delete", filter=f"doc == {int(doc_id)}")
