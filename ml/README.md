# ML: knowledge tracing

Predicts whether a student's **next** answer on a skill will be correct, from their quiz history. The LMS shows that probability as per-skill *mastery*.

This folder is the offline half: data preparation, features, training, evaluation, and the export of the trained model. The online half (evaluating the model inside the API) lives in `backend/src/mastery/`.

## Status

| Piece | State |
|---|---|
| Feature definitions (Python and TypeScript, pinned together by `golden.json`) | Done and tested |
| Training and evaluation pipeline (student-level split, baselines, bootstrap CI, calibration) | Done and tested on simulated data |
| Training on real data (ASSISTments 2009-2010 skill builder) | Done. Results below, reproduced by `train.py` |
| Model shipped in the app | Logistic regression, exported to `backend/src/mastery/mastery-model.ts`. The UI labels it as a model and shows the dataset and held-out AUC. Users with no history still get a labeled estimate |
| 5-fold cross-validation, GRU and DKT comparison | Done (`compare_models.py`). The GRU gained only +0.006 AUC and does **not** ship; the DKT needs skill ids so it cannot ship. See "Sequence models and cross-validation" |
| Validation on LMS data | Not done. There are not enough real answers yet |

## Results (real data, held-out students)

Data: 283,105 answers from 4,163 students and 112 skills, after dropping rows without a skill and duplicate rows of multi-skill problems. Student-level split: 3,330 students train, 833 test (57,213 test answers, seed 42). Base rate correct: 0.658. The AUC interval is a 200-sample bootstrap over the test answers.

| Model | AUC (95% CI) | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Majority class | 0.500 (0.500 to 0.500) | 0.658 | 0.643 | 0.225 |
| Overall-accuracy heuristic | 0.673 (0.669 to 0.678) | 0.693 | 0.595 | 0.203 |
| Skill-accuracy heuristic | 0.689 (0.685 to 0.694) | 0.684 | 0.613 | 0.212 |
| **Logistic regression (shipped)** | **0.712 (0.707 to 0.717)** | **0.714** | **0.571** | **0.193** |

![AUC by model](knowledge-tracing/results/model_comparison.png)

| ROC curve | Calibration |
|---|---|
| ![ROC curve on held-out students](knowledge-tracing/results/roc.png) | ![Calibration plot](knowledge-tracing/results/calibration.png) |

All numbers above are copied from `knowledge-tracing/results/results.json`, which `train.py` writes. The charts come from `train.py` and `plot_comparison.py`.

### How to read the results

- **AUC** is the chance that a randomly chosen correct answer is ranked above a randomly chosen wrong one (0.5 is guessing). **Log loss** and **Brier** score the probabilities themselves, so they punish confident wrong predictions. Lower is better for both.
- **Accuracy is a weak metric here.** 65.8% of answers are correct, so always predicting "correct" scores 0.658. The model's 0.714 is a gain of about 5.6 points over that floor, not over 50%.
- **The gain is real but modest.** The model's interval (0.707 to 0.717) does not overlap the best baseline's (0.685 to 0.694), so the improvement is not noise. In practice, how well a student did on this skill so far already explains most of what the model knows.
- **Calibration** asks whether a 70% prediction comes true about 70% of the time. The curve sits close to the diagonal, which matters because the UI shows a percentage to a student. The lowest-probability decile is slightly over-confident (mean predicted 0.29, observed 0.25).

### What the model learned

Coefficients on standardised features (from `results.json`). A larger positive value means the feature pushes the predicted chance of a correct answer up.

| Feature | Coefficient |
|---|---|
| `overall_rate` | +0.395 |
| `skill_rate` | +0.366 |
| `last_correct` | +0.184 |
| `recent_rate` | +0.095 |
| `has_history` | +0.070 |
| `log_n_overall` | -0.068 |
| `log_n_skill` | -0.072 |

The two accuracy rates dominate. The two count features have small negative coefficients. One possible explanation (not tested) is that in a skill builder, students who answer many questions on one skill are often the ones still struggling to reach the mastery threshold. Either way, do not read it as "practice hurts".

## Models compared

All evaluated on a **student-level** train/test split (no student appears in both).

