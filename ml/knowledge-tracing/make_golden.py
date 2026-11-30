"""Writes golden.json: feature vectors for fixed inputs.

The TypeScript implementation (backend/src/mastery) is tested against this file,
so both languages are pinned to the same numbers. Re-run only if the feature
definitions change deliberately.

Sections:
  cases            the 7 history features
  difficultyCases  the skill-difficulty value, including the "too few other students" rule
  modelCases       the full 8-feature vector the shipped model consumes
"""

import json
from pathlib import Path

from difficulty import MAX_ANSWERS_PER_STUDENT, MIN_OTHER_STUDENTS, K, difficulty_value
from features import FEATURES, MODEL_FEATURES, next_step_features

CASES = [
    ([], []),
    ([1], [1]),
    ([0, 0], [0, 0]),
    ([1, 0, 1, 1], [1, 1, 0, 1, 0, 1, 1]),
    ([1, 1, 1, 1, 1, 0], [0, 1, 1, 1, 1, 1, 0, 1, 0]),
]

BASE_RATE = 0.658

# (other students, correct answers, answers, base rate)
DIFFICULTY_CASES = [
    (0, 0, 0, BASE_RATE),  # nobody else: neutral
    (9, 40, 45, BASE_RATE),  # one short of the minimum: neutral even though data exists
    (10, 30, 50, BASE_RATE),  # exactly the minimum: used
    (25, 100, 125, BASE_RATE),  # an easy skill
    (25, 40, 125, BASE_RATE),  # a hard skill
    (12, 0, 10, 0.5),  # nobody got it right: pulled up by the prior
]

# (skill history, overall history, difficulty value)
MODEL_CASES = [
    ([], [], BASE_RATE),
    ([1, 0, 1, 1], [1, 1, 0, 1, 0, 1, 1], difficulty_value(100, 125, 25, BASE_RATE)),
    ([1, 1, 1, 1, 1, 0], [0, 1, 1, 1, 1, 1, 0, 1, 0], difficulty_value(40, 125, 25, BASE_RATE)),
]

out = {
    "features": FEATURES,
    "modelFeatures": MODEL_FEATURES,
    "difficultyConfig": {
        "priorWeight": K,
        "minOtherStudents": MIN_OTHER_STUDENTS,
        "maxAnswersPerStudent": MAX_ANSWERS_PER_STUDENT,
    },
    "cases": [
        {"skillHistory": s, "overallHistory": o, "features": next_step_features(s, o)}
        for s, o in CASES
    ],
    "difficultyCases": [
        {
            "otherStudents": n,
            "correct": c,
            "answers": a,
            "baseRate": p0,
            "value": difficulty_value(c, a, n, p0),
        }
        for n, c, a, p0 in DIFFICULTY_CASES
    ],
    "modelCases": [
        {
            "skillHistory": s,
            "overallHistory": o,
            "difficulty": d,
            "features": next_step_features(s, o, d),
        }
        for s, o, d in MODEL_CASES
    ],
}
Path(__file__).with_name("golden.json").write_text(json.dumps(out, indent=2) + "\n")
print(
    f"wrote golden.json: {len(CASES)} history, {len(DIFFICULTY_CASES)} difficulty, "
    f"{len(MODEL_CASES)} model cases"
)
