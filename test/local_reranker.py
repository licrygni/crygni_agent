"""Optional CPU cross-encoder for local retrieval experiments."""

from pathlib import Path

import numpy as np
import onnxruntime as ort
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field
from tokenizers import Tokenizer

root = Path(__file__).resolve().parents[1] / ".local/bge-reranker"
tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
tokenizer.enable_padding()
tokenizer.enable_truncation(max_length=512)
config = ort.SessionOptions()
config.intra_op_num_threads = 4
session = ort.InferenceSession(
    str(root / "model_quantized.onnx"), config, providers=["CPUExecutionProvider"]
)
app = FastAPI()


class Request(BaseModel):
    model: str
    query: str = Field(min_length=1, max_length=2000)
    documents: list[str] = Field(min_length=1, max_length=60)


@app.post("/v1/rerank")
def rerank(data: Request):
    if data.model != "bge-reranker-base":
        raise HTTPException(422)
    scores = []
    for start in range(0, len(data.documents), 8):
        pairs = [(data.query, t) for t in data.documents[start : start + 8]]
        rows = tokenizer.encode_batch(pairs)
        feeds = {
            "input_ids": np.asarray([r.ids for r in rows], dtype=np.int64),
            "attention_mask": np.asarray([r.attention_mask for r in rows], dtype=np.int64),
        }
        logits = session.run(["logits"], feeds)[0][:, 0]
        scores.extend((1 / (1 + np.exp(-logits))).tolist())
    return {"results": [{"index": i, "relevance_score": s} for i, s in enumerate(scores)]}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=18766, access_log=False)
