"""AUC gain of the skill-difficulty feature over the shipped model, per fold, by how many
students the difficulty was estimated from. Reads results/skill_difficulty.json:
    python plot_skill_difficulty.py
"""

from __future__ import annotations

import json
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402

ARMS = [
    ("class_10", "Class of 10"),
    ("class_30", "Class of 30"),
    ("class_100", "Class of 100"),
    ("all", "All training\nstudents"),
]


def main() -> None:
    here = Path(__file__).parent / "results"
    r = json.loads((here / "skill_difficulty.json").read_text(encoding="utf-8"))
    gains = r["auc_gain_per_fold"]
    conds = r["decision"]

    fig, ax = plt.subplots(figsize=(7, 3.8))
    for i, (key, _label) in enumerate(ARMS):
        g = gains[key]
        mean = sum(g) / len(g)
        ax.bar(i, mean, color="#1F4D3A" if key in ("class_30", "all") else "#9aa5a0", width=0.6)
        ax.scatter([i] * len(g), g, color="black", s=12, zorder=3)
        ax.text(i, max(g) + 0.0006, f"{mean:+.4f}", ha="center", fontsize=8)
    ax.axhline(0, color="grey", linewidth=1)
    ax.hlines(
        conds["min_gain_class30"],
        0.6,
        1.4,
        color="#F26B5B",
        linestyle="--",
        label="bar: class of 30",
    )
    ax.hlines(conds["min_gain_all"], 2.6, 3.4, color="#F26B5B", linestyle="--", label="bar: all")
    ax.set_xticks(range(len(ARMS)))
    ax.set_xticklabels([a[1] for a in ARMS], fontsize=8)
    ax.set_ylabel("AUC gain over shipped model")
    ax.set_title("Skill difficulty: gain per fold (dots) and mean (bar)", fontsize=9)
    ax.legend(fontsize=8, loc="upper left")
    plt.tight_layout()
    fig.savefig(here / "skill_difficulty.png", dpi=150)
    print(f"wrote {here / 'skill_difficulty.png'}")


if __name__ == "__main__":
    main()
