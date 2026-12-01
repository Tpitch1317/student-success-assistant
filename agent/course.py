"""Course packs: config loading and the shared persona."""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

import yaml

from agent.ingest import COURSES_ROOT

PERSONA_PATH = Path(__file__).resolve().parent.parent / "persona.md"


@dataclass
class Course:
    id: str
    name: str
    instructor: str
    grading_rules: list[str] = field(default_factory=list)
    graded_keywords: list[str] = field(default_factory=list)
    referrals: list[str] = field(default_factory=list)
    uploaded: bool = False  # added by a student from the portal (see agent/uploads.py)
    weeks: list[dict] = field(default_factory=list)  # [{"date": "2026-09-14", "files": [...]}], from the OWL modules
    titles: dict = field(default_factory=dict)  # file name -> display name


def load_course(course_id: str, root: Path = COURSES_ROOT) -> Course:
    path = Path(root) / course_id / "course.yaml"
    if not path.exists():
        raise FileNotFoundError(f"No course pack '{course_id}' (missing {path.name})")
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    return Course(
        id=data.get("id", course_id), name=data["name"], instructor=data.get("instructor", ""),
        grading_rules=data.get("grading_rules", []), graded_keywords=data.get("graded_keywords", []),
        referrals=data.get("referrals", []), uploaded=bool(data.get("uploaded", False)),
        weeks=[{"date": str(w.get("date")), "files": list(w.get("files") or [])} for w in data.get("weeks") or []],
        titles={str(k): str(v) for k, v in (data.get("titles") or {}).items()},
    )


def list_courses(root: Path = COURSES_ROOT) -> list[Course]:
    return [load_course(p.name, root) for p in sorted(Path(root).iterdir()) if (p / "course.yaml").exists()]


def load_persona() -> str:
    return PERSONA_PATH.read_text(encoding="utf-8")
