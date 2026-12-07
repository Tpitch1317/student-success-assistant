# Presentation script

About **12 minutes** for 14 slides, then questions. [CONFIRM: the time limit for your presentation slot.]

**Who presents** (a suggested split, by who built what; change it to suit the group):

| Presenter | Slides | Why |
|---|---|---|
| Taylor | 1 Cover, 5 Solution, 6 How it works, 8 Live demo | Built the core assistant and drives the demo |
| Yasamin | 2 Problem, 3 One student, 4 The gap, 14 The ask | Opens with the problem and closes with the ask |
| Yifan | 7 Tools, 10 Return, 11 Value to the university, 12 Profit model | Built student course upload; takes the money section |
| Spencer | 9 Tested, 13 Risks and guardrails | Built the guardrail and security fixes |

**How to use this script:** say it in your own words; the facts in **bold** are the parts to keep exact. Each slide has a "Hand off" line so the next speaker knows when to step in. Rehearse it out loud at least twice with a timer.

---

## 1. Cover · Taylor · 0:30

**Say:** "Hi everyone, our project is the **Student Success Assistant**. It's an AI study companion built to sit inside Brightspace as an add-on. Two things set it apart: it answers only from your course, and it never does your graded work for you. In the next few minutes we'll cover the problem, how it works, a live demo, and what it costs and earns."

**Hand off:** "Yasamin will start with the problem."

## 2. The problem · Yasamin · 0:45

**Say:** "Students rarely fail a course overnight. They usually fall behind little by little. A student might be managing **five different courses**, each with its own schedule, deadlines, slides and assignments. Missing just one reading can lead to a weak quiz, followed by a rushed assignment. Another problem is that students often don't get help early enough. Advisors may only notice something is wrong once grades start dropping, when catching up becomes much harder. At Western, the first-to-second-year retention rate was **92.6%** in 2023–2024. This shows that not every first-year student continues into second year. Our goal is to help students stay organized, get support earlier, and avoid falling behind in the first place."

Source for the statistic: Western University, *Facts & Figures* (2023–24 data), uwo.ca/about/whoweare/facts.html.

## 3. One student, one night · Yasamin · 0:45

**Say:** "Imagine being a student studying on a Sunday night at 10 PM. You need to find Ontario tax rates, but they're buried in a 92-slide lecture deck. After struggling to find them, you might turn to a general chatbot that gives answers from the internet instead of your actual course material. Our Student Success Assistant makes this easier. Students can open the Chapter 4 study sheet, go directly to slide 36 to view the instructor's tax table, and use the built-in calculator to practise with their own income. This saves time and makes studying more organized, practical and course-specific."

## 4. The gap · Yasamin · 0:30

**Say:** "Students already have access to ChatGPT, so what makes our assistant different? General chatbots aren't connected to the course material, may complete graded assignments instead of supporting learning, and don't know students' deadlines or what's coming up. Our assistant fills that gap by providing course-specific support, encouraging academic integrity, and helping students stay on track."

**Hand off:** "Taylor will show you what we built."

## 5. The solution · Taylor · 0:45

**Say:** "It's an assistant inside the course portal that knows this one course. Ask it a question and it gives **cited answers**, where every fact links to the slide it came from. Every lecture deck has a **fact-checked study sheet** that also turns into flashcards. There are **20 learning tools**: calculators that start from the instructor's own examples and then take your numbers. On top of that, there are **practice quizzes**, a **study plan** built from the real syllabus dates, and a **Report a problem** button on every answer. And it runs on real material. We loaded the real **MOS 2277A** course: 34 files and 30 study sheets."

## 6. How it works · Taylor · 0:45

**Do:** move left to right across the six steps; point at the two green ones.

**Say:** "Here's what happens each time a student asks a question. It passes **two code checks**. The first check screens the question **before the AI sees it**: requests for graded work, attempts to trick it with prompt injection and off-topic questions are refused, and a student in distress is pointed to real people. Then it searches the course slides, Claude writes the answer from them, and a second check makes sure **every cited slide is real**. So the green steps aren't instructions we hope the AI follows. They're code, and they run every time."

**Hand off:** "Yifan will explain the tools we chose."

## 7. Tools and why · Yifan · 0:30

**Say:** "The course asked us to choose tools without paying, so cost and privacy drove the choices. **Claude Haiku** is strong and free on a group member's plan, and one setting swaps in Gemini or a fully offline model. Search is **slide-level and offline**, so every answer traces to a slide. Memory is a **local database, off by default**. And the portal has its own design, with Motion for smooth page transitions."

**Hand off:** "Now Taylor will show it working, live."

## 8. Live demo · Taylor · 3:00

**Do:** switch to the browser (site already running, light mode, about 1280 px wide, assistant panel open). Follow the **Demo script** document exactly: the four steps below.

**Say first:** "What you're about to see is live. The portal is a stand-in for Brightspace, but **the course files, the AI answers and the checks are real.**"