1. Majority class (floor)
2. Overall-accuracy heuristic (the student's running accuracy, no skill information)
3. Skill-accuracy heuristic (running accuracy on the skill being asked)
4. Logistic regression on seven skill-agnostic features

A GRU and a DKT are compared separately under "Sequence models and cross-validation".

### Why skill-agnostic features

ASSISTments skill ids do not exist in the LMS, so the model never sees a skill id. It sees the student's history on the skill being asked about plus their overall history:

| Feature | Meaning |
|---|---|
| `log_n_skill` | log(1 + previous attempts on this skill) |
| `skill_rate` | smoothed accuracy on this skill |
| `last_correct` | was the last attempt on this skill correct (0 if none) |
| `recent_rate` | smoothed accuracy over the last 3 attempts on this skill |
| `overall_rate` | smoothed accuracy across all skills |
| `log_n_overall` | log(1 + previous attempts on any skill) |
| `has_history` | 1 if the student already attempted this skill |

Accuracies are smoothed toward a prior of 0.5 with weight 2, so a single answer does not read as 0% or 100%. Definitions are in `knowledge-tracing/features.py`. The same definitions are implemented in `backend/src/mastery/mastery.features.ts`, and both are tested against `knowledge-tracing/golden.json`.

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
| **Logistic regression (shipped)** | 0.714 +- 0.004 | 0.713 | 0.571 | 0.193 | yes |
| GRU, skill-agnostic | 0.720 +- 0.005 | 0.716 | 0.565 | 0.191 | yes |
| DKT (skill ids) | 0.747 +- 0.003 | 0.728 | 0.548 | 0.184 | no, needs skill ids |

![5-fold cross-validated AUC](knowledge-tracing/results/cv_comparison.png)

**Result: the GRU does not ship.** It beats logistic regression in all 5 folds, but only by +0.0053 to +0.0066 (mean +0.0059), below the 0.01 bar. The extra complexity of serving a recurrent network (a TypeScript port or an ONNX runtime in the API) is not worth that. The DKT wins every fold by +0.0308 to +0.0358 (mean +0.0335), but it cannot be used here.

The cross-validation also gives the error bar the single split lacked: logistic regression scores 0.714 +- 0.004 across folds, so the earlier single-split 0.712 is ordinary variation.

### Exploratory follow-up (run after seeing the result)

Two questions came up once the numbers were in. These runs are **not part of the decision rule** and are labeled exploratory. Code: `ablations.py`, results in `results/ablations.json`. The script checks that it reproduces the exact fold split (its logistic AUC must equal the one above).

1. **Is the DKT's lead just "it knows which skill is asked"?** Logistic regression with skill identity added, same 5 folds:

| Model | Mean AUC over 5 folds |
|---|---|
| Logistic regression (shipped features) | 0.7138 |
| + skill difficulty (training students' smoothed accuracy on the skill) | 0.7282 |
| + skill one-hot | 0.7313 |
| DKT (for reference) | 0.7473 |

Skill identity alone closes about 52% of the gap between logistic regression and the DKT, and a single difficulty number per skill closes most of that. The rest of the gap is plausibly sequence modeling on top of skill identity, but these runs cannot separate the two.

2. **Was the GRU undertrained?** All 5 folds ran the full 20 epochs, and the best epoch was the last allowed one (20) in 4 of them (19 in the fifth), so it was still improving. On fold 0 only, allowing up to 60 epochs gave AUC 0.7295 (best epoch 43), against 0.7260 at 20 epochs and 0.7194 for logistic regression: a gain of +0.0101 on that fold. It was not run on the other folds, so the pre-set rule is **not** met and no claim is made. Even if it held on every fold it would only just reach the bar.

**What this suggests for the LMS.** The cheapest real improvement is not a bigger network but a **skill-difficulty feature**: how the class does on that skill. In the LMS it would have to be computed from the platform's own answers (excluding the student being scored), and classes are small, so it would be noisy. It is untested on LMS data and not implemented.

**Limits.** One dataset; school math, not computer science; fold-to-fold spread is small but all folds share the same dataset; the GRU and DKT used one seed per fold and fixed, untuned hyperparameters (hidden size 32 and 64, window 100); the exploratory follow-up covers 60 epochs on one fold only.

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
    test_sequence.py                        4 tests (need PyTorch; skipped in CI)
    synthetic.py                            simulated students (pipeline tests and demo seed only)
    make_golden.py, golden.json             shared test vectors for Python and TypeScript
    test_features.py                        8 tests
    results/                                results.json, cv_results.json, ablations.json and the PNG charts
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

## Honest limitations

- **Domain gap.** ASSISTments is school math; the LMS teaches computer science. The model learns *how history predicts the next answer*, not subject content, which is why it transfers at all, but it is not validated on LMS data.
- **One dataset.** Cross-validation gives an error bar (logistic regression 0.714 +- 0.004 across folds) but there is no second dataset.
- **No time features.** The data has response times and hint counts; the model ignores them, so it does not know whether an answer was a quick recall or a long struggle.
- **Cold start.** A real LMS user starts with no history; mastery for them is a smoothed estimate until they answer a few questions (the UI flags early estimates).
- **Mastery is a prediction, not a measurement.** It is the chance of getting the next question right, not a certified skill level.
- **Simulated demo data.** The seeded `Simulated Learner NN` accounts and the demo student's history are synthetic, and are never used for any reported metric.

## Next steps

- Try a **skill-difficulty feature** computed from the LMS's own answers (excluding the student being scored). It closed most of the skill-identity gap in the exploratory run, but classes are small, so it needs checking on real LMS data before it is trusted.
- Add item difficulty and response-time features.
- Check calibration and ranking on real LMS answers once there are enough of them.
- Tune the GRU properly (more epochs, several seeds on every fold) only if a bigger gain would justify serving it.
