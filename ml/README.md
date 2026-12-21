# ML: knowledge tracing

Predicts whether a student's **next** answer on a skill will be correct, from their quiz history. The LMS shows that probability as per-skill *mastery*.

Retrieval for the study assistant is evaluated separately in [retrieval-eval/](retrieval-eval/README.md).

This folder is the offline half: data preparation, features, training, evaluation, and the export of the trained model. The online half (evaluating the model inside the API) lives in `backend/src/mastery/`.

## Status

| Piece | State |
|---|---|
| Feature definitions (Python and TypeScript, pinned together by `golden.json`) | Done and tested |
| Training and evaluation pipeline (student-level split, baselines, bootstrap CI, calibration) | Done and tested on simulated data |
| Training on real data (ASSISTments 2009-2010 skill builder) | Done. Results below, reproduced by `train.py` |
| Model shipped in the app | Logistic regression on 8 features (7 history features plus skill difficulty), exported to `backend/src/mastery/mastery-model.ts`. The UI labels it as a model, shows the dataset and held-out AUC, and says where classmates' answers were used. Users with no history still get a labeled estimate |
| Skill-difficulty feature | Experiment passed its pre-set rule, then **integrated** end to end (training, export, API, UI, tests). See "Skill-difficulty feature (experiment)" and "Integration" |
| 5-fold cross-validation, GRU and DKT comparison | Done (`compare_models.py`). The GRU gained only +0.006 AUC and does **not** ship; the DKT needs skill ids so it cannot ship. See "Sequence models and cross-validation" |
| Validation on LMS data | Not done. There are not enough real answers yet |

## Results (real data, held-out students)

