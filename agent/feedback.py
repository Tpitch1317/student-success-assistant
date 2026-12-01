"""Answers students mark as helpful or report as a problem, kept for the instructor to review.

The pilot's stop rule counts these every week (report section 3). Stored as one JSON line per report in
courses/<id>/feedback.jsonl, on this computer only, and never sent to the AI model.

Weekly summary: python -m agent.feedback mos2277a
"""
from __future__ import annotations

import json
import sys
from collections import Counter
from datetime import date, datetime, timedelta
from pathlib import Path

from agent.ingest import COURSES_ROOT

REASONS = {
    "wrong": "Wrong or out of date",
    "unsupported": "The slide doesn't say that",
    "missed": "Didn't answer my question",
    "other": "Something else",
}
MAX_TEXT = 4000


class FeedbackError(ValueError):
    pass


def _path(course_id: str, root: Path) -> Path:
    return Path(root) / course_id / "feedback.jsonl"


def record(course_id: str, *, helpful: bool, question: str, answer: str, citations: list[str],
           reason: str = "", note: str = "", root: Path = COURSES_ROOT) -> dict:
    if not helpful and reason not in REASONS:
        raise FeedbackError("Pick what's wrong with the answer.")
    item = {
        "ts": datetime.now().isoformat(timespec="seconds"),
        "helpful": helpful,
        "reason": "" if helpful else reason,
        "note": "" if helpful else note.strip()[:500],
        "question": question.strip()[:MAX_TEXT],
        "answer": answer.strip()[:MAX_TEXT],
        "citations": [str(c)[:300] for c in citations[:30]],
    }
    with _path(course_id, root).open("a", encoding="utf-8") as f:
        f.write(json.dumps(item, ensure_ascii=False) + "\n")
    return item


def load(course_id: str, root: Path = COURSES_ROOT) -> list[dict]:
    p = _path(course_id, root)
    if not p.exists():
        return []
    out = []
    for line in p.read_text(encoding="utf-8").splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            continue  # a half-written line never breaks the summary
    return out


def summary(course_id: str, root: Path = COURSES_ROOT) -> dict:
    items = load(course_id, root)
    weeks: dict[str, Counter] = {}
    for it in items:
        d = date.fromisoformat(it["ts"][:10])
        monday = (d - timedelta(days=d.weekday())).isoformat()
        weeks.setdefault(monday, Counter())["helpful" if it["helpful"] else "problem"] += 1
    problems = [it for it in items if not it["helpful"]]
    return {
        "helpful": sum(1 for it in items if it["helpful"]),
        "problems": len(problems),
        "by_reason": {REASONS[k]: n for k, n in Counter(it["reason"] for it in problems).most_common() if k in REASONS},
        "by_week": {w: dict(c) for w, c in sorted(weeks.items())},
        "recent_problems": problems[-10:][::-1],
    }


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: python -m agent.feedback <course_id>")
        return 2
    s = summary(argv[0])
    print(f"Helpful: {s['helpful']}   Problems reported: {s['problems']}")
    for reason, n in s["by_reason"].items():
        print(f"  {reason}: {n}")
    print("\nBy week (Monday):")
    for week, c in s["by_week"].items():
        print(f"  {week}  helpful {c.get('helpful', 0):>3}   problems {c.get('problem', 0):>3}")
    for it in s["recent_problems"]:
        print(f"\n[{it['ts']}] {REASONS.get(it['reason'], it['reason'])}: {it['question'][:120]}")
        if it["note"]:
            print(f"  Note: {it['note']}")
        print(f"  Cited: {', '.join(it['citations']) or 'none'}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
