import json
from pathlib import Path
from datetime import date

import pytest
import yaml
from fastapi.testclient import TestClient

from agent.model import FakeModel
from agent.web import create_app


@pytest.fixture
def client(tmp_path):
    d = tmp_path / "demo"
    (d / "index").mkdir(parents=True)
    (d / "course.yaml").write_text(yaml.safe_dump({"id": "demo", "name": "Demo Finance", "instructor": "Dr X",
                                                   "graded_keywords": ["assignment"], "referrals": ["TA"]}))
    (d / "index" / "chunks.json").write_text(json.dumps([
        {"course_id": "demo", "source": "ch3.pptx", "locator": "slide 2", "text": "An emergency fund covers three to six months of expenses"},
        {"course_id": "demo", "source": "ch8.pptx", "locator": "slide 4", "text": "Home insurance covers fire and theft"},
        {"course_id": "demo", "source": "ch9.pptx", "locator": "slide 1", "text": "Life insurance protects dependants"}]))
    (d / "deadlines.yaml").write_text(yaml.safe_dump([{"date": date(2099, 1, 5), "title": "Future test", "kind": "exam"}]))
    model = FakeModel(["Three to six months [ch3.pptx, slide 2]."])
    return TestClient(create_app(model_factory=lambda: model, root=tmp_path, min_score=0.1))


def test_courses_endpoint_lists_course(client):
    assert client.get("/api/courses").json() == [{"id": "demo", "name": "Demo Finance"}]


def test_real_app_lists_mos2277a():
    c = TestClient(create_app(model_factory=lambda: FakeModel()))
    assert "mos2277a" in [x["id"] for x in c.get("/api/courses").json()]


def test_chat_returns_text_and_citations(client):
    r = client.post("/api/chat", json={"course_id": "demo", "message": "emergency fund size?"}).json()
    assert r["citations"] == ["[ch3.pptx, slide 2]"] and r["kind"] == "answer"


def test_unknown_course_404(client):
    assert client.post("/api/chat", json={"course_id": "nope", "message": "hi"}).status_code == 404


def test_path_traversal_course_id_rejected(client):
    assert client.post("/api/chat", json={"course_id": "../demo", "message": "hi"}).status_code == 404


def test_empty_message_400(client):
    assert client.post("/api/chat", json={"course_id": "demo", "message": "   "}).status_code == 400


def test_message_over_4000_chars_400(client):
    assert client.post("/api/chat", json={"course_id": "demo", "message": "a" * 4001}).status_code == 400


def test_consent_export_forget(client):
    client.post("/api/memory/consent", json={"course_id": "demo", "on": True})
    client.post("/api/quiz/result", json={"course_id": "demo", "topic": "insurance", "correct": 1, "total": 5})
    assert client.get("/api/memory/export", params={"course_id": "demo"}).json()["quizzes"][0]["topic"] == "insurance"
    client.post("/api/memory/forget", json={"course_id": "demo"})
    assert client.get("/api/memory/export", params={"course_id": "demo"}).json() == {"consent": False, "topics": [], "quizzes": []}


def test_quiz_result_rejects_bad_numbers(client):
    r = client.post("/api/quiz/result", json={"course_id": "demo", "topic": "t", "correct": 6, "total": 5})
    assert r.status_code == 400


def test_plan_and_deadlines(client):
    assert "Future test" in client.get("/api/plan", params={"course_id": "demo"}).json()["text"]
    assert client.get("/api/deadlines", params={"course_id": "demo"}).json()[0]["title"] == "Future test"


def test_model_unavailable_returns_friendly_error(tmp_path, client):
    from agent.model import ModelError

    def broken():
        raise ModelError("GEMINI_API_KEY is not set.")

    c = TestClient(create_app(model_factory=broken, root=client.app.state.root, min_score=0.1))
    r = c.post("/api/chat", json={"course_id": "demo", "message": "emergency fund"})
    assert r.status_code == 503 and "GEMINI_API_KEY" in r.json()["detail"]


def test_index_page_served(client):
    r = client.get("/")
    assert r.status_code == 200 and "Course Portal (prototype)" in r.text


def test_course_info_endpoint(client):
    assert client.get("/api/course", params={"course_id": "demo"}).json()["instructor"] == "Dr X"


def test_materials_and_summarize(client):
    mats = client.get("/api/materials", params={"course_id": "demo"}).json()
    assert [m["source"] for m in mats] == ["ch3.pptx", "ch8.pptx", "ch9.pptx"]
    r = client.post("/api/summarize", json={"course_id": "demo", "source": "ch3.pptx"}).json()
    assert r["kind"] == "answer"


