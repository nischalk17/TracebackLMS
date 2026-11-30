"""Loads the evaluation corpus: ml/retrieval-eval/corpus/<course>.md.

Format: "# Course title", then one "## Lesson title" section per lesson; paragraphs are
separated by blank lines. A lesson's content is exactly what the LMS would store in a
text module (no markdown), and its title is the module title.
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).parent


@dataclass(frozen=True)
class Lesson:
    course: str
    title: str
    content: str


def load_corpus(directory: Path = HERE / "corpus") -> dict[str, list[Lesson]]:
    courses: dict[str, list[Lesson]] = {}
    for path in sorted(directory.glob("*.md")):
        lessons: list[Lesson] = []
        title: str | None = None
        paras: list[str] = []

        def close(course: str, title: str | None, paras: list[str], out: list[Lesson]) -> None:
            if title is not None:
                out.append(Lesson(course, title, "\n\n".join(paras).strip()))

        for line in path.read_text(encoding="utf-8").splitlines():
            if line.startswith("## "):
                close(path.stem, title, paras, lessons)
                title, paras = line[3:].strip(), []
            elif line.startswith("# "):
                continue
            elif title is not None:
                paras.append(line)
        close(path.stem, title, paras, lessons)
        # collapse the blank-line runs left by splitlines into single paragraph breaks
        courses[path.stem] = [
            Lesson(
                x.course,
                x.title,
                "\n\n".join(p.strip() for p in x.content.split("\n\n") if p.strip()),
            )
            for x in lessons
        ]
    return courses


def load_questions(path: Path = HERE / "questions.json") -> list[dict]:
    return json.loads(path.read_text(encoding="utf-8"))
