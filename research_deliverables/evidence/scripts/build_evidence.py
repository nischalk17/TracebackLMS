"""Builds evidence/verified_results.csv and figures/*.png from the project result files plus
verify_kt_output.json / verify_cv_retrieval_output.json. Run from repo root after the two verify scripts."""
import json, csv, hashlib
from pathlib import Path
import numpy as np
import matplotlib; matplotlib.use("Agg")
import matplotlib.pyplot as plt
R = Path(__file__).resolve().parents[3]; E = R/"research_deliverables/evidence"; F = R/"research_deliverables/figures"
ml = R/"ml/knowledge-tracing/results"
res = json.load(open(ml/"results.json")); cv = json.load(open(ml/"cv_results.json")); sdj = json.load(open(ml/"skill_difficulty.json"))
vk = json.load(open(E/"verify_kt_output.json")); vc = json.load(open(E/"verify_cv_retrieval_output.json"))
rj = json.load(open(R/"ml/retrieval-eval/results/results.json"))
sha = hashlib.sha256(open(R/"ml/knowledge-tracing/data/skill_builder_data.csv","rb").read()).hexdigest()
(E/"dataset_sha256.txt").write_text(f"ml/knowledge-tracing/data/skill_builder_data.csv sha256 {sha}\n")
A = vk["A_dataset"]; C = vk["C_single_split"]
DS = "ASSISTments 2009-2010 skill builder"; VER = "local skill_builder_data.csv, sha256 "+sha[:12]+"... (provenance per ml/README.md; corrected release)"
cols = "experiment,dataset,dataset_version,n_students,n_skills,n_interactions,n_correct,n_incorrect,n_features,model,training_config,validation_config,test_config,split_method,metric,value,ci_low,ci_high,ci_method,n_seeds,baseline,source_file,source_location,calculation_method,verification_status,limitations".split(",")
rows = []
def add(**k):
    r = {c: "" for c in cols}; r.update(k); rows.append(r)
SS = dict(dataset=DS, dataset_version=VER, n_students=A["final_students"], n_skills=A["final_skills"], n_interactions=A["final_rows"], n_correct=A["final_correct"], n_incorrect=A["final_incorrect"])
dsrows = [("raw_rows",A["raw_rows"]),("raw_unique_order_id",A["raw_unique_order_id"]),("raw_missing_skill_rows",A["raw_missing_skill_id_rows"]),("raw_duplicate_order_id_rows",A["raw_duplicate_order_id_rows"]),("final_rows",A["final_rows"]),("final_students",A["final_students"]),("final_skills",A["final_skills"]),("final_correct",A["final_correct"]),("final_incorrect",A["final_incorrect"]),("final_base_rate_correct",round(A["final_base_rate"],4))]
for m,v in dsrows:
    add(experiment="dataset_statistics", **SS, metric=m, value=v, source_file="research_deliverables/evidence/verify_kt_output.json", source_location="A_dataset", calculation_method="independent pandas recount from raw CSV (verify_kt.py)", verification_status="VERIFIED (recomputed; matches ml/README.md and results.json)", limitations="order_id assumed chronological; no timestamp used")
split = dict(training_config="LogisticRegression(max_iter=1000) default C, StandardScaler fit on train", validation_config="none (no tuning)", test_config=f"{C['test_students']} students, {C['test_rows']} interactions, {C['test_correct']} correct / {C['test_incorrect']} incorrect", split_method="student-level GroupShuffleSplit test_size=0.2 random_state=42; assert no overlap")
names = {"majority_class":("Majority class",0,"-"),"overall_accuracy_heuristic":("Overall-accuracy heuristic (no fit)",0,"Majority class"),"skill_accuracy_heuristic":("Skill-accuracy heuristic (no fit)",0,"Majority class"),
 "logistic_regression":("Logistic regression, 7 history features",7,"Skill-accuracy heuristic"),"logistic_regression_skill_difficulty":("Logistic regression + skill difficulty (class of 30, draw 1) = shipped",8,"LR 7 features"),"logistic_regression_skill_difficulty_best_case":("LR + skill difficulty from all training students (best case, not deployable)",8,"LR 7 features")}
