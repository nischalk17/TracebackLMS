"""Checks headline numbers used in the deck/report against the evidence JSON. Run from repo root."""
import json
from pathlib import Path
R = Path(__file__).resolve().parents[3]; E = R/"research_deliverables/evidence"
k = json.load(open(E/"verify_kt_output.json")); c = json.load(open(E/"verify_cv_retrieval_output.json")); res = json.load(open(R/"ml/knowledge-tracing/results/results.json"))
M = k["C_single_split"]["models"]; D = k["D_cluster_bootstrap"]
checks = [
 ("rows 283,105", 283105, k["A_dataset"]["final_rows"], 0), ("students 4,163", 4163, k["A_dataset"]["final_students"], 0), ("skills 112", 112, k["A_dataset"]["final_skills"], 0),
 ("raw rows", 401756, k["A_dataset"]["raw_rows"], 0), ("unique order_id", 346860, k["A_dataset"]["raw_unique_order_id"], 0), ("dup rows", 54896, k["A_dataset"]["raw_duplicate_order_id_rows"], 0), ("missing skill", 63755, k["A_dataset"]["raw_missing_skill_id_rows"], 0),
 ("correct", 186322, k["A_dataset"]["final_correct"], 0), ("incorrect", 96783, k["A_dataset"]["final_incorrect"], 0),
 ("test students 833", 833, k["C_single_split"]["test_students"], 0), ("test rows 57,213", 57213, k["C_single_split"]["test_rows"], 0), ("test correct 37,626", 37626, k["C_single_split"]["test_correct"], 0), ("train rows 225,892", 225892, k["C_single_split"]["train_rows"], 0),
 ("shipped AUC .724", .724, M["lr_shipped_class30"]["auc_sklearn"], .0005), ("LR AUC .712", .712, M["lr_history"]["auc_sklearn"], .0005), ("skill heur .689", .689, M["skill_heuristic"]["auc_sklearn"], .0005), ("overall heur .673", .673, M["overall_heuristic"]["auc_sklearn"], .0005),
 ("shipped logloss .564", .564, M["lr_shipped_class30"]["log_loss"], .0005), ("shipped brier .190", .190, M["lr_shipped_class30"]["brier"], .0005), ("majority logloss .643", .643, M["majority"]["log_loss"], .0005),
 ("cluster CI lo .709", .709, D["auc_ci95"]["lr_shipped_class30"][0], .0005), ("cluster CI hi .740", .740, D["auc_ci95"]["lr_shipped_class30"][1], .0005),
 ("paired gain +.012", .0116, D["paired_auc_diff"]["shipped_minus_history"]["mean"], .0005), ("paired lo .010", .0095, D["paired_auc_diff"]["shipped_minus_history"]["ci95"][0], .0005), ("paired hi .014", .0137, D["paired_auc_diff"]["shipped_minus_history"]["ci95"][1], .0005),
 ("CV LR .714", .714, c["cv"]["logistic_regression"]["mean"], .0005), ("CV GRU .720", .720, c["cv"]["gru_skill_agnostic"]["mean"], .0005), ("CV DKT .747", .747, c["cv"]["dkt_skill_ids"]["mean"], .0005),
 ("GRU gain mean .0059", .0059, c["cv"]["gru_skill_agnostic"]["gain_vs_lr"]["mean"], .00005), ("GRU gain min .0053", .0053, c["cv"]["gru_skill_agnostic"]["gain_vs_lr"]["min"], .00005), ("GRU gain max .0066", .0066, c["cv"]["gru_skill_agnostic"]["gain_vs_lr"]["max"], .00005),
 ("class30 gain .0091", .0091, c["skill_difficulty"]["class_30"]["mean"], .00005), ("class10 gain .0034", .0034, c["skill_difficulty"]["class_10"]["mean"], .00005), ("class100 .0124", .0124, c["skill_difficulty"]["class_100"]["mean"], .00005), ("all .0143", .0143, c["skill_difficulty"]["all"]["mean"], .00005),
 ("recall@5 .979", .979, c["retrieval_shipped"]["recall@5"], .0005), ("mrr .919", .919, c["retrieval_shipped"]["mrr"], .0005),
 ("per-student median .62", .62, k["F_error_analysis"]["per_student_auc(>=30 answers)"]["median"], .005), ("share<0.5 12%", .12, k["F_error_analysis"]["per_student_auc(>=30 answers)"]["share_below_0.5"], .005),
 ("skill AUC min .52", .52, k["F_error_analysis"]["skill_auc_range"][0], .005), ("skill AUC max .83", .83, k["F_error_analysis"]["skill_auc_range"][1], .005),
]
bad = 0
for n, claimed, actual, tol in checks:
    ok = abs(claimed - actual) <= tol + 1e-12
    bad += (not ok)
    print(("OK  " if ok else "FAIL"), n, claimed, round(actual, 5))
print("failures:", bad, "of", len(checks))
