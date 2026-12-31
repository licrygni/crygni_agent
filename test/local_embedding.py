"""仅供本机验收的 OpenAI 兼容服务，模型文件预先放入 .local/bge-small-zh。"""

from pathlib import Path

import numpy as np
import onnxruntime as ort
import uvicorn
from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
from tokenizers import Tokenizer

folder = Path(__file__).resolve().parents[1] / ".local/bge-small-zh"
tokenizer = Tokenizer.from_file(str(folder / "tokenizer.json"))
tokenizer.enable_padding()
options = ort.SessionOptions()
options.intra_op_num_threads = 4
session = ort.InferenceSession(
    str(folder / "model.onnx"), options, providers=["CPUExecutionProvider"]
)
app = FastAPI()


class Request(BaseModel):
    model: str
    input: list[str]
    dimensions: int


@app.post("/v1/embeddings")
def encode(data: Request):
    if (
        data.model != "bge-small-zh-v1.5"
        or data.dimensions != 512
        or not 1 <= len(data.input) <= 10
    ):
        raise HTTPException(422)
    rows = tokenizer.encode_batch(data.input)
    if len(rows[0].ids) > 512:
        raise HTTPException(422, "输入超过 512 token")
    feeds = {
        key: np.array([getattr(row, field) for row in rows], dtype=np.int64)
        for key, field in (
            ("input_ids", "ids"),
            ("token_type_ids", "type_ids"),
            ("attention_mask", "attention_mask"),
        )
    }
    vectors = session.run(None, feeds)[0][:, 0, :]
    vectors /= np.linalg.norm(vectors, axis=1, keepdims=True)
    return {"data": [{"index": i, "embedding": v.tolist()} for i, v in enumerate(vectors)]}


if __name__ == "__main__":
    uvicorn.run(app, host="127.0.0.1", port=18765, access_log=False)
