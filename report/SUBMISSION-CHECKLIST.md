# Submission checklist (due Wed Dec 9, 11:59 PM, Final Project folder: Assessments > Assignments)

## Before your presentation (Dec 3 or Dec 8)
- [ ] Open the slides (link in chat): check the tuition figure on slides 10 and 11 (the slide 2 statistic and the slide 14 stop number are filled in), then rehearse with the presentation script (about 12 minutes).
- [ ] Run the 3-minute live demo (report/demo-script.md) three times the day before. Don't click Regenerate on the Chapter 4 study sheet: the demo uses its "slide 36" badge.
- [ ] Rehearse the five hard questions out loud (report/qa-prep.md).
- [ ] Start the site before class by double-clicking "Start the site.command" (it keeps every demo answer live), then open http://localhost:8000.
- [ ] Check Claude Code is still logged in: `claude -p "Reply with exactly: pong"`.
- [ ] Record a backup screen video of the demo (report/demo-script.md) in case the classroom network fails.

## The report
- [ ] Fill every [CONFIRM] (everyone's full names and student numbers, the tuition figure with its source, terms check, other AI tools, and each member checking their own line in the contributions table).
- [ ] Rewrite it in your own words; delete the yellow "Draft" box.
- [ ] Regenerate the Word file if you edited the markdown: `node scripts/report_to_docx.js report/Student-Success-Assistant-Report.docx report/report.md report/ai_use_statement.md` (needs `npm install docx@9.5.1` once). If you edit in Word instead, the Word file is the master.

## The prototype (pick one)
- [ ] GitHub link: add Luisa as a collaborator (repo Settings > Collaborators, her GitHub username), then submit https://github.com/Tpitch1317/student-success-assistant. Do NOT make the repo public (course slides are in it).
- [ ] Or the zip: `./.venv/bin/python -m scripts.package` builds dist/study-agent.zip (3-file course sample).

## Last steps
- [ ] Add the final exam date to courses/mos2277a/deadlines.yaml when posted.
- [ ] Push origin in GitHub Desktop.
- [ ] Upload the report (and zip, or paste the link) to the Final Project folder.
