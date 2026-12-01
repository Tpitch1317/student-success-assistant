"""FastAPI app: JSON API plus the static course-portal page.

Run: python -m uvicorn agent.web:app --port 8000
"""
from __future__ import annotations

import json
import os
import re
from datetime import date
from pathlib import Path
from typing import Callable

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from agent.agent import Agent, AgentReply
from agent.course import list_courses, load_course
from agent.deadlines import load_deadlines
from agent.ingest import COURSES_ROOT
from agent.memory import Memory
from agent.model import Model, ModelError, get_model, get_study_model
from agent.slides import slide_detail, slide_image
from agent.studysheet import SheetError, deck_chunks
from agent.events import EventError, PersonalEvents
from agent.feedback import REASONS, FeedbackError, record as record_feedback, summary as feedback_summary
from agent.history import REPLAYABLE, TurnSigner
from agent.retrieve import WEAK_SCORE, clean, tokenize
from agent.uploads import MAX_FILE_BYTES, NotEditable, UploadError, add_materials, create_course, delete_course

WEB_DIR = Path(__file__).resolve().parent.parent / "web"
MAX_CHARS = 4000


class ChatIn(BaseModel):
    course_id: str
    message: str
    history: list[dict] = []


class QuizIn(BaseModel):
    course_id: str
    topic: str
    n: int = 5


class QuizResultIn(BaseModel):
    course_id: str
    topic: str
    correct: int
    total: int


class SummarizeIn(BaseModel):
    course_id: str
    source: str


class FeedbackIn(BaseModel):
    course_id: str
    helpful: bool
    question: str = ""
    answer: str = ""
    citations: list[str] = []
    reason: str = ""
    note: str = ""


class CourseIn(BaseModel):
    course_id: str


class ConsentIn(BaseModel):
    course_id: str
    on: bool


class EventIn(BaseModel):
    course_id: str
    title: str
    date: str
    kind: str
    time: str = ""
    note: str = ""


class EventPatch(BaseModel):
    course_id: str
    title: str | None = None
    date: str | None = None
    kind: str | None = None
    time: str | None = None
    note: str | None = None


class NewCourseIn(BaseModel):
    code: str
    name: str
    instructor: str = ""


def cache_on() -> bool:
    """ANSWER_CACHE=off (in .env or the shell) makes every question go to the model, e.g. for a live demo."""
    return os.environ.get("ANSWER_CACHE", "on").strip().lower() not in ("off", "0", "false", "no")


