"""Recompute CV summaries and retrieval metrics from stored per-fold / per-question outputs.
Run from repo root: python research_deliverables/evidence/scripts/verify_cv_retrieval.py"""
import json, numpy as np
from pathlib import Path
R = Path(__file__).resolve().parents[3]
cv = json.load(open(R/"ml/knowledge-tracing/results/cv_results.json"))
out = {"cv": {}, "sd": {}}
models = ["majority_class","overall_accuracy_heuristic","skill_accuracy_heuristic","logistic_regression","gru_skill_agnostic","dkt_skill_ids"]
for m in models:
    a = [f["models"][m]["auc"] for f in cv["folds"]]
    out["cv"][m] = {"fold_auc": a, "mean": float(np.mean(a)), "sd_ddof0": float(np.std(a)), "sd_ddof1": float(np.std(a, ddof=1)),
                    "mean_logloss": float(np.mean([f["models"][m]["log_loss"] for f in cv["folds"]])),
                    "mean_acc": float(np.mean([f["models"][m]["accuracy"] for f in cv["folds"]])),
                    "mean_brier": float(np.mean([f["models"][m]["brier"] for f in cv["folds"]]))}
lr = np.array(out["cv"]["logistic_regression"]["fold_auc"])
for m in ["gru_skill_agnostic","dkt_skill_ids"]:
    d = np.array(out["cv"][m]["fold_auc"]) - lr
    out["cv"][m]["gain_vs_lr"] = {"per_fold": d.tolist(), "min": float(d.min()), "max": float(d.max()), "mean": float(d.mean())}
sd = json.load(open(R/"ml/knowledge-tracing/results/skill_difficulty.json"))
arms = {}
for arm in ["class_10","class_30","class_100","all"]:
    g = [f["arms"][arm]["auc"] - f["baseline"]["auc"] for f in sd["folds"]]
    ll = [f["baseline"]["log_loss"] - f["arms"][arm]["log_loss"] for f in sd["folds"]]
    arms[arm] = {"auc_gain_per_fold": g, "mean": float(np.mean(g)), "min": float(min(g)), "max": float(max(g)),
                 "logloss_improvement_per_fold": ll, "logloss_mean_impr": float(np.mean(ll)),
                 "mean_auc": float(np.mean([f["arms"][arm]["auc"] for f in sd["folds"]]))}
arms["baseline_mean_auc"] = float(np.mean([f["baseline"]["auc"] for f in sd["folds"]]))
arms["difficulty_coef_range"] = [min(f["difficulty_coefficient_standardised"] for f in sd["folds"]), max(f["difficulty_coefficient_standardised"] for f in sd["folds"])]
out["skill_difficulty"] = arms
ab = json.load(open(R/"ml/knowledge-tracing/results/ablations.json"))
out["ablation_mean_auc"] = ab["mean_auc"]
gap = ab["cv_reference_mean_auc"]["dkt_skill_ids"] - ab["mean_auc"]["logistic_regression"]
out["ablation_gap_closed_by_onehot"] = (ab["mean_auc"]["logistic_plus_skill_onehot"] - ab["mean_auc"]["logistic_regression"]) / gap
out["ablation_gap_closed_by_difficulty"] = (ab["mean_auc"]["logistic_plus_skill_difficulty"] - ab["mean_auc"]["logistic_regression"]) / gap
# retrieval
rj = json.load(open(R/"ml/retrieval-eval/results/results.json"))
out["retrieval_arm_keys"] = [k for k in rj.keys()]
arms_r = rj.get("arms", rj)
ship = None
for k, v in arms_r.items():
    if isinstance(v, dict) and "ranks" in v and "gemini-embedding-001@900" == k: ship = v
if ship is None:
    out["retrieval_note"] = "shipped arm not found under key gemini-embedding-001@900; keys: " + str(list(arms_r.keys())[:30])
else:
    ranks = ship["ranks"]; n = len(ranks)
    rr = [1/r if r else 0 for r in ranks.values()]
    out["retrieval_shipped"] = {"n": n, "recall@1": sum(1 for r in ranks.values() if r and r<=1)/n, "recall@3": sum(1 for r in ranks.values() if r and r<=3)/n,
        "recall@5": sum(1 for r in ranks.values() if r and r<=5)/n, "mrr": float(np.mean(rr)), "misses_at5": [k for k,r in ranks.items() if not r or r>5],
        "stored": {m: ship["metrics"][m]["value"] for m in ship["metrics"]}}
    # bootstrap CI of MRR over questions (own implementation, seed 1)
    b = np.random.default_rng(1); arr = np.array(rr)
    bs = [arr[b.integers(0,n,n)].mean() for _ in range(2000)]
    out["retrieval_shipped"]["mrr_ci95_own_bootstrap"] = [float(np.percentile(bs,2.5)), float(np.percentile(bs,97.5))]
json.dump(out, open(R/"research_deliverables/evidence/verify_cv_retrieval_output.json","w"), indent=1, default=float)
print(json.dumps(out, indent=1, default=float)[:6500])