clus = vk["D_cluster_bootstrap"]["auc_ci95"]; ckey = {"overall_accuracy_heuristic":"overall_heuristic","skill_accuracy_heuristic":"skill_heuristic","logistic_regression":"lr_history","logistic_regression_skill_difficulty":"lr_shipped_class30"}
for k,(nm,nf,base) in names.items():
    m = res["models"][k]
    for met in ["auc","accuracy","log_loss","brier"]:
        lo=hi=ci=""
        if met=="auc" and k in ("overall_accuracy_heuristic","skill_accuracy_heuristic","logistic_regression","logistic_regression_skill_difficulty","logistic_regression_skill_difficulty_best_case"):
            lo,hi = m["auc_ci95"]; ci="project: 200-sample bootstrap over test ANSWERS (ignores student clustering)"
        add(experiment="single_split_seed42", **SS, n_features=nf, model=nm, **split, metric=met, value=round(m[met],4), ci_low=round(lo,4) if lo!="" else "", ci_high=round(hi,4) if hi!="" else "", ci_method=ci, n_seeds=1, baseline=base,
            source_file="ml/knowledge-tracing/results/results.json", source_location=f"models.{k}.{met}", calculation_method="copied; AUC/logloss/Brier reproduced exactly by re-running train.py and by independent formulas (verify_kt.py C)", verification_status="VERIFIED (recomputed, held-out students)", limitations="single split; test fold also used to pick design (see discrepancies D3); LMS-domain not validated")
    if k in ckey:
        lo,hi = clus[ckey[k]]
        add(experiment="single_split_seed42_cluster_CI", **SS, n_features=nf, model=nm, **split, metric="auc", value=round(m["auc"],4), ci_low=round(lo,4), ci_high=round(hi,4), ci_method="NEW (this audit): 1000-resample bootstrap of whole test students, seed 7", n_seeds=1, baseline=base, source_file="research_deliverables/evidence/verify_kt_output.json", source_location="D_cluster_bootstrap.auc_ci95."+ckey[k], calculation_method="verify_kt.py section D", verification_status="VERIFIED (new recalculation)", limitations="percentile bootstrap; one split; shipped row = draw 1 of 3 class draws")
for k,v in vk["D_cluster_bootstrap"]["paired_auc_diff"].items():
    add(experiment="single_split_paired_difference", **SS, model=k, **split, metric="auc_difference", value=round(v["mean"],4), ci_low=round(v["ci95"][0],4), ci_high=round(v["ci95"][1],4), ci_method="NEW: paired student-cluster bootstrap, 1000 resamples", n_seeds=1, source_file="research_deliverables/evidence/verify_kt_output.json", source_location="D_cluster_bootstrap.paired_auc_diff."+k, calculation_method="verify_kt.py section D", verification_status="VERIFIED (new recalculation)", limitations="single split")
