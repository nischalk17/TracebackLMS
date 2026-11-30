"""Retrieval evaluation for the study assistant.

    python evaluate.py            # needs GEMINI_API_KEY for the first run; embeddings are cached

For every answerable question the passages of ITS course are ranked (exactly what the
assistant does) and we record where the first passage that contains the gold evidence lands.
Compared: a random ranking, BM25 (lexical), three embedding models and four chunk sizes, the
shipped setup (gemini-embedding-001, 900-character chunks, lesson title prepended) and a
no-title variant. A BM25 + embedding fusion is included as an exploratory arm.

DECISION RULE, fixed before the first run. Recommend changing the shipped setup to another arm
only if ALL hold:
  1. its MRR beats the shipped setup's by at least 0.05;
  2. the 95% paired-bootstrap interval of that difference (resampling questions) is above 0;
  3. the difference is not negative for either question type (lexical and paraphrase).
Otherwise: keep the shipped setup. Many arms are compared, so one passing arm is a lead to
check, not proof; the README says so.

Metrics: Recall@1/3/5 and MRR over the answerable questions (a question whose evidence no chunk
contains counts as a miss at every k), plus lesson-level Recall@5 (is the right LESSON among the
top 5 passages). For the unanswerable questions: can the top-1 similarity tell them apart?
"""

from __future__ import annotations

import argparse
import datetime
import json
import platform
import sys
from pathlib import Path

import numpy as np
from chunker import SHIPPED_MAX_CHARS, SHIPPED_OVERLAP, chunk_text
from corpus import load_corpus, load_questions
from embedders import EMBEDDERS
from retrieval import (
    BM25,
    K_VALUES,
    auc_scores,
    bootstrap_ci,
    cosine_scores,
    first_hit_rank,
    is_hit,
    paired_bootstrap,
    rank_by_score,
    reciprocal_rank_fusion,
    tokenize,
)

HERE = Path(__file__).parent
SIZES = (300, 600, 900, 1500)
TOP_K = 5  # what the assistant retrieves
SHIPPED = "gemini-embedding-001@900"
MIN_MRR_GAIN = 0.05
RANDOM_DRAWS = 200


def arm_specs() -> list[dict]:
    specs = [{"name": "random@900", "kind": "random", "size": 900}]
    for size in SIZES:
        specs.append({"name": f"bm25@{size}", "kind": "bm25", "size": size})
    for model in EMBEDDERS:
        for size in SIZES:
            specs.append(
                {
                    "name": f"{model}@{size}",
                    "kind": "embed",
                    "model": model,
                    "size": size,
                    "title": True,
                }
            )
    specs.append(
        {
            "name": "gemini-embedding-001@900 (no title)",
            "kind": "embed",
            "model": "gemini-embedding-001",
            "size": 900,
            "title": False,
        }
    )
    specs.append(
        {
            "name": "hybrid bm25+gemini-embedding-001@900",
            "kind": "hybrid",
            "model": "gemini-embedding-001",
            "size": 900,
            "title": True,
        }
    )
    return specs


def course_chunks(corpus, course: str, size: int):
    """(lesson title, chunk text) for every passage of one course, in lesson order."""
    return [
        (lesson.title, chunk)
        for lesson in corpus[course]
        for chunk in chunk_text(lesson.content, size, SHIPPED_OVERLAP)
    ]


