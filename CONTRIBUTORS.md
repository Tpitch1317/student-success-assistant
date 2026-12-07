# Contributors

A group project for MOS 2198A.


- Taylor: project owner; design, scope, decisions, review.
- Claude Code (AI): code generation, tests, drafting (declared in the AI use statement).
- Yifan (wangyifan0435-cmd): student course upload ("+ Add a course", Add files, Remove this course), with
  default guardrails for student-added courses and search fixes for small courses and long Word/text files.
  Built with Claude Code (AI) generating the code and tests; Yifan specified the feature, reviewed and tested it.
- Spencer (spencerdelaire18): Windows support (UTF-8 file reading and writing, closing SQLite connections so
  "Remove this course" works) and guardrail fixes so ordinary finance questions ("panic selling", "what you give
  up", the insurance suicide clause) are no longer refused, while distress and crisis messages are still referred.
  Built with Claude Code (AI) generating the code and tests; Spencer chose the fixes, reviewed and tested them.
  Also signed chat history, so only conversation turns the server produced reach the model.
- Yasamin (yasamin1721): the problem, gap and ask sections of the presentation; the retention statistic
  (Western's Facts & Figures) and the pilot's 20% stop number; student-facing guides (`STUDENT-QUICK-START.md`,
  `STUDENT-FEATURE-GUIDE.md`, `STUDENT-TIPS.md`); a student feedback survey (`STUDENT-FEEDBACK-SURVEY.md`);
  `FUTURE-IMPROVEMENTS.md`; and the poster (`student-success-poster.png`).
