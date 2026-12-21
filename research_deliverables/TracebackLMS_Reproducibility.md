# TracebackLMS: Reproducibility Guide

Commands are copied from `ml/README.md`, `ml/retrieval-eval/README.md`, `.github/workflows/ci.yml` and `backend/package.json` unless marked. **[RUN]** = I executed it in this audit; **[NOT RUN]** = taken from repository docs, unverified by me; **[AUDIT]** = my own script.

## Environment
- Python 3.11.9 was used for the audit (recorded environment in `results.json` is numpy 2.4.6, pandas 3.1.1, scikit-learn 1.9.1; my re-run used pandas 3.1.2, scikit-learn 1.9.1 and reproduced outputs exactly). `ml/requirements.txt`: numpy>=2.0, pandas>=2.2, scikit-learn>=1.5, matplotlib>=3.8, pytest, ruff. `ml/requirements-dl.txt` adds CPU PyTorch.
- Node/PostgreSQL for the app: see `backend/package.json`, `docker-compose.yml`, `.github/workflows/ci.yml` **[NOT RUN]**.
- Hardware: README says full `compare_models.py` takes about 15 minutes on a 4-core CPU **[NOT RUN]**; `train.py` took about 30 s here **[RUN]**. No GPU is needed.

## Dataset
ASSISTments 2009-2010 "skill builder" (corrected): official page https://sites.google.com/site/assistmentsdata/ (per `ml/README.md:249`, not re-checked). Save as `ml/knowledge-tracing/data/skill_builder_data.csv` (gitignored). The audit file's SHA-256 is in `research_deliverables/evidence/dataset_sha256.txt`; a matching hash confirms you have the same file. Required columns: `order_id, user_id, skill_id, correct`; read as latin-1.

## Install and test **[RUN]**
```bash
cd ml
python -m venv .venv
.venv/Scripts/activate          # Windows; .venv/bin/activate on macOS/Linux
pip install -r requirements.txt
pytest                          # audit result: 39 passed, 1 skipped (PyTorch tests)
ruff check . && ruff format --check .    # [NOT RUN]
```

## Mastery model: train, evaluate, export
```bash
cd ml/knowledge-tracing
python train.py --data data/skill_builder_data.csv --out results          # writes results.json, roc.png, calibration.png
python train.py --data data/skill_builder_data.csv --export-ts ../../backend/src/mastery/mastery-model.ts   # [NOT RUN] overwrites the shipped model
python plot_comparison.py                                                  # [NOT RUN]
```
Audit **[RUN]**: `train.py --data ... --out <scratch dir>` reproduced `results.json` exactly (all metrics and CIs identical; run time about 30 s). Always use a scratch `--out` when verifying so committed results are not overwritten.

Seeds: `--seed 42` (split, bootstrap RNG, class draws use `seed + 1000 + d`); 3 class draws (`DRAWS=3`), `CLASS_SIZE=30`.

## Cross-validation, neural models, ablations **[NOT RUN]** (PyTorch needed)
```bash
cd ml && pip install -r requirements-dl.txt --extra-index-url https://download.pytorch.org/whl/cpu
cd knowledge-tracing
python compare_models.py --data data/skill_builder_data.csv    # cv_results.json (about 15 min)
python ablations.py --data data/skill_builder_data.csv         # ablations.json (exploratory)
python plot_cv.py
```
Skill-difficulty experiment (no PyTorch; needs `results/cv_results.json`; about 1 minute per README) **[NOT RUN]**:
```bash
python skill_difficulty_experiment.py --data data/skill_builder_data.csv
python plot_skill_difficulty.py
```
Logistic fold results were re-fit from data in the audit **[AUDIT]** and matched `cv_results.json` exactly.

## Retrieval evaluation
```bash
cd ml && pip install -r requirements.txt fastembed
cd retrieval-eval
pytest                      # 22 tests, no network [NOT RUN individually; included in the ml pytest above]
python evaluate.py          # CALLS THE GEMINI API (needs GEMINI_API_KEY or ml/.env); embeddings cached in cache/ [NOT RUN]
python plot_retrieval.py    # [NOT RUN]
```
Do not run `evaluate.py` without approval and quota: it makes paid/quota-limited API calls. Shipped-arm metrics were recomputed from stored ranks **[AUDIT]**.

## Audit scripts (new) **[AUDIT]**, run from the repository root
```bash
python research_deliverables/evidence/scripts/verify_kt.py            # ~3 min; writes evidence/verify_kt_output.json
python research_deliverables/evidence/scripts/verify_cv_retrieval.py  # writes evidence/verify_cv_retrieval_output.json
python research_deliverables/evidence/scripts/build_evidence.py       # writes verified_results.csv and figures/
python research_deliverables/scripts/build_deck.py                    # builds the deck and the script (needs python-pptx, Pillow)
```
Extra requirement: scipy, python-pptx.

## Application **[NOT RUN]**
See `README.md` "Run it" and `docker-compose.yml`. Backend scripts: `backend/package.json` (`npm run test`, `test:e2e`, migrations). The e2e tests need PostgreSQL. The assistant is hidden unless `GEMINI_API_KEY` is set (`README.md`, Features).

## Expected outputs
`ml/knowledge-tracing/results/{results,cv_results,ablations,skill_difficulty}.json` and PNGs; `ml/retrieval-eval/results/results.json`; regenerated `backend/src/mastery/mastery-model.ts` when `--export-ts` is used.

## Result aggregation and figures
Project figures: `plot_*.py` scripts. Audit figures and CSV: `build_evidence.py`. Fold means: `verify_cv_retrieval.py`.

## Known limitations of reproduction
- Neural-network runs vary slightly across runs/platforms (README reports up to about 0.002 AUC per fold).
- Retrieval from scratch depends on third-party model versions available on the run date (2026-11-30 for committed results) and on API access.
- The dataset is not redistributed; version equivalence rests on the README and the recorded hash.
- Library versions drift (pandas 3.1.1 vs 3.1.2 here) with no observed effect on the logistic pipeline.
- The root `Traceback-LMS-slides.pptx` has no generator in the repository.