def evaluate_arm(spec: dict, corpus, questions: list[dict]) -> dict:
    rng = np.random.default_rng(0)
    answerable = [q for q in questions if q["type"] != "unanswerable"]
    unanswerable = [q for q in questions if q["type"] == "unanswerable"]
    size = spec["size"]
    use_title = spec.get("title", True)

    chunks = {c: course_chunks(corpus, c, size) for c in corpus}
    doc_text = {
        c: [(f"{t}\n{x}" if use_title else x) for t, x in items] for c, items in chunks.items()
    }
    model = spec.get("model")
    doc_vecs, q_vecs, bm25 = {}, {}, {}
    if spec["kind"] in ("embed", "hybrid"):
        embed = EMBEDDERS[model]
        for c in corpus:
            doc_vecs[c] = embed(doc_text[c], "document")
        qs = [q["question"] for q in questions]
        for q, v in zip(questions, embed(qs, "query"), strict=True):
            q_vecs[q["id"]] = v
    if spec["kind"] in ("bm25", "hybrid"):
        bm25 = {c: BM25(doc_text[c]) for c in corpus}

    def order_of(q: dict) -> tuple[list[int], np.ndarray | None]:
        c = q["course"]
        n = len(chunks[c])
        if spec["kind"] == "random":
            return list(rng.permutation(n)), None
        if spec["kind"] == "bm25":
            s = bm25[c].scores(q["question"])
            return rank_by_score(s), None
        s = cosine_scores(q_vecs[q["id"]], doc_vecs[c])
        if spec["kind"] == "embed":
            return rank_by_score(s), s
        fused = reciprocal_rank_fusion(
            [rank_by_score(s), rank_by_score(bm25[c].scores(q["question"]))]
        )
        return rank_by_score(fused), s

    per_q: dict[str, dict] = {}
    for q in answerable:
        c = q["course"]
        texts = [x for _, x in chunks[c]]
        titles = [t for t, _ in chunks[c]]
        reachable = any(is_hit(x, q["evidence"]) for x in texts)
        if spec["kind"] == "random":
            # expectation over many random orderings, so the baseline has no luck in it
            ranks_draw = []
            for _ in range(RANDOM_DRAWS):
                perm = list(rng.permutation(len(texts)))
                ranks_draw.append(first_hit_rank([texts[i] for i in perm], q["evidence"]))
            rec = {
                k: float(np.mean([r is not None and r <= k for r in ranks_draw])) for k in K_VALUES
            }
            rr = float(np.mean([1.0 / r if r is not None else 0.0 for r in ranks_draw]))
            lesson5 = float(
                np.mean(
                    [
                        q["lesson"] in {titles[i] for i in rng.permutation(len(texts))[:TOP_K]}
                        for _ in range(RANDOM_DRAWS)
                    ]
                )
            )
            per_q[q["id"]] = {
                "type": q["type"],
                "recall": rec,
                "rr": rr,
                "lesson5": lesson5,
                "reachable": reachable,
            }
            continue
        order, _ = order_of(q)
        ranked = [texts[i] for i in order]
        rank = first_hit_rank(ranked, q["evidence"])
        top_lessons = {titles[i] for i in order[:TOP_K]}
        per_q[q["id"]] = {
            "type": q["type"],
            "rank": rank,
            "recall": {k: float(rank is not None and rank <= k) for k in K_VALUES},
            "rr": 1.0 / rank if rank else 0.0,
            "lesson5": float(q["lesson"] in top_lessons),
            "reachable": reachable,
        }

    ids = [q["id"] for q in answerable]
    arrays = {
        **{f"recall@{k}": np.array([per_q[i]["recall"][k] for i in ids]) for k in K_VALUES},
        "mrr": np.array([per_q[i]["rr"] for i in ids]),
        "lesson_recall@5": np.array([per_q[i]["lesson5"] for i in ids]),
    }
    metrics = {}
    for name, arr in arrays.items():
        lo, hi = bootstrap_ci(arr, seed=1)
        metrics[name] = {"value": float(arr.mean()), "ci95": [lo, hi]}
    by_type = {}
    for t in ("lexical", "paraphrase"):
        mask = np.array([per_q[i]["type"] == t for i in ids])
        by_type[t] = {
            "mrr": float(arrays["mrr"][mask].mean()),
            "recall@5": float(arrays["recall@5"][mask].mean()),
            "n": int(mask.sum()),
        }

    result = {
        "spec": {k: v for k, v in spec.items()},
        "chunks_total": sum(len(v) for v in chunks.values()),
        "unreachable_questions": int(sum(not per_q[i]["reachable"] for i in ids)),
        "metrics": metrics,
        "by_type": by_type,
        "ranks": {i: per_q[i].get("rank") for i in ids} if spec["kind"] != "random" else None,
        "_arrays": arrays,
        "_types": [per_q[i]["type"] for i in ids],
    }

    # can the top-1 similarity separate answerable from unanswerable questions?
    if spec["kind"] == "embed":
        top1 = {}
        for q in questions:
            _, s = order_of(q)
            top1[q["id"]] = float(np.max(s))
        pos = [top1[q["id"]] for q in answerable]
        neg = [top1[q["id"]] for q in unanswerable]
        result["unanswerable"] = {
            "auc_top1_similarity": auc_scores(pos, neg),
            "median_top1_answerable": float(np.median(pos)),
            "median_top1_unanswerable": float(np.median(neg)),
            "max_top1_unanswerable": float(max(neg)),
            "min_top1_answerable": float(min(pos)),
            "top1_answerable": pos,
            "top1_unanswerable": neg,
            "n_answerable": len(pos),
            "n_unanswerable": len(neg),
        }
    return result


