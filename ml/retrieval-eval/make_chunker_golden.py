"""Writes chunker_golden.json: the Python chunker's output on fixed inputs.

backend/src/assistant/chunker.spec.ts reads this file and must produce identical chunks, so
the retrieval evaluation provably chunks text the way the production assistant does.
Re-run only if the chunking rules change deliberately (in both languages).
"""

import hashlib
import json
from pathlib import Path

from chunker import chunk_text
from corpus import load_corpus

SIZES = [300, 600, 900, 1500]
OVERLAP = 120

EDGE = [
    ("empty", "  \n\n  ", 900, 120),
    ("one short paragraph", "Just one short paragraph.", 900, 120),
    ("packs paragraphs", "one\n\ntwo\n\nthree", 900, 120),
    ("splits at the limit", "a" * 60 + "\n\n" + "b" * 60, 100, 20),
    ("oversized paragraph", "".join(str(i % 10) for i in range(300)), 100, 20),
    ("oversized then short", "x" * 250 + "\n\nshort tail", 100, 20),
    ("blank lines with spaces", "first\n   \nsecond\n\n\n\nthird", 12, 4),
]


def sha(text: str) -> str:
    return hashlib.sha1(text.encode("utf-8")).hexdigest()


corpus = load_corpus()
lessons = [
    {
        "course": course,
        "title": lesson.title,
        "text": lesson.content,
        "bySize": {
            str(size): [sha(c) for c in chunk_text(lesson.content, size, OVERLAP)] for size in SIZES
        },
    }
    for course, items in corpus.items()
    for lesson in items
]
edge = [
    {
        "name": name,
        "text": text,
        "maxChars": mc,
        "overlap": ov,
        "chunks": chunk_text(text, mc, ov),
    }
    for name, text, mc, ov in EDGE
]
out = {"overlap": OVERLAP, "sizes": SIZES, "edgeCases": edge, "lessons": lessons}
Path(__file__).with_name("chunker_golden.json").write_text(
    json.dumps(out, indent=1) + "\n", encoding="utf-8"
)
print(
    f"wrote chunker_golden.json: {len(edge)} edge cases, "
    f"{len(lessons)} lessons x {len(SIZES)} sizes"
)
