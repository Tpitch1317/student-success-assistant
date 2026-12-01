"""A student's own calendar items (study sessions, personal deadlines, reminders), stored locally per course.

Kept separate from the official, hand-checked course dates in deadlines.yaml, never sent to the AI model,
and git-ignored (courses/*/my_events.json) because they are personal.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import date
from pathlib import Path

from agent.deadlines import Deadline
from agent.ingest import COURSES_ROOT

KINDS = {"study": "Study session", "deadline": "Personal deadline", "reminder": "Reminder"}
MAX_TITLE, MAX_NOTE = 120, 500


class EventError(ValueError):
    """A request the student can fix, or an unknown item."""


def _clean(title=None, date_=None, time=None, kind=None, note=None) -> dict:
    out = {}
    if title is not None:
        title = " ".join(str(title).split())
        if not title or len(title) > MAX_TITLE:
            raise EventError(f"Give the item a title of 1 to {MAX_TITLE} characters.")
        out["title"] = title
    if date_ is not None:
        try:
            out["date"] = date.fromisoformat(str(date_)).isoformat()
        except ValueError:
            raise EventError("Pick a valid date.") from None
    if time is not None:
        time = str(time).strip()
        if time and not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", time):
            raise EventError("Use a time like 14:30, or leave it empty.")
        out["time"] = time
    if kind is not None:
        if kind not in KINDS:
            raise EventError("Choose study session, personal deadline or reminder.")
        out["kind"] = kind
    if note is not None:
        out["note"] = str(note).strip()[:MAX_NOTE]
    return out


class PersonalEvents:
    def __init__(self, course_id: str, root: Path = COURSES_ROOT):
        self.path = Path(root) / course_id / "my_events.json"

    def _load(self) -> list[dict]:
        return json.loads(self.path.read_text(encoding="utf-8")) if self.path.exists() else []

    def _save(self, items: list[dict]) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(items, indent=1), encoding="utf-8")

    def list(self) -> list[dict]:
        return sorted(self._load(), key=lambda e: (e["date"], e.get("time") or "99:99", e["title"]))

    def add(self, title: str, date: str, kind: str, time: str = "", note: str = "") -> dict:
        item = {"id": uuid.uuid4().hex[:10], **_clean(title, date, time, kind, note)}
        self._save(self._load() + [item])
        return item

    def update(self, event_id: str, **changes) -> dict:
        items = self._load()
        item = next((e for e in items if e["id"] == event_id), None)
        if item is None:
            raise EventError("That item no longer exists.")
        item.update(_clean(changes.get("title"), changes.get("date"), changes.get("time"),
                           changes.get("kind"), changes.get("note")))
        self._save(items)
        return item

    def delete(self, event_id: str) -> None:
        items = self._load()
        kept = [e for e in items if e["id"] != event_id]
        if len(kept) == len(items):
            raise EventError("That item no longer exists.")
        self._save(kept)

    def as_deadlines(self) -> list[Deadline]:
        """The student's items in the shape the study plan uses (kind 'mine')."""
        return [Deadline(date.fromisoformat(e["date"]),
                         f"{KINDS[e['kind']]}: {e['title']}" + (f" at {e['time']}" if e.get("time") else ""),
                         "mine", e.get("note", "")) for e in self.list()]
