# TracebackLMS: Skill-Agnostic Mastery Estimation and a Course-Grounded Study Assistant in a Learning Management System

*Technical research report (draft). Written for: academic reviewers and prospective supervisors. No comprehensive research report existed in the repository (only `README.md`, `ml/README.md`, `ml/retrieval-eval/README.md`, `TEST_REPORT.md` and an unparsed project-report PDF), so this report was generated from audited evidence. Every number is traceable to `evidence/verified_results.csv`. Status of results: **preliminary offline evidence**.*

## Abstract
TracebackLMS is a web-based learning management system for computer-science courses in which instructors tag quiz questions with skills, students see a per-skill mastery estimate, and an assistant answers questions from course text. We describe the system and two offline evaluations. For mastery, we predict whether a student's next answer on a skill is correct from the student's own answer history, without skill identifiers, and add one class-level feature (how other students do on the skill). On the ASSISTments 2009-2010 skill-builder data (283,105 answers, 4,163 students, 112 skills), a student-level split gives held-out AUC 0.724 for logistic regression with the class feature, versus 0.712 without it and 0.689 for the best accuracy heuristic (833 test students; student-cluster bootstrap 95% interval for the shipped model 0.709 to 0.740). Five-fold student-level cross-validation gives 0.714 for history-only logistic regression, 0.720 for a skill-agnostic GRU (+0.006, below a pre-set +0.01 adoption bar) and 0.747 for a DKT that needs skill ids. A simulated class of 30 students adds +0.009 AUC. For the assistant, retrieval finds the evidence passage in the top 5 for 47 of 48 questions on a small AI-written benchmark. We do not evaluate answer faithfulness, transfer to computer-science content, or any learning outcome, and we claim no novelty.

**Keywords:** knowledge tracing; student performance prediction; mastery estimation; learning analytics; retrieval-augmented generation; learning management system.

## 1. Introduction
Quiz scores do not reveal which skill a learner missed. Knowledge-tracing models estimate skill mastery from response histories (Corbett & Anderson, 1994), and deep variants such as DKT (Piech et al., 2015) are widely studied, but several comparisons show that well-featured logistic regression is competitive, particularly on moderate-sized data (Gervet et al., 2020). Meanwhile, general LLM tutors can answer from memory rather than from a course. TracebackLMS explores a deployable middle path and reports what was and was not measured.

## 2. Educational motivation and problem statement
Motivation: skill-level feedback and course-grounded help. Problem: estimate per-skill mastery without an external skill taxonomy and with small classes, and answer course questions from course text. Mastery is operationalised as the predicted probability that the next answer on the skill is correct (`ml/knowledge-tracing/features.py:1-13`); this is a prediction, not a measurement of competence.

