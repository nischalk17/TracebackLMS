# Claims registry

Status key: **VERIFIED** (recomputed by me from raw data or stored per-item outputs), **VERIFIED-ARITHMETIC** (recomputed from stored fold/summary outputs, experiment not re-run), **COPIED** (read from a result file, not independently recomputed), **UNSUPPORTED** (no evidence in the repository), **NOT-CLAIMED** (must not be claimed).

| # | Claim | Source | Status | Notes |
|---|---|---|---|---|
| 1 | 283,105 answers, 4,163 students, 112 skills after cleaning | `results.json`; `verify_kt_output.json` A | VERIFIED | Recounted from raw CSV |
| 2 | Raw file has 401,756 rows, 346,860 unique order_id | `verify_kt_output.json` A | VERIFIED | New; not in project docs |
| 3 | Base rate correct 0.658 (186,322 correct / 96,783 incorrect) | same | VERIFIED | |
| 4 | Test split: 3,330 train / 833 test students, 57,213 test answers | `results.json`; `verify_kt_output.json` C | VERIFIED | zero student overlap asserted and re-asserted |
| 5 | Shipped model held-out AUC 0.724 (single split, class of 30, draw 1); mean of 3 draws 0.723 | `results.json` | VERIFIED | Re-ran `train.py`; bit-identical outputs |
| 6 | History-only LR AUC 0.712; skill heuristic 0.689; overall heuristic 0.673; majority 0.5 | same | VERIFIED | Independent rank-formula AUC |
| 7 | 95% CI 0.719-0.727 for shipped AUC | `results.json` | VERIFIED as computed, **MISLEADING** | Resamples answers; student-cluster CI 0.709-0.740 (discrepancy D1) |
| 8 | "Improvement is not noise" because intervals do not overlap | `ml/README.md:47` | PARTLY SUPPORTED | Conclusion holds under paired cluster bootstrap (+0.0116, 0.0095-0.0137) on this split; argument as stated is invalid |
| 9 | 5-fold LR AUC 0.714 +- 0.004 | `cv_results.json` | VERIFIED | Fold AUCs re-fit from data, exact |
| 10 | GRU 0.720, gain +0.0053 to +0.0066 (mean +0.0059) | `cv_results.json` | VERIFIED-ARITHMETIC | Not retrained |
| 11 | DKT 0.747, gain +0.031 to +0.036 | same | VERIFIED-ARITHMETIC | needs skill ids |
| 12 | Skill-difficulty gain (class 10/30/100/all) = +0.0034/+0.0091/+0.0124/+0.0143 | `skill_difficulty.json` | VERIFIED-ARITHMETIC | |
| 13 | Skill identity closes about 52% of LR-DKT gap | `ablations.json` | VERIFIED-ARITHMETIC | exploratory by author |
| 14 | Features use only earlier answers of the same student | `features.py` | VERIFIED | Plain-loop reimplementation, 150 students, 10,482 rows, max diff 0 |
| 15 | No student leakage across split | `train.py:171`, `folds.py` | VERIFIED | |
| 16 | No temporal leakage | README pitfalls | NOT CLAIMED | Only within-student ordering is controlled; no temporal split |
| 17 | Calibration close to diagonal; lowest decile 0.26 vs 0.23 | `results.json` | COPIED | |
| 18 | Retrieval: shipped Recall@5 0.979, MRR 0.919, 47/48 | `retrieval-eval/results/results.json` | VERIFIED-ARITHMETIC | Recomputed from per-question ranks; the miss is `net14` |
| 19 | Other retrieval arms' MRR/CIs; "no arm passed the rule" | same | COPIED | Embeddings not re-run |
| 20 | BM25 statistically indistinguishable from the shipped setup | same | COPIED | diff -0.019 (-0.087 to +0.050) |
| 21 | Top-1 similarity separates unanswerable questions (AUC 0.986, n=12) | retrieval README | COPIED | exploratory |
| 22 | Answers are faithful to retrieved passages | none | UNSUPPORTED | Not evaluated |
| 23 | System improves learning / outcomes | none | NOT-CLAIMED | No study |
| 24 | Model valid for computer-science content / LMS cohorts | none | UNSUPPORTED | "Validation on LMS data: not done" (`ml/README.md:19`) |
| 25 | Novelty / state of the art | none | NOT-CLAIMED | Literature not systematically reviewed |
| 26 | Test counts 77 / 85 / 109 / 43 | `TEST_REPORT.md` | COPIED (ML 39 passed + 1 skipped re-run) | |
| 27 | LMS roles: student, instructor, admin; instructor approval | code | VERIFIED by reading | `user.entity.ts`, `auth/`, `admin/` |
| 28 | Assistant pipeline: chunk 900/120, gemini-embedding-001 (768 dims), top 5 cosine, temp 0.2, quota 30/day | code | VERIFIED by reading | `assistant.service.ts`, `chunker.ts`, `llm.provider.ts:17-18,147` |
| 29 | Per-student AUC median 0.62; 12% below 0.5 (343 students with >=30 answers) | `verify_kt_output.json` F | VERIFIED (new) | single split |
| 30 | Skill-level AUC range 0.52-0.83 across 48 skills with >=300 test answers | same | VERIFIED (new) | |
