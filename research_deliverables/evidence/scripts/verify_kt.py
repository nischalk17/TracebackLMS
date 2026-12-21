"""Independent verification of the TracebackLMS knowledge-tracing results.

Run (from repo root):  python research_deliverables/evidence/scripts/verify_kt.py
Needs ml/knowledge-tracing/data/skill_builder_data.csv (gitignored dataset) and numpy, pandas,
scikit-learn, scipy. Writes evidence/verify_kt_output.json. Does NOT touch ml/*/results.

What it does (everything below is recomputed, nothing is copied from results.json):
 A. raw dataset statistics + data-quality checks
 B. independent plain-loop feature construction vs the vectorised build_features (leakage check)
 C. single split (seed 42): metrics recomputed from raw predictions with independent formulas
 D. NEW analysis (not in the project): student-cluster bootstrap CIs and paired differences
 E. 5-fold LR (history-only) AUC recomputed and compared to results/cv_results.json
 F. error analysis by history length / new-vs-seen skill / skill
"""
import json, sys, math
from pathlib import Path
import numpy as np, pandas as pd
from scipy.stats import rankdata
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_auc_score
from sklearn.model_selection import GroupShuffleSplit
from sklearn.preprocessing import StandardScaler

ROOT = Path(__file__).resolve().parents[3]
KT = ROOT / "ml" / "knowledge-tracing"
sys.path.insert(0, str(KT))
from difficulty import MAX_ANSWERS_PER_STUDENT, MIN_OTHER_STUDENTS, class_difficulty, loso_difficulty, map_difficulty  # noqa
from features import FEATURES, build_features, PRIOR_WEIGHT, PRIOR, RECENT_WINDOW  # noqa
from folds import make_folds  # noqa
from train import load_assistments  # noqa

out = {}
csv = KT / "data" / "skill_builder_data.csv"
raw = pd.read_csv(csv, encoding="latin-1", low_memory=False)

# ---------- A. dataset statistics ----------
a = {"raw_rows": len(raw), "raw_columns": list(raw.columns)[:12], "raw_n_columns": raw.shape[1]}
a["raw_unique_order_id"] = int(raw["order_id"].nunique())
a["raw_duplicate_order_id_rows"] = int(raw["order_id"].duplicated().sum())
a["raw_missing_skill_id_rows"] = int(raw["skill_id"].isna().sum())
a["raw_correct_values"] = {str(k): int(v) for k, v in raw["correct"].value_counts(dropna=False).items()}
a["raw_unique_students"] = int(raw["user_id"].nunique())
d = raw.dropna(subset=["skill_id"]).drop_duplicates(subset="order_id")
a["after_skill_and_dedupe_rows"] = len(d)
d = d[d["correct"].isin([0, 1])].copy()
d["skill_id"] = d["skill_id"].astype(int)
a["final_rows"] = len(d)
a["final_students"] = int(d["user_id"].nunique())
a["final_skills"] = int(d["skill_id"].nunique())
a["final_correct"] = int(d["correct"].sum())
a["final_incorrect"] = int((1 - d["correct"]).sum())
a["final_base_rate"] = float(d["correct"].mean())
per = d.groupby("user_id").size()
a["answers_per_student"] = {"min": int(per.min()), "median": float(per.median()), "mean": float(per.mean()), "max": int(per.max())}
a["students_with_lt_5_answers"] = int((per < 5).sum())
ps = d.groupby(["user_id", "skill_id"]).size()
a["student_skill_pairs"] = int(len(ps))
# is order_id a time proxy? (cannot verify: no timestamp column read by the project)
a["has_timestamp_like_column"] = [c for c in raw.columns if "time" in c.lower() or "date" in c.lower()]
a["duplicate_user_order_pairs_after_dedupe"] = int(d.duplicated(["user_id", "order_id"]).sum())
a["exact_duplicate_rows_user_skill_order_correct"] = int(d.duplicated(["user_id", "skill_id", "order_id", "correct"]).sum())
a["final_rows_per_skill"] = {"min": int(d.groupby("skill_id").size().min()), "max": int(d.groupby("skill_id").size().max())}
out["A_dataset"] = a

