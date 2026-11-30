"""Ranking, the hit rule and the metrics. No network, fully unit-tested.

Hit rule: a retrieved passage counts as correct when it contains the WHOLE of at least one
gold evidence string (a sentence, or a clause of one, copied verbatim from the lesson).
This does not depend on how the lesson was chunked, so chunk sizes can be compared fairly;
a chunk size that cuts the evidence in half simply cannot hit it, and that is a real property
of the chunker, not an artefact of the metric.
"""

from __future__ import annotations

import math
import re

import numpy as np

K_VALUES = (1, 3, 5)


def is_hit(chunk: str, evidence: list[str]) -> bool:
    return any(e in chunk for e in evidence)


def first_hit_rank(ranked_chunks: list[str], evidence: list[str]) -> int | None:
    """1-based rank of the first chunk that contains any evidence string, else None."""
    for i, chunk in enumerate(ranked_chunks, start=1):
        if is_hit(chunk, evidence):
            return i
    return None


def recall_at_k(ranks: list[int | None], k: int) -> float:
    return float(np.mean([r is not None and r <= k for r in ranks]))


def mrr(ranks: list[int | None]) -> float:
    return float(np.mean([1.0 / r if r is not None else 0.0 for r in ranks]))


def cosine_scores(query: np.ndarray, docs: np.ndarray) -> np.ndarray:
    qn = np.linalg.norm(query)
    dn = np.linalg.norm(docs, axis=1)
    denom = np.where(dn * qn == 0, 1.0, dn * qn)
    return (docs @ query) / denom


def rank_by_score(scores: np.ndarray) -> list[int]:
    """Indices from best to worst; ties broken by position so results are deterministic."""
    return sorted(range(len(scores)), key=lambda i: (-scores[i], i))


# ---------------------------------------------------------------- BM25 (lexical baseline)
STOP = set(
    "a an and are as at be by for from how in is it of on or that the this to was what when "
    "which who why with does do did can i my me you your should would".split()
)


def tokenize(text: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9]+", text.lower()) if t not in STOP]


class BM25:
    def __init__(self, docs: list[str], k1: float = 1.5, b: float = 0.75):
        self.k1, self.b = k1, b
        self.tokens = [tokenize(d) for d in docs]
        self.len = np.array([len(t) for t in self.tokens], dtype=float)
        self.avg = float(self.len.mean()) if len(docs) else 0.0
        df: dict[str, int] = {}
        for toks in self.tokens:
            for term in set(toks):
                df[term] = df.get(term, 0) + 1
        n = len(docs)
        self.idf = {t: math.log(1 + (n - c + 0.5) / (c + 0.5)) for t, c in df.items()}
        self.tf = [self._tf(toks) for toks in self.tokens]

    @staticmethod
    def _tf(toks: list[str]) -> dict[str, int]:
        out: dict[str, int] = {}
        for t in toks:
            out[t] = out.get(t, 0) + 1
        return out

    def scores(self, query: str) -> np.ndarray:
        q = tokenize(query)
        out = np.zeros(len(self.tokens))
        for i, tf in enumerate(self.tf):
            norm = self.k1 * (1 - self.b + self.b * self.len[i] / (self.avg or 1.0))
            for term in q:
                f = tf.get(term, 0)
                if f:
                    out[i] += self.idf.get(term, 0.0) * f * (self.k1 + 1) / (f + norm)
        return out


def reciprocal_rank_fusion(rankings: list[list[int]], k: int = 60) -> np.ndarray:
    """Combine several rankings (lists of indices, best first) into one score per index."""
    n = len(rankings[0])
    scores = np.zeros(n)
    for ranking in rankings:
        for pos, idx in enumerate(ranking, start=1):
            scores[idx] += 1.0 / (k + pos)
    return scores


# ---------------------------------------------------------------- statistics
def bootstrap_ci(values: np.ndarray, n_boot: int = 2000, seed: int = 0) -> tuple[float, float]:
    """95% percentile bootstrap interval of the mean, resampling questions."""
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(values), size=(n_boot, len(values)))
    means = values[idx].mean(axis=1)
    lo, hi = np.percentile(means, [2.5, 97.5])
    return float(lo), float(hi)


def paired_bootstrap(a: np.ndarray, b: np.ndarray, n_boot: int = 2000, seed: int = 0):
    """Mean of (a - b) per question with a 95% interval (same resampled questions for both)."""
    return float((a - b).mean()), bootstrap_ci(a - b, n_boot, seed)


def auc_scores(positive: list[float], negative: list[float]) -> float:
    """Probability that a random positive scores above a random negative (ties count half)."""
    wins = sum((p > n) + 0.5 * (p == n) for p in positive for n in negative)
    return wins / (len(positive) * len(negative))
