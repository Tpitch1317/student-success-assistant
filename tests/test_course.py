from datetime import date

import pytest
import yaml

from agent.course import list_courses, load_course, load_persona
from agent.deadlines import Deadline, load_deadlines, weekly_plan


def make_pack(tmp_path, cid="demo", name="Demo 101"):
    d = tmp_path / cid
    d.mkdir()
    (d / "course.yaml").write_text(yaml.safe_dump({
        "id": cid, "name": name, "instructor": "Dr X", "grading_rules": ["r1"],
        "graded_keywords": ["assignment"], "referrals": ["TA"]}))
    return d


def test_load_course_reads_yaml(tmp_path):
    make_pack(tmp_path)
    c = load_course("demo", root=tmp_path)
    assert (c.id, c.name, c.graded_keywords, c.referrals) == ("demo", "Demo 101", ["assignment"], ["TA"])


def test_list_courses_finds_all_packs(tmp_path):
    make_pack(tmp_path, "a", "A")
    make_pack(tmp_path, "b", "B")
    (tmp_path / "not_a_pack").mkdir()
    assert [c.id for c in list_courses(root=tmp_path)] == ["a", "b"]


def test_load_persona_nonempty():
    assert "ONLY from" in load_persona()


def test_real_course_loads():
    assert load_course("mos2277a").name.startswith("MOS 2277A")


def deadlines(tmp_path, items):
    d = make_pack(tmp_path)
    (d / "deadlines.yaml").write_text(yaml.safe_dump(items))
    return load_deadlines("demo", root=tmp_path)


def test_weekly_plan_groups_by_week_and_skips_past(tmp_path):
    ds = deadlines(tmp_path, [
        {"date": date(2026, 11, 2), "title": "past", "kind": "exam"},
        {"date": date(2026, 11, 16), "title": "a", "kind": "assignment"},
        {"date": date(2026, 11, 18), "title": "b", "kind": "class"},
        {"date": date(2026, 11, 23), "title": "c", "kind": "class"},
    ])
    plan = weekly_plan(ds, today=date(2026, 11, 12))
    assert list(plan) == ["2026-11-16", "2026-11-23"]
    assert [d.title for d in plan["2026-11-16"]] == ["a", "b"]


def test_today_deadline_is_included(tmp_path):
    ds = deadlines(tmp_path, [{"date": date(2026, 11, 12), "title": "today", "kind": "class"}])
    assert [d.title for d in weekly_plan(ds, today=date(2026, 11, 12))["2026-11-09"]] == ["today"]


def test_bad_date_raises_with_filename(tmp_path):
    d = make_pack(tmp_path)
    (d / "deadlines.yaml").write_text("- {date: 'not-a-date', title: x, kind: class}\n")
    with pytest.raises(ValueError, match="deadlines.yaml"):
        load_deadlines("demo", root=tmp_path)


def test_missing_deadlines_file_returns_empty(tmp_path):
    make_pack(tmp_path)
    assert load_deadlines("demo", root=tmp_path) == []


def test_real_deadlines_include_both_assignments_and_midterm():
    kinds = [(d.kind, d.date.isoformat()) for d in load_deadlines("mos2277a")]
    assert ("assignment", "2026-10-05") in kinds and ("assignment", "2026-11-09") in kinds and ("exam", "2026-11-02") in kinds


def test_real_course_has_weeks_and_titles():
    c = load_course("mos2277a")
    assert len(c.weeks) == 11 and c.titles["MOS2277_mos2277a_570_2026-27_hawn.pdf"] == "Course syllabus (Fall 2026)"
