# ML: knowledge tracing

Predicts whether a student's **next** answer on a skill will be correct, from their quiz history. The LMS shows that probability as per-skill *mastery*.

## Status

| Piece | State |
|---|---|
| Feature definitions (Python and TypeScript, pinned together by `golden.json`) | Done and tested |
| Training and evaluation pipeline (student-level split, baselines, bootstrap CI, calibration) | Done and tested on simulated data |
| Training on real data (ASSISTments 2009-2010 skill builder) | Done. Results below, reproduced by `train.py` |
| Model shipped in the app | Logistic regression, exported to `backend/src/mastery/mastery-model.ts`. The UI labels it as a model and shows the dataset and held-out AUC. Users with no history still get a labeled estimate |

## Results (real data, held-out students)

Data: 283,105 answers from 4,163 students and 112 skills, after dropping rows without a skill and duplicate rows of multi-skill problems. Student-level split: 3,330 students train, 833 test (57,213 test answers, seed 42). Base rate correct: 0.658. AUC interval is a 200-sample bootstrap on the test answers.

| Model | AUC (95% CI) | Accuracy | Log loss | Brier |
|---|---|---|---|---|
| Majority class | 0.500 (0.500 to 0.500) | 0.658 | 0.643 | 0.225 |
| Overall-accuracy heuristic | 0.673 (0.669 to 0.678) | 0.693 | 0.595 | 0.203 |
| Skill-accuracy heuristic | 0.689 (0.685 to 0.694) | 0.684 | 0.613 | 0.212 |
| Logistic regression (shipped) | 0.712 (0.707 to 0.717) | 0.714 | 0.571 | 0.193 |

Plots: `knowledge-tracing/results/roc.png` and `calibration.png`. The model is slightly over-confident for the lowest-probability decile (mean predicted 0.29 vs observed 0.25). This is one split of one dataset: no cross-validation and no test on LMS data.

## Models compared

All evaluated on a **student-level** train/test split (no student appears in both).

1. Majority class (floor)
2. Overall-accuracy heuristic (the student's running accuracy, no skill information)
3. Skill-accuracy heuristic (running accuracy on the skill being asked)
4. Logistic regression on seven skill-agnostic features

A sequence model (GRU/DKT) is planned but deliberately not built yet; it needs PyTorch and the logistic baseline should be measured first.

### Why skill-agnostic features

ASSISTments skill ids do not exist in the LMS, so the model never sees a skill id. It sees the student's history on the skill being asked about plus their overall history: `log_n_skill`, `skill_rate`, `last_correct`, `recent_rate`, `overall_rate`, `log_n_overall`, `has_history` (definitions in `knowledge-tracing/features.py`). Accuracies are smoothed toward a prior of 0.5 with weight 2. The same definitions are implemented in `backend/src/mastery/mastery.features.ts` and both are tested against `knowledge-tracing/golden.json`.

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

1. Download the public **ASSISTments 2009-2010 "skill builder"** dataset (the official page is https://sites.google.com/site/assistmentsdata/; the `edudata` project mirrors it as `assistment-2009-2010-skill`, file `2009_skill_builder_data_corrected.zip`). The CSV inside is named `skill_builder_data_corrected.csv`; save it as `skill_builder_data.csv` (columns include `order_id`, `user_id`, `skill_id`, `correct`).
2. Put it at `ml/knowledge-tracing/data/skill_builder_data.csv`. The `data/` folder is gitignored; raw data is never committed.
3. Train, evaluate and export the model for the API:

```bash
cd ml/knowledge-tracing
python train.py --data data/skill_builder_data.csv \
    --export-ts ../../backend/src/mastery/mastery-model.ts
```

This writes `results/results.json`, `results/roc.png` and `results/calibration.png`, and regenerates `backend/src/mastery/mastery-model.ts`. After that the API switches from "estimate" to "model" automatically and the UI says which dataset the model was trained on and its held-out AUC.

Data preparation: rows without a skill are dropped, and one row is kept per interaction (the export repeats a row per skill of multi-skill problems).

## Honest limitations

- ASSISTments is school math; the LMS teaches other subjects. The model learns *how history predicts the next answer*, not subject content, which is why it transfers at all, but it is not validated on LMS data.
- Real LMS users start with no history; mastery for them is an estimate until they answer a few questions (the UI flags early estimates).
- The demo data in the seed (the `Simulated Learner NN` accounts and the demo student's history) is **simulated**, not real students.