def question_overlap(questions: list[dict]) -> dict:
    """Share of a question's content words that also occur in its evidence, by question type.

    The author wrote both the lessons and the questions, so this is measured, not assumed:
    "paraphrase" questions share fewer words with their evidence, but not none.
    """
    out = {}
    for kind in ("lexical", "paraphrase"):
        shares = []
        for q in questions:
            if q["type"] != kind:
                continue
            words = set(tokenize(q["question"]))
            evidence = set(tokenize(" ".join(q["evidence"])))
            shares.append(len(words & evidence) / len(words))
        out[kind] = {
            "mean_share": float(np.mean(shares)),
            "median_share": float(np.median(shares)),
            "n": len(shares),
        }
    return out


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--out", type=Path, default=HERE / "results" / "results.json")
    args = ap.parse_args()

    corpus, questions = load_corpus(), load_questions()
    n_ans = sum(q["type"] != "unanswerable" for q in questions)
    print(
        f"{n_ans} answerable + {len(questions) - n_ans} unanswerable questions, "
        f"{sum(len(v) for v in corpus.values())} lessons\n",
        flush=True,
    )

    results: dict[str, dict] = {}
    for spec in arm_specs():
        results[spec["name"]] = evaluate_arm(spec, corpus, questions)
        m = results[spec["name"]]["metrics"]
        print(
            f"{spec['name']:44s} R@1 {m['recall@1']['value']:.3f}  "
            f"R@3 {m['recall@3']['value']:.3f}  "
            f"R@5 {m['recall@5']['value']:.3f}  MRR {m['mrr']['value']:.3f}  "
            f"lesson R@5 {m['lesson_recall@5']['value']:.3f}  "
            f"unreachable {results[spec['name']]['unreachable_questions']}",
            flush=True,
        )

    # paired comparison against the shipped setup, then the pre-set decision rule
    base = results[SHIPPED]
    types = np.array(base["_types"])
    candidates = []
    for name, r in results.items():
        if name == SHIPPED:
            continue
        diff, (lo, hi) = paired_bootstrap(r["_arrays"]["mrr"], base["_arrays"]["mrr"], seed=2)
        d5, (lo5, hi5) = paired_bootstrap(
            r["_arrays"]["recall@5"], base["_arrays"]["recall@5"], seed=3
        )
        per_type = {
            t: float((r["_arrays"]["mrr"][types == t] - base["_arrays"]["mrr"][types == t]).mean())
            for t in ("lexical", "paraphrase")
        }
        r["vs_shipped"] = {
            "mrr_diff": diff,
            "mrr_diff_ci95": [lo, hi],
            "recall@5_diff": d5,
            "recall@5_diff_ci95": [lo5, hi5],
            "mrr_diff_by_type": per_type,
        }
        if diff >= MIN_MRR_GAIN and lo > 0 and all(v >= 0 for v in per_type.values()):
            candidates.append((diff, name))
    candidates.sort(reverse=True)
    decision = {
        "rule": "MRR gain >= 0.05, paired 95% interval above 0, "
        "and not negative for either question type",
        "shipped": SHIPPED,
        "min_mrr_gain": MIN_MRR_GAIN,
        "candidates": [{"arm": n, "mrr_diff": d} for d, n in candidates],
        "recommend_change_to": candidates[0][1] if candidates else None,
    }

    for r in results.values():
        r.pop("_arrays")
        r.pop("_types")
    report = {
        "date": datetime.date.today().isoformat(),
        "questions": {
            "answerable": n_ans,
            "unanswerable": len(questions) - n_ans,
            "lexical": sum(q["type"] == "lexical" for q in questions),
            "paraphrase": sum(q["type"] == "paraphrase" for q in questions),
        },
        "corpus": {
            "courses": len(corpus),
            "lessons": sum(len(v) for v in corpus.values()),
            "characters": sum(len(x.content) for v in corpus.values() for x in v),
        },
        "question_overlap": question_overlap(questions),
        "shipped_setup": {
            "embedding_model": "gemini-embedding-001",
            "dimensions": 768,
            "chunk_chars": SHIPPED_MAX_CHARS,
            "overlap": SHIPPED_OVERLAP,
            "title_prefix": True,
            "top_k": TOP_K,
        },
        "arms": results,
        "decision": decision,
        "environment": {"python": platform.python_version(), "numpy": np.__version__},
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"\nshipped setup: {SHIPPED}")
    if candidates:
        print(f"decision: candidate(s) pass the rule -> {[n for _, n in candidates]}")
    else:
        print("decision: no arm passes the rule -> keep the shipped setup")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