# ---------- B. independent feature construction ----------
data = build_features(d)
rng = np.random.default_rng(0)
sample = rng.choice(data["user_id"].unique(), 150, replace=False)
maxdiff, nchk = 0.0, 0
for u in sample:
    g = data[data["user_id"] == u]
    hist, allh = {}, []
    for _, r in g.iterrows():
        h = hist.get(r["skill_id"], [])
        n = len(h)
        sm = lambda c, t: (c + PRIOR_WEIGHT * PRIOR) / (t + PRIOR_WEIGHT)
        rec = h[-RECENT_WINDOW:]
        exp = [math.log1p(n), sm(sum(h), n), float(h[-1]) if n else 0.0, sm(sum(rec), len(rec)),
               sm(sum(allh), len(allh)), math.log1p(len(allh)), 1.0 if n else 0.0]
        got = [r[f] for f in FEATURES]
        maxdiff = max(maxdiff, max(abs(x - y) for x, y in zip(exp, got)))
        nchk += 1
        h = h + [int(r["correct"])]; hist[r["skill_id"]] = h; allh.append(int(r["correct"]))
out["B_feature_check"] = {"students_checked": len(sample), "rows_checked": nchk, "max_abs_diff_vs_build_features": maxdiff,
                          "note": "own plain-loop implementation of the 7 features, using only earlier rows of the same student"}
# order within student strictly increasing?
out["B_feature_check"]["order_id_strictly_increasing_within_student"] = bool(
    (data.groupby("user_id")["order_id"].diff().dropna() > 0).all())

# ---------- C. single split ----------
splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
tr_i, te_i = next(splitter.split(data, groups=data["user_id"]))
train, test = data.iloc[tr_i].reset_index(drop=True), data.iloc[te_i].reset_index(drop=True)
assert set(train.user_id).isdisjoint(test.user_id)
y_tr, y = train["correct"].to_numpy(), test["correct"].to_numpy()
p0 = float(y_tr.mean())
sc7 = StandardScaler().fit(train[FEATURES]); lr7 = LogisticRegression(max_iter=1000).fit(sc7.transform(train[FEATURES]), y_tr)
p_hist = lr7.predict_proba(sc7.transform(test[FEATURES]))[:, 1]
xt = np.column_stack([train[FEATURES].to_numpy(), loso_difficulty(train, p0).to_numpy()])
sc8 = StandardScaler().fit(xt); lr8 = LogisticRegression(max_iter=1000).fit(sc8.transform(xt), y_tr)
tbl = class_difficulty(train, 30, MAX_ANSWERS_PER_STUDENT, p0, np.random.default_rng(42 + 1000), min_students=MIN_OTHER_STUDENTS)
p_ship = lr8.predict_proba(sc8.transform(np.column_stack([test[FEATURES].to_numpy(), map_difficulty(test, tbl, p0)])))[:, 1]
preds = {"overall_heuristic": test["overall_rate"].to_numpy(), "skill_heuristic": test["skill_rate"].to_numpy(),
         "lr_history": p_hist, "lr_shipped_class30": p_ship}

def auc_rank(y, p):
    r = rankdata(p); n1 = y.sum(); n0 = len(y) - n1
    return float((r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))
def logloss(y, p): p = np.clip(p, 1e-6, 1 - 1e-6); return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
def brier(y, p): return float(np.mean((p - y) ** 2))
c = {"train_rows": len(train), "test_rows": len(test), "train_students": int(train.user_id.nunique()), "test_students": int(test.user_id.nunique()),
     "train_base_rate": p0, "test_base_rate": float(y.mean()), "test_correct": int(y.sum()), "test_incorrect": int(len(y) - y.sum()),
     "student_overlap": 0, "models": {}}
for k, p in preds.items():
    c["models"][k] = {"auc_rank_formula": auc_rank(y, p), "auc_sklearn": float(roc_auc_score(y, p)), "accuracy@0.5": float(((p >= 0.5) == y).mean()),
                      "log_loss": logloss(y, p), "brier": brier(y, p)}
c["models"]["majority"] = {"accuracy": float((y == (p0 >= .5)).mean()), "log_loss": logloss(y, np.full(len(y), p0)), "brier": brier(y, np.full(len(y), p0))}
out["C_single_split"] = c

# ---------- D. student-cluster bootstrap (NEW; the project's CI resamples answers, ignoring clustering) ----------
uid = test["user_id"].to_numpy()
order = np.argsort(uid, kind="stable"); uid_s = uid[order]
starts = np.r_[0, np.flatnonzero(np.diff(uid_s)) + 1]; ends = np.r_[starts[1:], len(uid_s)]
ys = y[order]; ps = {k: p[order] for k, p in preds.items()}
B = 1000; brng = np.random.default_rng(7); G = len(starts)
res = {k: [] for k in ps}; diffs = {"shipped_minus_history": [], "shipped_minus_skill_heuristic": [], "history_minus_skill_heuristic": []}
for _ in range(B):
    pick = brng.integers(0, G, G)
    idx = np.concatenate([np.arange(starts[g], ends[g]) for g in pick])
    yy = ys[idx]; a_ = {}
    for k in ps:
        a_[k] = roc_auc_score(yy, ps[k][idx]); res[k].append(a_[k])
    diffs["shipped_minus_history"].append(a_["lr_shipped_class30"] - a_["lr_history"])
    diffs["shipped_minus_skill_heuristic"].append(a_["lr_shipped_class30"] - a_["skill_heuristic"])
    diffs["history_minus_skill_heuristic"].append(a_["lr_history"] - a_["skill_heuristic"])
