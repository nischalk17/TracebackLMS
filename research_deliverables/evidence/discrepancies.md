# Discrepancies, methodological concerns and unverifiable items

Nothing below was silently resolved. "Severity" is the auditor's judgement. Original files were not modified.

## A. Numerical or statistical findings

| ID | Finding | Evidence | Severity | Effect on conclusions |
|---|---|---|---|---|
| D1 | **Confidence intervals resample answers, not students.** `train.py:101-117` bootstraps the 57,213 test answers (200 resamples), treating answers from the same student as independent. Resampling the 833 test students (1,000 resamples, seed 7) gives much wider intervals: shipped AUC 0.7237 (0.709 to 0.740) vs the reported 0.719 to 0.727; history-only 0.7120 (0.697 to 0.729) vs 0.707 to 0.717; skill heuristic 0.689 (0.674 to 0.706) vs 0.685 to 0.694. | `evidence/verify_kt_output.json` D_cluster_bootstrap; `train.py:101-117`; `ml/README.md:23` documents the answer-level resampling | Medium | The headline ordering survives: paired student-cluster difference shipped minus history-only is +0.0116 (0.0095 to 0.0137); shipped minus best heuristic +0.0347 (0.0316 to 0.0380). But "the interval does not overlap the best baseline's" (`ml/README.md:47`, deck slide 5 notes) is not a valid argument; the old deck's wording is replaced in the refined deck. |
| D2 | Fold "sd" is population (ddof=0) 0.0039 for logistic regression; sample sd (ddof=1) is 0.0043. Both round to 0.004. | `verify_cv_retrieval_output.json` | Trivial | None. Report which is used. The sd is spread across folds, not a CI. |
| D3 | **Same test folds reused throughout (adaptive analysis).** The skill-difficulty feature was proposed after the DKT/ablation results on the same 5 test folds, then the single-split model was retrained on it and its results are reported on a split that overlaps those folds' students (seed 42 split vs 5-fold assignment are different partitions of the same 4,163 students). No untouched final test set exists. | `ml/README.md:131-148, 154`, `skill_difficulty_experiment.py` docstring | Medium (methodological) | Reported gains may be mildly optimistic; the 0.01/0.005 thresholds were stated as pre-set but were chosen after seeing the ablation (the README labels the ablation "exploratory"). |
| D4 | The README "shipped" row (AUC 0.724) is the first of three random class draws; the in-app value and the exported `heldOut.auc` is the mean over 3 draws (0.7234). Both are documented. | `results.json` `skill_difficulty`; `train.py:205-207` | None (documented) | Quote 0.723 or 0.724 consistently with a source. |
| D5 | Fold-level `class_30` gains are reported to 4 decimals and agree with the recomputed values (+0.0068 to +0.0099, mean +0.0091). Ablation numbers (52% of the gap, "most" by difficulty) recompute (52.2%; difficulty gives 82% of the one-hot gain, 43% of the full gap). | `verify_cv_retrieval_output.json` | None | Verified. |

## B. Items I could not verify

| ID | Item | Why unverified |
|---|---|---|
| U1 | GRU/DKT numbers (cv_results.json, ablations GRU 60-epoch run) and the claim "re-runs match within 0.0021" | Requires PyTorch and about 15 minutes of CPU; not run (no approval requested). Only arithmetic on stored fold results was verified. |
| U2 | Backend unit (77), e2e (85) and frontend (109) test counts in `TEST_REPORT.md` | Node dependencies/Postgres not installed here; not re-run. ML tests were re-run: 39 passed, 1 skipped (the 4 PyTorch tests are one skipped module), consistent with "39 + 4 = 43". |
| U3 | Retrieval arms other than the shipped one; embeddings/API behaviour | Would need a Gemini API key (paid/quota). Shipped arm recomputed from stored ranks only. Corpus size (27,371 chars) not recounted. |
| U4 | Chronological meaning of `order_id` | No timestamp is used by the pipeline. In this file `order_id` is strictly increasing within each student after sorting, which is circular. The dataset documentation should be checked. |
| U5 | Dataset provenance/version | `ml/README.md` says it is the corrected 2009-2010 skill builder file. My recount (401,756 raw rows, 346,860 unique order_id, 4,163 students after filtering) matches published descriptions of the corrected release found by web search, but the file's SHA-256 is recorded only now (`dataset_sha256.txt`). |
| U6 | Existing deck/README claims about live deployment, incidents (Gemini region refusal), and "Re-run on 2026-12-07" | Operational facts outside the repository evidence. |
| U7 | Authorship split between the author and an AI assistant | Disclosed in the project; not verifiable from files. |

## C. Methodological concerns (not numerical errors)

1. **Domain and protocol mismatch.** Training is ASSISTments skill-builder (adaptive repetition until a mastery rule); serving is multiple-choice quizzes with few items per skill. The negative coefficients on count features are plausibly skill-builder dynamics (README hypothesis, untested).
2. **Train/serve feature difference.** Training `overall_rate` spans all skills in the dataset; the LMS restricts a student's overall history to the current course (`mastery.service.ts:44-56`). Not evaluated.
3. **No temporal or cross-dataset split.** Student-level splitting avoids student leakage; the class feature in training uses other students' answers irrespective of calendar time.
4. **Aggregation.** Metrics are pooled over interactions, so students with many answers dominate (median 20 answers per student, max 1,061). Per-student AUC (343 students with at least 30 answers) has median 0.62 and 12% of students below 0.5 (new analysis, `F_error_analysis`).
5. **Baselines.** No BKT, PFA/AFM, or tuned logistic regression. "Logistic regression" uses default C.
6. **Class imbalance.** Base rate 0.658; the project reports AUC/log loss/Brier alongside accuracy and states the majority floor (good).
7. **Duplicates and missing values.** Duplicates handled (de-duplicated by `order_id`; zero remaining duplicate user/order pairs). Missing skill ids dropped (63,755 raw rows). No other missing-value handling is needed for the four columns used.
8. **Retrieval benchmark.** AI-written corpus and questions, a single author review, 19 arms with no multiplicity correction, saturated at the top, no answer-quality evaluation.

## D. Repository housekeeping

- `research_deliverables/research_evidence/` (BabelInject files) pre-existed in the untracked folder and concerns a different project. It was left untouched and not used.
- No script that generates `Traceback-LMS-slides.pptx` exists in the repository; `SLIDES.md` is the content plan. The refined deck is therefore built by a new script (`research_deliverables/scripts/build_deck.py`); the original is untouched.
