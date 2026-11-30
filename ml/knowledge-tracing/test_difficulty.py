import numpy as np
import pandas as pd
from difficulty import K, class_difficulty, loso_difficulty, map_difficulty, pool_difficulty
from folds import make_folds
from synthetic import simulate

P0 = 0.5


def frame():
    # skill 1: student 1 answers [1, 1], student 2 answers [0], student 3 answers [1, 0, 0]
    rows = [
        (1, 1, 1, 1),
        (2, 1, 1, 1),
        (3, 2, 1, 0),
        (4, 3, 1, 1),
        (5, 3, 1, 0),
        (6, 3, 1, 0),
        (7, 1, 2, 1),  # skill 2: only student 1
    ]
    return pd.DataFrame(rows, columns=["order_id", "user_id", "skill_id", "correct"])


def test_loso_removes_the_students_own_answers_and_only_those():
    df = frame()
    d = loso_difficulty(df, P0)
    # student 1 on skill 1: others have 1 correct of 4 answers
    expected_s1 = (1 + K * P0) / (4 + K)
    assert np.isclose(d.iloc[0], expected_s1) and np.isclose(d.iloc[1], expected_s1)
    # student 2: others have 3 correct of 5
    assert np.isclose(d.iloc[2], (3 + K * P0) / (5 + K))
    # student 1 on skill 2: nobody else answered it, so the feature is exactly the base rate
    assert np.isclose(d.iloc[6], P0)


def test_loso_does_not_change_when_only_the_scored_students_answers_change():
    df = frame()
    before = loso_difficulty(df, P0)
    flipped = df.copy()
    flipped.loc[flipped["user_id"] == 3, "correct"] = 1
    after = loso_difficulty(flipped, P0)
    assert np.allclose(before[df["user_id"] == 3], after[df["user_id"] == 3])
    assert not np.allclose(before[df["user_id"] == 1], after[df["user_id"] == 1])


def test_pool_difficulty_is_smoothed_toward_the_base_rate():
    t = pool_difficulty(frame(), 0.8)
    # skill 1: 3 correct of 6 answers; skill 2: 1 correct of 1
    assert np.isclose(t[1], (3 + K * 0.8) / (6 + K))
    assert np.isclose(t[2], (1 + K * 0.8) / (1 + K))
    assert t[2] < 1.0  # one correct answer does not read as 100%


def test_class_difficulty_caps_students_and_answers_per_student():
    df = frame()
    rng = np.random.default_rng(0)
    t = class_difficulty(df, n_students=2, max_answers=1, p0=P0, rng=rng)
    # skill 1: 2 of the 3 students sampled, 1 answer each -> 2 answers in the estimate
    # (the exact value depends on who is drawn, but it must be one of the possible values)
    firsts = {1: 1, 2: 0, 3: 1}  # first answer of each student on skill 1
    possible = {(firsts[a] + firsts[b] + K * P0) / (2 + K) for a, b in [(1, 2), (1, 3), (2, 3)]}
    assert any(np.isclose(t[1], v) for v in possible)


def test_unseen_skills_fall_back_to_the_base_rate():
    df = frame()
    out = map_difficulty(df.assign(skill_id=99), {1: 0.9}, P0)
    assert np.allclose(out, P0)


def test_folds_are_student_level_and_cover_everyone_once():
    data = simulate(n_students=50, n_skills=4, steps=10, seed=1)
    seen_test = []
    for _k, fit, val, test in make_folds(data, 5, seed=42):
        assert set(fit).isdisjoint(val) and set(fit).isdisjoint(test) and set(val).isdisjoint(test)
        seen_test.extend(test)
    assert sorted(seen_test) == sorted(data["user_id"].unique())
