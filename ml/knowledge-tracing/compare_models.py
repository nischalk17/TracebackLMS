"""5-fold cross-validation over STUDENTS: baselines, logistic regression, GRU, DKT.

    pip install -r ../requirements-dl.txt
    python compare_models.py --data data/skill_builder_data.csv

Decision rule, fixed BEFORE running (so the result cannot be bent afterwards):
    A sequence model replaces logistic regression in the app only if its AUC beats
    logistic regression by at least MIN_GAIN in ALL folds, AND it is deployable in the
    LMS (needs no ASSISTments skill ids). Otherwise logistic regression stays.

Folds split students, never rows, so no student is in both train and test. Within each
training set, 10% of students are held out as a validation set for early stopping; the
test fold is touched once per model.
"""

from __future__ import annotations

import argparse
import json
import platform
import sys
import time
from pathlib import Path

import numpy as np
import pandas as pd
import sklearn
import torch
from features import FEATURES, build_features
from sequence_models import DKT, AgnosticGRU, Windows, predict, train_model
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, brier_score_loss, log_loss, roc_auc_score
from sklearn.preprocessing import StandardScaler
from train import load_assistments

MIN_GAIN = 0.01


def score(y: np.ndarray, p: np.ndarray) -> dict:
    p = np.clip(p, 1e-6, 1 - 1e-6)
    return {
        "auc": float(roc_auc_score(y, p)),
        "accuracy": float(accuracy_score(y, p >= 0.5)),
        "log_loss": float(log_loss(y, p)),
        "brier": float(brier_score_loss(y, p)),
    }


