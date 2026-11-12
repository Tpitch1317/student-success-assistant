"""FastAPI app: JSON API plus the static course-portal page.

Run: python -m uvicorn agent.web:app --port 8000
"""
from __future__ import annotations

import re
from datetime import date
from pathlib import Path
from typing import Callable

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from agent.agent import Agent, AgentReply
from agent.course import list_courses, load_course
from agent.deadlines import load_deadlines
from agent.ingest import COURSES_ROOT
from agent.memory import Memory
from agent.model import Message, Model, ModelError, get_model
from agent.retrieve import WEAK_SCORE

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


class CourseIn(BaseModel):
    course_id: str


class ConsentIn(BaseModel):
    course_id: str
    on: bool


def _reply(r: AgentReply) -> dict:
    return {"text": r.text, "citations": r.citations, "refused": r.refused, "kind": r.kind, "quiz": r.quiz}


def create_app(model_factory: Callable[[], Model] = get_model, root: Path = COURSES_ROOT,
               min_score: float = WEAK_SCORE) -> FastAPI:
    app = FastAPI(title="Course Study Agent")
    app.state.root = Path(root)
    agents: dict[str, Agent] = {}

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
            agents[course_id] = Agent(course_id, model, root=app.state.root, min_score=min_score)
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
        history = [Message(h["role"], str(h["content"])[:MAX_CHARS]) for h in body.history
                   if h.get("role") in ("user", "assistant") and h.get("content")]
        return _reply(agent.chat(msg, history=history))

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

    @app.get("/api/plan")
    def plan(course_id: str):
        check_course(course_id)
        # The plan needs no model, so it works even when the model is unavailable.
        return _reply(static_agent(course_id).plan(today=date.today()))

    @app.get("/api/deadlines")
    def deadlines(course_id: str, all: bool = False):
        check_course(course_id)
        today = date.today()
        return [{"date": d.date.isoformat(), "title": d.title, "kind": d.kind, "note": d.note, "past": d.date < today}
                for d in load_deadlines(course_id, root=app.state.root) if all or d.date >= today]

    @app.get("/api/course")
    def course_info(course_id: str):
        c = load_course(check_course(course_id), root=app.state.root)
        return {"id": c.id, "name": c.name, "instructor": c.instructor}

    def static_agent(course_id: str) -> Agent:
        # Read-only views need no model, so they work even when the model is unavailable.
        return agents.get(course_id) or Agent(course_id, model=None, root=app.state.root, min_score=min_score)

    @app.get("/api/materials")
    def materials(course_id: str):
        return static_agent(check_course(course_id)).materials()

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
        return FileResponse(WEB_DIR / "index.html")

    app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
    return app


app = create_app()
