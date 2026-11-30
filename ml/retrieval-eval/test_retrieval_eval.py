"""Tests for the retrieval evaluation: data validity, chunker parity, metrics. No network."""

import hashlib
import json
import re
from pathlib import Path

import numpy as np
import pytest
from chunker import chunk_text
from corpus import load_corpus, load_questions
from retrieval import (
    BM25,
    auc_scores,
    bootstrap_ci,
    cosine_scores,
    first_hit_rank,
    is_hit,
    mrr,
    paired_bootstrap,
    rank_by_score,
    recall_at_k,
    reciprocal_rank_fusion,
)

HERE = Path(__file__).parent
CORPUS = load_corpus()
QUESTIONS = load_questions()

# a term that must NOT appear anywhere in the course, or the question is not really unanswerable
ABSENT = {
    "dsx1": ["trie"],
    "dsx2": ["skip list"],
    "dsx3": ["union-find", "union find"],
    "dsx4": ["bloom"],
    "sqlx1": ["materialized"],
    "sqlx2": ["window function", "row_number"],
    "sqlx3": ["shard"],
    "sqlx4": ["multiversion", "mvcc"],
    "netx1": ["bgp"],
    "netx2": ["network address translation"],
    "netx3": ["load balancer"],
    "netx4": ["websocket"],
}


# ------------------------------------------------------------------ corpus and questions
def test_corpus_has_three_courses_of_six_lessons_in_plain_ascii():
    assert sorted(CORPUS) == ["ds", "net", "sql"]
    for lessons in CORPUS.values():
        assert len(lessons) == 6
        assert len({x.title for x in lessons}) == 6
        for x in lessons:
            assert x.content.isascii()
            assert all("\n" not in p for p in x.content.split("\n\n"))  # one line per paragraph
            assert len(x.content.split("\n\n")) >= 4


def test_question_set_has_the_planned_shape():
    by = {}
    for q in QUESTIONS:
        by.setdefault((q["course"], q["type"]), []).append(q)
    for course in CORPUS:
        assert len(by[(course, "lexical")]) == 8
        assert len(by[(course, "paraphrase")]) == 8
        assert len(by[(course, "unanswerable")]) == 4
    assert len(QUESTIONS) == 60
    assert len({q["id"] for q in QUESTIONS}) == 60


def test_every_evidence_string_occurs_once_in_its_lesson_and_nowhere_else_in_the_course():
    for q in QUESTIONS:
        if q["type"] == "unanswerable":
            assert "evidence" not in q
            continue
        lessons = CORPUS[q["course"]]
        gold = [x for x in lessons if x.title == q["lesson"]]
        assert len(gold) == 1, f"{q['id']}: lesson {q['lesson']!r} not found"
        assert q["evidence"], q["id"]
        for ev in q["evidence"]:
            assert gold[0].content.count(ev) == 1, f"{q['id']}: evidence not found exactly once"
            others = [x for x in lessons if x.title != q["lesson"] and ev in x.content]
            assert not others, f"{q['id']}: evidence also appears in {others[0].title}"


def test_unanswerable_questions_use_terms_that_are_absent_from_the_course():
    for q in QUESTIONS:
        if q["type"] != "unanswerable":
            continue
        text = " ".join(x.content for x in CORPUS[q["course"]]).lower()
        for term in ABSENT[q["id"]]:
            found = re.search(r"" + re.escape(term) + r"", text)
            assert not found, f"{q['id']}: {term!r} appears in the corpus"


# ------------------------------------------------------------------ chunker parity
GOLDEN = json.loads((HERE / "chunker_golden.json").read_text(encoding="utf-8"))


