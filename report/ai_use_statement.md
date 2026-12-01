# AI use statement

As the MOS 2198A outline requires, I declare every AI tool used in this project and how.

| Tool | Used for |
|---|---|
| **Claude Code (Anthropic), with the Superpowers plugin and a "grill-me" planning skill** | Interviewing me to pin down scope and design decisions; writing the design spec and build plan; generating the application code and its automated tests; building the design system, the portal's styling and the presentation slides; downloading course files I chose from OWL into the project; setting up the GitHub repository; reviewing and merging my teammates' pull requests; drafting this report for me to rewrite. |
| **Claude Code (used by my teammates Yifan and Spencer)** | Generating the code and tests for Yifan's student course-upload feature and for Spencer's Windows, guardrail and signed-history fixes, which each of them specified, reviewed and tested. |
| **Claude Haiku (through `claude -p` on my Claude Pro plan)** | The AI model inside the assistant itself, and the model the 31-case test set was run against. |
| **Claude Sonnet (through `claude -p` on my Claude Pro plan)** | Writing the 30 study sheets, each then fact-checked by code. I also rebuilt two sheets with **Claude Opus** to compare the models. |
| [CONFIRM: any other tool, e.g. ChatGPT or Grammarly] | [CONFIRM] |

**My own contributions:** [CONFIRM: describe in your words, for example choosing the course and features, every design decision (palette, typeface, shapes, voice), reviewing and testing the app, the instructor approvals, and rewriting this report.]

**Teammate contributions:** Yifan (GitHub `wangyifan0435-cmd`) contributed the student course-upload feature ("+ Add a course", Add files, Remove this course), default guardrails for student-added courses, and search fixes for small courses and long Word or text files, through pull request #1, which I reviewed and merged on November 23, 2026. This matches `CONTRIBUTORS.md` and the Git history. Collaboration was approved by my instructor. Spencer (GitHub `spencerdelaire18`) contributed Windows support (UTF-8 file handling, closing database connections), guardrail fixes that stop ordinary finance questions being refused while still referring distress and refusing graded work split across messages, and signed chat history, through three branches I reviewed and merged on December 1, 2026. [CONFIRM: the instructor's OK for Spencer's contribution.]

I reviewed the AI-generated work, tested it, and take responsibility for everything submitted.