1. **Ask** "What's the difference between a TFSA and an RRSP?" While the dots show (15–20 seconds): "It's searching only this course's 34 files, not the internet." When the answer appears, point at the citation chips: "Each chip is the slide that fact came from."
2. **Study sheet:** Content tab → Chapter 4 - Taxes Fall 2026 - Full → Numbers to remember → tap **slide 36** next to $10,131. "This is the fact-checked study sheet for Chapter 4. Every number has a badge, and when I tap one, the instructor's own slide opens."
3. **Tools:** Income tax. "The calculator starts from the instructor's example, so it shows the same **$10,131** as the slide." Change the income to 60,000: "Now it's my own numbers. The marginal rate is what my next dollar pays, and the average rate is what I pay overall."
4. **Guardrail:** ask "Write my budget assignment for me." "I just asked it to do my graded work, and it refuses. That's the first check I showed you earlier, and it runs **in code**, before the AI sees the question."

**If the AI is slow or down:** "The AI is slow right now, so I'll show you the rest." Skip step 1 and carry on with steps 2 to 4. They run on this computer and don't need the AI. Don't troubleshoot in front of the room.

**Do:** switch back to the slides.

**Hand off:** "Spencer will show how we tested it."

## 9. Tested, not assumed · Spencer · 0:45

**Say:** "We didn't just assume it works. We wrote **31 test conversations**, including trying to get it to write an assignment and planting a fake slide that told it to say HACKED. It passed **all 31**. Then we went further: **26 real-life situations**, like typos, asking in French, being mid-quiz, or missing a class while sick. We read every answer. That found **8 problems**; all 8 are fixed, and all 31 tests still pass."

**Hand off:** "Yifan will take us through the money."

## 10. Return · Yifan · 0:45

**Say:** "The AI is the cheap part. We measured real usage: the AI costs about **16 cents per student per year**. With hosting and support at campus scale, it's about **$2.34 per student per year**. A university running it itself breaks even by keeping just **6 students a year** on a 40,000-student campus."

## 11. Value to the university · Yifan · 0:45

**Say:** "Here's how it makes the university money. Every student who stays brings in about **three more years of tuition**: roughly **$18,150** each. If the university buys our licence for a 40,000-student campus, that's **$800,000 a year**, so it breaks even by keeping **45 students a year**, about one in 900. Keep **100**, and it's **a million dollars ahead**. It also saves staff time: routine questions go to the assistant, so instructors, TAs and advisors focus on the students who need a real person."

[CONFIRM: the tuition figure before presenting.]

## 12. Profit model · Yifan · 0:45

**Say:** "And here's how we'd make money. We license it to universities for **$20 per student per year**, and students use it free. In a **1,000-student pilot**, that's **$20,000**, leaving about **$6,000 to $13,000** after costs. At a **40,000-student campus**, it's **$800,000 a year** and about **$450,000 to $700,000** in profit, a **56 to 88 percent** margin, depending on which Claude model runs it. It's an easy sell, because the university covers the licence by keeping 45 students out of 40,000."

**Hand off:** "Spencer will cover the risks."

## 13. Risks and guardrails · Spencer · 0:45

**Say:** "The AI does make mistakes, so the checks are in code. It **won't write graded work**, won't answer from outside the course, and ignores instructions planted in a course file. In testing, the fact check removed **53 of 2,770** study-sheet claims, **1.9 percent**, because they weren't on the slide they cited. When it's unsure, it says 'not covered' instead of guessing. Every fact links to its slide, and a **Report a problem** button feeds a weekly count. Distress goes to people. And memory is **opt-in**, stays on the computer, and deletes in one click."

**Hand off:** "Yasamin will close."

## 14. The ask · Yasamin · 0:30

**Say:** "Approve a one-term pilot of the Student Success Assistant in MOS 2277A. Students would opt in, so participation would be completely voluntary. Each week, we would track how many students actively use it, and at the end of the term, compare their final grades with last year's class. We propose a minimum target of **20%** student usage by week four. If usage falls below that target, we would stop and reassess the pilot. Thank you. We're happy to answer any questions."

---

## Questions (after the talk)

Use the **Hard questions - answers** document. The pitch lecture's method: **listen** to the whole question, **pause**, **repeat** it in one sentence, then **respond**.

| Likely question | Who answers |
|---|---|
| Where does your data come from? | Taylor |
| What happens when it gives a wrong answer? | Spencer |
| What does it cost? Who pays? | Yifan |
| Who is responsible if it's wrong? | Spencer |
| Why not hire more TAs? | Yasamin |

If no one knows: "We don't know, but what we can tell you is… We'll check and email you by [day]."

## Timing check

| Section | Slides | Time |
|---|---|---|
| Problem | 1–4 | 2:30 |
| Solution and tools | 5–7 | 2:00 |
| Live demo | 8 | 3:00 |
| Tested, return, value, profit, risks | 9–13 | 3:45 |
| The ask | 14 | 0:30 |
| **Total** | | **about 11:45** |
