from datetime import date

import pytest

from agent.events import EventError, PersonalEvents


def test_add_list_update_delete(tmp_path):
    ev = PersonalEvents("c1", root=tmp_path)
    a = ev.add(title="Study ch 4 taxes", date="2026-11-28", time="14:00", kind="study", note="library")
    ev.add(title="Budget draft", date="2026-11-27", kind="deadline")
    assert [e["title"] for e in ev.list()] == ["Budget draft", "Study ch 4 taxes"]  # sorted by date
    ev.update(a["id"], title="Study taxes", time="")
    got = next(e for e in ev.list() if e["id"] == a["id"])
    assert got["title"] == "Study taxes" and got["time"] == "" and got["note"] == "library"
    ev.delete(a["id"])
    assert [e["title"] for e in ev.list()] == ["Budget draft"]


@pytest.mark.parametrize("kw", [
    {"title": "", "date": "2026-11-28", "kind": "study"},
    {"title": "x", "date": "28/11/2026", "kind": "study"},
    {"title": "x", "date": "2026-11-28", "kind": "party"},
    {"title": "x", "date": "2026-11-28", "kind": "study", "time": "25:00"},
    {"title": "x" * 121, "date": "2026-11-28", "kind": "study"},
])
def test_invalid_items_rejected(tmp_path, kw):
    with pytest.raises(EventError):
        PersonalEvents("c1", root=tmp_path).add(**kw)


def test_unknown_id_raises(tmp_path):
    with pytest.raises(EventError):
        PersonalEvents("c1", root=tmp_path).delete("nope")


def test_courses_are_separate(tmp_path):
    PersonalEvents("a", root=tmp_path).add(title="A only", date="2026-12-01", kind="reminder")
    assert PersonalEvents("b", root=tmp_path).list() == []


def test_as_deadlines_for_study_plan(tmp_path):
    ev = PersonalEvents("c1", root=tmp_path)
    ev.add(title="Review RRSP rules", date="2026-11-30", time="09:30", kind="study")
    d = ev.as_deadlines()[0]
    assert d.date == date(2026, 11, 30) and d.kind == "mine" and "09:30" in d.title and "Review RRSP rules" in d.title
