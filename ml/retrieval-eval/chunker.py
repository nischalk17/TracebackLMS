"""Python port of backend/src/assistant/chunker.ts (chunkText).

The evaluation must chunk text exactly like the production study assistant, so this
file mirrors the TypeScript line by line and a shared golden file
(chunker_golden.json, written by make_chunker_golden.py) pins both to identical output.
The corpus is ASCII, so JavaScript's UTF-16 string indices and Python's code points agree.
"""

from __future__ import annotations

import re

SHIPPED_MAX_CHARS = 900
SHIPPED_OVERLAP = 120


def chunk_text(text: str, max_chars: int = SHIPPED_MAX_CHARS, overlap: int = SHIPPED_OVERLAP):
    """Paragraph-aware: pack paragraphs up to max_chars; cut an oversized paragraph with overlap."""
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text)]
    paragraphs = [p for p in paragraphs if p]

    chunks: list[str] = []
    current = ""

    def flush() -> None:
        nonlocal current
        if current:
            chunks.append(current)
        current = ""

    for para in paragraphs:
        if len(para) > max_chars:
            flush()
            start = 0
            while start < len(para):
                chunks.append(para[start : start + max_chars].strip())
                if start + max_chars >= len(para):
                    break
                start += max_chars - overlap
        elif current and len(current) + len(para) + 2 > max_chars:
            flush()
            current = para
        else:
            current = f"{current}\n\n{para}" if current else para
    flush()
    return chunks
