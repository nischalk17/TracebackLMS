"""EXPLORATORY follow-up to compare_models.py (not part of its decision rule).

Run after seeing the cross-validation result, to understand it:
  1. Is the DKT's lead over logistic regression just "it knows WHICH skill is asked"?
     -> logistic regression + skill identity (one-hot, and a skill-difficulty feature),
        on the same 5 student-level folds.
  2. Was the skill-agnostic GRU undertrained (it hit the 20-epoch cap in most folds)?
     -> same GRU with up to 60 epochs on fold 0 only.

    python ablations.py --data data/skill_builder_data.csv
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import torch
from features import FEATURES, build_features
from sequence_models import AgnosticGRU, Windows, predict, train_model
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.preprocessing import StandardScaler
from train import load_assistments


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawTextHelpFormatter)
    ap.add_argument("--data", type=Path, required=True)
    ap.add_argument("--cv-results", type=Path, default=Path("results/cv_results.json"))
    ap.add_argument("--out", type=Path, default=Path("results/ablations.json"))
    ap.add_argument("--seed", type=int, default=42)
    ap.add_argument("--folds", type=int, default=5)
    args = ap.parse_args()

    cv = json.loads(args.cv_results.read_text(encoding="utf-8"))
    data = build_features(load_assistments(args.data))
    skill_index = {int(s): i for i, s in enumerate(sorted(data["skill_id"].unique()))}
    n_skills = len(skill_index)

    # same student-to-fold assignment as compare_models.py
    users = np.random.default_rng(args.seed).permutation(data["user_id"].unique())
    fold_of = {u: i % args.folds for i, u in enumerate(users)}

    rows = []
    for k in range(args.folds):
        test_users = users[[fold_of[u] == k for u in users]]
        train_users = users[[fold_of[u] != k for u in users]]
        rng = np.random.default_rng(args.seed + k)
        train_users = rng.permutation(train_users)
        n_val = max(1, int(0.1 * len(train_users)))
        val_users, fit_users = train_users[:n_val], train_users[n_val:]

        def part(us):
            return data[data["user_id"].isin(set(us))].reset_index(drop=True)

        fit, val, test = part(fit_users), part(val_users), part(test_users)
        y_fit, y_test = fit["correct"].to_numpy(), test["correct"].to_numpy()

        def sid(d):
            return d["skill_id"].map(skill_index).to_numpy()

        # skill difficulty = smoothed mean correctness of the skill in the TRAINING students
        sk = fit.groupby("skill_id")["correct"].agg(["sum", "count"])
        base_rate = float(y_fit.mean())
        diff = ((sk["sum"] + 2 * base_rate) / (sk["count"] + 2)).to_dict()

        def with_difficulty(d, diff=diff, base_rate=base_rate):
            return np.column_stack(
                [d[FEATURES].to_numpy(), d["skill_id"].map(diff).fillna(base_rate).to_numpy()]
            )

        def with_onehot(d):
            oh = np.zeros((len(d), n_skills))
            oh[np.arange(len(d)), sid(d)] = 1.0
            return np.column_stack([d[FEATURES].to_numpy(), oh])

        res = {}
        for name, build in (
            ("logistic_regression", lambda d: d[FEATURES].to_numpy()),
            ("logistic_plus_skill_difficulty", with_difficulty),
            ("logistic_plus_skill_onehot", with_onehot),
        ):
            sc = StandardScaler().fit(build(fit))
            clf = LogisticRegression(max_iter=2000).fit(sc.transform(build(fit)), y_fit)
            res[name] = float(
                roc_auc_score(y_test, clf.predict_proba(sc.transform(build(test)))[:, 1])
            )

        # the reproduced baseline must equal the one in cv_results.json (same split)
        ref = cv["folds"][k]["models"]["logistic_regression"]["auc"]
        assert abs(res["logistic_regression"] - ref) < 1e-9, (
            "fold split differs from compare_models"
        )

        if k == 0:
            scaler = StandardScaler().fit(fit[FEATURES])
            mean = torch.tensor(scaler.mean_, dtype=torch.float32)
            scale = torch.tensor(scaler.scale_, dtype=torch.float32)
            w_fit, w_val, w_test = (Windows(d, skill_index, 100) for d in (fit, val, test))
            for w in (w_fit, w_val, w_test):
                w.standardise(mean, scale)
            model, best_epoch, _ = train_model(
                AgnosticGRU(32), w_fit, w_val, seed=args.seed + k, epochs=60, patience=5
            )
            p = predict(model, w_test)
            m = w_test.mask.numpy()
            res["gru_skill_agnostic_60_epochs"] = float(roc_auc_score(w_test.y.numpy()[m], p[m]))
            res["gru_60_epochs_best_epoch"] = best_epoch

        rows.append({"fold": k, **res})
        print(f"fold {k}: " + "  ".join(f"{n} {v:.4f}" for n, v in res.items()), flush=True)

    def mean(key):
        return float(np.mean([r[key] for r in rows]))

    summary = {
        key: mean(key)
        for key in (
            "logistic_regression",
            "logistic_plus_skill_difficulty",
            "logistic_plus_skill_onehot",
        )
    }
    out = {
        "note": "exploratory, run after seeing cv_results.json; not part of the decision rule",
        "folds": rows,
        "mean_auc": summary,
        "cv_reference_mean_auc": {n: cv["summary"][n]["auc_mean"] for n in cv["summary"]},
    }
    args.out.write_text(json.dumps(out, indent=2), encoding="utf-8")
    print("\nmean AUC over folds:")
    for n, v in summary.items():
        print(f"  {n:34s} {v:.4f}")
    print(f"wrote {args.out}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