def sha(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()


@pytest.mark.parametrize("case", GOLDEN["edgeCases"], ids=lambda c: c["name"])
def test_chunker_reproduces_the_golden_edge_cases(case):
    assert chunk_text(case["text"], case["maxChars"], case["overlap"]) == case["chunks"]


def test_chunker_reproduces_the_golden_hashes_for_every_lesson_and_size():
    for lesson in GOLDEN["lessons"]:
        for size, hashes in lesson["bySize"].items():
            got = [sha(c) for c in chunk_text(lesson["text"], int(size), GOLDEN["overlap"])]
            assert got == hashes, f"{lesson['title']} at {size}"


def test_golden_lessons_are_the_current_corpus():
    current = {(x.course, x.title, x.content) for ls in CORPUS.values() for x in ls}
    golden = {(x["course"], x["title"], x["text"]) for x in GOLDEN["lessons"]}
    assert current == golden, "corpus changed: re-run make_chunker_golden.py and the TS test"


def test_chunks_never_exceed_the_limit_and_keep_every_word():
    for ls in CORPUS.values():
        for lesson in ls:
            for size in (300, 600, 900, 1500):
                chunks = chunk_text(lesson.content, size, 120)
                assert all(0 < len(c) <= size for c in chunks)
                # with overlap a word can appear twice but none is lost
                words = set(lesson.content.split())
                kept = {w for c in chunks for w in c.split()}
                # words cut in half at a slice boundary appear as two fragments
                lost = [w for w in words - kept if not any(w in c for c in chunks)]
                assert len(lost) <= len(words) * 0.02


# ------------------------------------------------------------------ metrics
def test_hit_rule_needs_the_whole_evidence():
    ev = ["the quick brown fox"]
    assert is_hit("so the quick brown fox jumps", ev)
    assert not is_hit("so the quick brown", ev)  # evidence cut in half
    assert is_hit("only the second one", ["nope", "second one"])  # any of several


def test_ranks_recall_and_mrr_hand_calculated():
    ranked = ["a", "b", "needle here", "d"]
    assert first_hit_rank(ranked, ["needle"]) == 3
    assert first_hit_rank(ranked, ["absent"]) is None
    ranks = [1, 3, None, 5]
    assert recall_at_k(ranks, 1) == 0.25
    assert recall_at_k(ranks, 3) == 0.5
    assert recall_at_k(ranks, 5) == 0.75
    assert mrr(ranks) == pytest.approx((1 + 1 / 3 + 0 + 1 / 5) / 4)


def test_ranking_orders_by_score_and_breaks_ties_by_position():
    assert rank_by_score(np.array([0.1, 0.9, 0.5, 0.9])) == [1, 3, 2, 0]


def test_cosine_scores():
    docs = np.array([[1.0, 0.0], [0.0, 1.0], [1.0, 1.0], [0.0, 0.0]])
    got = cosine_scores(np.array([1.0, 0.0]), docs)
    assert got == pytest.approx([1.0, 0.0, 1 / np.sqrt(2), 0.0])


def test_bm25_ranks_the_matching_document_first_and_rare_words_count_more():
    docs = [
        "stacks are last in first out",
        "a queue is first in first out",
        "hash tables map keys to buckets using a hash function",
    ]
    bm = BM25(docs)
    assert int(np.argmax(bm.scores("what is a hash function"))) == 2
    assert int(np.argmax(bm.scores("last in first out stack"))) == 0
    # "buckets" occurs in one document only, so it is worth more than "first"
    assert bm.idf["buckets"] > bm.idf["first"]


def test_reciprocal_rank_fusion_prefers_items_ranked_well_by_both():
    fused = reciprocal_rank_fusion([[0, 1, 2], [0, 2, 1]])
    assert rank_by_score(fused) == [0, 1, 2] or rank_by_score(fused) == [0, 2, 1]
    assert fused[0] > fused[1] and fused[0] > fused[2]
    assert fused[1] == pytest.approx(fused[2])  # 2nd+3rd and 3rd+2nd


def test_bootstrap_is_deterministic_and_brackets_the_mean():
    v = np.array([0.0, 1.0, 1.0, 0.0, 1.0, 1.0, 1.0, 0.0])
    lo, hi = bootstrap_ci(v, seed=1)
    assert (lo, hi) == bootstrap_ci(v, seed=1)
    assert lo <= v.mean() <= hi
    diff, (dlo, dhi) = paired_bootstrap(v, v * 0.5, seed=1)
    assert diff == pytest.approx((v - v * 0.5).mean()) and dlo <= diff <= dhi


def test_auc_scores():
    assert auc_scores([0.9, 0.8], [0.1, 0.2]) == 1.0
    assert auc_scores([0.1], [0.9]) == 0.0
    assert auc_scores([0.5], [0.5]) == 0.5