def run_fold(data: pd.DataFrame, skill_index: dict, train_users, test_users, args, seed: int):
    rng = np.random.default_rng(seed)
    train_users = rng.permutation(train_users)
    n_val = max(1, int(0.1 * len(train_users)))
    val_users, fit_users = train_users[:n_val], train_users[n_val:]

    def part(users):
        return data[data["user_id"].isin(set(users))].reset_index(drop=True)

    fit, val, test = part(fit_users), part(val_users), part(test_users)
    y_test = test["correct"].to_numpy()
    out: dict[str, dict] = {}

    out["majority_class"] = score(y_test, np.full(len(y_test), fit["correct"].mean()))
    out["majority_class"]["auc"] = 0.5
    out["overall_accuracy_heuristic"] = score(y_test, test["overall_rate"].to_numpy())
    out["skill_accuracy_heuristic"] = score(y_test, test["skill_rate"].to_numpy())

    scaler = StandardScaler().fit(fit[FEATURES])
    clf = LogisticRegression(max_iter=1000).fit(scaler.transform(fit[FEATURES]), fit["correct"])
    out["logistic_regression"] = score(
        y_test, clf.predict_proba(scaler.transform(test[FEATURES]))[:, 1]
    )

    mean = torch.tensor(scaler.mean_, dtype=torch.float32)
    scale = torch.tensor(scaler.scale_, dtype=torch.float32)
    w_fit, w_val, w_test = (Windows(d, skill_index, args.window) for d in (fit, val, test))
    for w in (w_fit, w_val, w_test):
        w.standardise(mean, scale)

    models = {
        "gru_skill_agnostic": AgnosticGRU(args.hidden),
        "dkt_skill_ids": DKT(len(skill_index), args.hidden * 2),
    }
    for name, model in models.items():
        t0 = time.time()
        model, best_epoch, val_auc = train_model(
            model, w_fit, w_val, seed=seed, epochs=args.epochs, patience=3
        )
        p = predict(model, w_test)
        m = w_test.mask.numpy()
        res = score(w_test.y.numpy()[m], p[m])
        res.update(
            {"best_epoch": best_epoch, "val_auc": val_auc, "seconds": round(time.time() - t0, 1)}
        )
        out[name] = res
    return out, {
        "train_students": len(fit_users),
        "val_students": len(val_users),
        "test_students": len(test_users),
    }


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--folds", type=int, default=5)
    ap.add_argument("--hidden", type=int, default=32)
    ap.add_argument("--window", type=int, default=100)
    ap.add_argument("--epochs", type=int, default=20)
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--out", type=Path, default=Path("results/cv_results.json"))
    args = ap.parse_args()

    data = build_features(load_assistments(args.data))
    skills = sorted(data["skill_id"].unique())
    skill_index = {int(s): i for i, s in enumerate(skills)}

    users = np.random.default_rng(args.seed).permutation(data["user_id"].unique())
    fold_of = {u: i % args.folds for i, u in enumerate(users)}
    fold_ids = data["user_id"].map(fold_of)

    folds = []
    for k in range(args.folds):
        test_users = users[[fold_of[u] == k for u in users]]
        train_users = users[[fold_of[u] != k for u in users]]
        assert set(test_users).isdisjoint(train_users)
        res, sizes = run_fold(data, skill_index, train_users, test_users, args, args.seed + k)
        folds.append({"fold": k, **sizes, "test_rows": int((fold_ids == k).sum()), "models": res})
        line = "  ".join(f"{n.split('_')[0]} {m['auc']:.3f}" for n, m in res.items())
        print(f"fold {k}: {line}", flush=True)

    names = list(folds[0]["models"])
    summary = {}
    for n in names:
        aucs = np.array([f["models"][n]["auc"] for f in folds])
        summary[n] = {
            "auc_mean": float(aucs.mean()),
            "auc_sd": float(aucs.std(ddof=1)),
            "auc_per_fold": aucs.tolist(),
            "accuracy_mean": float(np.mean([f["models"][n]["accuracy"] for f in folds])),
            "log_loss_mean": float(np.mean([f["models"][n]["log_loss"] for f in folds])),
            "brier_mean": float(np.mean([f["models"][n]["brier"] for f in folds])),
        }
    base = np.array(summary["logistic_regression"]["auc_per_fold"])
    decision = {
        "min_gain_auc": MIN_GAIN,
        "rule": "beat logistic by >= min_gain in ALL folds and need no skill ids",
    }
    for n in ("gru_skill_agnostic", "dkt_skill_ids"):
        gain = np.array(summary[n]["auc_per_fold"]) - base
        decision[n] = {
            "gain_per_fold": gain.tolist(),
            "gain_mean": float(gain.mean()),
            "wins_all_folds_by_min_gain": bool((gain >= MIN_GAIN).all()),
            "deployable_in_lms": n == "gru_skill_agnostic",
        }
    decision["ship_sequence_model"] = bool(
        decision["gru_skill_agnostic"]["wins_all_folds_by_min_gain"]
    )

    report = {
        "data_source": "assistments-2009-2010-skill-builder",
        "rows": int(len(data)),
        "students": int(data["user_id"].nunique()),
        "skills": len(skill_index),
        "cv": {"kind": "student-level k-fold", "folds": args.folds, "seed": args.seed},
        "training": {
            "hidden": args.hidden,
            "window": args.window,
            "max_epochs": args.epochs,
            "early_stopping": "patience 3 on validation AUC (10% of training students)",
        },
        "folds": folds,
        "summary": summary,
        "decision": decision,
        "environment": {
            "python": platform.python_version(),
            "numpy": np.__version__,
            "pandas": pd.__version__,
            "scikit-learn": sklearn.__version__,
            "torch": torch.__version__,
        },
    }
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print(f"\n{'model':28s} AUC mean +- sd (per-fold)")
    for n, s in summary.items():
        print(f"{n:28s} {s['auc_mean']:.3f} +- {s['auc_sd']:.3f}")
    for n in ("gru_skill_agnostic", "dkt_skill_ids"):
        d = decision[n]
        print(
            f"{n}: gain over logistic {d['gain_mean']:+.4f}, wins every fold by >= {MIN_GAIN}: "
            f"{d['wins_all_folds_by_min_gain']}"
        )
    print(f"ship a sequence model: {decision['ship_sequence_model']}")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
