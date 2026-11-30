"""Chart of 5-fold cross-validated AUC for every model, from results/cv_results.json and
results/ablations.json (so it always matches the published numbers):
    python plot_cv.py

Dark bars can be used in the LMS. Hatched bars need ASSISTments skill ids, which the LMS
does not have, so they are reference points only. Error bars are +-1 standard deviation
across the 5 folds (the two ablation bars show the mean only: they were not re-run
with per-fold spread in the summary).
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from matplotlib.patches import Patch  # noqa: E402

# (key, label, source, usable in the LMS)
BARS = [
    ("majority_class", "Majority\nclass", "cv", True),
    ("overall_accuracy_heuristic", "Overall\naccuracy", "cv", True),
    ("skill_accuracy_heuristic", "Skill\naccuracy", "cv", True),
    ("logistic_regression", "Logistic\n(history only)", "cv", True),
    ("gru_skill_agnostic", "GRU\n(no skill ids)", "cv", True),
    ("logistic_plus_skill_difficulty", "Logistic +\nskill difficulty", "abl", False),
    ("logistic_plus_skill_onehot", "Logistic +\nskill one-hot", "abl", False),
    ("dkt_skill_ids", "DKT\n(skill ids)", "cv", False),
]


def main() -> None:
    here = Path(__file__).parent / "results"
    cv = json.loads((here / "cv_results.json").read_text(encoding="utf-8"))
    abl = json.loads((here / "ablations.json").read_text(encoding="utf-8"))

    fig, ax = plt.subplots(figsize=(9, 4))
    for i, (key, _label, src, usable) in enumerate(BARS):
        if src == "cv":
            mean, sd = cv["summary"][key]["auc_mean"], cv["summary"][key]["auc_sd"]
        else:
            mean, sd = abl["mean_auc"][key], 0.0
        color = "#1F4D3A" if key == "logistic_regression" else ("#9aa5a0" if usable else "#d7ddd9")
        ax.bar(
            i,
            mean,
            yerr=sd if sd else None,
            color=color,
            capsize=3,
            hatch=None if usable else "//",
            edgecolor="#5c6762",
            linewidth=0.6,
        )
        ax.text(i, mean + 0.01, f"{mean:.3f}", ha="center", fontsize=8)
    ax.axhline(0.5, color="grey", linestyle="--", linewidth=1)
    ax.set_xticks(range(len(BARS)))
    ax.set_xticklabels([b[1] for b in BARS], fontsize=7.5)
    ax.set_ylim(0.45, 0.8)
    ax.set_ylabel("AUC, mean over 5 folds")
    ax.set_title(
        f"Student-level 5-fold cross-validation "
        f"({cv['students']:,} students, {cv['rows']:,} answers)",
        fontsize=9,
    )
    ax.legend(
        handles=[
            Patch(facecolor="#9aa5a0", edgecolor="#5c6762", label="usable in the LMS"),
            Patch(
                facecolor="#d7ddd9",
                edgecolor="#5c6762",
                hatch="//",
                label="needs skill ids (reference only)",
            ),
        ],
        loc="upper left",
        fontsize=8,
    )
    plt.tight_layout()
    fig.savefig(here / "cv_comparison.png", dpi=150)
    print(f"wrote {here / 'cv_comparison.png'}")


if __name__ == "__main__":
    main()
