"""Does a skill-difficulty feature improve the shipped logistic model, and does it survive
the small classes an LMS actually has?

    python skill_difficulty_experiment.py --data data/skill_builder_data.csv

Same 5 student-level folds as compare_models.py (the baseline must reproduce its logistic
AUC exactly; the script asserts this).

Training: difficulty is computed leave-one-student-out from the training students, so a
student's own answers never feed their own feature.
Evaluation: test students are scored with difficulty from
  - "all": every training student (best case), and
  - classes of 10, 30 and 100 students, counting each student's first 5 answers on the
    skill (a quiz asks a few questions per skill), drawn at random 3 times per fold.
The coefficient is learned from accurate difficulty and applied to noisy difficulty on
purpose: that is the deployment situation.

DECISION RULE, fixed before running. The feature goes into the shipped model only if ALL hold:
  1. "all": AUC beats the baseline by >= 0.01 in EVERY fold.
  2. class of 30: AUC beats the baseline by >= 0.005 in EVERY fold (mean of the 3 draws).
  3. class of 30: log loss is no worse than the baseline in EVERY fold (mean of the 3 draws),
     because the UI shows the number as a percentage.
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
from difficulty import K, class_difficulty, loso_difficulty, map_difficulty, pool_difficulty
from features import FEATURES, build_features
from folds import make_folds
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import brier_score_loss, log_loss, roc_auc_score
from sklearn.preprocessing import StandardScaler
from train import load_assistments

CLASS_SIZES = (10, 30, 100)
MAX_ANSWERS = 5
DRAWS = 3
MIN_GAIN_ALL = 0.01
MIN_GAIN_CLASS30 = 0.005


def score(y: np.ndarray, p: np.ndarray) -> dict:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return {
        "auc": float(roc_auc_score(y, p)),
        "log_loss": float(log_loss(y, p)),
        "brier": float(brier_score_loss(y, p)),
    }


def mean_scores(items: list[dict]) -> dict:
    return {k: float(np.mean([i[k] for i in items])) for k in items[0]}


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--cv-results", type=Path, default=Path("results/cv_results.json"))
    ap.add_argument("--out", type=Path, default=Path("results/skill_difficulty.json"))
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--folds", type=int, default=5)
    args = ap.parse_args()

    cv = json.loads(args.cv_results.read_text(encoding="utf-8"))
    data = build_features(load_assistments(args.data))

    folds = []
    for k, fit_users, _val_users, test_users in make_folds(data, args.folds, args.seed):
        fit = data[data["user_id"].isin(set(fit_users))].reset_index(drop=True)
        test = data[data["user_id"].isin(set(test_users))].reset_index(drop=True)
        y_fit, y_test = fit["correct"].to_numpy(), test["correct"].to_numpy()
        p0 = float(y_fit.mean())

        # baseline: the shipped features only
        sc0 = StandardScaler().fit(fit[FEATURES])
        base = LogisticRegression(max_iter=2000).fit(sc0.transform(fit[FEATURES]), y_fit)
        baseline = score(y_test, base.predict_proba(sc0.transform(test[FEATURES]))[:, 1])
        ref = cv["folds"][k]["models"]["logistic_regression"]["auc"]
        assert abs(baseline["auc"] - ref) < 1e-9, "baseline differs from compare_models.py"

        # with difficulty: trained on leave-one-student-out difficulty
        x_fit = np.column_stack([fit[FEATURES].to_numpy(), loso_difficulty(fit, p0).to_numpy()])
        sc1 = StandardScaler().fit(x_fit)
        model = LogisticRegression(max_iter=2000).fit(sc1.transform(x_fit), y_fit)

        def evaluate(table: dict, model=model, sc1=sc1, test=test, y_test=y_test, p0=p0) -> dict:
            x = np.column_stack([test[FEATURES].to_numpy(), map_difficulty(test, table, p0)])
            return score(y_test, model.predict_proba(sc1.transform(x))[:, 1])

        arms = {"all": evaluate(pool_difficulty(fit, p0))}
        for n in CLASS_SIZES:
            draws = []
            for d in range(DRAWS):
                rng = np.random.default_rng(args.seed + 1000 * k + 10 * n + d)
                draws.append(evaluate(class_difficulty(fit, n, MAX_ANSWERS, p0, rng)))
            arms[f"class_{n}"] = mean_scores(draws)

        folds.append(
            {
                "fold": k,
                "baseline": baseline,
                "arms": arms,
                "difficulty_coefficient_standardised": float(model.coef_[0][-1]),
            }
        )
        line = "  ".join(f"{a} {s['auc']:.4f}" for a, s in arms.items())
        print(f"fold {k}: baseline {baseline['auc']:.4f}  {line}", flush=True)

    def per_fold(arm: str, metric: str, sign: float = 1.0) -> list[float]:
        return [sign * (f["arms"][arm][metric] - f["baseline"][metric]) for f in folds]

    gain_all = per_fold("all", "auc")
    gain_30 = per_fold("class_30", "auc")
    # baseline minus arm: positive means log loss IMPROVED (it is a lower-is-better metric)
    ll_improvement_30 = per_fold("class_30", "log_loss", -1.0)
    rule = {
        "1_all_auc_gain_ge_0.01_every_fold": all(g >= MIN_GAIN_ALL for g in gain_all),
        "2_class30_auc_gain_ge_0.005_every_fold": all(g >= MIN_GAIN_CLASS30 for g in gain_30),
        "3_class30_log_loss_not_worse_every_fold": all(g >= 0 for g in ll_improvement_30),
    }
    summary = {
        "baseline": mean_scores([f["baseline"] for f in folds]),
        **{a: mean_scores([f["arms"][a] for f in folds]) for a in folds[0]["arms"]},
    }
    report = {
        "data_source": "assistments-2009-2010-skill-builder",
        "design": {
            "feature": "skill difficulty = smoothed accuracy of OTHER students on the skill",
            "smoothing_pseudo_answers": K,
            "training": "leave-one-student-out difficulty from the training students",
            "class_sizes": list(CLASS_SIZES),
            "answers_counted_per_student_per_skill": MAX_ANSWERS,
            "random_classes_per_fold": DRAWS,
            "folds": args.folds,
            "seed": args.seed,
        },
        "folds": folds,
        "mean_over_folds": summary,
        "auc_gain_per_fold": {
            "all": gain_all,
            **{f"class_{n}": per_fold(f"class_{n}", "auc") for n in CLASS_SIZES},
        },
        "log_loss_improvement_per_fold": {
            "all": per_fold("all", "log_loss", -1.0),
            **{f"class_{n}": per_fold(f"class_{n}", "log_loss", -1.0) for n in CLASS_SIZES},
        },
        "decision": {
            "rule": "all three conditions must hold",
            "min_gain_all": MIN_GAIN_ALL,
            "min_gain_class30": MIN_GAIN_CLASS30,
            "conditions": rule,
            "add_feature_to_shipped_model": bool(all(rule.values())),
        },
        "environment": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scikit-learn": sklearn.__version__,
        },
    }
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\nmean over folds (AUC / log loss):")
    for name, s in summary.items():
        print(f"  {name:10s} {s['auc']:.4f} / {s['log_loss']:.4f}")
    for arm in ("all", *(f"class_{n}" for n in CLASS_SIZES)):
        g = report["auc_gain_per_fold"][arm]
        print(f"  gain {arm:10s} min {min(g):+.4f}  mean {np.mean(g):+.4f}  max {max(g):+.4f}")
    for name, ok in rule.items():
        print(f"  {name}: {ok}")
    verdict = report["decision"]["add_feature_to_shipped_model"]
    print(f"add the feature to the shipped model: {verdict}")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
