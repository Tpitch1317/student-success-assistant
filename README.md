# Student Success Assistant (prototype)

A course-aware study assistant, built as a prototype of a Brightspace add-on for MOS 2198A (Fall 2026).
It answers questions only from a course's own materials, with slide citations; builds practice quizzes
and study plans; remembers progress (opt-in, stored locally); and never completes graded work.

The design is in `docs/superpowers/specs/` and the build plan in `docs/superpowers/plans/`.

## Run it

```bash
python3 -m venv .venv
./.venv/bin/pip install -r requirements.txt
cp .env.example .env            # then pick a model provider (see below)
./.venv/bin/python -c "from agent.ingest import ingest_course; print(ingest_course('mos2277a'))"
./.venv/bin/python -m uvicorn agent.web:app --port 8000
```

Open http://localhost:8000.

**Submission zip note:** the zip ships a 3-file sample of the MOS 2277A course (syllabus, weekly schedule, and the
Chapter 3 lecture on goals, budgeting and emergency funds), so ask about those topics. The full 34-file course is in
the GitHub repository.

## Model providers (set `MODEL_PROVIDER` in `.env`)

| Provider | What you need | Notes |
|---|---|---|
| `claude-cli` | Claude Code installed and logged in with your own Claude plan | Runs the official `claude -p` command, tools disabled. Personal use. |
| `gemini` | A free Google AI Studio key in `GEMINI_API_KEY` | Free-tier prompts may be used by Google to improve its products. |
| `ollama` | Ollama running locally with `OLLAMA_MODEL` pulled | Fully offline; weaker model. |

## Tests

```bash
./.venv/bin/python -m pytest -q
```

## Course packs

Each course lives in `courses/<id>/`: `materials/` (slides, PDFs), `course.yaml` (name, instructor, rules,
referrals), `deadlines.yaml` (hand-checked dates). Add a course by creating that folder and running ingest.

## Design system

The look comes from the Student Success Assistant design system (palette A violet and citrus, Plus Jakarta Sans,
bubbly shapes). `design/tokens.json` is the source; regenerate `web/tokens.css` after changing it:

```bash
python3 scripts/tokens_to_css.py design/tokens.json web/tokens.css fonts/PlusJakartaSans-Variable.woff2
```

`web/ssa.css` holds the component styles (`ssa-` classes); `web/style.css` only lays out the portal.
Plus Jakarta Sans is bundled in `web/fonts/` under the SIL Open Font License (`web/fonts/OFL.txt`).
