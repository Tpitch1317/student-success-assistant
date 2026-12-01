"""Per-course, consent-gated study memory (SQLite, one file per course)."""
from __future__ import annotations

import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

from agent.ingest import COURSES_ROOT

WEAK_THRESHOLD = 0.6  # average of the last 3 attempts below this = weak


class Memory:
    def __init__(self, course_id: str, root: Path = COURSES_ROOT):
        folder = Path(root) / course_id
        folder.mkdir(parents=True, exist_ok=True)
        self.path = folder / "memory.db"
        with self._db() as db:
            db.executescript(
                "CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);"
                "CREATE TABLE IF NOT EXISTS topics(topic TEXT, ts REAL);"
                "CREATE TABLE IF NOT EXISTS quizzes(topic TEXT, correct INTEGER, total INTEGER, ts REAL);"
            )

    @contextmanager
    def _db(self) -> Iterator[sqlite3.Connection]:
        # sqlite3's own `with` only commits; it never closes. Close explicitly so Windows can delete the file.
        conn = sqlite3.connect(self.path)
        try:
            with conn:
                yield conn
        finally:
            conn.close()

    def set_consent(self, on: bool) -> None:
        with self._db() as db:
            db.execute("INSERT OR REPLACE INTO meta VALUES('consent', ?)", ("1" if on else "0",))

    def has_consent(self) -> bool:
        with self._db() as db:
            row = db.execute("SELECT v FROM meta WHERE k='consent'").fetchone()
        return bool(row and row[0] == "1")

    def record_topic(self, topic: str) -> None:
        if not self.has_consent():
            return
        with self._db() as db:
            db.execute("INSERT INTO topics VALUES(?, ?)", (topic, time.time()))

    def record_quiz(self, topic: str, correct: int, total: int) -> None:
        if not self.has_consent():
            return
        with self._db() as db:
            db.execute("INSERT INTO quizzes VALUES(?, ?, ?, ?)", (topic, correct, total, time.time()))

    def _weak_topics(self) -> list[str]:
        with self._db() as db:
            topics = [r[0] for r in db.execute("SELECT DISTINCT topic FROM quizzes")]
            weak = []
            for t in topics:
                rows = db.execute(
                    "SELECT correct, total FROM quizzes WHERE topic=? ORDER BY ts DESC, rowid DESC LIMIT 3", (t,)
                ).fetchall()
                total = sum(r[1] for r in rows)
                if total and sum(r[0] for r in rows) / total < WEAK_THRESHOLD:
                    weak.append(t)
        return weak

    def summary(self) -> str:
        if not self.has_consent():
            return ""
        with self._db() as db:
            covered = [r[0] for r in db.execute("SELECT DISTINCT topic FROM topics ORDER BY rowid")]
        lines = []
        if covered:
            lines.append("Topics studied: " + ", ".join(covered))
        weak = self._weak_topics()
        if weak:
            lines.append("Weak topics: " + ", ".join(weak))
        return "\n".join(lines)

    def export(self) -> dict:
        with self._db() as db:
            topics = [{"topic": r[0], "ts": r[1]} for r in db.execute("SELECT topic, ts FROM topics ORDER BY rowid")]
            quizzes = [{"topic": r[0], "correct": r[1], "total": r[2], "ts": r[3]}
                       for r in db.execute("SELECT topic, correct, total, ts FROM quizzes ORDER BY rowid")]
        return {"consent": self.has_consent(), "topics": topics, "quizzes": quizzes}

    def progress(self) -> dict:
        data = self.export()
        topics = list(dict.fromkeys(t["topic"] for t in data["topics"]))
        return {"consent": data["consent"], "topics": topics, "quizzes": data["quizzes"],
                "weak_topics": self._weak_topics() if data["consent"] else []}

    def forget(self) -> None:
        with self._db() as db:
            db.executescript("DELETE FROM topics; DELETE FROM quizzes; DELETE FROM meta;")
