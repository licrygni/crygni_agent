"""Download only the two pinned artifacts for the optional local reranker."""

from hashlib import sha256
from pathlib import Path

import httpx

ROOT = Path(__file__).resolve().parents[1] / ".local/bge-reranker"
URL = "https://modelscope.cn/models/Xenova/bge-reranker-base/resolve/master/"
FILES = {
    "tokenizer.json": "48564c5c7d3fa64d85d95e65414a542385f88b0f128fd8d4163fd7a57f2be05c",
    "onnx/model_quantized.onnx": "dd98f3e67837d23210a6b7550c08cced4f61845b940ac45be3565840a10f3244",
}


def download():
    ROOT.mkdir(parents=True, exist_ok=True)
    for name, expected in FILES.items():
        path = ROOT / Path(name).name
        if path.exists():
            if sha256(path.read_bytes()).hexdigest() != expected:
                raise ValueError(f"Unexpected local file {path}")
            continue
        partial = path.with_suffix(".partial")
        digest = sha256()
        with httpx.stream("GET", URL + name, follow_redirects=True, timeout=90) as response:
            if response.status_code != 200:
                raise RuntimeError(f"Download failed {name} HTTP {response.status_code}")
            with partial.open("wb") as f:
                for block in response.iter_bytes(1024 * 256):
                    digest.update(block)
                    f.write(block)
        if digest.hexdigest() != expected:
            raise ValueError(f"Unexpected SHA-256 for {name}")
        partial.replace(path)
        print(path.name, "verified", flush=True)


if __name__ == "__main__":
    download()
