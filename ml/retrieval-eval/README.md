# Retrieval evaluation (study assistant)

How well does the "Ask this course" assistant find the right lesson passage, and would a different embedding model or chunk size do better? This folder answers that with a small, fully reproducible benchmark. The assistant's answers themselves (faithfulness) are **not** evaluated here, only retrieval.

## Headline

On this benchmark the shipped setup (gemini-embedding-001, 900-character passages, lesson title prepended, top 5) finds the passage that contains the evidence in the top 5 for **47 of 48 questions** (Recall@5 0.979, MRR 0.919, 95% interval 0.859 to 0.969), against 0.402 and 0.254 for a random order. The right **lesson** is in the top 5 for every question. **No alternative passed the decision rule that was fixed beforehand, so the shipped setup stays.** The benchmark is small and nearly saturated, so read it as "nothing here argues for a change", not as a measured 98% accuracy on real student questions.

## Setup

- **Corpus:** three courses written for this evaluation (Data Structures, SQL, Networking and the Web), six text lessons each, 27,371 characters in total ([corpus/](corpus/)). Written for this evaluation by an AI assistant (Claude), not by a subject-matter expert, and not independently reviewed yet, so please review the lessons and questions for accuracy. The original seeded demo courses (two or three short lessons) were too small to evaluate retrieval (the top 5 of about 6 passages proves nothing). The three computer-science demo courses now reuse this corpus plus a code example per lesson, and a unit test keeps the two identical.
- **Questions:** 48 answerable questions (24 "lexical", 24 "paraphrase"), and 12 questions the course does not cover ([questions.json](questions.json)). Each answerable question carries one or more **evidence strings** copied verbatim from a lesson. A test checks that every evidence string occurs exactly once in the lesson it names, and that the unanswerable questions use terms that appear nowhere in the course.
- **Because the same author wrote both lessons and questions**, the word overlap between a question and its evidence is measured, not assumed: on average 51% of a "lexical" question's content words occur in its evidence, and 29% for a "paraphrase" question. Paraphrase questions are less lexical, not free of overlap.
- **Hit rule:** a retrieved passage is correct when it contains the **whole** of at least one evidence string. This does not depend on chunking, so chunk sizes compare fairly. A chunk size that cuts the evidence in half cannot hit it, and that is a real property of the chunker.
- **Retrieval:** exactly like the assistant: only the passages of the question's own course are ranked, by cosine similarity of the embedded question and passages, and the top 5 count. Passages are embedded with the lesson title prepended and `RETRIEVAL_DOCUMENT` / `RETRIEVAL_QUERY` task types at 768 dimensions.
- **Same chunker as production:** `chunker.py` is a line-by-line port of `backend/src/assistant/chunker.ts`, and a shared golden file ([chunker_golden.json](chunker_golden.json)) is checked by both a Python and a TypeScript test, so the evaluation provably chunks like the assistant.
- **Arms compared:** a random order; BM25 (a keyword-only baseline); three embedding models (`gemini-embedding-001`, which is shipped, `gemini-embedding-2`, and the open `bge-small-en-v1.5` run locally); four chunk sizes (300, 600, 900, 1500 characters); the shipped setup without the lesson title; and an exploratory fusion of BM25 and the shipped model.

## Decision rule (fixed before the first run)

Recommend changing the shipped setup to another arm only if **all** hold: its MRR beats the shipped setup's by at least 0.05; the 95% paired-bootstrap interval of that difference (resampling questions) is above 0; and the difference is not negative for either question type. Otherwise keep the shipped setup. With 19 arms (18 of them compared against the shipped setup), one passing arm would be a lead to check, not proof.

## Results

Recall@k is the share of questions whose evidence is in the top k passages; MRR is the mean of 1 / (rank of the first correct passage); "lesson R@5" asks whether the right lesson is among the top 5 passages; "unreachable" counts questions whose evidence no chunk contains in full (the chunker cut it). The last column is the MRR difference against the shipped setup with a 95% paired-bootstrap interval.

