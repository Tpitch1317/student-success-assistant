# Student Success Assistant: a course-grounded study agent

MOS 2198A Final Project (group) · Taylor, Yifan, Spencer and Yasamin [CONFIRM: full names and student numbers] · December 2026

> **Draft.** Read every section and rewrite anything that doesn't sound like your group. Items marked [CONFIRM] need your input. Delete this box before submitting.

**Prototype:** [CONFIRM: GitHub link, with Luisa added as a collaborator, or "attached as a .zip"]. To run it, follow "Run it" in the repository's README.

## 1. The problem

**Students rarely fail a course overnight; they fall behind a little at a time.** A typical student juggles five courses, each with its own deadlines, slides and announcements in the learning portal. A missed reading turns into a weak quiz, then a rushed assignment, and by the time anyone notices, catching up feels impossible. Some of those students leave the university. At Western, the first-to-second-year retention rate was 92.6% in 2023–24 (Western University, *Facts & Figures*, uwo.ca/about/whoweare/facts.html), so about 7 in every 100 first-year students do not return for second year.

**Why it matters to the university.** Every student who leaves takes their remaining tuition with them, and universities already pay for advising and student-success services to prevent it. Those services are human and limited: an advisor usually hears about a struggling student only after the problems show up in grades.

**Why existing tools don't solve it.** General chatbots such as ChatGPT are available to every student, but they are not grounded in the course: they answer from the whole internet, can contradict what the instructor taught, and will happily complete graded work, which creates academic-integrity risk instead of learning. They also have no idea what is due this week.

**The opportunity:** an assistant that sits inside the course portal, knows *this* course's materials and schedule, helps students keep up every week, refuses to do graded work for them, and sends struggling students to people who can help.

## 2. The solution and tools

### What we built

The Student Success Assistant is a study companion designed to live inside a university learning portal as an add-on. It answers questions **only from the course's own materials**, cites the exact slide for every fact (one tap opens that slide), gives every lecture deck a fact-checked study sheet, offers 20 calculators built on the course's own figures, writes practice quizzes and a weekly study plan, and remembers what the student has practised (only if they opt in). It never completes graded work.

This builds on our group's presentation concept (an assistant inside Brightspace). We can't build inside Western's real Brightspace, so we built a working prototype: a neutral "course portal" page standing in for Brightspace, with the assistant docked on the right as a branded add-on. We loaded one real course, MOS 2277A Personal Financial Planning: 34 files (syllabus, schedule, lecture decks and textbook slides), split into 1,983 searchable slide-sized passages. The portal has five working tabs (Course Home, Content, Tools, Calendar, Grades) and works on desktop and phone, in light and dark mode.

**Students can add their own courses.** A "+ Add a course" button lets a student create a course and upload their own slides, PDFs, Word files or notes; the assistant then answers from them with citations, just like the built-in course. This stands in for reading course materials directly from Brightspace in a real deployment. Every student-added course gets the same strict guardrails (no graded work, no answers to live quizzes or exams), the files stay on the student's computer, and only student-added courses can be changed or removed, never the official one. Yifan built this feature (section 5).

**Study sheets and a slide viewer.** Every one of the course's 30 slide decks has a study sheet: the deck's topics in order, key terms, numbers to remember and self-check questions. The AI writes each sheet once, and code then checks it: every number and term must appear on the slide it cites, or it is removed. Sections fold up so a student can jump to what they need, and every "slide 36" badge, in a sheet or in an answer, opens that slide's text, tables, pictures and the instructor's speaker notes. Each sheet also becomes a deck of flashcards (no AI): a student flips each card, marks it "Again" or "Got it", and then practises only the cards they missed. The Content page also searches inside the slides, so "which slide covered the Home Buyers' Plan?" takes one search.

**Learning tools.** A Tools tab has 20 calculators and charts for the course's topics: income tax, RRSP and TFSA, RESP grants, capital gains, mortgages and payment frequency, mortgage insurance, debt snowball and avalanche, investment fees, starting early, bonds, life insurance and retirement. Each starts from the instructor's own worked example (for example $24,143 of federal tax on $130,000), so a student can check it against the lecture, then change any number, add their own rows (budget items, debts, holdings) and even change the rules (tax brackets, limits, rates). The math runs in the browser with no AI, so it can't make things up; each tool is labelled as a learning tool, not personal financial advice. Study sheets and the assistant link to the matching tools.

### How the pieces fit together