Data: 283,105 answers from 4,163 students and 112 skills, after dropping rows without a skill and duplicate rows of multi-skill problems. Student-level split: 3,330 students train, 833 test (57,213 test answers, seed 42). Base rate correct: 0.658. The AUC interval is a 1,000-resample bootstrap over the test students (whole students are resampled, because one student's answers are correlated). An earlier version resampled single answers, which gave intervals about three times too narrow.

| Model | AUC (95% CI) | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Majority class | 0.500 (0.500 to 0.500) | 0.658 | 0.643 | 0.225 |
| Overall-accuracy heuristic | 0.673 (0.654 to 0.690) | 0.693 | 0.595 | 0.203 |
| Skill-accuracy heuristic | 0.689 (0.673 to 0.704) | 0.684 | 0.613 | 0.212 |
| Logistic regression, history features only (previous model) | 0.712 (0.695 to 0.730) | 0.714 | 0.571 | 0.193 |
| **Logistic regression + skill difficulty (shipped)** | 0.724 (0.709 to 0.739) | 0.717 | 0.564 | 0.190 |

![AUC by model](knowledge-tracing/results/model_comparison.png)

| ROC curve | Calibration |
|---|---|
| ![ROC curve on held-out students](knowledge-tracing/results/roc.png) | ![Calibration plot](knowledge-tracing/results/calibration.png) |

The shipped row scores test students the way the LMS would see them: skill difficulty comes from a random class of 30 students per skill (first 5 answers each, neutral below 10 students), the interval is for one such class, and the mean AUC over 3 random classes is 0.723. With difficulty from all training students (best case) the AUC is 0.726.

All numbers above are copied from `knowledge-tracing/results/results.json`, which `train.py` writes. The charts come from `train.py` and `plot_comparison.py`.

### How to read the results

- **AUC** is the chance that a randomly chosen correct answer is ranked above a randomly chosen wrong one (0.5 is guessing). **Log loss** and **Brier** score the probabilities themselves, so they punish confident wrong predictions. Lower is better for both.
- **Accuracy is a weak metric here.** 65.8% of answers are correct, so always predicting "correct" scores 0.658. The shipped model's 0.717 is about 5.9 points above that floor, not above 50%.
- **The gain is real but modest.** The shipped model's interval (0.709 to 0.739) does not overlap the best baseline's (0.673 to 0.704). A paired bootstrap over students on the same split puts the gain over the history-only model at +0.012 (95% interval 0.010 to 0.014), so the improvement is not noise on this split. It beats the previous history-only model by +0.012 AUC on this split; the 5-fold average gain is +0.009 (see below), and that is the number to quote. In practice, how the student did overall and on this skill, plus how hard the class finds the skill, explain most of what the model knows.
- **Calibration** asks whether a 70% prediction comes true about 70% of the time. The curve sits close to the diagonal, which matters because the UI shows a percentage to a student. The lowest-probability decile is slightly over-confident (mean predicted 0.26, observed 0.23).

### What the model learned

Coefficients on standardised features (from `results.json`). A larger positive value means the feature pushes the predicted chance of a correct answer up.

| Feature | Coefficient |
|---|---|
| `overall_rate` | +0.452 |
| `skill_difficulty` | +0.330 |
| `skill_rate` | +0.230 |
| `last_correct` | +0.191 |
| `recent_rate` | +0.094 |
| `has_history` | +0.064 |
| `log_n_overall` | -0.040 |
| `log_n_skill` | -0.046 |

How the student does overall (`overall_rate`) is the strongest signal, then how hard the class finds the skill (`skill_difficulty`) and how the student did on this skill. The two count features have small negative coefficients. One possible explanation (not tested) is that in a skill builder, students who answer many questions on one skill are often the ones still struggling to reach the mastery threshold. Either way, do not read it as "practice hurts".

## Models compared

All evaluated on a **student-level** train/test split (no student appears in both).

1. Majority class (floor)
2. Overall-accuracy heuristic (the student's running accuracy, no skill information)
3. Skill-accuracy heuristic (running accuracy on the skill being asked)
4. Logistic regression on the seven history features (the previous shipped model)
5. Logistic regression + skill difficulty (the shipped model)

A GRU and a DKT are compared separately under "Sequence models and cross-validation".

### Why skill-agnostic features

ASSISTments skill ids do not exist in the LMS, so the model never sees a skill id. It sees the student's history on the skill being asked about, their overall history, and one class-wide number for the skill (how other students do on it):

| Feature | Meaning |
|---|---|
| `log_n_skill` | log(1 + previous attempts on this skill) |
| `skill_rate` | smoothed accuracy on this skill |
| `last_correct` | was the last attempt on this skill correct (0 if none) |
| `recent_rate` | smoothed accuracy over the last 3 attempts on this skill |
| `overall_rate` | smoothed accuracy across all skills |
| `log_n_overall` | log(1 + previous attempts on any skill) |
| `has_history` | 1 if the student already attempted this skill |
| `skill_difficulty` | how OTHER students in the course do on this skill: smoothed accuracy of their first 5 answers each; neutral (the base rate) with fewer than 10 other students |

Accuracies are smoothed toward a prior of 0.5 with weight 2, so a single answer does not read as 0% or 100%; skill difficulty is smoothed toward the base rate with weight 10. Definitions are in `knowledge-tracing/features.py` and `knowledge-tracing/difficulty.py`. The same definitions are implemented in `backend/src/mastery/mastery.features.ts`, and both are tested against `knowledge-tracing/golden.json`, which pins the history features, the difficulty values (including the "too few students" rule) and the full 8-feature vector.

### Pitfalls this pipeline avoids

- **Leakage across students:** the split is by student, and an assertion fails if a student appears on both sides.
- **Leakage across time:** features for an answer use only earlier answers. A test changes the future and checks that no earlier feature moves.
- **Duplicate rows:** the export repeats a row for every skill of a multi-skill problem. The loader keeps one row per `order_id`, otherwise the same answer would count twice.
- **Training/serving skew:** training uses vectorised pandas code and the API uses a plain loop in TypeScript. A shared golden file and a test that checks the vectorised version against a plain reference keep them identical.
- **Reporting only the fancy model:** baselines are always reported next to it.

## Sequence models and cross-validation

The first evaluation used one train/test split. This one repeats it as **5-fold cross-validation over students** (every student is in exactly one test fold; 2,997 train, 333 validation and about 833 test students per fold), and adds two neural sequence models. Code: `compare_models.py`, `sequence_models.py`. Raw numbers: `results/cv_results.json`.

**The two models.**
- **GRU, skill-agnostic.** A small GRU (hidden size 32) reads the student's answer sequence using only skill-agnostic signals (was it correct, was it a new skill, same skill as the previous answer). Its summary of the past is combined with the same 7 features the logistic model uses, so it can only help by learning something those features miss. Needs no skill ids, so it could run in the LMS.
- **DKT (Deep Knowledge Tracing), reference only.** The classic model: it embeds (skill id, correct) and predicts per skill. It needs ASSISTments skill ids, which the LMS does not have, so it cannot be deployed here. It is included to show what a skill-aware sequence model reaches on this data.

Training: Adam, window of 100 answers, up to 20 epochs with early stopping on a validation set of 10% of the training students. Each test fold is used once per model. A test checks that a prediction never depends on the answer being predicted or any later one.

**Decision rule, fixed before running.** A sequence model replaces logistic regression only if it beats it by at least **0.01 AUC in every fold** and needs no skill ids. Otherwise logistic regression stays.

| Model | AUC (mean +- sd over 5 folds) | Accuracy | Log loss | Brier | Usable in the LMS? |
|---|---|---|---|---|---|
| Majority class | 0.500 +- 0.000 | 0.658 | 0.643 | 0.225 | yes |
| Overall-accuracy heuristic | 0.674 +- 0.004 | 0.691 | 0.597 | 0.204 | yes |
| Skill-accuracy heuristic | 0.692 +- 0.004 | 0.685 | 0.612 | 0.212 | yes |
| **Logistic regression (history features only)** | 0.714 +- 0.004 | 0.713 | 0.571 | 0.193 | yes |
| GRU, skill-agnostic | 0.720 +- 0.005 | 0.716 | 0.565 | 0.191 | yes |
| DKT (skill ids) | 0.747 +- 0.003 | 0.728 | 0.548 | 0.184 | no, needs skill ids |

![5-fold cross-validated AUC](knowledge-tracing/results/cv_comparison.png)

**Result: the GRU does not ship.** It beats logistic regression in all 5 folds, but only by +0.0053 to +0.0066 (mean +0.0059), below the 0.01 bar. (A later re-run gave +0.0053 to +0.0071, mean +0.0060: neural-network training on a CPU varies slightly between runs, so quote these to two or three decimals. The decision is the same.) The extra complexity of serving a recurrent network (a TypeScript port or an ONNX runtime in the API) is not worth that. The DKT wins every fold by +0.0308 to +0.0358 (mean +0.0335), but it cannot be used here.

The cross-validation also gives the error bar the single split lacked: logistic regression scores 0.714 +- 0.004 across folds, so the earlier single-split 0.712 is ordinary variation.

### Exploratory follow-up (run after seeing the result)

Two questions came up once the numbers were in. These runs are **not part of the decision rule** and are labeled exploratory. Code: `ablations.py`, results in `results/ablations.json`. The script checks that it reproduces the exact fold split (its logistic AUC must equal the one above).

1. **Is the DKT's lead just "it knows which skill is asked"?** Logistic regression with skill identity added, same 5 folds:

| Model | Mean AUC over 5 folds |
|---|---|
| Logistic regression (history features only) | 0.7138 |
| + skill difficulty (training students' smoothed accuracy on the skill) | 0.7282 |
| + skill one-hot | 0.7313 |
| DKT (for reference) | 0.7473 |

Skill identity alone closes about 52% of the gap between logistic regression and the DKT, and a single difficulty number per skill closes most of that. The rest of the gap is plausibly sequence modeling on top of skill identity, but these runs cannot separate the two.

2. **Was the GRU undertrained?** All 5 folds ran the full 20 epochs, and the best epoch was the last allowed one (20) in 4 of them (19 in the fifth), so it was still improving. On fold 0 only, allowing up to 60 epochs gave AUC 0.7295 (best epoch 43), against 0.7260 at 20 epochs and 0.7194 for logistic regression: a gain of +0.0101 on that fold (a later re-run gave 0.7293 at best epoch 43, a gain of +0.0098, just under 0.01 on that fold, so this is within run-to-run variation). It was not run on the other folds, so the pre-set rule is **not** met and no claim is made. Even if it held on every fold it would only just reach the bar.

**What this suggests for the LMS.** The cheapest real improvement is not a bigger network but a **skill-difficulty feature**: how the class does on that skill. In the LMS it would have to be computed from the platform's own answers (excluding the student being scored), and classes are small, so it would be noisy. It was then tested (next section) and integrated.

**Limits.** One dataset; school math, not computer science; fold-to-fold spread is small but all folds share the same dataset; the GRU and DKT used one seed per fold and fixed, untuned hyperparameters (hidden size 32 and 64, window 100); the exploratory follow-up covers 60 epochs on one fold only.

## Skill-difficulty feature (experiment)

**Idea.** The exploratory follow-up above suggested that much of the DKT's lead comes from knowing *which skill* is asked. A cheap way to give the shipped model that information, without skill ids, is one extra feature: **how other students do on this skill** (their smoothed accuracy, `K = 10` pseudo-answers at the base rate). In the LMS it would come from the class's own answers, never including the student being scored. Code: `difficulty.py`, `skill_difficulty_experiment.py`. Raw numbers: `results/skill_difficulty.json`.

**Design (built to mimic deployment).**
- Same 5 student-level folds as the other experiments. The script asserts that its baseline reproduces the earlier logistic AUC exactly.
- **Training:** difficulty is computed leave-one-student-out from the training students, so a student's own answers never feed their own feature (tested).
- **Evaluation:** test students are scored with difficulty from a simulated class of 10, 30 or 100 students (a random class per skill, counting each student's first 5 answers on it, since a quiz asks only a few questions per skill; 3 random draws per fold, averaged), and from all training students as the best case.
- The coefficient is learned from accurate difficulty and applied to noisy difficulty on purpose: that is what would happen in the LMS.

**Decision rule, fixed before running.** Add the feature to the shipped model only if all three hold: (1) with all training students, AUC beats the baseline by at least 0.01 in every fold; (2) with a class of 30, AUC beats the baseline by at least 0.005 in every fold; (3) with a class of 30, log loss is no worse than the baseline in every fold (the UI shows a percentage, so probability quality must not degrade).

| Difficulty estimated from | Mean AUC | Mean log loss | AUC gain (mean) | AUC gain (per-fold range) |
|---|---|---|---|---|
| Not used (history-only model) | 0.7138 | 0.5710 | - | - |
| Class of 10 students | 0.7173 | 0.5698 | +0.0034 | -0.0012 to +0.0053 |
| **Class of 30 students** | 0.7229 | 0.5656 | +0.0091 | +0.0068 to +0.0099 |
| Class of 100 students | 0.7263 | 0.5631 | +0.0124 | +0.0118 to +0.0137 |
| All training students (best case) | 0.7281 | 0.5617 | +0.0143 | +0.0129 to +0.0155 |

![Skill-difficulty AUC gain per fold](knowledge-tracing/results/skill_difficulty.png)

**Result: all three conditions hold, so the feature is worth adding.** With a class of 30 the AUC gain is +0.0068 to +0.0099 across folds (mean +0.0091) and log loss improves in every fold (+0.0038 to +0.0062). The standardised coefficient is stable across folds (0.326 to 0.334), about as large as `overall_rate` and `skill_rate`. For comparison, the GRU gained +0.006 and would have cost far more to serve.

**What the result does not say.**
- **Tiny classes get little.** With 10 students the mean gain is only +0.0034, and in one fold AUC and log loss were slightly worse than the baseline (-0.0012 AUC, -0.0015 log loss). Any integration must fall back to a neutral value (the base rate) when too few other students have answered the skill. The smallest class tested was 10, so that is the only size the evidence supports.
- **It is a simulation.** The "classes" are random ASSISTments students, not real LMS cohorts. Real classes differ in size, in how many questions a skill gets, and in how skills are tagged. Only 3 random classes per fold, one fixed `K`, and thresholds I chose before running.
- **Time.** Training used other students' answers from the whole dataset; in the LMS, early in a term there are fewer answers.
- **Privacy and stability.** The feature depends on classmates' aggregate answers, so it must never be computed from a handful of students (with one other student it would reveal that student's answers), and a student's percentage can move when classmates answer.
- **Integrated afterwards.** See "Integration" below for what shipped and what the integration did not change.

**A bug in my own checking code.** The first run printed condition 3 as failed even though the mean log loss had improved. The per-fold log losses showed it improved in every fold: I had negated the sign twice. The rule was not changed; the checking code was fixed and the script re-run (the numbers are identical, only the verdict changed from a wrong `False` to `True`).

### Integration (what shipped)

The feature went into the shipped model after passing its rule. Where it lives: the Python reference in `difficulty.py` and `features.py`, the TypeScript in `backend/src/mastery/mastery.features.ts`, the SQL in `mastery.service.ts`, and a version-2 model export with a `difficulty` block (smoothing weight, base rate, minimum students, answers counted per student).

**Rules the LMS applies when it scores a student.**
- The pool is the **other** students in the same course. The scored student's own answers are excluded (an e2e test proves it).
- Each student's **first 5 answers** on the skill count, matching how the feature was evaluated (a student who retakes a quiz many times does not swamp the class).
- With **fewer than 10 other students** on the skill the feature is exactly the base rate (neutral), so a small class never exposes one classmate's answers and small courses behave as before.
- Only aggregates (how many students, how many answers, how many correct) leave the database.
- The neutral value is the training base rate (0.658), stored in the exported model.

**Retraining.** The model was retrained with leave-one-student-out difficulty, on the same split and seed as before. Single split: history-only 0.712, shipped 0.724 (class of 30; mean of 3 random classes 0.723), best case 0.726. The held-out AUC the UI shows is the class-of-30 mean, rounded to two decimals. The 5-fold gain (+0.009 with a class of 30) is the conservative figure to quote; the single-split gain (+0.012) is a little higher because that split is a little different.

**UI.** The mastery card adds "adjusted for how your class does on this skill" to a skill only when class data was actually used, and says in its description that it uses classmates where enough of them have answered.

**Tests.** Python: golden parity for difficulty values and the 8-feature vector, the neutral rule, and that the 8th feature is appended without touching the others. TypeScript: the same golden cases, plus mastery with and without class data. End to end against a real database: other students feed the feature, the student's own answers do not, the first-5-answers cap applies, fewer than 10 students stays neutral, and another course's class has no effect. Breaking the "exclude the student" clause in the SQL makes the main e2e test fail (checked once by hand).

**Not verified.** It has not been tried on real LMS cohorts, only on simulated classes drawn from ASSISTments. A student's percentage can now move when classmates answer, which is by design but is something to explain to users. The exported model has not been walked through in a browser.

## Repository layout

```
ml/
  README.md
  requirements.txt, pyproject.toml          pandas, scikit-learn, matplotlib; ruff and pytest settings
  requirements-dl.txt                       adds CPU PyTorch for the sequence models
  knowledge-tracing/
    features.py                             feature definitions (single source of truth)
    train.py                                load, split, train, evaluate, write results, export model
    plot_comparison.py                      AUC bar chart from results.json
    sequence_models.py                      GRU and DKT (PyTorch)
    compare_models.py                       5-fold student-level cross-validation, decision rule
    ablations.py                            exploratory follow-up (skill identity, longer GRU training)
    plot_cv.py                              cross-validation chart from cv_results.json + ablations.json
    difficulty.py                           skill-difficulty feature (leave-one-student-out, class sampling)
    folds.py                                the shared student-level folds
    skill_difficulty_experiment.py          the experiment with its pre-set decision rule
    plot_skill_difficulty.py                chart from skill_difficulty.json
    test_difficulty.py                      6 tests (no PyTorch needed, run in CI)
    test_sequence.py                        4 tests (need PyTorch; skipped in CI)
    synthetic.py                            simulated students (pipeline tests and demo seed only)
    make_golden.py, golden.json             shared test vectors for Python and TypeScript
    test_features.py                        11 tests
    results/                                results.json, cv_results.json, ablations.json, skill_difficulty.json and the PNG charts
    data/                                   the dataset (gitignored, never committed)
```

## Run it

```bash
cd ml
python -m venv .venv
.venv/Scripts/activate            # Windows (use .venv/bin/activate on macOS/Linux)
pip install -r requirements.txt

# tests (no dataset needed)
ruff check . && ruff format --check . && pytest

# pipeline smoke test on simulated students (output is labeled synthetic and is never exported)
cd knowledge-tracing && python train.py --synthetic --out results_synthetic
```

### Real training (needs the dataset)

1. Get the public **ASSISTments 2009-2010 "skill builder"** dataset. The official page is https://sites.google.com/site/assistmentsdata/. The `edudata` project also mirrors it as `assistment-2009-2010-skill`; the file is `2009_skill_builder_data_corrected.zip` on `base.ustc.edu.cn/data/ASSISTment/`. (The `edudata` command-line tool itself failed to start in testing because of a dependency version problem, so the file was downloaded directly.)
2. Unzip it. The CSV inside is named `skill_builder_data_corrected.csv`. Save it as `ml/knowledge-tracing/data/skill_builder_data.csv`. The `data/` folder is gitignored; raw data is never committed. The file is read as `latin-1` and needs the columns `order_id`, `user_id`, `skill_id`, `correct`.
3. Train, evaluate and export the model for the API:

```bash
cd ml/knowledge-tracing
python train.py --data data/skill_builder_data.csv \
    --export-ts ../../backend/src/mastery/mastery-model.ts
python plot_comparison.py          # redraw the AUC bar chart
```

This writes `results/results.json`, `results/roc.png` and `results/calibration.png`, and regenerates `backend/src/mastery/mastery-model.ts`. The API then switches from "estimate" to "model" automatically, and the UI shows the dataset name and its held-out AUC. The run is seeded (`--seed 42`) and the environment (Python, numpy, pandas, scikit-learn versions) is recorded in `results.json`.

`--synthetic` and `--export-ts` cannot be combined: a model trained on simulated data can never be exported.

### Sequence models and cross-validation (needs PyTorch)

```bash
cd ml
pip install -r requirements-dl.txt --extra-index-url https://download.pytorch.org/whl/cpu
cd knowledge-tracing
python compare_models.py --data data/skill_builder_data.csv   # about 15 minutes on a 4-core CPU
python ablations.py --data data/skill_builder_data.csv        # exploratory follow-up
python plot_cv.py
```

The default tests and CI need only `requirements.txt`; the 4 sequence tests skip themselves when PyTorch is missing.

### Skill-difficulty experiment (no PyTorch needed)

```bash
cd ml/knowledge-tracing
python skill_difficulty_experiment.py --data data/skill_builder_data.csv   # about 1 minute; needs results/cv_results.json
python plot_skill_difficulty.py
```

## Honest limitations

- **Domain gap.** ASSISTments is school math; the LMS teaches computer science. The model learns *how history predicts the next answer*, not subject content, which is why it transfers at all, but it is not validated on LMS data.
- **One dataset.** Cross-validation gives an error bar (logistic regression 0.714 +- 0.004 across folds) but there is no second dataset.
- **No time features.** The data has response times and hint counts; the model ignores them, so it does not know whether an answer was a quick recall or a long struggle.
- **Class-dependent.** A student's mastery now depends on classmates' aggregate answers where at least 10 other students have answered the skill. Small courses fall back to the neutral value, and real cohorts (answer counts, skill tagging) may differ from the simulated classes used to evaluate it.
- **Cold start.** A real LMS user starts with no history; mastery for them is a smoothed estimate until they answer a few questions (the UI flags early estimates).
- **Pooled AUC overstates how well one student is ranked.** On the held-out split, the median per-student AUC is 0.62 (343 test students with at least 30 answers; 12% score below 0.5), against the pooled 0.724. Treat a student's percentage as a rough guide. Computed by `research_deliverables/evidence/scripts/verify_kt.py` (output in `research_deliverables/evidence/verify_kt_output.json`), a single split, not part of `train.py`.
- **Mastery is a prediction, not a measurement.** It is the chance of getting the next question right, not a certified skill level.
- **Simulated demo data.** The seeded `Simulated Learner NN` accounts and the demo student's history are synthetic, and are never used for any reported metric.

## Next steps

- **Check on real LMS cohorts** once there are enough answers: does the class-based feature still help, and is 10 other students the right minimum? Tune the smoothing weight and minimum on real data, not on ASSISTments.
- Add item difficulty and response-time features.
- Check calibration and ranking on real LMS answers once there are enough of them.
- Tune the GRU properly (more epochs, several seeds on every fold) only if a bigger gain would justify serving it.
