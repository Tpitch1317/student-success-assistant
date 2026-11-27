"""One slide (or page) of a course file, for the "open this slide" viewer behind every citation.

Display only: nothing here goes to the AI model. PowerPoint slides come back with their heading, text, speaker notes
and pictures; other files (PDF pages, documents) come back as the text the course index already holds.
"""
from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path

from agent.ingest import Chunk, _notes_text

GROUP = 6
FOOTER = re.compile(r"^\d+(-\d+)?$")  # page-number footers like "4-36"


def _num(locator: str) -> int:
    m = re.search(r"\d+", locator)
    return int(m.group()) if m else 0


@lru_cache(maxsize=8)
def _deck(path: str, mtime: float):
    from pptx import Presentation

    return Presentation(path)


def _pictures(shapes) -> list:
    out = []
    for sh in shapes:
        if sh.shape_type == GROUP:
            out += _pictures(sh.shapes)
            continue
        try:
            img = sh.image  # pictures and picture placeholders
        except (AttributeError, ValueError, KeyError):
            continue
        out.append(img)
    return out


def _slide(path: Path, n: int):
    deck = _deck(str(path), path.stat().st_mtime)
    if not 1 <= n <= len(deck.slides):
        raise IndexError(n)
    return deck.slides[n - 1], len(deck.slides)


def _blocks(shapes, skip: str) -> list[dict]:
    """Text boxes as lists of lines and tables as rows, in slide order; the heading is shown separately."""
    out: list[dict] = []
    for sh in shapes:
        if sh.shape_type == GROUP:
            out += _blocks(sh.shapes, skip)
        elif getattr(sh, "has_table", False) and sh.has_table:
            out.append({"type": "table", "rows": [[c.text.strip() for c in r.cells] for r in sh.table.rows]})
        elif sh.has_text_frame:
            lines = [ln.strip() for ln in sh.text_frame.text.splitlines() if ln.strip()]
            if lines and " ".join(lines) != skip and not all(FOOTER.match(ln) for ln in lines):
                out.append({"type": "text", "lines": lines})
    return out


def slide_detail(path: Path | None, chunks: list[Chunk], source: str, n: int) -> dict:
    """{n, total, unit, heading, blocks, notes, images}. Raises IndexError for a slide that doesn't exist."""
    if path is not None and path.suffix.lower() == ".pptx" and path.exists():
        slide, total = _slide(path, n)
        title = slide.shapes.title
        heading = " ".join(title.text_frame.text.split()) if title is not None and title.has_text_frame else ""
        return {"n": n, "total": total, "unit": "slide", "heading": heading, "blocks": _blocks(slide.shapes, heading),
                "notes": _notes_text(slide).strip(), "images": len(_pictures(slide.shapes))}
    mine = sorted((c for c in chunks if c.source == source), key=lambda c: _num(c.locator))
    by_num = {_num(c.locator): c for c in mine}
    if n not in by_num:
        raise IndexError(n)
    c = by_num[n]
    return {"n": n, "total": max(by_num), "unit": c.locator.split()[0], "heading": "",
            "blocks": [{"type": "text", "lines": [ln.strip() for ln in c.text.splitlines() if ln.strip()]}], "notes": "", "images": 0}


def slide_image(path: Path, n: int, i: int) -> tuple[bytes, str]:
    slide, _ = _slide(path, n)
    pics = _pictures(slide.shapes)
    if not 0 <= i < len(pics):
        raise IndexError(i)
    return pics[i].blob, pics[i].content_type
