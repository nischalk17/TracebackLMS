"""Embedding back ends with an on-disk cache, so a rerun costs no API calls.

- Gemini (the shipped path): same request shape as backend/src/assistant/llm.provider.ts:
  batchEmbedContents, taskType RETRIEVAL_DOCUMENT / RETRIEVAL_QUERY, outputDimensionality 768,
  key in a header (never in the URL), retries with backoff on 429/5xx.
- fastembed (local, open model): BAAI/bge-small-en-v1.5, 384 dimensions, no network after the
  first download.

The API key is read from the GEMINI_API_KEY environment variable or from ml/.env (gitignored).
It is never printed or written to the cache.
"""

from __future__ import annotations

import hashlib
import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

import numpy as np

HERE = Path(__file__).parent
CACHE = HERE / "cache"
BASE = "https://generativelanguage.googleapis.com/v1beta"
DIMS = 768
RETRYABLE = {429, 500, 502, 503, 504}


def _api_key() -> str:
    key = os.environ.get("GEMINI_API_KEY", "").strip()
    env_file = HERE.parent / ".env"
    if not key and env_file.exists():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("GEMINI_API_KEY="):
                key = line.split("=", 1)[1].strip().strip('"')
    if not key:
        raise RuntimeError("GEMINI_API_KEY is not set (environment or ml/.env)")
    return key


def _cache_file(name: str) -> Path:
    CACHE.mkdir(exist_ok=True)
    return CACHE / f"{name}.json"


def _load(name: str) -> dict[str, list[float]]:
    f = _cache_file(name)
    return json.loads(f.read_text(encoding="utf-8")) if f.exists() else {}


def _save(name: str, data: dict[str, list[float]]) -> None:
    _cache_file(name).write_text(json.dumps(data), encoding="utf-8")


def _h(kind: str, text: str) -> str:
    return hashlib.sha1(f"{kind}\n{text}".encode()).hexdigest()


def _post(model: str, texts: list[str], kind: str, key: str) -> list[list[float]]:
    body = json.dumps(
        {
            "requests": [
                {
                    "model": f"models/{model}",
                    "content": {"parts": [{"text": t}]},
                    "taskType": "RETRIEVAL_QUERY" if kind == "query" else "RETRIEVAL_DOCUMENT",
                    "outputDimensionality": DIMS,
                }
                for t in texts
            ]
        }
    ).encode()
    last = ""
    for attempt in range(6):
        req = urllib.request.Request(
            f"{BASE}/models/{model}:batchEmbedContents",
            data=body,
            headers={"content-type": "application/json", "x-goog-api-key": key},
        )
        try:
            with urllib.request.urlopen(req, timeout=60) as res:
                data = json.loads(res.read())
            vectors = [e["values"] for e in data["embeddings"]]
            if len(vectors) != len(texts):
                raise RuntimeError("embedding count mismatch")
            return vectors
        except urllib.error.HTTPError as err:
            last = f"HTTP {err.code}"
            if err.code not in RETRYABLE:
                raise RuntimeError(f"{model}: {last}") from None
        except (urllib.error.URLError, TimeoutError):
            last = "network"
        time.sleep(2 * 2**attempt)
    raise RuntimeError(f"{model}: gave up after retries ({last})")


def gemini_embed(texts: list[str], model: str, kind: str) -> np.ndarray:
    """Embed with a Gemini model; cached by (model, kind, text). kind is 'document' or 'query'."""
    name = f"{model}-{DIMS}"
    cache = _load(name)
    missing = [t for t in dict.fromkeys(texts) if _h(kind, t) not in cache]
    if missing:
        key = _api_key()
        for i in range(0, len(missing), 50):
            batch = missing[i : i + 50]
            for text, vec in zip(batch, _post(model, batch, kind, key), strict=True):
                cache[_h(kind, text)] = vec
            _save(name, cache)
    return np.array([cache[_h(kind, t)] for t in texts], dtype=float)


def fastembed_embed(texts: list[str], model: str, kind: str) -> np.ndarray:
    """Embed locally with an open model; cached by (model, kind, text)."""
    name = model.replace("/", "_")
    cache = _load(name)
    missing = [t for t in dict.fromkeys(texts) if _h(kind, t) not in cache]
    if missing:
        from fastembed import TextEmbedding

        engine = TextEmbedding(model, cache_dir=str(CACHE / "fastembed"))
        for text, vec in zip(missing, engine.embed(missing), strict=True):
            cache[_h(kind, text)] = [float(x) for x in vec]
        _save(name, cache)
    return np.array([cache[_h(kind, t)] for t in texts], dtype=float)


EMBEDDERS = {
    "gemini-embedding-001": lambda t, k: gemini_embed(t, "gemini-embedding-001", k),
    "gemini-embedding-2": lambda t, k: gemini_embed(t, "gemini-embedding-2", k),
    "bge-small-en-v1.5": lambda t, k: fastembed_embed(t, "BAAI/bge-small-en-v1.5", k),
}