def snippet(text: str, query: str, width: int = 180) -> str:
    """A short window of a passage around the first query word it contains (whole passage if short)."""
    flat = " ".join(clean(text).split())
    if len(flat) <= width:
        return flat
    words = [w for w in tokenize(query) if len(w) > 2 and not w.isdigit()]
    low = flat.lower()
    at = min((i for i in (low.find(w) for w in words) if i >= 0), default=0)
    start = max(0, at - width // 3)
    return ("…" if start else "") + flat[start:start + width].strip() + ("…" if start + width < len(flat) else "")


def _reply(r: AgentReply) -> dict:
    return {"text": r.text, "citations": r.citations, "refused": r.refused, "kind": r.kind, "quiz": r.quiz, "cached": r.cached}


def create_app(model_factory: Callable[[], Model] = get_model, root: Path = COURSES_ROOT,
               study_model_factory: Callable[[], Model] = get_study_model,
               min_score: float = WEAK_SCORE, history_key: bytes | None = None) -> FastAPI:
    app = FastAPI(title="Course Study Agent")
    app.state.root = Path(root)
    agents: dict[str, Agent] = {}
    signer = TurnSigner(history_key)  # random key per process unless a test passes one

    def course_ids() -> set[str]:
        return {c.id for c in list_courses(root=app.state.root)}

    def check_course(course_id: str) -> str:
        if not re.fullmatch(r"[a-z0-9_-]+", course_id) or course_id not in course_ids():
            raise HTTPException(404, f"Unknown course: {course_id}")
        return course_id

    def get_agent(course_id: str) -> Agent:
        check_course(course_id)
        if course_id not in agents:
            try:
                model = model_factory()
            except ModelError as e:
                raise HTTPException(503, str(e))
            agents[course_id] = Agent(course_id, model, root=app.state.root, min_score=min_score, use_cache=cache_on())
        return agents[course_id]

    def clean(text: str) -> str:
        text = text.strip()
        if not text:
            raise HTTPException(400, "Message is empty.")
        if len(text) > MAX_CHARS:
            raise HTTPException(400, f"Message is too long (max {MAX_CHARS} characters).")
        return text

    @app.get("/api/courses")
    def courses():
        return [{"id": c.id, "name": c.name} for c in list_courses(root=app.state.root)]

    @app.post("/api/chat")
    def chat(body: ChatIn):
        msg = clean(body.message)
        agent = get_agent(body.course_id)
        # Only turns this server signed come back as history (agent/history.py); forged or edited ones are dropped.
        r = agent.chat(msg, history=signer.verify(body.course_id, body.history))
        turn = signer.sign(body.course_id, msg, r.text) if r.kind in REPLAYABLE else None
        return {**_reply(r), "turn": turn}

    @app.post("/api/quiz")
    def quiz(body: QuizIn):
        topic = clean(body.topic)
        return _reply(get_agent(body.course_id).quiz(topic, n=max(1, min(body.n, 10))))

    @app.post("/api/quiz/result")
    def quiz_result(body: QuizResultIn):
        check_course(body.course_id)
        if not (0 <= body.correct <= body.total <= 50) or body.total == 0:
            raise HTTPException(400, "Invalid quiz score.")
        Memory(body.course_id, root=app.state.root).record_quiz(body.topic[:100], body.correct, body.total)
        return {"ok": True}

    @app.get("/api/feedback/reasons")
    def feedback_reasons():
        return REASONS

    @app.post("/api/feedback", status_code=201)
    def feedback(body: FeedbackIn):
        check_course(body.course_id)
        try:
            record_feedback(body.course_id, helpful=body.helpful, question=body.question, answer=body.answer,
                            citations=body.citations, reason=body.reason, note=body.note, root=app.state.root)
        except FeedbackError as e:
            raise HTTPException(400, str(e))
        return {"ok": True}

    @app.get("/api/feedback/summary")
    def feedback_summary_route(course_id: str):
        return feedback_summary(check_course(course_id), root=app.state.root)

    @app.get("/api/plan")
    def plan(course_id: str):
        check_course(course_id)
        # The plan needs no model, so it works even when the model is unavailable.
        return _reply(static_agent(course_id).plan(today=date.today()))

    # ---- the student's own calendar items (agent/events.py) ----------------------------
    @app.get("/api/events")
    def list_events(course_id: str):
        return PersonalEvents(check_course(course_id), root=app.state.root).list()

    @app.post("/api/events", status_code=201)
    def add_event(body: EventIn):
        try:
            return PersonalEvents(check_course(body.course_id), root=app.state.root).add(
                title=body.title, date=body.date, kind=body.kind, time=body.time, note=body.note)
        except EventError as e:
            raise HTTPException(400, str(e))

    @app.put("/api/events/{event_id}")
    def edit_event(event_id: str, body: EventPatch):
        try:
            return PersonalEvents(check_course(body.course_id), root=app.state.root).update(
                event_id, **body.model_dump(exclude={"course_id"}))
        except EventError as e:
            raise HTTPException(404 if "no longer" in str(e) else 400, str(e))

    @app.delete("/api/events/{event_id}")
    def remove_event(event_id: str, course_id: str):
        try:
            PersonalEvents(check_course(course_id), root=app.state.root).delete(event_id)
        except EventError as e:
            raise HTTPException(404, str(e))
        return {"ok": True}

    @app.get("/api/deadlines")
    def deadlines(course_id: str, all: bool = False):
        check_course(course_id)
        today = date.today()
        return [{"date": d.date.isoformat(), "title": d.title, "kind": d.kind, "note": d.note, "past": d.date < today}
                for d in load_deadlines(course_id, root=app.state.root) if all or d.date >= today]

    @app.get("/api/course")
    def course_info(course_id: str):
        c = load_course(check_course(course_id), root=app.state.root)
        return {"id": c.id, "name": c.name, "instructor": c.instructor, "uploaded": c.uploaded}

    @app.get("/api/tools")
    def tools(course_id: str):
        """Learning tools (calculators) with figures checked against this course's slides; none for other courses."""
        path = app.state.root / check_course(course_id) / "tools.json"
        if not path.exists():
            return {"tools": [], "groups": [], "figures": {}, "label": ""}
        return json.loads(path.read_text(encoding="utf-8"))

    # ---- student-added courses (agent/uploads.py) ---------------------------------------
    @app.post("/api/courses", status_code=201)
    def new_course(body: NewCourseIn):
        try:
            c = create_course(app.state.root, body.code, body.name, body.instructor)
        except UploadError as e:
            raise HTTPException(409 if "already added" in str(e) else 400, str(e))
        return {"id": c.id, "name": c.name}

    @app.post("/api/courses/{course_id}/materials")
    async def upload_materials(course_id: str, files: list[UploadFile] = File(...)):
        check_course(course_id)
        received = []
        for f in files:
            data = await f.read(MAX_FILE_BYTES + 1)  # one byte over the limit is enough to reject it
            received.append((f.filename or "", data))
        try:
            result = add_materials(app.state.root, course_id, received)
        except NotEditable as e:
            raise HTTPException(403, str(e))
        agents.pop(course_id, None)  # rebuild the agent so it searches the new files
        readers.pop(course_id, None)
        return result

    @app.delete("/api/courses/{course_id}")
    def remove_course(course_id: str):
        check_course(course_id)
        try:
            delete_course(app.state.root, course_id)
        except NotEditable as e:
            raise HTTPException(403, str(e))
        agents.pop(course_id, None)
        readers.pop(course_id, None)
        return {"ok": True}

    readers: dict[str, Agent] = {}

    def static_agent(course_id: str) -> Agent:
        # Read-only views need no model, so they work even when the model is unavailable. Kept, so search is instant.
        if course_id in agents:
            return agents[course_id]
        if course_id not in readers:
            readers[course_id] = Agent(course_id, model=None, root=app.state.root, min_score=min_score)
        return readers[course_id]

    @app.get("/api/search")
    def search(course_id: str, q: str, k: int = 12):
        """Which slides mention this? Keyword search only: no AI, instant, nothing stored."""
        a = static_agent(check_course(course_id))
        text = q.strip()[:200]
        if not text:
            return []
        titles = {m["source"]: m["title"] for m in a.materials()}
        return [{"source": h.chunk.source, "title": titles.get(h.chunk.source, h.chunk.source), "locator": h.chunk.locator,
                 "n": int(re.search(r"\d+", h.chunk.locator).group()), "snippet": snippet(h.chunk.text, text)}
                for h in a._search(text, k=max(1, min(k, 30)))]

    @app.get("/api/materials")
    def materials(course_id: str):
        return static_agent(check_course(course_id)).materials()

    def material_path(course_id: str, source: str) -> Path | None:
        # Only an exact file name from this course's materials folder (no paths), so nothing else on disk is reachable.
        folder = app.state.root / course_id / "materials"
        names = {p.name for p in folder.iterdir() if p.is_file()} if folder.exists() else set()
        return folder / source if source in names else None

    @app.get("/api/slide")
    def slide(course_id: str, source: str, n: int):
        agent = static_agent(check_course(course_id))
        path = material_path(course_id, source)
        if path is None and not deck_chunks(agent.chunks, source):
            raise HTTPException(404, "That file isn't in this course's materials.")
        try:
            return {"source": source, **slide_detail(path, agent.chunks, source, n)}
        except IndexError:
            raise HTTPException(404, f"There's no slide {n} in that file.")

    @app.get("/api/slide/image")
    def slide_picture(course_id: str, source: str, n: int, i: int):
        path = material_path(check_course(course_id), source)
        if path is None or path.suffix.lower() != ".pptx":
            raise HTTPException(404, "No picture there.")
        try:
            blob, kind = slide_image(path, n, i)
        except IndexError:
            raise HTTPException(404, "No picture there.")
        if not kind.startswith("image/") or "svg" in kind:
            raise HTTPException(415, "That picture type can't be shown.")
        return Response(blob, media_type=kind, headers={"Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff"})

    @app.get("/api/studysheet")
    def studysheet(course_id: str, source: str, refresh: bool = False):
        agent = get_agent(course_id)
        if not deck_chunks(agent.chunks, source):
            raise HTTPException(404, "That file isn't in this course's materials.")
        try:
            model = study_model_factory()
        except ModelError as e:
            raise HTTPException(503, str(e))
        try:
            return agent.study_sheet(source, model=model, refresh=refresh)
        except SheetError as e:
            raise HTTPException(502, f"{e} Try Regenerate.")
        except ModelError as e:
            raise HTTPException(503, f"Couldn't reach the AI model: {e}")

    @app.post("/api/summarize")
    def summarize(body: SummarizeIn):
        return _reply(get_agent(body.course_id).summarize(body.source))

    @app.get("/api/progress")
    def progress(course_id: str):
        return Memory(check_course(course_id), root=app.state.root).progress()

    @app.get("/api/memory/export")
    def memory_export(course_id: str):
        return Memory(check_course(course_id), root=app.state.root).export()

    @app.post("/api/memory/consent")
    def memory_consent(body: ConsentIn):
        Memory(check_course(body.course_id), root=app.state.root).set_consent(body.on)
        return {"consent": body.on}

    @app.post("/api/memory/forget")
    def memory_forget(body: CourseIn):
        Memory(check_course(body.course_id), root=app.state.root).forget()
        return {"ok": True}

    @app.get("/")
    def index():
        # Always check for a newer page, so a changed app is never hidden behind a cached copy.
        return FileResponse(WEB_DIR / "index.html", headers={"Cache-Control": "no-cache"})

    app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
    return app


app = create_app()
