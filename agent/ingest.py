"""Turn course materials into slide/page-level chunks with citations."""
from __future__ import annotations

import json
from dataclasses import dataclass, asdict
from pathlib import Path

COURSES_ROOT = Path(__file__).resolve().parent.parent / "courses"
MIN_CHARS = 20
SUPPORTED = {".pptx", ".pdf", ".docx", ".html", ".htm", ".txt", ".md"}


@dataclass
class Chunk:
    course_id: str
    source: str
    locator: str  # "slide 4" or "page 2"
    text: str


@dataclass
class IngestReport:
    chunks: int
    files: int
    skipped: list[str]


def _notes_text(slide) -> str:
    if not slide.has_notes_slide:
        return ""
    frame = slide.notes_slide.notes_text_frame
    return frame.text if frame is not None else ""


def _shape_texts(shapes) -> list[str]:
    parts: list[str] = []
    for sh in shapes:
        if sh.shape_type == 6:  # group: recurse
            parts += _shape_texts(sh.shapes)
            continue
        if sh.has_text_frame:
            parts.append(sh.text_frame.text)
        if getattr(sh, "has_table", False) and sh.has_table:
            parts += [c.text for r in sh.table.rows for c in r.cells]
    return parts


def _pptx(path: Path) -> list[tuple[str, str]]:
    from pptx import Presentation

    out = []
    for i, slide in enumerate(Presentation(path).slides, 1):
        parts = _shape_texts(slide.shapes) + [_notes_text(slide)]
        out.append((f"slide {i}", "\n".join(p for p in parts if p.strip())))
    return out


def _pdf(path: Path) -> list[tuple[str, str]]:
    from pypdf import PdfReader

    return [(f"page {i}", p.extract_text() or "") for i, p in enumerate(PdfReader(path).pages, 1)]


PART_CHARS = 1500  # Word, web and text files have no slides or pages, so split them into passages this size


def _parts(text: str) -> list[tuple[str, str]]:
    """Pack paragraphs into ~PART_CHARS passages labelled "page 1", "page 2"... so citations stay precise."""
    paras = [p.strip() for p in text.split("\n") if p.strip()]
    pieces: list[str] = []
    for p in paras:  # hard-split any single paragraph that is longer than a passage
        pieces += [p[i:i + PART_CHARS] for i in range(0, len(p), PART_CHARS)]
    parts, cur = [], ""
    for piece in pieces:
        if cur and len(cur) + len(piece) + 1 > PART_CHARS:
            parts.append(cur)
            cur = piece
        else:
            cur = f"{cur}\n{piece}" if cur else piece
    if cur:
        parts.append(cur)
    return [(f"page {i}", t) for i, t in enumerate(parts, 1)] or [("page 1", "")]


def _docx(path: Path) -> list[tuple[str, str]]:
    from docx import Document

    return _parts("\n".join(p.text for p in Document(path).paragraphs))


def _html(path: Path) -> list[tuple[str, str]]:
    from bs4 import BeautifulSoup

    return _parts(BeautifulSoup(path.read_text(encoding="utf-8", errors="ignore"), "html.parser").get_text("\n", strip=True))


def _txt(path: Path) -> list[tuple[str, str]]:
    return _parts(path.read_text(encoding="utf-8", errors="ignore"))


READERS = {".pptx": _pptx, ".pdf": _pdf, ".docx": _docx, ".html": _html, ".htm": _html, ".txt": _txt, ".md": _txt}


def ingest_course(course_id: str, root: Path = COURSES_ROOT) -> IngestReport:
    course_dir = Path(root) / course_id
    chunks: list[Chunk] = []
    skipped: list[str] = []
    files = 0
    for path in sorted((course_dir / "materials").iterdir()) if (course_dir / "materials").exists() else []:
        if path.suffix.lower() not in SUPPORTED or not path.is_file():
            continue
        files += 1
        try:
            pieces = READERS[path.suffix.lower()](path)
        except Exception:
            skipped.append(path.name)
            continue
        kept = [(loc, " ".join(t.split())) for loc, t in pieces if len(t.strip()) >= MIN_CHARS]
        if not kept:
            skipped.append(path.name)
        chunks += [Chunk(course_id, path.name, loc, t) for loc, t in kept]
    index = course_dir / "index"
    index.mkdir(exist_ok=True)
    (index / "chunks.json").write_text(json.dumps([asdict(c) for c in chunks]), encoding="utf-8")
    return IngestReport(chunks=len(chunks), files=files, skipped=skipped)


def load_chunks(course_id: str, root: Path = COURSES_ROOT) -> list[Chunk]:
    path = Path(root) / course_id / "index" / "chunks.json"
    if not path.exists():
        return []
    return [Chunk(**d) for d in json.loads(path.read_text(encoding="utf-8"))]