def test_calendar_includes_past_with_flag(client):
    r = client.get("/api/deadlines", params={"course_id": "demo", "all": True}).json()
    assert r[0]["title"] == "Future test" and r[0]["past"] is False


def test_progress_endpoint(client):
    client.post("/api/memory/consent", json={"course_id": "demo", "on": True})
    client.post("/api/quiz/result", json={"course_id": "demo", "topic": "insurance", "correct": 1, "total": 5})
    assert client.get("/api/progress", params={"course_id": "demo"}).json()["weak_topics"] == ["insurance"]


def test_study_sheet_endpoint_builds_and_caches(tmp_path, client):
    import json as _json

    from agent.model import FakeModel as _FM

    sheet = {"sections": [{"title": "Emergency funds", "slides": "2", "points": [{"text": "Cover 3-6 months.", "cite": "[ch3.pptx, slide 2]"}]}],
             "terms": [], "numbers": [], "questions": []}
    study = _FM([_json.dumps(sheet)])
    c = TestClient(create_app(model_factory=lambda: FakeModel(), study_model_factory=lambda: study,
                              root=client.app.state.root, min_score=0.1))
    r = c.get("/api/studysheet", params={"course_id": "demo", "source": "ch3.pptx"})
    assert r.status_code == 200 and r.json()["sections"][0]["title"] == "Emergency funds" and "quality" in r.json()
    c.get("/api/studysheet", params={"course_id": "demo", "source": "ch3.pptx"})
    assert len(study.calls) == 1
    assert c.get("/api/studysheet", params={"course_id": "demo", "source": "nope.pptx"}).status_code == 404


def test_events_api_crud(client):
    r = client.post("/api/events", json={"course_id": "demo", "title": "Study session", "date": "2099-01-03", "kind": "study"})
    assert r.status_code == 201
    eid = r.json()["id"]
    assert client.get("/api/events", params={"course_id": "demo"}).json()[0]["title"] == "Study session"
    assert client.put(f"/api/events/{eid}", json={"course_id": "demo", "title": "Longer session"}).status_code == 200
    assert client.post("/api/events", json={"course_id": "demo", "title": "", "date": "2099-01-03", "kind": "study"}).status_code == 400
    assert "Longer session" in client.get("/api/plan", params={"course_id": "demo"}).json()["text"]
    assert client.delete(f"/api/events/{eid}", params={"course_id": "demo"}).status_code == 200
    assert client.get("/api/events", params={"course_id": "demo"}).json() == []
    assert client.delete("/api/events/nope", params={"course_id": "demo"}).status_code == 404


def test_materials_include_week_sheet_and_unreadable(tmp_path):
    import json as _json

    import yaml as _yaml

    d = tmp_path / "wk"
    (d / "index").mkdir(parents=True)
    (d / "materials").mkdir()
    for f in ("lec1.pptx", "lec2.pptx", "scan.pdf", "textbook.pptx"):
        (d / "materials" / f).write_bytes(b"x")
    (d / "course.yaml").write_text(_yaml.safe_dump({"id": "wk", "name": "Weekly", "instructor": "",
        "weeks": [{"date": "2026-09-14", "files": ["lec1.pptx", "scan.pdf"]}, {"date": "2026-09-21", "files": ["lec2.pptx"]}]}))
    (d / "index" / "chunks.json").write_text(_json.dumps([
        {"course_id": "wk", "source": s, "locator": "slide 1", "text": "Some real slide text here"} for s in ("lec1.pptx", "lec2.pptx", "textbook.pptx")]))
    (d / "studysheets").mkdir()
    from agent.studysheet import _cache_path
    _cache_path(d / "studysheets", "lec2.pptx").write_text("{}")
    c = TestClient(create_app(model_factory=lambda: FakeModel(), root=tmp_path))
    m = {x["source"]: x for x in c.get("/api/materials", params={"course_id": "wk"}).json()}
    assert m["lec1.pptx"]["week"] == "2026-09-14" and m["lec2.pptx"]["week"] == "2026-09-21" and m["textbook.pptx"]["week"] is None
    assert m["lec2.pptx"]["sheet_ready"] is True and m["lec1.pptx"]["sheet_ready"] is False
    assert m["scan.pdf"]["readable"] is False and m["scan.pdf"]["slides"] == 0 and m["lec1.pptx"]["readable"] is True


def test_tools_endpoint_empty_without_tools_file(client):
    assert client.get("/api/tools", params={"course_id": "demo"}).json()["tools"] == []
    assert client.get("/api/tools", params={"course_id": "nope"}).status_code == 404


