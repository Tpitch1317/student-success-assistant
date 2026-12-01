"""Student-added courses: create a course pack from the portal, upload files to it, delete it.

Uploaded courses live next to the official packs as courses/my-<code>/ and are marked `uploaded: true`
in course.yaml. Only uploaded courses can be changed or deleted from the portal, and they are
git-ignored because they hold a student's personal copies of course files.
"""
from __future__ import annotations

import re
import shutil
from pathlib import Path

import yaml

from agent.course import Course, load_course
from agent.ingest import COURSES_ROOT, SUPPORTED, ingest_course

PREFIX = "my-"
MAX_FILE_BYTES = 25 * 1024 * 1024
MAX_FILES_PER_UPLOAD = 20
MAX_NAME_CHARS = 120

# Every uploaded course gets the same conservative guardrails; the student can't loosen them.
DEFAULT_RULES = [
    "This course was added by the student from their own files, so its grading scheme isn't known. "
    "Treat assignments, quizzes, tests, exams, essays, lab reports and projects as graded work: explain "
    "the concepts and help the student study, but never complete graded work or answer questions from a "
    "live quiz, test or exam.",
]
DEFAULT_KEYWORDS = ["assignment", "quiz", "test", "midterm", "final exam", "exam", "essay", "lab report", "project"]
DEFAULT_REFERRALS = [
    "Your instructor or TA for this course (check the course outline for office hours)",
    "Your academic advisor or the Academic Advising Office",
    "Student wellness and counselling services at your university",
]


class UploadError(ValueError):
    """A request the student can fix (bad name, wrong file type, duplicate course)."""


class NotEditable(UploadError):
    """The course is an official pack, not one the student added."""


def course_id_for(code: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", code.lower()).strip("-")[:40].strip("-")
    if not slug:
        raise UploadError("Enter a course code with letters or numbers, like ECON 2223.")
    return PREFIX + slug


def safe_filename(name: str) -> str:
    base = re.split(r"[\\/]", name or "")[-1]
    base = re.sub(r"[^\w .()\-]", "", base).strip(" .")
    stem, dot, ext = base.rpartition(".")
    if not dot or not stem or f".{ext.lower()}" not in SUPPORTED:
        raise UploadError("Only PowerPoint (.pptx), PDF, Word (.docx), web page, text and Markdown files can be added.")
    if len(base) > MAX_NAME_CHARS:
        base = stem[: MAX_NAME_CHARS - len(ext) - 1] + "." + ext
    return base


def create_course(root: Path, code: str, name: str, instructor: str = "") -> Course:
    code, name, instructor = code.strip()[:40], " ".join(name.split())[:120], " ".join(instructor.split())[:200]
    if not name:
        raise UploadError("Enter the course name.")
    cid = course_id_for(code)
    folder = Path(root) / cid
    if folder.exists():
        raise UploadError(f"You've already added {code}. Pick it from the course list to add more files.")
    (folder / "materials").mkdir(parents=True)
    (folder / "course.yaml").write_text(yaml.safe_dump({
        "id": cid, "name": f"{code}: {name}", "instructor": instructor, "uploaded": True,
        "grading_rules": DEFAULT_RULES, "graded_keywords": DEFAULT_KEYWORDS, "referrals": DEFAULT_REFERRALS,
    }, sort_keys=False, allow_unicode=True), encoding="utf-8")
    return load_course(cid, root=root)


def _editable(root: Path, course_id: str) -> Path:
    folder = Path(root) / course_id
    if not course_id.startswith(PREFIX) or not load_course(course_id, root=root).uploaded:
        raise NotEditable("This course comes with the portal, so its files can't be changed here.")
    return folder


def _free_name(folder: Path, name: str) -> Path:
    path = folder / name
    stem, ext = path.stem, path.suffix
    n = 2
    while path.exists():
        path = folder / f"{stem} ({n}){ext}"
        n += 1
    return path


def add_materials(root: Path, course_id: str, files: list[tuple[str, bytes]]) -> dict:
    """Save the accepted files, then rebuild the course index. Returns what was saved and skipped."""
    folder = _editable(root, course_id) / "materials"
    folder.mkdir(exist_ok=True)
    saved: list[str] = []
    rejected: list[dict] = []
    for i, (raw_name, data) in enumerate(files):
        if i >= MAX_FILES_PER_UPLOAD:
            rejected.append({"file": raw_name, "reason": f"Only {MAX_FILES_PER_UPLOAD} files at a time."})
            continue
        try:
            name = safe_filename(raw_name)
        except UploadError as e:
            rejected.append({"file": raw_name, "reason": str(e)})
            continue
        if len(data) > MAX_FILE_BYTES:
            rejected.append({"file": raw_name, "reason": f"File is too large (max {MAX_FILE_BYTES // 2**20} MB)."})
            continue
        if not data:
            rejected.append({"file": raw_name, "reason": "File is empty."})
            continue
        path = _free_name(folder, name)
        path.write_bytes(data)
        saved.append(path.name)
    report = ingest_course(course_id, root=root)
    return {"saved": saved, "rejected": rejected, "files": report.files, "chunks": report.chunks,
            "unreadable": report.skipped}


def delete_course(root: Path, course_id: str) -> None:
    shutil.rmtree(_editable(root, course_id))