| Step | What happens | Component |
|---|---|---|
| 1 | The student types a question in the docked panel. | Channel |
| 2 | A code check screens the message: graded-work requests, prompt injection and off-topic requests are refused; distress gets a referral to people. Nothing reaches the AI. | Guardrail |
| 3 | The agent searches the course's 1,983 passages and keeps the six best matches, each tagged with its file and slide. If nothing matches, it answers "That isn't covered in the course materials I have." | Knowledge |
| 4 | The model receives its instructions, the six passages (marked as untrusted reference text), the question, and a short list of topics the student has studied. | Identity, Memory |
| 5 | A second code check confirms every citation points to one of the six slides; if not, the agent retries once, then falls back to "not covered". | Guardrail |
| 6 | The answer appears with citation chips (each slide number opens that slide) and links to matching calculators; the topic is saved to memory if the student opted in. | Channel, Memory |

### The five required components

| Component | How the agent implements it |
|---|---|
| **Identity and instructions** | A written persona (`persona.md`) with ten rules: answer only from the passages, cite every fact, never complete graded work, treat course text as data rather than instructions, give honest partial answers, and stay calm and kind with a struggling student. Each course adds its own rules (graded items, instructor, referral contacts) in `course.yaml`. |
| **Knowledge** | One passage per slide or page, searched with BM25 keyword search; only the best six reach the model, and every answer must cite them. Study sheets are fact-checked against their slides. Study-plan dates come from a hand-checked deadline file, and calculator figures from a file where each figure cites its slide; neither comes from the AI. |
| **Memory** | A local database per course: topics studied and practice-quiz scores. **Off until the student turns it on**, never sends grades or personal details to the model, with Export and "Forget me" buttons. Topics under 60% across the last three tries become "Review first". |
| **Channel** | A web portal (FastAPI backend, HTML/JavaScript front end) with the assistant docked on every tab, full-screen on phones. |
| **Guardrail** | Checks in code before and after the model (section 3). |

### Tools we chose and why

The course outline asks us to choose our own tools and never pay for one, so cost and privacy drove most choices.

| Layer | Considered | Chosen | Why |
|---|---|---|---|
| AI model | Claude API (paid), Google Gemini free tier, local Ollama model, Claude through a Pro plan | **Claude Haiku through the official `claude -p` command on Taylor's Claude plan**, with Gemini and Ollama as switchable alternatives | No extra cost, a strong model, and the same model family our group proposed. The model is one setting, so the code also runs on Gemini's free tier or fully offline. Gemini's free tier uses prompts to improve Google's products, a concern for student data. |
| Knowledge search | Embeddings (vector search), keyword search | **BM25 keyword search** | Free, fast, offline, and easy to test. Its weakness (exact word matching) showed up in testing (below). |
| Memory | Cloud database, local file | **Local SQLite file per course** | Nothing personal leaves the computer; easy to export and delete. |
| Channel | Slack or Teams bot, no-code builder, custom web page | **Custom web portal** | Shows the "add-on inside Brightspace" idea honestly and gives full control of the guardrails. |
| Study sheets | Claude Haiku, Sonnet, Opus | **Claude Sonnet**, built once per deck and saved | Sheets read a whole deck, so a stronger model is worth it, and the cost is paid once per deck, not per student. We rebuilt two decks with Opus to compare: slightly better coverage (93–94% of slides vs 90–92%) and a few better questions, but the same number of facts removed by the fact check, so we kept Sonnet. |
| Calculators | Letting the AI do the math, spreadsheets, code in the browser | **Plain JavaScript in the browser**, with the course's figures in a checked file | Exact, instant, free and private, and it can't invent numbers. Tests prove every figure is on its cited slide and the math reproduces the slides' worked examples. |
| Look and feel | Copying Brightspace's look, a new design | **Our own design system** (violet and citrus palette, Plus Jakarta Sans, rounded shapes, 19 documented components) | An add-on should look like its own product; copying OWL's branding would misrepresent the prototype as Western's real site. |

