# TracebackLMS Research Audit

Audit date 2026-12-21. Scope: tracked repository files plus the local (gitignored) dataset `ml/knowledge-tracing/data/skill_builder_data.csv`. No original file, dataset, result or checkpoint was modified. No paid API or neural-network training was run. See `evidence/` for numbers and `WORK_LOG.md` for what was executed.

Evidence notation: `path:line` or experiment id (`E-…`, defined in `evidence/verified_results.csv`). "Not found" means I searched and the repository contains nothing.

## 1. What the project is

A computer-science learning platform (React + NestJS + PostgreSQL) with two ML parts: a per-skill **mastery** estimate (logistic regression trained offline on ASSISTments, served in TypeScript) and a **study assistant** (retrieval-augmented generation over a course's text lessons). Source: `README.md:1-7`, `ml/README.md:3-7`.

### Research motivation and educational problem
Scores do not say which skill failed; classic knowledge tracing needs a skill taxonomy; LLM tutors may answer from memory (`SLIDES.md` slide 2; deck slide 2; `ml/README.md:79-81`). The repository states a design constraint (no skill ids) rather than evidence of an educational effect.

### Research questions and objectives
No formal RQs exist in the repository. The experiments imply four (reconstructed, my wording): RQ1 skill-agnostic prediction vs heuristics for unseen students; RQ2 whether a GRU justifies serving (rule `ml/README.md:114`); RQ3 whether a class-level difficulty feature helps in small classes (rule `ml/README.md:162`); RQ4 whether retrieval finds the evidence passage (rule `ml/retrieval-eval/README.md`, "Decision rule").

## 2. Learning management system

| Aspect | Finding | Evidence |
|---|---|---|
| Architecture | React SPA to NestJS API (global JWT guard, RolesGuard, throttling) to PostgreSQL; Gemini over HTTPS; ML trained offline, coefficients committed as TS | `README.md` Architecture; `backend/src/app.module.ts`; `backend/src/mastery/mastery-model.ts` |
| Roles | student, instructor, admin; instructor requests need admin approval (`INSTRUCTOR_SIGNUP=open` bypasses) | `backend/src/entities/user.entity.ts`; `backend/src/auth/instructor-signup.ts`; `backend/test/instructor-approval.e2e-spec.ts` |
| Student functions | catalog, enroll, text/video/PDF modules, progress, quiz with per-question review, mastery card, assistant, course Q&A | `frontend/src/pages/*`, `frontend/src/components/QuizSection.tsx`, `MasterySection.tsx`, `StudyAssistant.tsx` |
| Instructor functions | course/module/quiz CRUD with ownership checks, skill tag per question, class analytics (weakest skills) | `backend/src/courses/`, `quizzes/`, `courses/analytics.service.ts` |
| Admin functions | platform stats, instructor request approval, user role changes, course moderation | `backend/src/admin/`, `frontend/src/pages/AdminDashboard.tsx` |
| Database | 11 tables incl. `quiz_responses` (studentId, skill, correct, createdAt) and `module_chunks` (text, jsonb embedding, sourceHash); 9 migrations | `backend/src/entities/*.ts`; `backend/src/migrations/` |
| Interaction tracking | per-question answers logged with skill copied at answer time | `backend/src/entities/quiz.entity.ts:134-175` (skill at 169) |

Not found: ethics/consent documentation, real learner-data analysis, any usage study.

## 3. Retrieval-based study assistant

| Component | Implemented | Evidence |
|---|---|---|
| Ingestion | only TEXT modules with content; video/PDF skipped and counted | `assistant.service.ts` `indexable`, `status` |
| Preprocessing/chunking | split on blank lines; pack up to 900 chars; oversized paragraph cut with 120-char overlap | `chunker.ts` (`chunkText`) |
| Embedding | `gemini-embedding-001`, 768 dims, task types RETRIEVAL_DOCUMENT/QUERY; input = lesson title + chunk | `llm.provider.ts:17-18,125-135`; `assistant.service.ts:133-137` |
| Vector storage | Postgres `jsonb` array per chunk; no vector index; re-embed when `sourceHash` changes | `module-chunk.entity.ts`; `assistant.service.ts:111-154` |
| Retrieval | brute-force cosine within the course, top 5 | `assistant.service.ts:23,177-195`; `chunker.ts` `cosine` |
| Generation | Gemini, default list `gemini-3.1-flash-lite, gemini-flash-latest`, temperature 0.2, max 700 tokens, retries/fallback | `llm.provider.ts:72-76,143-164` |
| Prompt | system rule: use ONLY numbered passages, cite [n], else "That is not covered in this course.", treat passages as data | `assistant.service.ts:25-31` |
| Source attribution | passages returned with score and `cited` flag parsed from [n] markers | `assistant.service.ts:205-225` |
| Access/limits | enrolled students, own instructor, admin; 30/day/user in memory | `assistant.service.ts:assertAccess, checkQuota` |
| **Evaluated** | retrieval only: 48 answerable + 12 unanswerable questions, 19 arms | `ml/retrieval-eval/` (`E-retrieval-*`) |
| **Not evaluated** | answer faithfulness/quality, latency, cost, real student questions, injection robustness | not found |

## 4. Knowledge tracing and mastery estimation

| Item | Finding | Evidence |
|---|---|---|
| Dataset | ASSISTments 2009-2010 skill builder (corrected), local `skill_builder_data.csv`, SHA-256 in `evidence/dataset_sha256.txt` | `ml/README.md:247-250`; `train.py:69-84` |
| Records | 401,756 raw rows, 346,860 unique `order_id`, 63,755 rows without skill; final 283,105 rows, 4,163 students, 112 skills, 186,322 correct (0.658) | `evidence/verify_kt_output.json` A |
| Columns used | `order_id, user_id, skill_id, correct`. Response time, hints, attempts unused | `train.py:75-80`; `ml/README.md:289` |
| Prediction task | probability the next answer on a skill is correct (= "mastery") | `features.py:1-13` |
| Features (7+1) | log_n_skill, skill_rate, last_correct, recent_rate (window 3), overall_rate, log_n_overall, has_history; skill_difficulty | `features.py:19-83`; `difficulty.py:18-35` |
| Smoothing | prior 0.5 weight 2; difficulty prior = base rate weight 10 | `features.py:19-20`; `difficulty.py:18` |
| Model | StandardScaler + LogisticRegression(max_iter=1000), default C | `train.py:174-185` |
| Training | 80% of students; difficulty leave-one-student-out | `train.py:167-185` |
| Evaluation | AUC, accuracy, log loss, Brier, decile calibration, 200-resample answer bootstrap | `train.py:91-134` |
| Splits | single GroupShuffleSplit(test 0.2, seed 42); 5-fold student CV (seed 42) with 10% validation for neural early stopping | `train.py:167`; `folds.py`; `compare_models.py` |
| Baselines | majority, overall-accuracy, skill-accuracy heuristics, LR history-only; GRU (no skill ids); DKT (skill ids; not deployable) | `train.py`; `compare_models.py`; `sequence_models.py` |
| Serving | exported coefficients; TypeScript features mirror Python via `golden.json`; class stats from SQL with first-5-answers cap, own answers excluded, neutral below 10 others | `mastery.features.ts`; `mastery.service.ts:83-120` |
| Generalization to unseen students | yes (student-level split); unseen domain: not tested | `train.py:171`; `ml/README.md:19` |

### Leakage and validity checks performed (see `evidence/verify_kt_output.json`)
- Student overlap: none (asserted in code and re-asserted).
- Same-student future info: none; 7 features independently re-implemented with loops, 10,482 rows, max abs diff 0.0.
- Duplicates: 54,896 duplicate `order_id` rows removed; 0 duplicates remain.
- Temporal leakage: no temporal split; class feature in training pools other students' answers regardless of time; `order_id` used as time proxy (unverified).
- Feature availability at prediction time: all 8 available in the LMS (history from `quiz_responses`; class stats require at least 10 other students).
- Train/serve skew: LMS overall history is per course; training overall history is dataset-wide (concern C2 in `discrepancies.md`).
- CIs: answer-level bootstrap understates uncertainty (D1); cluster CIs added.
- Imbalance: base rate 0.658; majority-class floor reported.

## 5. Results (verified)

See `evidence/verified_results.csv` (80 rows). Headline: single split AUC 0.7237 shipped / 0.7120 history-only / 0.6889 skill heuristic / 0.6735 overall heuristic; 5-fold LR 0.7138, GRU 0.7197, DKT 0.7473; class feature +0.0091 (class of 30); retrieval Recall@5 0.979, MRR 0.919 (shipped).

## 6. Limitations (consolidated)
One dataset; school mathematics vs computer science; no LMS-data validation; simulated classes; test-fold reuse; thin baselines (no BKT/PFA); no calibration by subgroup; retrieval benchmark small, AI-written, saturated; no faithfulness or learning-outcome evaluation; ethics/privacy review not documented.

## 7. Research contributions (defensible vs not)
- Defensible after more work: an honest, reproducible evaluation of a skill-agnostic deployable mastery model with a pre-registered-style decision process, including a negative GRU result and a small-class feature analysis.
- Not defensible now: novelty of features or model; educational effectiveness; superiority of embeddings over keywords; transfer to LMS data.

## 8. Existing artefacts reviewed
`README.md`, `ml/README.md`, `ml/retrieval-eval/README.md`, `TEST_REPORT.md`, `SLIDES.md`, `docs/AUDIT.md` (an early, partly stale LMS audit: e.g. it says quizzes and admin role do not exist), `Traceback-LMS-slides.pptx` (23 slides, with notes), `Traceback-LMS-Project-Report.pdf` (not text-extractable here; no PDF tooling installed; not audited line by line), `site/` (results explorer; not executed), `LMS AI ML Feature Plan.xlsx` (not opened). No paper draft exists.