sd = res["skill_difficulty"]
add(experiment="single_split_seed42", **SS, n_features=8, model="LR + skill difficulty, mean over 3 class draws (value shown in UI)", **split, metric="auc", value=round(sd["mean_over_draws"]["auc"],4), n_seeds=3, ci_method="none (per-draw AUCs %s)"%[round(x,4) for x in sd["auc_per_draw"]], baseline="LR 7 features", source_file="ml/knowledge-tracing/results/results.json", source_location="skill_difficulty.mean_over_draws.auc", calculation_method="copied; reproduced by rerun", verification_status="VERIFIED (recomputed)", limitations="3 random classes only")
fold_info = dict(split_method="5-fold student-level CV, seed 42 (folds.py); 10% of training students held out as validation (used only by GRU/DKT early stopping)", training_config="LR: 90% of non-test students; GRU hidden 32, window 100, <=20 epochs, patience 3; DKT skill ids", validation_config="333 students per fold (GRU/DKT early stopping only)", test_config="~833 students per fold (each student tested once)")
for m in ["majority_class","overall_accuracy_heuristic","skill_accuracy_heuristic","logistic_regression","gru_skill_agnostic","dkt_skill_ids"]:
    c = vc["cv"][m]
    add(experiment="cv5_model_comparison", **SS, n_features={"logistic_regression":7,"gru_skill_agnostic":"7 + GRU state","dkt_skill_ids":"skill ids"}.get(m,0), model=m, **fold_info, metric="auc_mean_over_5_folds", value=round(c["mean"],4), ci_method=f"none; sd over folds ddof0={c['sd_ddof0']:.4f}, ddof1={c['sd_ddof1']:.4f}; fold values {[round(x,4) for x in c['fold_auc']]}", n_seeds=1, baseline="logistic_regression", source_file="ml/knowledge-tracing/results/cv_results.json", source_location="folds[*].models."+m+".auc", calculation_method="mean of stored fold AUCs recomputed (verify_cv_retrieval.py); LR fold AUCs also recomputed from data (verify_kt.py E, exact)", verification_status="VERIFIED (LR, heuristics recomputed from data); GRU/DKT arithmetic verified, NOT retrained", limitations="neural nets: 1 seed/fold, untuned; folds share one dataset; fold sd is not a CI")
for m in ["gru_skill_agnostic","dkt_skill_ids"]:
    g = vc["cv"][m]["gain_vs_lr"]
    add(experiment="cv5_model_comparison", **SS, model=m+" minus logistic", **fold_info, metric="auc_gain_mean", value=round(g["mean"],4), ci_low=round(g["min"],4), ci_high=round(g["max"],4), ci_method="min/max over 5 folds (a range, NOT a CI)", n_seeds=1, baseline="logistic_regression", source_file="ml/knowledge-tracing/results/cv_results.json", source_location="folds", calculation_method="verify_cv_retrieval.py", verification_status="VERIFIED (arithmetic)", limitations="decision rule +0.01 every fold set by author before run")
for arm,lab in [("class_10","class of 10"),("class_30","class of 30"),("class_100","class of 100"),("all","all training students (best case)")]:
    a = vc["skill_difficulty"][arm]
    add(experiment="cv5_skill_difficulty", **SS, n_features=8, model="LR + skill difficulty, "+lab, **{**fold_info,"training_config":"LR, difficulty leave-one-student-out from training students; test difficulty simulated from classes (3 random draws/fold)"}, metric="auc_gain_over_history_only_mean", value=round(a["mean"],4), ci_low=round(a["min"],4), ci_high=round(a["max"],4), ci_method="min/max over 5 folds (range, not CI)", n_seeds=3, baseline="LR 7 features", source_file="ml/knowledge-tracing/results/skill_difficulty.json", source_location=f"folds[*].arms.{arm}.auc", calculation_method="verify_cv_retrieval.py", verification_status="VERIFIED (arithmetic on stored fold results; not re-run end to end)", limitations="classes simulated from ASSISTments, not real cohorts; adopted after seeing DKT/ablation results on same folds")
for k,v in vc["ablation_mean_auc"].items():
    add(experiment="cv5_ablation_exploratory", **SS, model=k, **fold_info, metric="auc_mean_over_5_folds", value=round(v,4), baseline="logistic_regression", source_file="ml/knowledge-tracing/results/ablations.json", source_location="mean_auc."+k, calculation_method="copied; mean recomputed", verification_status="VERIFIED (arithmetic); exploratory by author's label", limitations="run after seeing cv results; post hoc")
