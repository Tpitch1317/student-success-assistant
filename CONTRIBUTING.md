# Contributing

## Before you start
- This is Taylor's MOS 2198A final project, which the course outline marks as **individual**. Collaboration
  happens only with the instructor's approval, and every contribution is credited in the report.
- The MOS 2277A files in `courses/mos2277a/materials/` are course materials (instructor lectures and
  publisher textbook slides). Use them only for this project. Do not copy, upload or share them anywhere else.

## Setup
Follow "Run it" in `README.md`. Use your **own** model access: your own Claude Code login or your own
free Gemini key. Never share keys, and never commit `.env`.

## Workflow
1. Pull the latest `main`: `git pull`
2. Create a branch per change: `git switch -c your-name/short-description`
3. Write a failing test first, then the code (see `tests/`). Run `./.venv/bin/python -m pytest -q` before committing.
4. Push your branch and open a pull request. Taylor reviews and merges. Don't push to `main` directly.

## Never commit
`.env`, `courses/*/memory.db` (personal study history), `usage.jsonl`, `.venv/`. These are already in `.gitignore`.

## Credit and AI use
- Add a line to `CONTRIBUTORS.md` describing what you did.
- If you used an AI tool, say which and how in your pull request description. The report's AI use
  statement must list all AI use.