| Arm | R@1 | R@3 | R@5 | MRR (95% CI) | Lesson R@5 | Unreach. | MRR vs shipped |
|---|---|---|---|---|---|---|---|
| Random order | 0.083 | 0.242 | 0.402 | 0.254 (0.248 to 0.260) | 0.678 | 0 | - |
| BM25 (keywords) @300 | 0.562 | 0.812 | 0.833 | 0.694 (0.585 to 0.795) | 1.000 | 5 | -0.226 (-0.329 to -0.118) |
| BM25 (keywords) @600 | 0.750 | 0.938 | 0.979 | 0.851 (0.765 to 0.921) | 1.000 | 0 | -0.069 (-0.143 to +0.009) |
| BM25 (keywords) @900 | 0.833 | 0.938 | 1.000 | 0.900 (0.830 to 0.958) | 1.000 | 0 | -0.019 (-0.087 to +0.050) |
| BM25 (keywords) @1500 | 0.812 | 0.958 | 1.000 | 0.891 (0.818 to 0.952) | 1.000 | 0 | -0.028 (-0.092 to +0.042) |
| gemini-embedding-001 @300 | 0.729 | 0.875 | 0.875 | 0.798 (0.693 to 0.898) | 0.979 | 5 | -0.121 (-0.221 to -0.027) |
| gemini-embedding-001 @600 | 0.896 | 0.979 | 0.979 | 0.939 (0.878 to 0.990) | 0.979 | 0 | +0.020 (-0.032 to +0.072) |
| **gemini-embedding-001 @900 (shipped)** | 0.854 | 0.979 | 0.979 | 0.919 (0.859 to 0.969) | 1.000 | 0 | - |
| gemini-embedding-001 @1500 | 0.958 | 0.979 | 0.979 | 0.971 (0.924 to 1.000) | 1.000 | 0 | +0.052 (+0.000 to +0.104) |
| gemini-embedding-001 @900, no lesson title | 0.896 | 0.979 | 0.979 | 0.941 (0.882 to 0.983) | 1.000 | 0 | +0.022 (+0.000 to +0.053) |
| gemini-embedding-2 @300 | 0.729 | 0.854 | 0.875 | 0.796 (0.693 to 0.898) | 0.979 | 5 | -0.124 (-0.233 to -0.026) |
| gemini-embedding-2 @600 | 0.938 | 0.958 | 0.979 | 0.951 (0.889 to 1.000) | 0.979 | 0 | +0.032 (-0.032 to +0.093) |
| gemini-embedding-2 @900 | 0.896 | 0.979 | 0.979 | 0.940 (0.880 to 0.990) | 0.979 | 0 | +0.021 (-0.042 to +0.083) |
| gemini-embedding-2 @1500 | 0.917 | 0.979 | 0.979 | 0.951 (0.894 to 0.990) | 1.000 | 0 | +0.032 (-0.010 to +0.083) |
| bge-small-en-v1.5 @300 | 0.583 | 0.729 | 0.771 | 0.674 (0.559 to 0.783) | 0.979 | 5 | -0.245 (-0.353 to -0.137) |
| bge-small-en-v1.5 @600 | 0.708 | 0.896 | 0.917 | 0.816 (0.730 to 0.896) | 0.958 | 0 | -0.103 (-0.191 to -0.029) |
| bge-small-en-v1.5 @900 | 0.708 | 0.938 | 0.958 | 0.828 (0.753 to 0.901) | 0.979 | 0 | -0.092 (-0.158 to -0.030) |
| bge-small-en-v1.5 @1500 | 0.708 | 0.958 | 0.958 | 0.832 (0.752 to 0.906) | 0.979 | 0 | -0.088 (-0.160 to -0.025) |
| Hybrid: BM25 + gemini-embedding-001 @900 | 0.854 | 0.979 | 0.979 | 0.920 (0.860 to 0.969) | 1.000 | 0 | +0.000 (-0.041 to +0.042) |

![MRR by approach and chunk size](results/retrieval_mrr.png)

## What it shows

