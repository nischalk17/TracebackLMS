"""Skill difficulty: how OTHER students do on a skill.

Used as one extra feature for the mastery model. In the LMS it would come from the
class's own answers, never including the student being scored, so every function here
is written to keep the scored student's answers out of their own feature.

    difficulty(skill) = (correct + K * p0) / (answers + K)

K pseudo-answers at the base rate p0 pull skills with few answers toward the middle
(the same smoothing idea as the other features).
"""

from __future__ import annotations

import numpy as np
import pandas as pd

K = 10.0  # pseudo-answers; larger = more cautious with small classes
MIN_OTHER_STUDENTS = 10  # fewer other students than this: the feature is neutral (privacy guard)
MAX_ANSWERS_PER_STUDENT = 5  # a quiz asks a few questions per skill; count each student's first 5


def difficulty_value(
    correct: float, answers: float, other_students: int, p0: float, k: float = K
) -> float:
    """The feature value the LMS computes for one skill from the class's OTHER students.

    With fewer than MIN_OTHER_STUDENTS other students it is exactly the base rate p0 (the
    neutral value), so a tiny class never exposes one classmate's answers. The same rule is
    implemented in backend/src/mastery/mastery.features.ts and pinned by golden.json.
    """
    if other_students < MIN_OTHER_STUDENTS:
        return p0
    return (correct + k * p0) / (answers + k)


def loso_difficulty(df: pd.DataFrame, p0: float, k: float = K) -> pd.Series:
    """Leave-one-student-out difficulty for every row of df (training rows).

    A student's own answers on the skill (past AND future) are removed from the pool
    before the feature is computed for their rows.
    """
    by_user_skill = df.groupby(["user_id", "skill_id"])["correct"]
    own_sum = by_user_skill.transform("sum")
    own_cnt = by_user_skill.transform("count")
    by_skill = df.groupby("skill_id")["correct"]
    total_sum = by_skill.transform("sum")
    total_cnt = by_skill.transform("count")
    return (total_sum - own_sum + k * p0) / (total_cnt - own_cnt + k)


def pool_difficulty(pool: pd.DataFrame, p0: float, k: float = K) -> dict[int, float]:
    """Difficulty per skill from every answer in the pool (scored students are not in it)."""
    g = pool.groupby("skill_id")["correct"].agg(["sum", "count"])
    return ((g["sum"] + k * p0) / (g["count"] + k)).to_dict()


def class_difficulty(
    pool: pd.DataFrame,
    n_students: int,
    max_answers: int,
    p0: float,
    rng: np.random.Generator,
    k: float = K,
    min_students: int = 1,
) -> dict[int, float]:
    """Difficulty per skill as an LMS class would estimate it.

    For each skill, a random class of at most n_students students who attempted it,
    counting only each student's first max_answers answers on the skill (a quiz asks a
    few questions per skill, a skill builder asks many). pool must be sorted by time
    within each student (features.build_features does that). Skills that fewer than
    min_students students answered are left out, so map_difficulty gives them the base rate
    (the LMS rule, difficulty_value).
    """
    rank = pool.groupby(["user_id", "skill_id"]).cumcount()
    early = pool[rank < max_answers]
    out: dict[int, float] = {}
    for skill, g in early.groupby("skill_id"):
        students = g["user_id"].unique()
        if len(students) < min_students:
            continue
        if len(students) > n_students:
            students = rng.choice(students, size=n_students, replace=False)
            g = g[g["user_id"].isin(set(students))]
        out[int(skill)] = float((g["correct"].sum() + k * p0) / (len(g) + k))
    return out


def map_difficulty(df: pd.DataFrame, table: dict[int, float], p0: float) -> np.ndarray:
    """Look up each row's skill; skills nobody in the class has answered get the base rate."""
    return df["skill_id"].map(table).fillna(p0).to_numpy(dtype=float)