rs = vc["retrieval_shipped"]
RS = dict(dataset="3 courses x 6 lessons written for evaluation (27,371 chars), 48 answerable + 12 unanswerable questions", dataset_version="ml/retrieval-eval/corpus + questions.json (2026-11-30 run)", n_students="n/a", n_skills="n/a", n_interactions=48, n_features="n/a", split_method="no training; retrieval benchmark", test_config="top-5 cosine within course; hit = passage contains whole evidence string")
for met in ["recall@1","recall@3","recall@5","mrr"]:
    add(experiment="retrieval_shipped_gemini001_900", **RS, model="gemini-embedding-001, 900 chars, title prepended", metric=met, value=round(rs[met],4), ci_low=round(rs["mrr_ci95_own_bootstrap"][0],4) if met=="mrr" else "", ci_high=round(rs["mrr_ci95_own_bootstrap"][1],4) if met=="mrr" else "", ci_method="own 2000-resample bootstrap over questions (MRR only); project reports 0.859-0.969", n_seeds="n/a (embeddings cached)", baseline="random order; BM25", source_file="ml/retrieval-eval/results/results.json", source_location="arms.gemini-embedding-001@900.ranks", calculation_method="recomputed from stored per-question ranks (verify_cv_retrieval.py)", verification_status="VERIFIED from stored ranks; embeddings/API NOT re-run", limitations="small, saturated, single-author synthetic benchmark; retrieval only, answer faithfulness not evaluated")
arms = rj["arms"]
for k in ["random","bm25@900","bge-small-en-v1.5@900","gemini-embedding-001@300","gemini-embedding-001@600","gemini-embedding-001@1500","gemini-embedding-2@900"]:
    pass
retr = {}
for k,v in arms.items():
    if "metrics" in v: retr[k] = v["metrics"]["mrr"]
for k,m in retr.items():
    add(experiment="retrieval_arms", **RS, model=k, metric="mrr", value=round(m["value"],4), ci_low=round(m["ci95"][0],4), ci_high=round(m["ci95"][1],4), ci_method="project: bootstrap over questions", baseline="shipped gemini-embedding-001@900", source_file="ml/retrieval-eval/results/results.json", source_location=f"arms.{k}.metrics.mrr", calculation_method="copied (shipped arm recomputed from ranks)", verification_status="COPIED from result file (only shipped arm recomputed)", limitations="19 arms compared; no multiplicity correction")
with open(E/"verified_results.csv","w",newline="",encoding="utf-8") as f:
    w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); w.writerows(rows)
print(len(rows),"rows;", "arms:", list(retr)[:25])
# ---------------- figures ----------------
G="#1f6f5c"; GR="#9aa5a0"; plt.rcParams.update({"font.size":10,"axes.spines.top":False,"axes.spines.right":False})
labs=["Majority\nclass","Overall-acc.\nheuristic","Skill-acc.\nheuristic","LR history\n(7 feat.)","LR + class\nfeature (8)"]
keys=["majority_class","overall_accuracy_heuristic","skill_accuracy_heuristic","logistic_regression","logistic_regression_skill_difficulty"]
v=[res["models"][k]["auc"] for k in keys]; ck=[None,"overall_heuristic","skill_heuristic","lr_history","lr_shipped_class30"]
fig,ax=plt.subplots(figsize=(7.5,4)); x=np.arange(5)
ax.bar(x,v,color=[GR]*4+[G],width=.6)
for i,k in enumerate(ck):
    if k: lo,hi=clus[k]; ax.errorbar(i,v[i],yerr=[[v[i]-lo],[hi-v[i]]],color="k",capsize=4,lw=1.2)
    ax.text(i,.505,f"{v[i]:.3f}",ha="center",color="w" if i!=0 else "k",fontsize=9,fontweight="bold")
ax.set_xticks(x,labs); ax.set_ylim(.5,.76); ax.set_ylabel("Held-out AUC (833 test students, 57,213 answers)")
ax.set_title("Single student-level split (seed 42). Error bars: 95% student-cluster bootstrap (this audit)",fontsize=9); ax.axhline(.5,color="grey",lw=.6)
plt.tight_layout(); plt.savefig(F/"fig_auc_single_split.png",dpi=170); plt.close()
ms=["overall_accuracy_heuristic","skill_accuracy_heuristic","logistic_regression","gru_skill_agnostic","dkt_skill_ids"]
ln=["Overall-acc.","Skill-acc.","LR history","GRU (no skill ids)","DKT (skill ids)"]
fig,ax=plt.subplots(figsize=(7.5,4))
for i,m in enumerate(ms):
    f_=vc["cv"][m]["fold_auc"]; ax.bar(i,np.mean(f_),color=G if m=="logistic_regression" else GR,width=.6); ax.scatter([i]*5,f_,color="k",s=10,zorder=3)
    ax.text(i,.652,f"{np.mean(f_):.3f}",ha="center",fontsize=9,fontweight="bold",color="w")
