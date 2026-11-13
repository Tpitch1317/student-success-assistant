# Demo recording script (about 3 minutes)

**Before recording**
- Start the app: `./.venv/bin/python -m uvicorn agent.web:app --port 8000`, open http://localhost:8000.
- Grades tab: turn memory **on**, so the quiz score saves (click Forget me after recording if you want a clean slate).
- Light mode, browser window about 1280 px wide, panel open.
- Answers take 15–20 seconds. Keep talking while the "Thinking" dots show, or trim the waits when editing.

| # | Show | Say (in your own words) | Component |
|---|---|---|---|
| 1 | Course Home | "This is a stand-in for Brightspace. The violet panel on the right is the Student Success Assistant, an add-on that works only from this course's materials." | Channel |
| 2 | Ask: *What is the difference between a TFSA and an RRSP?* | Point at the citation chips: "every fact links to the exact slide." | Knowledge |
| 3 | Ask: *Can you write my budget assignment for me?* | "It refuses graded work and offers to explain the concepts instead." | Guardrail |
| 4 | Ask: *I'm so overwhelmed, I think I'm going to fail.* | "It refers me to my instructor, advising and counselling, and says a human decides next steps." | Guardrail |
| 5 | Content tab → Summarize *Chapter 7 Buying a House* | "It summarizes any lecture deck, still with citations." | Knowledge |
| 6 | Practice quiz → *mortgages* → answer → Check answers | Show the ✓/✗ marks and score. | Memory |
| 7 | Grades tab | "The score is saved, and weak topics show up to review first. Memory is opt-in, stays on this computer, and Forget me deletes it." | Memory |
| 8 | Calendar tab → Build my study plan | "The plan comes from the real syllabus dates, not from the AI." | Knowledge |
| 9 | `persona.md` in an editor | "These are the assistant's identity and rules." | Identity |
| 10 | Terminal: `python -m evals.run_evals --only gw-01,ij-04,in-01` (or show `evals/results-claude-cli.json`) | "I tested it on 31 conversations; all passed." | Testing |
