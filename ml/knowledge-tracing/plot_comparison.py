"""Bar chart of held-out AUC (with 95% bootstrap interval) for every model.

Reads results/results.json written by train.py, so the chart always matches the
published numbers:
    python plot_comparison.py
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

LABELS = {
    "majority_class": "Majority class",
    "overall_accuracy_heuristic": "Overall accuracy",
    "skill_accuracy_heuristic": "Skill accuracy",
    "logistic_regression": "Logistic regression\n(history only)",
    "logistic_regression_skill_difficulty": "Logistic + skill\ndifficulty (shipped)",
}


def main() -> None:
    here = Path(__file__).parent / "results"
    report = json.loads((here / "results.json").read_text(encoding="utf-8"))
    names = list(LABELS)
    aucs = [report["models"][n]["auc"] for n in names]
    errs = [
        [report["models"][n]["auc"] - report["models"][n]["auc_ci95"][0] for n in names],
        [report["models"][n]["auc_ci95"][1] - report["models"][n]["auc"] for n in names],
    ]
    colors = ["#9aa5a0"] * 4 + ["#1F4D3A"]

    fig, ax = plt.subplots(figsize=(7.5, 3.8))
    ax.bar([LABELS[n] for n in names], aucs, yerr=errs, color=colors, capsize=4)
    for i, a in enumerate(aucs):
        ax.text(i, a + 0.012, f"{a:.3f}", ha="center", fontsize=8)
    ax.axhline(0.5, color="grey", linestyle="--", linewidth=1)
    ax.set_ylim(0.4, 0.8)
    plt.xticks(fontsize=7)
    ax.set_ylabel("AUC on held-out students")
    ax.set_title(
        f"{report['test_students']} test students, {report['test_rows']:,} answers",
        fontsize=9,
    )
    plt.tight_layout()
    fig.savefig(here / "model_comparison.png", dpi=150)
    print(f"wrote {here / 'model_comparison.png'}")


if __name__ == "__main__":
    main()