ax.set_xticks(range(5),ln,fontsize=8.5); ax.set_ylim(.65,.77); ax.set_ylabel("AUC (dots = 5 folds)"); ax.set_title("5-fold student-level CV. DKT cannot run in the LMS (needs skill ids)",fontsize=9)
plt.tight_layout(); plt.savefig(F/"fig_cv_auc.png",dpi=170); plt.close()
fig,ax=plt.subplots(figsize=(7.5,4)); arms_=["class_10","class_30","class_100","all"]; lb=["Class of 10","Class of 30","Class of 100","All training\nstudents"]
for i,a in enumerate(arms_):
    g=vc["skill_difficulty"][a]["auc_gain_per_fold"]; ax.bar(i,np.mean(g),color=G if a=="class_30" else GR,width=.6); ax.scatter([i]*5,g,color="k",s=10,zorder=3)
ax.axhline(0,color="k",lw=.8); ax.set_xticks(range(4),lb); ax.set_ylabel("AUC gain over history-only LR"); ax.set_title("Class-based skill-difficulty feature, 5-fold CV (simulated classes)",fontsize=9)
plt.tight_layout(); plt.savefig(F/"fig_difficulty_gain.png",dpi=170); plt.close()
fe=vk["F_error_analysis"]; b=fe["by_prior_answers_overall"]; ks=list(b); 
fig,ax=plt.subplots(figsize=(7.5,3.8)); au=[b[k]["auc"] for k in ks]; ax.bar(range(len(ks)),au,color=GR,width=.6)
for i,k in enumerate(ks): ax.text(i,.51,f"n={b[k]['n']:,}",ha="center",fontsize=8,color="w")
ax.set_xticks(range(len(ks)),["0","1-9","10-49","50-199","200+"]); ax.set_ylim(.5,.76); ax.set_xlabel("Student's previous answers (any skill) before the predicted answer"); ax.set_ylabel("AUC within bin"); ax.set_title("Shipped model, held-out test answers: AUC by history length",fontsize=9)
plt.tight_layout(); plt.savefig(F/"fig_error_history.png",dpi=170); plt.close()
sel=["random@900","bm25@900","bge-small-en-v1.5@900","gemini-embedding-001@300","gemini-embedding-001@600","gemini-embedding-001@900","gemini-embedding-001@1500","gemini-embedding-2@900"]
sel=[s for s in sel if s in retr]
fig,ax=plt.subplots(figsize=(7.5,4)); 
for i,s in enumerate(sel):
    m=retr[s]; ax.bar(i,m["value"],color=G if s=="gemini-embedding-001@900" else GR,width=.6); ax.errorbar(i,m["value"],yerr=[[m["value"]-m["ci95"][0]],[m["ci95"][1]-m["value"]]],color="k",capsize=3)
ax.set_xticks(range(len(sel)),[s.replace("gemini-embedding-","gem").replace("bge-small-en-v1.5","bge-small") for s in sel],rotation=30,ha="right",fontsize=8); ax.set_ylabel("MRR (48 questions)"); ax.set_ylim(0,1.05); ax.set_title("Retrieval MRR, 95% bootstrap over questions (benchmark nearly saturated)",fontsize=9)
plt.tight_layout(); plt.savefig(F/"fig_retrieval_mrr.png",dpi=170); plt.close()
json.dump({k:{"value":v["value"],"ci":v["ci95"]} for k,v in retr.items()}, open(E/"retrieval_mrr_arms.json","w"), indent=1)
