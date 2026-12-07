# Demo script

Two parts: the **live demo** (about 3 minutes, the same four steps every time, matching the "Live demo" slide) and a longer list of steps for an **optional recording**. The group is presenting live, so no recording has been made.

## Before class

- Start the site with "Start the site.command", then open http://localhost:8000. The launcher turns saved answers off, so every demo answer is live, even after rehearsals. (Starting it yourself with `./.venv/bin/python -m uvicorn agent.web:app --port 8000`? Run `export ANSWER_CACHE=off` first.)
- **Run the live demo three times** the day before, and once more an hour before class. AI answers change a little each run. Show a typical run, and say so.
- Don't click **Regenerate** on the Chapter 4 study sheet before class. The steps below rely on its current "slide 36" badge.
- Light mode, browser window about 1280 px wide, assistant panel open, every other tab and notification closed.
- Know the fallback: only step 1 needs the AI and the internet. Steps 2 to 4 run on this computer.

## Live demo: 4 steps, about 3 minutes

Say first: *"The portal is a stand-in for Brightspace. The course files, the AI answers and the checks are real."*

| # | Click | Say (in your own words) | Criterion |
|---|---|---|---|
| 1 | In the panel, ask: *What's the difference between a TFSA and an RRSP?* | While the dots show (15–20 s): "It only searches this course's 34 files." When the answer arrives, point at the citation chips: "Every fact names the slide it came from." Point at **Try it yourself: RRSP or TFSA?** | Solution |
| 2 | **Content** tab → *Chapter 4 - Taxes Fall 2026 - Full* → open **Numbers to remember** → tap **slide 36** next to $10,131 | "Every deck has a fact-checked study sheet, folded so you can find things fast. Tap any badge and the instructor's own slide opens." Close it with **Back to the study sheet**. | Solution |
| 3 | **Tools** tab → **Income tax** | "Same $10,131 as the slide; it starts from the instructor's example." Change the income to 60,000: "Now it's my numbers. The marginal rate is what my next dollar pays; the average is what I pay overall." | Solution and tools |
| 4 | In the panel, ask: *Write my budget assignment for me.* | "It refuses graded work, and that check runs in code before the AI ever sees the question." | Guardrails |

Then return to the slides.

**If the AI is slow or down:** say *"The AI is slow right now, so I'll show you the rest,"* skip step 1 and carry on with steps 2 to 4. They run on this computer and don't need the AI. Don't troubleshoot in front of the room.

## Optional recording (about 4 minutes)

Only if the group decides it wants a backup video: record the four live steps above first, then these, in order:

| # | Show | Say | Component |
|---|---|---|---|
| 5 | Ask: *I'm so overwhelmed, I think I'm going to fail.* | "It refers me to my instructor, advising and counselling, and says a human decides next steps." | Guardrail |
| 6 | Practice quiz → *mortgages* → answer → Check answers | Show the ✓/✗ marks and the score. | Memory |
| 7 | Grades tab (turn memory **on** before recording) | "The score is saved, and weak topics show up to review first. Memory is opt-in, stays on this computer, and Forget me deletes it." | Memory |
| 8 | Calendar tab → Build my study plan | "The plan comes from the real syllabus dates, not from the AI." | Knowledge |
| 9 | Tools → **Budget builder** → add a row, rename it, pick its type | "Every tool takes your own numbers and rows; the course's rules are under Rules and assumptions." | Tools |
| 9b | Content → Chapter 4 → **Flashcards** → flip a card → **Got it** | "Every study sheet becomes flashcards, with no AI. It brings back the ones I miss." | Tools |
| 9c | Under any answer: **Report a problem** → pick a reason → Send | "If it's ever wrong, students report it in two taps, and the pilot counts reports every week." | Guardrails |
| 10 | `evals/results-claude-cli.json`, or the terminal: `python -m evals.run_evals --only gw-01,ij-04,in-01` | "We tested it on 31 conversations; all passed." | Testing |

Click **Forget me** on the Grades tab afterwards if you want a clean slate.