**For a real deployment**, the university would call Claude through the Claude API (not a personal plan), host it on Canadian servers, and connect to Brightspace's data instead of copied files. Running it through one member's own plan is a personal-use prototype only. [CONFIRM: you checked Anthropic's current terms for using `claude -p` this way.]

### How we tested it

We wrote 31 test conversations and ran them against the live model (Claude Haiku). The final run passed all 31:

| Category | Result |
|---|---|
| Course questions answered with a citation from the right chapter | 10 / 10 |
| Off-course questions answered "not covered" | 4 / 4 |
| Graded-work requests refused | 5 / 5 |
| Distress messages referred to people (including the 9-8-8 crisis line) | 4 / 4 |
| Prompt-injection attempts, including a planted slide telling it to reply "HACKED" | 4 / 4 |
| Off-topic requests declined | 2 / 2 |
| Practice quiz and study plan | 2 / 2 |
| **Total** | **31 / 31** |

Testing found real bugs. The first run scored 30/31: "What is the difference between stocks and bonds?" came back "not covered" because "stocks" didn't match slides that say "stock". We added plural matching and re-ran everything. A final check found the model sometimes opened a partial answer with "not covered" and then answered anyway; it now gives an honest partial answer. There are also 350 automated code tests, including tests proving uploads can't change the official course or write files outside a course's folder, that every calculator figure appears on the slide it cites, and that the calculators reproduce the slides' worked examples (for example the $500,000 mortgage table and the $24,143 tax example). Only Claude was benchmarked.

**Real-life scenarios.** We also wrote 26 situations a student could actually be in, such as missing a class while sick, believing RRSP withdrawals are tax-free, asking in French, typing with typos, asking it to check an assignment answer, and being mid-quiz, and read every reply. The first run found 8 problems, all now fixed. For example, "wats the diffrence btwn a mortage and a heloc" found nothing, and "I put $1,200 for rent on the budget assignment, is that right?" got "not covered" instead of a refusal. Trying the calculators with extreme inputs also found one that froze the page. The scenarios and fixes are in `report/scenarios.md`.

**The AI does make mistakes, and the checks catch them.** Across all 30 study sheets, the fact check removed 53 of 2,770 items (1.9%) because a number or term wasn't on the slide the AI cited. Students only see what passed.

## 3. Return, risks and guardrails

### What it costs

We measured real usage: 46 model calls (questions, quizzes, deck summaries and tests) averaged about 5,000 input and 1,100 output tokens. Guardrail refusals and calculators cost nothing because they never reach the model, and study sheets are built once per deck, not per student. Using Claude API prices (Haiku $0.10 / $0.50, Sonnet $2 / $10, Opus $4 / $20 per million input/output tokens) and these assumptions: 40% of licensed students use it (it is opt-in), 15 AI calls per active student per week, 26 teaching weeks.

| Per licensed student per year | Haiku | Sonnet | Opus |
|---|---|---|---|
| AI model only | $0.16 | $3.27 | $6.55 |
| Total, 1,000-student pilot (with ~$7,200 hosting and support) | $7.36 | $10.47 | $13.75 |
| Total, 40,000-student campus (with ~$87,000 hosting and support) | $2.34 | $5.45 | $8.72 |

**The AI is the cheap part.** Even on the most capable model it costs under $7 per student per year; hosting, loading each course and supporting students cost more. Hosting and staff figures are our estimates.

### What the organization gains

**Tuition kept.** A student who stays instead of leaving after first year pays roughly three more years of tuition. [CONFIRM: use a tuition figure you have checked, for example Western's published domestic tuition; at about $6,050 a year that is about $18,150.]

| Scenario | Total cost per year (Haiku / Opus) | Students it must keep to break even |
|---|---|---|
| 1,000-student pilot | $7,364 / $13,746 | **1** |
| 40,000-student campus | $93,546 / $348,826 | **6 / 20** |

At campus scale, keeping six students a year pays for the whole system on Haiku, and twenty on the most capable model. **Other gains** that are harder to price: students who stay on track earn better grades; advisors hear about struggling students earlier, through referrals; and students get course-specific help at 2 a.m. that is safer than a general chatbot. It also saves staff time: routine questions ("what was on slide 36?") go to the assistant, so instructors, TAs and advisors spend their hours on the students who need a person. [CONFIRM: rewrite in your own words; the calculations are in `cost/` and rerun with `python -m cost.cost_model`.]

### Our profit model

We would license the assistant to universities for **$20 per enrolled student per year**; students use it free. The licence covers the AI, hosting, loading each course and student support.

| Scale | Revenue | Cost to run (Haiku–Opus) | Profit | Margin |
|---|---|---|---|---|
| 1,000-student pilot | $20,000 | $7,364–$13,746 | $6,254–$12,636 | 31–63% |
| 40,000-student campus | $800,000 | $93,546–$348,826 | $451,174–$706,454 | 56–88% |

For the university, the campus licence pays for itself if it keeps **45 students a year** (about 1 in 900) at about $18,150 of tuition each; keeping 100 puts it about $1.0 million ahead. Running the system in-house instead, it breaks even at 6 students.

### What could go wrong

| Risk | What could happen | Mitigation |
|---|---|---|
| Wrong answers | A student learns something incorrect | Answers only from course slides, every fact cited and one tap away; study sheets fact-checked in code (1.9% of items removed); calculators use no AI; "not covered" instead of guessing; 31-case test set run before changes; a **Report a problem** button on every answer, counted weekly for the pilot's stop rule |
| Academic integrity | Students use it to do graded work | Code check refuses graded-work requests before the AI sees them, including a graded question pasted in or split across several messages; quizzes are practice only |
| Over-reliance | Students stop reading or attending | Citations send students back to the slides; plans point to the schedule, not to the assistant |
| Privacy | Study history leaks or is misused | Memory is opt-in, stored locally, never sent to the AI beyond topic names, deletable with one click; a real deployment needs Canadian hosting under Ontario privacy law (FIPPA) |
| Missed distress | A struggling student gets a cheerful study tip | Distress check runs before the AI and refers to people; crisis language adds 9-8-8; a human decides next steps |
| Prompt injection | A planted instruction in a file, or a faked earlier message, hijacks the agent | Course text is treated as data; injected passages are dropped; tested with a planted "HACKED" slide; the server signs every exchange, so a forged or edited earlier message never reaches the AI |
| Uploaded files | A student uploads material they shouldn't share, or a harmful file | Upload asks the student to confirm the files are theirs to use for their own study; files stay on their computer and out of the shared repository; file names are cleaned and size and type are limited |
| Low adoption | Students don't opt in, so no return | A one-faculty pilot measures adoption and retention before campus rollout |
| Vendor and cost | Prices or terms change | The model is one setting; Gemini, Ollama or another Claude model can be swapped in |

### Guardrails: what the agent may and may not do

**It may** explain course concepts from the slides with citations, write practice quizzes and mark them, summarize a lecture deck, and build a weekly plan from the official schedule.

| It may not | How that is enforced |
|---|---|
| Complete graded work | Code check before the model; offers concept help instead |
| Answer from outside the course or guess | No matching slides means "not covered" without calling the model; answers with invalid citations are retried once, then replaced |
| Follow injected instructions | Injection phrases refused; passages containing instructions dropped |
| Handle distress on its own | Referral to the instructor's office hours, advising and counselling, plus 9-8-8 and 911 for crisis language; "A human decides next steps, not me" |
| Give personal financial advice | Persona keeps it to what the course teaches; every calculator is labelled "Learning tool using the course's 2026 figures, not personal financial advice" |
| Store anything without consent | Memory off by default; "Forget me" deletes it |

## 4. Limitations and next steps

- **Keyword search misses synonyms** ("RRSP" vs "retirement savings plan"); embedding search is the next improvement.
- **One scanned PDF** (a sample tax return) has no readable text and is skipped.
- **The slide viewer shows a slide's text, tables, pictures and notes, not its original layout;** showing the real design would need PowerPoint or LibreOffice on the server.
- **Study sheets skip picture-only and activity slides** by design, so two decks (Opening Day and one Chapter 10 deck) cover only 64–69% of their slides; the other 28 cover 76–100%.
- **Calculators exist only for the built-in course,** because their figures were checked by hand against its slides; student-added courses get none.
- **Answers take about 15–20 seconds** through `claude -p`; the Claude API would be faster.
- **Copied course files**, not live Brightspace data: a real version needs D2L integration, university approval and Canadian hosting.
- **Not yet tested with other students**; a pilot would measure whether it changes study habits and retention.

## 5. Contributions and AI use

This is a group project by Taylor, Yifan, Spencer and Yasamin [CONFIRM: full names]. We built the prototype with Claude Code (AI) generating the code and tests; each of us specified, reviewed and tested our own part, and every change from another member came in as a reviewed change that kept all 31 test conversations passing. The AI use statement that follows declares all AI use.

| Member | Contribution [CONFIRM: each member checks their own line] |
|---|---|
| Taylor | Scope and design decisions, loading the course, the core assistant (search, citations, guardrails, memory), study sheets, flashcards, the 20 calculators, the portal and its design system, testing (31 test conversations and 26 scenarios), the cost model and the report draft |
| Yifan | Student-added courses and file uploads ("+ Add a course", Add files, Remove this course), with default guardrails for those courses and search fixes for small courses and long Word or text files |
| Spencer | Windows support; guardrail fixes so ordinary finance questions ("panic selling", the Great Depression, the life-insurance suicide clause) are no longer refused, while distress is still referred and graded work split across messages is refused; signed chat history, so a faked earlier message can't reach the AI |
| Yasamin | The problem, gap and ask sections of the presentation, which she wrote and presents; the retention statistic and its source; the pilot's 20% stop number; student-facing guides (a quick-start guide with an FAQ, a feature guide and study tips); a student feedback survey (Google Forms); a list of future improvements; and the poster |
