"""Build the submission zip: code, design, tests, evals, report, and a small sample of course files.

Usage: python -m scripts.package   -> dist/study-agent.zip
Never includes .env, study memory, usage logs, the virtualenv, git data or the full course materials.
"""
from __future__ import annotations

import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INCLUDE_DIRS = ["agent", "web", "design", "scripts", "tests", "evals", "cost", "report", "docs"]
INCLUDE_FILES = ["README.md", "CONTRIBUTING.md", "CONTRIBUTORS.md", "requirements.txt", "persona.md", ".env.example", ".gitignore",
                 "STUDENT-QUICK-START.md", "STUDENT-FEATURE-GUIDE.md", "STUDENT-TIPS.md", "STUDENT-FEEDBACK-SURVEY.md",
                 "FUTURE-IMPROVEMENTS.md", "student-success-poster.png"]
COURSE_FILES = ["courses/mos2277a/course.yaml", "courses/mos2277a/deadlines.yaml", "courses/mos2277a/tools.json"]
SAMPLE_MATERIALS = [
    "courses/mos2277a/materials/MOS2277_mos2277a_570_2026-27_hawn.pdf",
    "courses/mos2277a/materials/MOS2277_Weekly Class Schedule - Section 570 - Copy.pdf",
    "courses/mos2277a/materials/MOS2277_Chapter 3 - Fall 2026 Lecture.pptx",
]
EXCLUDE_PARTS = {"__pycache__", ".pytest_cache", ".DS_Store"}
EXCLUDE_NAMES = {".env", "memory.db", "usage.jsonl"}


def _wanted(p: Path) -> bool:
    return p.is_file() and not (set(p.parts) & EXCLUDE_PARTS) and p.name not in EXCLUDE_NAMES and not p.name.startswith("eval-run")


def build_zip(out: Path = ROOT / "dist" / "study-agent.zip") -> Path:
    out.parent.mkdir(parents=True, exist_ok=True)
    files = [ROOT / f for f in INCLUDE_FILES + COURSE_FILES + SAMPLE_MATERIALS]
    for d in INCLUDE_DIRS:
        files += sorted(p for p in (ROOT / d).rglob("*") if _wanted(p))
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            if f.exists() and _wanted(f):
                z.write(f, f.relative_to(ROOT).as_posix())
    return out


if __name__ == "__main__":
    path = build_zip()
    n = len(zipfile.ZipFile(path).namelist())
    print(f"{path.relative_to(ROOT)}: {n} files, {path.stat().st_size / 1_048_576:.1f} MB")
    sys.exit(0)
