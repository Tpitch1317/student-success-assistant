# Five hard questions: answers to rehearse

The pitch lecture's method: **Listen** to the whole question, **pause** for a second, **repeat** it in one sentence, then **respond**. Say each answer out loud at least twice. Put the answers in your own words; the facts below are the parts to keep exact.

If you don't know: *"We don't know, but what we can tell you is… We'll check and email you by [day]."*

---

## 1. "Where does your data come from?"

**Repeat:** "So the question is what the assistant knows, and what it does with student data."

**Respond:**
- It knows only this course's files: 34 files from MOS 2277A, the instructor's slides and handouts. It doesn't search the internet.
- Every number we quote is measured: 31 test conversations, 46 real AI calls for the cost estimate, and 30 study sheets checked by code.
- Student data: memory is off until a student turns it on, it stays on their computer, and one click deletes it.
- In this prototype the questions go to Claude through one group member's own account. A university version would run under a university agreement that meets Western's privacy rules.

## 2. "What happens when it gives a wrong answer?"

**Repeat:** "So the question is what happens when it gets something wrong."

**Respond:**
- It does make mistakes. Across the 30 study sheets, the code removed 53 of 2,770 claims, about 2%, because the number or term wasn't on the slide it cited.
- That's why the checks are code, not instructions: a cited slide must exist, numbers must appear on that slide, and with no matching slides it says "not covered" instead of guessing.
- Every fact links to its slide, so a student can check the instructor's own words in one tap.
- Testing found a real miss: searching "stocks" didn't find slides that said "stock". We fixed it and re-ran all 31 tests.
- Every answer has a **Report a problem** button. Reports stay on the computer for the instructor, and one command counts them by week, which is the pilot's stop rule.

## 3. "What does it cost?"

**Repeat:** "So the question is what it would cost a university."

**Respond:**
- The AI itself: about $0.16 per student per year on Claude Haiku, measured from 46 real calls.
- With hosting and support at campus scale: about $2.34 per student per year.
- It pays for itself if it keeps about 6 students a year on a 40,000-student campus, using [CONFIRM: the tuition figure you checked].
- Our price: we'd license it at $20 per student per year. A 40,000-student campus pays $800,000 and breaks even by keeping 45 students a year (about 1 in 900); our profit would be about $450,000 to $700,000 a year.
- The prototype cost $0 to build: free tools and one group member's Claude plan.
- Those are assumptions (40% opt in, 15 questions a week, 26 weeks), and the pilot would test them.

## 4. "Who is responsible if it's wrong?"

**Repeat:** "So the question is who's accountable for what it says."

**Respond:**
- The instructor owns the content: it can only repeat what's on their slides, and it cites the slide.
- The university would own the deployment and the pilot decision, with a stop rule.
- The student owns their work: it refuses to write graded assignments, and that check runs before the AI sees the question.
- It never grades, never gives personal financial advice (the calculators are labelled as learning tools), and sends distress to people: the instructor, advising, counselling, and 9-8-8 in a crisis.

## 5. "Why not just hire more TAs or hold more office hours?" · Yasamin answers

**Repeat:** "So the question is why software, not people."

**Respond:**
- It doesn't replace people; it covers the hours they can't. Office hours for this course are Monday, 1 to 3 PM. Students study at 10 PM on Sunday.
- It handles the repetitive questions ("what was the RRSP limit?") so instructors and TAs keep their time for the questions that need judgment.
- Anything serious goes to a person: a student in distress is referred to the instructor, advising and counselling, and anything not in the course files gets "not covered" instead of a guess.
- At about $2.34 per student per year, a class of 100 costs about $234 a year.

---

**Before class:** replace every `[CONFIRM: …]` with a number you've checked, and practise with someone who will give you honest feedback, as the lecture suggests.
