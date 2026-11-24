import json
from pathlib import Path

import pytest
from docx import Document
from pptx import Presentation

from agent.ingest import Chunk, ingest_course, load_chunks


def make_course(tmp_path: Path, cid="demo") -> Path:
    mat = tmp_path / cid / "materials"
    mat.mkdir(parents=True)
    return mat


def make_pptx(path: Path, slides: list[str]):
    prs = Presentation()
    for text in slides:
        s = prs.slides.add_slide(prs.slide_layouts[5])
        s.shapes.title.text = text
    prs.save(path)


def test_pptx_one_chunk_per_slide(tmp_path):
    mat = make_course(tmp_path)
    make_pptx(mat / "deck.pptx", ["Emergency funds protect you from shocks", "Budgeting basics for students", "Credit scores explained simply"])
    report = ingest_course("demo", root=tmp_path)
    chunks = load_chunks("demo", root=tmp_path)
    assert report.chunks == 3
    assert [c.locator for c in chunks] == ["slide 1", "slide 2", "slide 3"]
    assert all(c.source == "deck.pptx" and c.course_id == "demo" for c in chunks)


def test_html_txt_docx_supported(tmp_path):
    mat = make_course(tmp_path)
    (mat / "a.html").write_text("<html><body><p>Compound interest grows savings over time.</p></body></html>")
    (mat / "b.txt").write_text("Term life insurance covers a fixed period of years.")
    d = Document()
    d.add_paragraph("Index funds track a market index with low fees.")
    d.save(mat / "c.docx")
    ingest_course("demo", root=tmp_path)
    texts = " ".join(c.text for c in load_chunks("demo", root=tmp_path))
    assert "Compound interest" in texts and "Term life" in texts and "Index funds" in texts


def test_long_text_file_split_into_cited_parts(tmp_path):
    mat = make_course(tmp_path)
    paras = [f"Paragraph {i} about budgeting, saving and spending wisely. " * 8 for i in range(12)]
    (mat / "notes.txt").write_text("\n\n".join(paras))
    report = ingest_course("demo", root=tmp_path)
    chunks = load_chunks("demo", root=tmp_path)
    assert report.chunks == len(chunks) > 1
    assert [c.locator for c in chunks] == [f"page {i}" for i in range(1, len(chunks) + 1)]
    assert all(len(c.text) <= 1600 for c in chunks)
    assert "Paragraph 0" in chunks[0].text and "Paragraph 11" in chunks[-1].text


def test_empty_slide_skipped_and_reported(tmp_path):
    mat = make_course(tmp_path)
    make_pptx(mat / "sparse.pptx", ["", ""])
    report = ingest_course("demo", root=tmp_path)
    assert report.chunks == 0
    assert "sparse.pptx" in report.skipped


def test_unknown_extension_ignored(tmp_path):
    mat = make_course(tmp_path)
    (mat / "notes.xyz").write_text("should not be read at all, even if long enough")
    report = ingest_course("demo", root=tmp_path)
    assert report.files == 0 and report.chunks == 0


def test_missing_index_returns_empty(tmp_path):
    make_course(tmp_path)
    assert load_chunks("demo", root=tmp_path) == []


def test_notes_without_text_frame_does_not_drop_slide():
    from types import SimpleNamespace
    from agent.ingest import _notes_text

    slide = SimpleNamespace(has_notes_slide=True, notes_slide=SimpleNamespace(notes_text_frame=None))
    assert _notes_text(slide) == ""


def test_group_shape_text_is_extracted(tmp_path):
    mat = make_course(tmp_path)
    prs = Presentation()
    s = prs.slides.add_slide(prs.slide_layouts[6])
    g = s.shapes.add_group_shape()
    tb = g.shapes.add_textbox(0, 0, 3000000, 500000)
    tb.text_frame.text = "Mortgage amortization schedules explained"
    prs.save(mat / "grouped.pptx")
    ingest_course("demo", root=tmp_path)
    assert "Mortgage amortization" in " ".join(c.text for c in load_chunks("demo", root=tmp_path))