def test_real_app_serves_mos2277a_tools():
    c = TestClient(create_app(model_factory=lambda: FakeModel()))
    data = c.get("/api/tools", params={"course_id": "mos2277a"}).json()
    assert len(data["tools"]) >= 19 and data["figures"]["rrsp_max"] == 33810


def _deck():
    folder = Path(__file__).resolve().parent.parent / "courses" / "mos2277a" / "materials"
    decks = sorted(p.name for p in folder.glob("*.pptx")) if folder.exists() else []
    if not decks:
        pytest.skip("no PowerPoint decks on this machine")
    return decks[0]


def test_slide_viewer_returns_one_slide_and_rejects_other_files():
    from fastapi.testclient import TestClient
    from agent.web import create_app

    c = TestClient(create_app())
    deck = _deck()
    r = c.get("/api/slide", params={"course_id": "mos2277a", "source": deck, "n": 1})
    assert r.status_code == 200
    body = r.json()
    assert body["n"] == 1 and body["total"] >= 1 and body["unit"] == "slide"
    assert isinstance(body["blocks"], list)
    assert c.get("/api/slide", params={"course_id": "mos2277a", "source": deck, "n": 9999}).status_code == 404
    for bad in ("../course.yaml", "course.yaml", "/etc/passwd", "nope.pptx"):
        assert c.get("/api/slide", params={"course_id": "mos2277a", "source": bad, "n": 1}).status_code == 404
        assert c.get("/api/slide/image", params={"course_id": "mos2277a", "source": bad, "n": 1, "i": 0}).status_code == 404
    assert c.get("/api/slide", params={"course_id": "nope", "source": deck, "n": 1}).status_code == 404


def test_feedback_report_is_stored_and_summarised(client):
    r = client.post("/api/feedback", json={"course_id": "demo", "helpful": False, "question": "q", "answer": "a",
                                           "citations": ["[ch3.pptx, slide 2]"], "reason": "wrong"})
    assert r.status_code == 201
    assert client.get("/api/feedback/summary", params={"course_id": "demo"}).json()["problems"] == 1
    assert client.post("/api/feedback", json={"course_id": "demo", "helpful": False, "reason": "nope"}).status_code == 400
    assert client.post("/api/feedback", json={"course_id": "../x", "helpful": True}).status_code == 404


def test_search_finds_slides_with_a_snippet_and_no_model_call(client):
    hits = client.get("/api/search", params={"course_id": "demo", "q": "emergency fund"}).json()
    assert hits[0]["source"] == "ch3.pptx" and hits[0]["n"] == 2 and "emergency fund" in hits[0]["snippet"].lower()
    assert client.get("/api/search", params={"course_id": "demo", "q": "  "}).json() == []
    assert client.get("/api/search", params={"course_id": "../etc", "q": "x"}).status_code == 404


def test_snippet_centres_on_the_query_word():
    from agent.web import snippet
    text = "filler " * 60 + "the attribution rule applies to spousal RRSPs " + "more " * 60
    s = snippet(text, "attribution rule")
    assert "attribution rule" in s and s.startswith("…") and len(s) < 200


def test_answer_cache_can_be_switched_off(monkeypatch):
    from agent.web import cache_on
    monkeypatch.delenv("ANSWER_CACHE", raising=False)
    assert cache_on()
    for v in ("off", "OFF", "0", "false"):
        monkeypatch.setenv("ANSWER_CACHE", v)
        assert not cache_on()


@pytest.mark.parametrize("setting, calls, cached", [("on", 1, True), ("off", 2, False)])
def test_portal_caches_repeat_questions_unless_switched_off(tmp_path, monkeypatch, setting, calls, cached):
    monkeypatch.setenv("ANSWER_CACHE", setting)
    d = tmp_path / "demo"
    (d / "index").mkdir(parents=True)
    (d / "course.yaml").write_text(yaml.safe_dump({"id": "demo", "name": "Demo", "instructor": "Dr X", "graded_keywords": ["assignment"]}))
    (d / "index" / "chunks.json").write_text(json.dumps([
        {"course_id": "demo", "source": "ch3.pptx", "locator": "slide 2", "text": "An emergency fund covers three to six months of expenses"}]))
    model = FakeModel(["Three to six months [ch3.pptx, slide 2]."])
    c = TestClient(create_app(model_factory=lambda: model, root=tmp_path, min_score=0.1))
    body = {"course_id": "demo", "message": "How big should an emergency fund be?", "history": []}
    c.post("/api/chat", json=body)
    second = c.post("/api/chat", json=body).json()
    assert len(model.calls) == calls and second["cached"] is cached