- **The shipped setup is already near the ceiling here.** Recall@5 0.979 (interval 0.938 to 1.000), MRR 0.919. The one question missed by every embedding arm is `net14` ("what does a server signal when it wants a client to slow down?"): the top results are TCP flow-control passages, and the question really is ambiguous. It is kept in the set on purpose.
- **No arm passes the rule.** The closest is gemini-embedding-001 with 1500-character passages: MRR +0.052 (+0.000 to +0.104) against the shipped setup, but the interval touches 0 and the lexical questions get slightly worse (-0.021), so it fails. gemini-embedding-2 is +0.021 to +0.032 MRR better at 600 to 1500 characters, not distinguishable from noise. Dropping the lesson title is +0.022 (+0.000 to +0.053), below the 0.05 bar. BM25 + embedding fusion changes nothing (+0.000 (-0.041 to +0.042)).
- **300-character passages are clearly worse.** 5 of 48 questions become unanswerable because the chunker slices through the evidence (it cuts oversized paragraphs at a fixed length), and MRR drops by 0.121 (interval -0.221 to -0.027). From 600 to 1500 characters the differences are small, so 900 sits on a plateau.
- **A keyword baseline is hard to beat on this corpus.** BM25 @900 scores MRR 0.900 against 0.919 for the shipped model, a difference of -0.019 (-0.087 to +0.050): statistically indistinguishable. The embedding model's advantage, if any, is on the paraphrase questions (shipped 0.839 against BM25's 0.821 at 900 characters; 0.964 at 1500), but with 24 such questions it cannot be called significant. Do not read this benchmark as proof that embeddings beat keywords.
- **The open local model is worse.** bge-small @900 scores MRR 0.828, -0.092 (-0.158 to -0.030) against the shipped setup (the interval excludes 0).
- **Similarity can tell "not covered" from "covered".** For the shipped model the top-1 cosine similarity separates the 48 answerable questions from the 12 unanswerable ones with AUC 0.986 (answerable median 0.714, not covered median 0.634). The ranges overlap slightly (lowest answerable 0.622, highest not covered 0.658), and the scale is model-specific: gemini-embedding-2 scores higher overall (medians 0.80 and 0.67), and bge-small separates poorly (AUC 0.77). The assistant today has no similarity cut-off and relies on the model saying "That is not covered in this course." This is an exploratory finding on 12 questions, not a tuned threshold.

![Top-1 similarity, answerable vs not covered](results/retrieval_unanswerable.png)

## What this does not show

- **Small, synthetic, single-author.** 48 questions over 18 lessons that the same author (an AI assistant) wrote, with no independent review. Intervals are wide (Recall@5 0.938 to 1.000) and the shipped setup misses a single question, so the benchmark can no longer tell good configurations apart.
- **Real courses are bigger and messier.** Each course here has about 12 passages at 900 characters (37 across the three), which is why a random order already finds the evidence in the top 5 for about 40% of questions; a course with hundreds of passages, repeated topics and real student phrasing will be harder, and nothing here predicts how much.
- **Many comparisons.** 18 arms were compared against the shipped setup; a lone "significant" difference would deserve suspicion.
- **Strict hit rule, one run, one date.** Results are for the models available on 2026-11-30 and one chunker. Embeddings are cached for reproducibility; re-running from scratch calls the API again.
- **Retrieval only.** Whether the answers are faithful to the retrieved passages is not measured, and there are no real student questions.
- **Course-scoped only.** Retrieval across courses is not what the assistant does and is not evaluated.

## Reproduce

```bash
cd ml
pip install -r requirements.txt fastembed       # fastembed only for the local bge-small arm
cd retrieval-eval
# the API key is read from GEMINI_API_KEY or ml/.env (gitignored); the first run calls the API
python evaluate.py          # writes results/results.json (embeddings are cached in cache/, gitignored)
python plot_retrieval.py    # redraws the two charts
pytest                      # data validity, chunker parity and metric tests (no network)
```

The numbers in this README are generated from `results/results.json`. If you change the corpus or the chunker, re-run `python make_chunker_golden.py` and the TypeScript chunker test.

## Files

| File | What it is |
|---|---|
| `corpus/*.md` | the three courses (one `##` section per lesson) |
| `questions.json` | the questions, with evidence strings for the answerable ones |
| `chunker.py`, `chunker_golden.json`, `make_chunker_golden.py` | Python port of the production chunker and the shared golden file |
| `embedders.py` | Gemini and local embedding clients with an on-disk cache (the API key is never printed or cached) |
| `retrieval.py` | hit rule, ranking, BM25, metrics, bootstrap |
| `evaluate.py` | runs every arm, applies the decision rule, writes `results/results.json` |
| `plot_retrieval.py` | the charts |
| `test_retrieval_eval.py` | 22 tests, no network |

## Next steps

- A **harder benchmark**: bigger courses, lessons that repeat a topic, questions with several relevant passages, and real student questions once the assistant has been used.
- Try a **similarity cut-off** that refuses before calling the language model, calibrated on many more unanswerable questions than 12, and keep it model-specific.
- **Faithfulness**: check that each claim in an answer is supported by the cited passages.
- Re-run when a new embedding model appears; the harness makes that a one-line change in `embedders.py`.