ci = lambda v: [float(np.percentile(v, 2.5)), float(np.percentile(v, 97.5))]
out["D_cluster_bootstrap"] = {"resamples": B, "unit": "test student (whole student resampled)", "seed": 7,
    "auc_ci95": {k: ci(v) for k, v in res.items()}, "paired_auc_diff": {k: {"mean": float(np.mean(v)), "ci95": ci(v)} for k, v in diffs.items()}}

# ---------- E. 5-fold LR history-only ----------
cvj = json.load(open(KT / "results" / "cv_results.json"))
fold_cmp = []
for k, fit_u, val_u, test_u in make_folds(data, 5, 42):
    fit = data[data.user_id.isin(fit_u)]; te = data[data.user_id.isin(test_u)]
    assert set(fit.user_id).isdisjoint(te.user_id)
    s = StandardScaler().fit(fit[FEATURES]); m = LogisticRegression(max_iter=1000).fit(s.transform(fit[FEATURES]), fit["correct"])
    auc = float(roc_auc_score(te["correct"], m.predict_proba(s.transform(te[FEATURES]))[:, 1]))
    stored = cvj["folds"][k]["models"]["logistic_regression"]["auc"]
    fold_cmp.append({"fold": k, "recomputed_auc": auc, "stored_auc": stored, "abs_diff": abs(auc - stored), "test_students": int(te.user_id.nunique()), "test_rows": len(te)})
aucs = [f["recomputed_auc"] for f in fold_cmp]
out["E_cv_logistic"] = {"folds": fold_cmp, "mean": float(np.mean(aucs)), "sd_ddof0": float(np.std(aucs)), "sd_ddof1": float(np.std(aucs, ddof=1))}

# ---------- F. error analysis (shipped model, single split) ----------
test = test.assign(p=p_ship)
def grp(df): 
    return {"n": len(df), "auc": float(roc_auc_score(df["correct"], df["p"])) if df["correct"].nunique() == 2 else None,
            "base_rate": float(df["correct"].mean()), "mean_pred": float(df["p"].mean())}
f = {}
f["new_skill_attempt(has_history=0)"] = grp(test[test.has_history == 0]); f["seen_skill(has_history=1)"] = grp(test[test.has_history == 1])
nall = np.expm1(test["log_n_overall"]).round().astype(int)
bins = [(0, 0), (1, 9), (10, 49), (50, 199), (200, 10**9)]
f["by_prior_answers_overall"] = {f"{lo}-{hi}": grp(test[(nall >= lo) & (nall <= hi)]) for lo, hi in bins}
sk = {}
for s_, g in test.groupby("skill_id"):
    if len(g) >= 300 and g["correct"].nunique() == 2: sk[int(s_)] = grp(g)
worst = sorted(sk.items(), key=lambda kv: kv[1]["auc"])[:5]; best = sorted(sk.items(), key=lambda kv: -kv[1]["auc"])[:5]
f["skills_with_>=300_test_rows"] = len(sk); f["worst5_skills_by_auc"] = worst; f["best5_skills_by_auc"] = best
f["skill_auc_range"] = [min(v["auc"] for v in sk.values()), max(v["auc"] for v in sk.values())]
# student-level AUC spread
st = [(u, roc_auc_score(g["correct"], g["p"])) for u, g in test.groupby("user_id") if len(g) >= 30 and g["correct"].nunique() == 2]
sa = np.array([x[1] for x in st]); f["per_student_auc(>=30 answers)"] = {"n_students": len(sa), "median": float(np.median(sa)), "p10": float(np.percentile(sa, 10)), "p90": float(np.percentile(sa, 90)), "share_below_0.5": float((sa < .5).mean())}
out["F_error_analysis"] = f

# also feature-availability: skill_difficulty uses training-students answers incl. later time (cross-student, non-temporal split)
(ROOT / "research_deliverables" / "evidence" / "verify_kt_output.json").write_text(json.dumps(out, indent=1, default=float), encoding="utf-8")
print(json.dumps({k: out[k] for k in ["B_feature_check", "C_single_split", "D_cluster_bootstrap", "E_cv_logistic"]}, indent=1, default=float))
