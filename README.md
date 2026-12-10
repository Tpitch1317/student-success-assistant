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

## What's in the portal

- **Ask** (the docked panel): answers only from the course files, with citations. Every slide number in a citation
  opens that slide (text, tables, pictures and speaker notes) in a viewer, via `/api/slide`.
  Under each answer: **Explain it more simply**, **Give me an example** and **Quiz me on this** (a short follow-up
  also searches with the last question and sees the slides the last answer cited), and **Was this useful?**
  Helpful / Report a problem. Reports go to `courses/<id>/feedback.jsonl` (git-ignored) for the instructor;
  `python -m agent.feedback mos2277a` counts them by week. While an answer is being written, the panel shows
  which slides are being read. A conversation's first question asked again gets the same checked answer instantly
  from `courses/<id>/answer_cache.json` (git-ignored; labelled "Saved answer"); follow-ups, questions about
  dates, and students with memory on always get a fresh answer, and the cache empties when the course files,
  rules or persona change. Tests and evals never use it. Set `ANSWER_CACHE=off` (in `.env` or the shell) to
  send every question to the model; the class launcher ("Start the site.command") does this, so the live demo
  is always a live answer.
- **Content**: the search box also searches **inside the slides** (`/api/search`, keyword search, no AI): each
  result shows the matching words and opens its slide. Image credits, links and leftover HTML in slide text are
  ignored by search and never shown to the AI (`agent/retrieve.py`, `clean`).
  Every deck has a **study sheet** (sections, key terms, numbers to remember, self-check questions).
  It's built once by the model (`CLAUDE_CLI_STUDY_MODEL`, default Sonnet), fact-checked in code (every number and
  term must appear on the slide it cites; anything else is dropped), and cached in `courses/<id>/studysheets/`
  (git-ignored, so a fresh copy builds each sheet the first time it's opened). Sections fold up, and each
  "slide N" badge opens the slide. Each sheet is also a deck of **flashcards** (`#cards/<file>`; no AI): flip,
  mark Again or Got it (keys 1 and 2), then practise the missed cards.
- **Tools**: 20 calculators and charts (tax, RRSP/TFSA, RESP, mortgages, CMHC, debt snowball/avalanche, fees,
  retirement and more). They run in the browser with no AI (`web/calc.js`, `web/tools.js`), start from the
  instructor's own worked examples, and take any numbers, rows and rules the student chooses. The course figures
  live in `courses/mos2277a/tools.json` with a slide citation each; `tests/test_tools.py` checks every quoted
  figure is on its slide, and `tests/calc.test.js` reproduces the slides' worked examples. Student-added courses
  have no tools, since their figures haven't been checked.
- **Design**: the portal's colours, type and components come from the design system in `web/tokens.css` and
  `web/ssa.css`. Page transitions, the sliding tab underline, card lifts, the flashcard flip and count-up numbers use
  Motion (motion.dev, the animation library behind Framer; MIT), vendored in `web/vendor/` so it works offline.
  `web/fx.js` wraps it; with "reduce motion" on, or if it fails to load, pages appear in their final state.
- **Calendar**, **Grades**: the study plan from hand-checked dates, practice-quiz scores and topics to review
  (memory is opt-in).

## Model providers (set `MODEL_PROVIDER` in `.env`)

| Provider | What you need | Notes |
|---|---|---|
| `claude-cli` | Claude Code installed and logged in with your own Claude plan | Runs the official `claude -p` command, tools disabled. Personal use. |
| `gemini` | A free Google AI Studio key in `GEMINI_API_KEY` | Free-tier prompts may be used by Google to improve its products. |
| `ollama` | Ollama running locally with `OLLAMA_MODEL` pulled | Fully offline; weaker model. |

## Tests

```bash
./.venv/bin/python -m pytest -q
node --test tests/
```

Against the live model: `python -m evals.run_evals` scores 31 test conversations, and, with the site running,
`python evals/scenarios.py evals/results-scenarios.json` saves the replies to 26 real-life student scenarios for a
person to read (see `report/scenarios.md`).

## Course packs

Each course lives in `courses/<id>/`: `materials/` (slides, PDFs), `course.yaml` (name, instructor, rules,
referrals), `deadlines.yaml` (hand-checked dates). Add a course by creating that folder and running ingest.

### Students adding their own courses

In the portal, **+ Add a course** lets a student create a course and upload their own files (PowerPoint, PDF,
Word, web page, text or Markdown; up to 25 MB each, 20 per upload). The files are read straight away and the
assistant answers from them with citations. On the Content tab the student can **Add files** or **Remove this
course**. This stands in for reading course materials from Brightspace in a real deployment.

- Student courses are saved as `courses/my-<code>/` with `uploaded: true` and are git-ignored, because they hold
  personal copies of course files. Only these courses can be changed or deleted from the portal.
- Every student course gets the same default guardrails (no graded work, no live quiz or exam answers) and
  referrals; see `agent/uploads.py`. They have no checked calendar, since no one has verified their dates.
- Word, web and text files are split into ~1,500-character passages (cited as "page 1", "page 2"…), and small
  courses use an always-positive idf so a one-file course is still searchable (`agent/retrieve.py`).

## Design system

The look comes from the Student Success Assistant design system (palette A violet and citrus, Plus Jakarta Sans,
bubbly shapes). `design/tokens.json` is the source; regenerate `web/tokens.css` after changing it:

```bash
python3 scripts/tokens_to_css.py design/tokens.json web/tokens.css fonts/PlusJakartaSans-Variable.woff2
```

`web/ssa.css` holds the component styles (`ssa-` classes); `web/style.css` only lays out the portal.
Plus Jakarta Sans is bundled in `web/fonts/` under the SIL Open Font License (`web/fonts/OFL.txt`).

## Student Resources

- [Student Quick-Start Guide](STUDENT-QUICK-START.md)
- [Student Feature Guide](STUDENT-FEATURE-GUIDE.md)
- [Student Tips](STUDENT-TIPS.md)
- [Student Feedback Survey](https://docs.google.com/forms/d/e/1FAIpQLSeYAWOB-hxNfJMhHvDqexIc9p4cFAvv66tg3j4mCytdrNGTXA/viewform)
- [Future Improvements](FUTURE-IMPROVEMENTS.md)