## 3. Research questions
RQ1 skill-agnostic prediction for unseen students versus heuristics; RQ2 whether a GRU justifies serving (pre-set rule: +0.01 AUC in every fold); RQ3 whether a class-level difficulty feature helps under small-class estimation; RQ4 whether retrieval finds the evidence passage. (Reconstructed from the repository's decision rules.) No question concerns learning outcomes.

## 4. Related work (verification status in section 27)
Bayesian knowledge tracing models skill acquisition with a latent-state model (Corbett & Anderson, 1994). Logistic knowledge-tracing models such as Performance Factors Analysis use counts of prior successes and failures (Pavlik et al., 2009), which resemble this project's history features. DKT (Piech et al., 2015) applies recurrent networks; reproduction work on ASSISTments 2009-2010 found that data duplication inflated reported gains (Xiong et al., 2016, venue to confirm), a problem this pipeline avoids by de-duplicating on `order_id`. Gervet et al. (2020) compare approaches across nine datasets. Retrieval-augmented generation (Lewis et al., 2020) underlies the assistant design. Literature on RAG for education, interpretable KT and learning-analytics dashboards is not yet reviewed (queries in the Writing Guide, section 9).

## 5. Research gap
The project gap is practical: a skill-agnostic, deployable model for a new LMS with small classes. **Novelty relative to existing work is not established**; the features are close to established count/rate features.

## 6. Proposed methodology and system architecture
Offline Python pipeline trains and evaluates; the exported logistic regression runs as a dot product in the NestJS API; passages are embedded and ranked in the API; React front end. See audit section 2-4 for file-level evidence. Architecture: `README.md` "Architecture"; deck slide 5.

## 7. Learning management system
Three roles (student, instructor, admin with instructor approval); courses with text/video/PDF modules; one multiple-choice quiz per course with per-question skill tags, explanations and a reveal policy; progress tracking; instructor analytics; course Q&A. Every quiz answer is stored per question with the skill (`backend/src/entities/quiz.entity.ts:134-175`). The LMS was tested by the project's own unit/e2e suites (counts from `TEST_REPORT.md`, not re-run here), not by learners in a study.

## 8. Retrieval-based study assistant
Implemented: paragraph-aware chunking (900 characters, 120 overlap for oversized paragraphs), `gemini-embedding-001` (768 dimensions) with the lesson title prepended, jsonb storage in PostgreSQL, cosine ranking within a course (top 5), a Gemini generation model (temperature 0.2) instructed to answer only from numbered passages with citations or to say the topic is not covered, source display with cited flags, and per-user daily quotas. Evaluated: retrieval only (section 16.5). Not evaluated: answer faithfulness, correctness, latency, adversarial prompts.

## 9. Knowledge tracing methodology
Next-answer prediction. For each answer, features are computed from earlier answers of that student (seven features) plus a class-level skill-difficulty feature. A logistic regression on standardised features outputs the mastery probability. Alternatives compared offline: heuristics, a skill-agnostic GRU, and a skill-id DKT.

## 10. Dataset
ASSISTments 2009-2010 skill builder (corrected release; local file hash recorded in `evidence/dataset_sha256.txt`). Raw 401,756 rows (30 columns), 346,860 unique `order_id`, 63,755 rows without a skill id. After keeping one row per `order_id`, rows with a skill and `correct` in {0,1}: **283,105 answers, 4,163 students, 112 skills; 186,322 correct (0.658), 96,783 incorrect**. Answers per student: median 20, mean 68.0, max 1,061; 519 students have fewer than 5 answers. Time order uses `order_id` (assumption).

## 11. Data preprocessing
`train.py:69-84`: read with `latin-1`, four columns, drop missing `skill_id`, de-duplicate on `order_id`, require `correct` in {0,1}, integer skill ids; sort by (`user_id`, `order_id`). Rows for a multi-skill problem are collapsed to one (which skill is kept is determined by file order; not examined).

## 12. Feature engineering
Table (all from earlier answers of the same student unless noted): `log_n_skill`; `skill_rate` (smoothed to 0.5, weight 2); `last_correct`; `recent_rate` (last 3, smoothed); `overall_rate`; `log_n_overall`; `has_history`; `skill_difficulty` (other students' first-5-answer accuracy, smoothed to the base rate with weight 10, neutral under 10 other students). Independent plain-loop reimplementation of the seven history features matched the vectorised code exactly (150 students, 10,482 rows). All features are available at prediction time in the LMS; the class feature requires class data.

## 13. Model architecture and training
StandardScaler + `LogisticRegression(max_iter=1000)`, default regularisation; no tuning; one run (deterministic). Class feature in training: leave-one-student-out difficulty. GRU (hidden 32) and DKT: Adam, window 100, up to 20 epochs, early stopping on validation AUC (10% of training students), one seed per fold, untuned.

## 14. Experimental setup, splitting and metrics
Single split: `GroupShuffleSplit` 80/20 by student, seed 42: 3,330 / 833 students; 225,892 / 57,213 answers (37,626 correct in test). Five-fold student-level CV, seed 42: about 2,997 fit, 333 validation, 833 test students per fold. Metrics: AUC, accuracy at 0.5, log loss, Brier, decile calibration. **Test results are held-out; no training-set performance is reported as generalisation.** Project CI: 200-resample bootstrap over test answers. Added in this audit: 1,000-resample bootstrap over test students.

## 15. Baselines
Majority class; overall-accuracy heuristic; skill-accuracy heuristic; history-only logistic regression; GRU; DKT. Not run: BKT, PFA/AFM, IRT/Elo, tuned LR.

## 16. Experimental results
### 16.1 Single split (833 unseen students)
| Model | AUC | Student-cluster 95% CI (this audit) | Project CI (answer bootstrap) | Acc. | Log loss | Brier |
|---|---|---|---|---|---|---|
| Majority class | 0.500 | n/a | n/a | 0.658 | 0.643 | 0.225 |
| Overall-accuracy heuristic | 0.673 | 0.655-0.694 | 0.669-0.678 | 0.693 | 0.595 | 0.203 |
| Skill-accuracy heuristic | 0.689 | 0.674-0.706 | 0.685-0.694 | 0.684 | 0.613 | 0.212 |
| LR, 7 history features | 0.712 | 0.697-0.729 | 0.707-0.717 | 0.714 | 0.571 | 0.193 |
| **LR + class feature (class of 30, draw 1)** | **0.724** | **0.709-0.740** | 0.719-0.727 | 0.717 | 0.564 | 0.190 |

Paired student-cluster bootstrap: shipped minus history-only +0.0116 (0.0095 to 0.0137); shipped minus skill heuristic +0.0347 (0.0316 to 0.0380). Mean over 3 class draws: AUC 0.7234.

### 16.2 Five-fold CV (mean AUC; fold sd ddof 0 in brackets)
Overall heuristic 0.674; skill heuristic 0.692; LR 0.714 (0.004); GRU 0.720 (0.004); DKT 0.747 (0.003). GRU minus LR per fold: +0.0053 to +0.0066 (mean +0.0059); DKT minus LR +0.0308 to +0.0358 (mean +0.0335). LR fold AUCs re-fit from data matched exactly; GRU/DKT not retrained.

### 16.3 Class-level feature, 5-fold (mean AUC gain over history-only LR)
Class of 10 +0.0034 (-0.0012 to +0.0053); class of 30 +0.0091 (+0.0068 to +0.0099), log loss better in all folds (+0.0038 to +0.0062); class of 100 +0.0124; all training students +0.0143. Classes are simulated.

### 16.4 Exploratory ablation (post hoc)
Mean AUC: LR 0.7138; + skill difficulty 0.7282; + skill one-hot 0.7313; DKT 0.7473. Skill identity (one-hot) closes 52% of the LR-DKT gap.

### 16.5 Retrieval (shipped setup)
Recall@1 0.854, Recall@3 0.979, Recall@5 0.979 (47/48; miss: `net14`), MRR 0.919 (95% 0.859-0.969). Random order MRR 0.254; BM25@900 0.900; best alternative arms within noise; 300-character chunks clearly worse.

## 17. Comparative analysis
The class-aware logistic regression beats heuristics and history-only LR; a skill-agnostic GRU adds little (+0.006); knowing the skill id (DKT) adds substantially more, and much of that is attributable to skill identity (post hoc). A keyword baseline matches the embedding retriever on this benchmark.

## 18. Error analysis (new, shipped model, single split)
Calibration deciles are close to the diagonal (lowest decile predicted 0.26, observed 0.23). AUC by number of previous answers: 0: 0.660 (n=833), 1-9: 0.738, 10-49: 0.732, 50-199: 0.732, 200+: 0.692. New-skill attempts (n=7,692) AUC 0.706 vs seen-skill 0.724. Skill-level AUC ranges 0.52 to 0.83 (48 skills with at least 300 test answers; weakest skill ids 312, 308, 16). Per-student AUC (343 students, at least 30 answers): median 0.62, 10th to 90th percentile 0.48 to 0.74, 12% below 0.5.

## 19. Discussion
Pooled discrimination is moderate and robust across folds; individual-level reliability is weaker. Simple, interpretable features and one class-level number deliver most of what a GRU does without skill ids. Because a skill-id model does best, mapping LMS skills to a shared taxonomy may be a better lever than model complexity.

## 20. Educational implications
The system can show learners a labelled prediction and a cited answer. Whether this helps learning is **unknown**; predictive accuracy is not evidence of educational effectiveness. Class-dependent numbers can change when classmates answer; instructors' weakest-skill views could be misread as diagnoses.

## 21. Threats to validity
External (domain, dataset, protocol mismatch), selection (test-fold reuse), construct (correctness vs learning), statistical (single split, 1 seed for neural models, answer-level CIs corrected here), dataset (order_id as time), retrieval (small, saturated, AI-written, many arms). See `evidence/discrepancies.md`.

## 22. Limitations
Listed in deck slide 20 and audit section 6; includes no BKT/PFA baselines, no calibration by subgroup, no real LMS data.

## 23. Ethical and privacy considerations
Class feature uses aggregate classmate answers only when at least 10 other students answered the skill, otherwise a neutral constant (`mastery.service.ts:83-120`; `mastery.features.ts:39`). Student answers are personal data; no consent, retention or ethics-review documentation was found. Assistant questions and lesson text are sent to a third-party API (Gemini). AI assistance in producing lessons, benchmark and parts of code is disclosed in the project. Fairness and subgroup calibration are unexamined.

## 24. Reproducibility
See `TracebackLMS_Reproducibility.md`. The single-split results reproduced bit-identically in this audit; fold-level LR results reproduced exactly.

## 25. Future work
BKT/PFA baselines; tuned LR; second dataset and temporal split; calibration by subgroup; real-LMS validation; larger independent retrieval benchmark; faithfulness evaluation; learner study with outcomes.

## 26. Conclusion
A working LMS with a deployable mastery model and an assistant, supported by honest but preliminary offline evidence: AUC 0.724 on unseen ASSISTments students, small gains from neural models, a modest class-level feature gain in simulation, and an easy retrieval benchmark. The main missing pieces are baselines, replication, real-data validation and any learning-outcome evidence.

## 27. References and verification status
**Verified by web search on 2026-12-21 (title, authors, year, venue):**
1. Corbett, A. T., & Anderson, J. R. (1994). Knowledge tracing: Modeling the acquisition of procedural knowledge. *User Modeling and User-Adapted Interaction*, 4, 253-278. https://doi.org/10.1007/BF01099821 (peer-reviewed; some indexes list 1995).
2. Piech, C., Bassen, J., Huang, J., Ganguli, S., Sahami, M., Guibas, L. J., & Sohl-Dickstein, J. (2015). Deep Knowledge Tracing. *Advances in Neural Information Processing Systems 28*. https://papers.neurips.cc/paper/2015/hash/bac9162b47c56fc8a4d2a519803d51b3-Abstract.html (peer-reviewed; the arXiv preprint 1506.05908 lists a different second author name).
3. Pavlik, P. I., Cen, H., & Koedinger, K. R. (2009). Performance Factors Analysis: a new alternative to knowledge tracing. *Proc. AIED 2009*, 531-538, IOS Press (peer-reviewed; full text not opened).
4. Gervet, T., Koedinger, K., Schneider, J., & Mitchell, T. (2020). When is deep learning the best approach to knowledge tracing? *Journal of Educational Data Mining*, 12(3), 31-54. https://jedm.educationaldatamining.org/index.php/JEDM/article/view/451 (peer-reviewed).
5. Lewis, P., et al. (2020). Retrieval-augmented generation for knowledge-intensive NLP tasks. *NeurIPS 33*. https://papers.nips.cc/paper/2020/hash/6b493230205f780e1bc26945df7481e5-Abstract.html; arXiv:2005.11401.

**Found but venue not confirmed:** Xiong, X., et al. (2016). Going deeper with deep knowledge tracing. Presented as EDM 2016 in secondary sources; the arXiv/EDM record was not opened. Check before citing.

**Candidates to look up (NOT verified, do not cite until checked):** Feng, Heffernan & Koedinger (2009), ASSISTments dataset description (*User Modeling and User-Adapted Interaction*); Cen, Koedinger & Junker (2006), Learning Factors Analysis; Yudelson, Koedinger & Gordon (2013), individualized BKT; Ghosh, Heffernan & Lan (2020), AKT (KDD); Wilson et al. (2016) on IRT vs DKT; Pardos & Heffernan (2011) KT-IDEM; surveys on RAG/LLM tutors in education 2023-2026 (preprints; separate from peer-reviewed work when cited). Search queries are in the Writing Guide, section 9.

## 28. Appendix
- A. Evidence index: `evidence/verified_results.csv`, `verify_kt_output.json`, `verify_cv_retrieval_output.json`, scripts in `evidence/scripts/`.
- B. Figures: `figures/fig_auc_single_split.png`, `fig_cv_auc.png`, `fig_difficulty_gain.png`, `fig_error_history.png`, `fig_retrieval_mrr.png` (generated from verified data).
- C. Pre-existing figures: `ml/knowledge-tracing/results/*.png`, `ml/retrieval-eval/results/*.png`.
