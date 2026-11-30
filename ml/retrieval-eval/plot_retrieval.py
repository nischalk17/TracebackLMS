"""Charts for the retrieval evaluation, drawn from results/results.json:
    python plot_retrieval.py
writes results/retrieval_mrr.png (MRR by approach and chunk size) and
results/retrieval_unanswerable.png (can top-1 similarity spot unanswerable questions).
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402

HERE = Path(__file__).parent / "results"
SIZES = [300, 600, 900, 1500]
GROUPS = [
    ("bm25", "BM25 (keywords only)", "#c9b79c"),
    ("gemini-embedding-001", "gemini-embedding-001 (shipped model)", "#1F4D3A"),
    ("gemini-embedding-2", "gemini-embedding-2", "#5f9c80"),
    ("bge-small-en-v1.5", "bge-small (local, open)", "#9aa5a0"),
]


def main() -> None:
    r = json.loads((HERE / "results.json").read_text(encoding="utf-8"))
    arms = r["arms"]

    fig, ax = plt.subplots(figsize=(8.5, 4.2))
    width = 0.2
    for gi, (key, label, color) in enumerate(GROUPS):
        vals, lo, hi = [], [], []
        for size in SIZES:
            m = arms[f"{key}@{size}"]["metrics"]["mrr"]
            vals.append(m["value"])
            lo.append(m["value"] - m["ci95"][0])
            hi.append(m["ci95"][1] - m["value"])
        x = np.arange(len(SIZES)) + (gi - 1.5) * width
        ax.bar(x, vals, width, yerr=[lo, hi], color=color, capsize=2, label=label)
    rnd = arms["random@900"]["metrics"]["mrr"]["value"]
    ax.axhline(rnd, color="grey", linestyle="--", linewidth=1)
    ax.text(3.45, rnd + 0.012, "random", fontsize=7, color="grey", ha="right")
    shipped_x = SIZES.index(900) + (1 - 1.5) * width
    ax.annotate(
        "shipped",
        (shipped_x, arms["gemini-embedding-001@900"]["metrics"]["mrr"]["ci95"][1]),
        textcoords="offset points",
        xytext=(0, 6),
        ha="center",
        fontsize=7,
    )
    ax.set_xticks(range(len(SIZES)))
    ax.set_xticklabels([f"{s} chars" for s in SIZES])
    ax.set_ylim(0.2, 1.18)
    ax.set_ylabel("MRR (higher is better)")
    q = r["questions"]
    ax.set_title(
        f"Retrieval quality by approach and chunk size ({q['answerable']} questions, "
        "bars show 95% intervals)",
        fontsize=9,
    )
    ax.legend(fontsize=7, loc="upper left", ncol=2)
    plt.tight_layout()
    fig.savefig(HERE / "retrieval_mrr.png", dpi=150)
    plt.close(fig)

    u = arms["gemini-embedding-001@900"]["unanswerable"]
    fig, ax = plt.subplots(figsize=(5.2, 3.6))
    rng = np.random.default_rng(0)
    for i, (vals, label, color) in enumerate(
        [
            (u["top1_answerable"], f"answerable (n={u['n_answerable']})", "#1F4D3A"),
            (u["top1_unanswerable"], f"not covered (n={u['n_unanswerable']})", "#F26B5B"),
        ]
    ):
        ax.scatter(i + rng.uniform(-0.12, 0.12, len(vals)), vals, color=color, s=14, label=label)
    ax.set_xticks([0, 1])
    ax.set_xticklabels(["answerable", "not covered"])
    ax.set_ylabel("top-1 cosine similarity")
    ax.set_title(
        f"Shipped model: can similarity tell them apart? (AUC {u['auc_top1_similarity']:.2f})",
        fontsize=8,
    )
    plt.tight_layout()
    fig.savefig(HERE / "retrieval_unanswerable.png", dpi=150)
    print(f"wrote {HERE / 'retrieval_mrr.png'} and {HERE / 'retrieval_unanswerable.png'}")


if __name__ == "__main__":
    main()
