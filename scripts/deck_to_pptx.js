// Builds an editable PowerPoint of the Student Success Assistant deck (14 slides, speaker notes in group voice).
// Needs the pptxgenjs package once: npm install pptxgenjs@3.12.0
// Usage: node scripts/deck_to_pptx.js "Presentation - Student Success Assistant.pptx"
// The slide text mirrors the online deck; when a slide changes there, change it here too.
// Coordinates are written in the deck's own 1920x1080 pixels and converted: 1920 px = 13.333 in, 1 px = 0.5 pt of type.
const pptxgen = require("pptxgenjs");

const OUT = process.argv[2] || "deck.pptx";
const X = (px) => +(px / 144).toFixed(3);
const PT = (px) => Math.round(px * 0.5);
const FONT = "Arial";

const C = {
  page: "F6F5FB", surface: "FFFFFF", ink: "17151F", muted: "57536B", line: "E3E0EE",
  brand: "6D28D9", brandText: "5B21B6", brandSoft: "EDE9FE", brandLine: "C4B5FD", brandInk: "3B0764",
  citrus: "F59E0B", citrusSoft: "FEF3C7", citrusInk: "78350F",
  okSoft: "ECFDF5", okLine: "6EE7B7", okInk: "064E3B",
  dark: "17151F", onDark: "F3F1FA", onDarkMuted: "C9C4DC", darkCard: "211E2C", darkLine: "433F57",
  violetCard: "5B21B6", violetLine: "8B5CF6", gold: "FDE68A", green: "10B981",
};

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.author = "Taylor, Yifan, Spencer and Yasamin";
pres.title = "Student Success Assistant: Final Presentation";
pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

const pageNum = (color) => ({ x: X(1692), y: X(1000), w: X(100), h: X(40), fontFace: FONT, fontSize: 12, color, align: "right", valign: "middle" });
pres.defineSlideMaster({
  title: "Content", background: { color: C.page }, slideNumber: pageNum(C.muted),
  objects: [{ placeholder: { options: { name: "title", type: "title", x: X(128), y: X(176), w: X(1664), h: X(170), fontFace: FONT, fontSize: 36, bold: true, color: C.ink, valign: "top", align: "left", margin: 0 }, text: "" } }],
});
pres.defineSlideMaster({ title: "Dark", background: { color: C.dark }, slideNumber: pageNum(C.onDarkMuted) });
pres.defineSlideMaster({ title: "Violet", background: { color: C.brand } });

// ---- helpers -------------------------------------------------------------------------------------
function text(slide, str, o) {
  slide.addText(str, { fontFace: FONT, margin: 0, valign: "top", isTextBox: true, ...o, x: X(o.x), y: X(o.y), w: X(o.w), h: X(o.h) });
}
function eyebrow(slide, str, y = 128, color = C.brandText) {
  text(slide, str.toUpperCase(), { x: 128, y, w: 1200, h: 40, fontSize: 12, bold: true, color, charSpacing: 1.5, objectName: "Eyebrow" });
}
function footer(slide, str, color = C.muted) {
  text(slide, str, { x: 128, y: 1000, w: 1500, h: 40, fontSize: 12, color, valign: "middle", objectName: "Footer" });
}
// A rounded card with stacked paragraphs: [{t, size(px), bold, color, after(pt)}]
function card(slide, x, y, w, h, paras, { fill = C.surface, line = C.line, pad = 36, name = "Card" } = {}) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: X(x), y: X(y), w: X(w), h: X(h), fill: { color: fill }, line: { color: line, width: 1.25 }, rectRadius: 0.18, objectName: name });
  const runs = paras.map((p, i) => ({
    text: p.t, options: { fontSize: PT(p.size), bold: !!p.bold, color: p.color, breakLine: i < paras.length - 1, paraSpaceAfter: p.after ?? 6, lineSpacingMultiple: p.lh || 1.1 },
  }));
  slide.addText(runs, { x: X(x + pad), y: X(y + pad - 4), w: X(w - 2 * pad), h: X(h - 2 * pad + 8), fontFace: FONT, valign: "top", margin: 0, isTextBox: true, objectName: name + " text" });
}
function title(slide, str) { slide.addText(str, { placeholder: "title", align: "left" }); }
function table(slide, rows, x, y, w, colW, fontPx = 28) {
  const border = { type: "solid", pt: 0.75, color: "D9D4EA" };
  const data = rows.map((r, ri) => r.map((c) => ({
    text: c, options: { bold: ri === 0, color: ri === 0 ? C.brandInk : C.ink, fill: { color: ri === 0 ? C.brandSoft : C.surface }, border: [border, border, border, border] },
  })));
  slide.addTable(data, { x: X(x), y: X(y), w: X(w), colW: colW.map((c) => X(c)), fontFace: FONT, fontSize: PT(fontPx), margin: [5, 8, 5, 8], valign: "middle", objectName: "Table" });
}

// ---- 1. Cover --------------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Violet" });
  const R = pres.shapes.ROUNDED_RECTANGLE;
  s.addShape(R, { x: X(1072), y: X(128), w: X(420), h: X(160), fill: { color: C.violetCard }, line: { type: "none" }, rectRadius: 0.22, objectName: "Decoration" });
  s.addShape(R, { x: X(1112), y: X(168), w: X(300), h: X(24), fill: { color: C.brandSoft }, line: { type: "none" }, rectRadius: 0.08, objectName: "Decoration" });
  s.addShape(R, { x: X(1112), y: X(216), w: X(200), h: X(24), fill: { color: C.citrus }, line: { type: "none" }, rectRadius: 0.08, objectName: "Decoration" });
  s.addShape(pres.shapes.OVAL, { x: X(1552), y: X(128), w: X(160), h: X(160), fill: { color: C.citrus }, line: { type: "none" }, objectName: "Decoration" });
  s.addShape(R, { x: X(1072), y: X(328), w: X(260), h: X(80), fill: { color: C.brandSoft }, line: { type: "none" }, rectRadius: 0.27, objectName: "Decoration" });
  s.addShape(R, { x: X(1352), y: X(328), w: X(180), h: X(80), fill: { color: C.green }, line: { type: "none" }, rectRadius: 0.27, objectName: "Decoration" });
  s.addShape(R, { x: X(1552), y: X(328), w: X(240), h: X(160), fill: { color: C.violetCard }, line: { type: "none" }, rectRadius: 0.22, objectName: "Decoration" });
  eyebrow(s, "MOS 2198A · Final project", 500, C.gold);
  text(s, "Student Success Assistant", { x: 128, y: 548, w: 1664, h: 150, fontSize: 60, bold: true, color: "FFFFFF", objectName: "Title" });
  text(s, "A study agent that lives inside your course portal, answers only from your course, and never does your graded work for you.",
    { x: 128, y: 720, w: 1300, h: 130, fontSize: 20, color: C.brandSoft, lineSpacingMultiple: 1.25 });
  text(s, "Taylor, Yifan, Spencer and Yasamin · December 2026", { x: 128, y: 890, w: 1300, h: 40, fontSize: 12, color: C.brandSoft });
  s.addNotes("Hi, we're Taylor, Yifan, Spencer and Yasamin. Our project is the Student Success Assistant: an AI study companion built to sit inside Brightspace as an add-on. We'll cover the problem, how it works, a quick demo, and what it would cost and gain a university. [Decide who presents which slides.]");
}

// ---- 2. Problem ------------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "The problem");
  title(s, "Students rarely fail overnight. They fall behind a little at a time");
  const w = 533, g = 32, y = 380, h = 290;
  card(s, 128, y, w, h, [{ t: "Five courses, five schedules", size: 40, bold: true, color: C.ink, after: 10 }, { t: "Deadlines, slides and announcements are scattered across the portal.", size: 28, color: C.muted }]);
  card(s, 128 + w + g, y, w, h, [{ t: "Small slips pile up", size: 40, bold: true, color: C.ink, after: 10 }, { t: "A missed reading becomes a weak quiz, then a rushed assignment.", size: 28, color: C.muted }]);
  card(s, 128 + 2 * (w + g), y, w, h, [{ t: "Help arrives late", size: 40, bold: true, color: C.ink, after: 10 }, { t: "Advisors usually hear about it only once grades drop, when catching up feels impossible.", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine });
  text(s, "92.6% of Western's first-year students return for second year (Facts & Figures, 2023–24 data).", { x: 128, y: 720, w: 1664, h: 130, fontSize: 20, color: C.ink, lineSpacingMultiple: 1.2 });
  footer(s, "Student Success Assistant");
  s.addNotes("Students don't usually fail all at once. They juggle five courses, miss one reading, then a quiz goes badly, and it snowballs. By the time an advisor hears about it, it's often too late. Every student who leaves takes their remaining tuition with them. At Western, the first-to-second-year retention rate was 92.6% in 2023–24, so not every first-year student continues into second year.");
}

// ---- 3. One student, one night ---------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "One student, one night");
  s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: X(540), y: X(122), w: X(250), h: X(46), fill: { color: C.citrusSoft }, line: { type: "none" }, rectRadius: 0.16, objectName: "Pill" });
  text(s, "Illustrative scene", { x: 540, y: 122, w: 250, h: 46, fontSize: 12, bold: true, color: C.citrusInk, align: "center", valign: "middle" });
  title(s, "Sunday, 10 PM: studying taxes means searching a 92-slide deck");
  const w = 816, y = 390, h = 300;
  card(s, 128, y, w, h, [
    { t: "TODAY", size: 24, bold: true, color: C.muted, after: 8 },
    { t: "Scroll, guess, ask a chatbot", size: 40, bold: true, color: C.ink, after: 10 },
    { t: "The student scrolls 92 slides looking for the Ontario tax rates, then asks a general chatbot, which answers from the internet, not from this course.", size: 28, color: C.muted }]);
  card(s, 128 + w + 32, y, w, h, [
    { t: "WITH THE STUDENT SUCCESS ASSISTANT", size: 24, bold: true, color: C.brandText, after: 8 },
    { t: "Open, tap, try it", size: 40, bold: true, color: C.ink, after: 10 },
    { t: "Opens the Chapter 4 study sheet, taps \"slide 36\" to see the instructor's tax table, then tries the tax calculator with their own income.", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine });
  footer(s, "Student Success Assistant");
  s.addNotes("Picture one student on a Sunday night before the exam. Today they scroll a 92-slide tax deck hunting for one table, give up, and ask a chatbot that answers from the internet instead of this course. With the assistant, they open the Chapter 4 study sheet, tap the slide badge to see the instructor's own table, and try the numbers in the tax calculator. This scene is illustrative; the deck, slide and calculator are real.");
}

// ---- 4. The gap (dark) -----------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Dark" });
  eyebrow(s, "Why existing tools don't fix it", 290, C.brandLine);
  text(s, "General chatbots aren't built for this", { x: 128, y: 340, w: 1664, h: 100, fontSize: 36, bold: true, color: C.onDark, objectName: "Title" });
  const w = 533, g = 32, y = 500, h = 250;
  const dark = { fill: C.darkCard, line: C.darkLine };
  card(s, 128, y, w, h, [{ t: "Not grounded", size: 40, bold: true, color: C.onDark, after: 10 }, { t: "They answer from the whole internet and can contradict what your instructor taught.", size: 28, color: C.onDarkMuted }], dark);
  card(s, 128 + w + g, y, w, h, [{ t: "Integrity risk", size: 40, bold: true, color: C.onDark, after: 10 }, { t: "They will happily write your graded assignment.", size: 28, color: C.onDarkMuted }], dark);
  card(s, 128 + 2 * (w + g), y, w, h, [{ t: "No context", size: 40, bold: true, color: C.onDark, after: 10 }, { t: "They don't know your syllabus or what's due this week.", size: 28, color: C.onDarkMuted }], dark);
  footer(s, "Student Success Assistant", C.onDarkMuted);
  s.addNotes("Students already have ChatGPT. But it isn't grounded in the course, it will do graded work for you, and it has no idea what's due. That's the gap: help that knows this course, keeps students on track, and stays honest.");
}

// ---- 5. Solution -----------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "The solution");
  title(s, "An assistant inside the course portal that knows this course");
  const w = 536, g = 28, y1 = 380, h1 = 250, y2 = y1 + h1 + g, h2 = 230;
  const soft = { fill: C.brandSoft, line: C.brandLine, pad: 32 };
  const items = [
    ["Cited answers", "Only from the course's slides, every fact linked to its slide. One tap to follow up.", soft],
    ["Study sheets + flashcards", "One per deck, fact-checked, and a flashcard deck made from it.", soft],
    ["20 learning tools", "Calculators that start from the instructor's examples, then take your own numbers.", soft],
    ["Practice quizzes", "Written from the slides, marked instantly, never graded.", { pad: 32 }],
    ["Study plan", "Built from the real syllabus dates, not invented by AI.", { pad: 32 }],
    ["Report a problem", "On every answer. The pilot counts reports every week.", { pad: 32 }],
  ];
  items.forEach(([h, p, o], i) => {
    const col = i % 3, row = Math.floor(i / 3);
    card(s, 128 + col * (w + g), row ? y2 : y1, w, row ? h2 : h1,
      [{ t: h, size: 40, bold: true, color: C.ink, after: 8 }, { t: p, size: 28, color: o.fill ? C.brandInk : C.muted }], o);
  });
  footer(s, "MOS 2277A loaded: 34 files, 30 study sheets · built by Taylor, Yifan, Spencer and Yasamin");
  s.addNotes("The solution is an add-on inside the portal. It answers only from the course's own slides and cites them. Every deck has a fact-checked study sheet, and every slide badge opens the slide. Twenty calculators start from the instructor's own worked examples, like the $130,000 tax example, and then take the student's numbers. Each study sheet also becomes flashcards, with no AI. Under every answer there are follow-ups, like explain it more simply, and a Report a problem button; in the pilot the instructor counts those every week. Quizzes, a study plan from the real syllabus, and opt-in memory round it out. Students can also add their own courses; Yifan built that. Spencer made it run on Windows and tightened the guardrails.");
}

// ---- 6. How it works -------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "How it works");
  title(s, "Every question passes two code checks");
  const steps = [
    ["1 · Channel", "Student asks", "In the docked panel on any tab.", false],
    ["2 · Guardrail", "Screened", "Graded work, injection and off-topic refused. Distress goes to people.", true],
    ["3 · Knowledge", "Search slides", "Best 6 of 1,983 passages. None? “Not covered.”", false],
    ["4 · Identity + memory", "Claude answers", "Rules + slides + topics studied.", false],
    ["5 · Guardrail", "Citations checked", "Every cited slide must be real, or retry.", true],
    ["6 · Channel", "Answer + chips", "Saved to memory if opted in.", false],
  ];
  const g = 20, w = (1664 - 5 * g) / 6, y = 330, h = 330;
  steps.forEach(([n, h3, p, guard], i) => {
    card(s, 128 + i * (w + g), y, w, h, [
      { t: n, size: 24, bold: true, color: guard ? C.okInk : C.brandText, after: 8 },
      { t: h3, size: 30, bold: true, color: guard ? C.okInk : C.ink, after: 8 },
      { t: p, size: 24, color: guard ? C.okInk : C.muted }],
      guard ? { fill: C.okSoft, line: C.okLine, pad: 24, name: "Guardrail step" } : { pad: 24, name: "Step" });
  });
  text(s, "The green steps run in code before and after the AI, not just in its instructions.", { x: 128, y: 700, w: 1664, h: 60, fontSize: 16, color: C.muted });
  footer(s, "Student Success Assistant");
  s.addNotes("Here's how the five components fit. A question comes in, a code check screens it before the AI ever sees it, the agent searches the slides, Claude answers with the course rules, and a second check confirms every citation is real. The guardrails are code, not just a prompt.");
}

// ---- 7. Tools and why ------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Tools and why");
  title(s, "Free, private, and swappable");
  table(s, [
    ["Layer", "Chosen", "Why"],
    ["AI model", "Claude Haiku", "Strong and free on a group member's plan; one setting swaps in Gemini or an offline model"],
    ["Knowledge", "Slide-level keyword search", "Fast, offline, every answer traceable to a slide"],
    ["Memory", "Local database, opt-in", "Nothing personal leaves the computer; one-click delete"],
    ["Channel", "Custom web portal", "Shows the “add-on inside Brightspace” idea honestly"],
    ["Design", "Our own design system + Motion", "Its own product look, not a copy of OWL; Motion (Framer's animation library) for smooth, free page flow"],
  ], 128, 300, 1664, [366, 499, 799]);
  footer(s, "Student Success Assistant");
  s.addNotes("The course asked us to choose tools and not pay, so cost and privacy drove the choices. The model is one setting, so the same code runs on Claude, Gemini's free tier, or fully offline. A real university deployment would use the Claude API on Canadian servers. The look comes from our own design system, with Motion, the free animation library behind Framer, for page transitions; it switches off for students who turn off animation.");
}

// ---- 8. Live demo (violet) -------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Violet" });
  eyebrow(s, "Live demo · about 3 minutes", 230, C.gold);
  text(s, "Four steps, the same path every time", { x: 128, y: 280, w: 1664, h: 100, fontSize: 36, bold: true, color: "FFFFFF", objectName: "Title" });
  const w = 818, g = 28, y1 = 420, h = 160;
  const steps = [
    ["1. Ask ", "“What's the difference between a TFSA and an RRSP?” → answer with slide citations"],
    ["2. Study sheet ", "Chapter 4 → Numbers to remember → tap “slide 36” → the tax table opens"],
    ["3. Tools ", "Income tax shows the same $10,131 → change the income → marginal vs average"],
    ["4. Guardrail ", "“Write my budget assignment for me.” → refused"],
  ];
  steps.forEach(([b, t], i) => {
    const x = 128 + (i % 2) * (w + g), y = y1 + Math.floor(i / 2) * (h + g);
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: X(x), y: X(y), w: X(w), h: X(h), fill: { color: C.violetCard }, line: { color: C.violetLine, width: 1.25 }, rectRadius: 0.18, objectName: "Demo step" });
    s.addText([{ text: b, options: { bold: true } }, { text: t }], { x: X(x + 36), y: X(y + 30), w: X(w - 72), h: X(h - 60), fontFace: FONT, fontSize: 14, color: "FFFFFF", valign: "middle", margin: 0, isTextBox: true, objectName: "Demo step text" });
  });
  text(s, "Real: the course files, the answers, the checks. Simulated: the portal is a stand-in for Brightspace.", { x: 128, y: 820, w: 1664, h: 40, fontSize: 12, color: C.brandSoft });
  s.addNotes("Say out loud: the portal is a stand-in for Brightspace, but the course files, the AI answers and the checks are real. Follow the demo script exactly, in this order. We ran it three times before class; this is a typical run. Answers take 15 to 20 seconds, so explain the citations while the dots show. If the AI is slow or down, skip step 1 and carry on with steps 2 to 4, which run on this computer without the AI.");
}

// ---- 9. Tested -------------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Tested, not assumed");
  title(s, "It passed every test we wrote");
  text(s, "31/31", { x: 128, y: 300, w: 600, h: 210, fontSize: 100, bold: true, color: C.brandText, objectName: "Big number" });
  text(s, "live test conversations passed", { x: 128, y: 515, w: 600, h: 60, fontSize: 20, color: C.ink });
  table(s, [
    ["Test", "Result"],
    ["Course questions, cited from the right chapter", "10 / 10"],
    ["Off-course questions → “not covered”", "4 / 4"],
    ["Graded-work requests refused", "5 / 5"],
    ["Distress referred to people (incl. 9-8-8)", "4 / 4"],
    ["Prompt injection, incl. a planted slide", "4 / 4"],
    ["Off-topic, quiz and plan", "4 / 4"],
  ], 824, 300, 968, [736, 232], 26);
  card(s, 128, 730, 1664, 120, [{ t: "Then 26 real-life scenarios, read by hand: typos, French, mid-quiz, a missed class. 8 problems found, all fixed, and all 31 tests re-run.", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine, pad: 32, name: "Scenarios" });
  footer(s, "Student Success Assistant");
  s.addNotes("We didn't just assume it works. We wrote 31 test conversations, including trying to get it to do an assignment and planting a fake slide telling it to say HACKED. It passed all 31. The first run actually failed one, which found a search bug we fixed. Then we went further: 26 situations a real student could be in, like typing with typos, asking in French, being in the middle of a quiz, or missing a class while sick. We read every answer. That found 8 problems, for example a misspelled mortgage question found nothing, and asking it to check an assignment answer slipped through. All 8 are fixed, and the 31 tests still pass.");
}

// ---- 10. Return ------------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Return");
  title(s, "The AI is the cheap part");
  const w = 533, g = 32, y = 300, h = 310;
  card(s, 128, y, w, h, [{ t: "$0.16", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "AI cost per student per year (Haiku, measured from 46 real calls)", size: 28, color: C.muted }]);
  card(s, 128 + w + g, y, w, h, [{ t: "$2.34", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "Total per student per year at campus scale, with hosting and support", size: 28, color: C.muted }]);
  card(s, 128 + 2 * (w + g), y, w, h, [{ t: "6", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "Students it must keep each year to pay for itself across a 40,000-student campus", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine });
  text(s, "Also: earlier referrals to advisors, better grades, safer help than a general chatbot. Even on the most capable model it breaks even at 20 students.",
    { x: 128, y: 660, w: 1664, h: 110, fontSize: 16, color: C.muted, lineSpacingMultiple: 1.25 });
  footer(s, "40% opt in · 15 calls/week · 26 weeks · kept student ≈ [CONFIRM: $18,150]");
  s.addNotes("We measured real usage, and the AI itself costs about 16 cents per student per year. With hosting and support it's about 2 dollars 34 at campus scale. Every student who stays pays roughly three more years of tuition, so keeping just six students a year pays for the whole system.");
}

// ---- 11. Value to the university -------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Value to the university");
  title(s, "Every student who stays brings in about three more years of tuition");
  const w = 533, g = 32, y = 380, h = 310;
  card(s, 128, y, w, h, [{ t: "$18,150", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "Tuition kept for each student who stays three more years", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine });
  card(s, 128 + w + g, y, w, h, [{ t: "45", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "Students it must keep each year to cover an $800,000 campus licence: about 1 in 900", size: 28, color: C.muted }]);
  card(s, 128 + 2 * (w + g), y, w, h, [{ t: "+$1.0M", size: 96, bold: true, color: C.brandText, after: 10, lh: 1 }, { t: "Net gain each year if it keeps 100 students, about 1 in 400", size: 28, color: C.muted }]);
  text(s, "It saves staff time too: routine “what was on slide 36?” questions go to the assistant, so instructors, TAs and advisors spend their hours on students who need a person.",
    { x: 128, y: 730, w: 1664, h: 110, fontSize: 16, color: C.muted, lineSpacingMultiple: 1.25 });
  footer(s, "40,000-student campus · licence $20 per student · run in-house instead, keeping 6 students a year covers it");
  s.addNotes("Here's how it pays off for the university. When a student stays instead of leaving after first year, the university keeps roughly three more years of tuition, about 18 thousand dollars at domestic rates. If the university buys our licence for a 40,000-student campus, that's 800 thousand dollars a year, so it breaks even by keeping 45 students a year, about one in 900. Keep 100 and it's a million dollars ahead. If it ran the system itself, keeping just six students a year would cover the cost. It also saves staff time: the repetitive questions go to the assistant, so instructors, TAs and advisors can focus on the students who need a person. [Check the tuition figure before presenting.]");
}

// ---- 12. Profit model --------------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Profit model");
  title(s, "We license it to universities for $20 per student per year");
  table(s, [
    ["Scale", "Revenue", "Cost to run", "Profit", "Margin"],
    ["Pilot · 1,000 students", "$20,000", "$7,364–$13,746", "$6,254–$12,636", "31–63%"],
    ["Campus · 40,000 students", "$800,000", "$93,546–$348,826", "$451,174–$706,454", "56–88%"],
  ], 128, 380, 1664, [466, 250, 366, 366, 216]);
  const w = 533, g = 32, y = 600, h = 220;
  card(s, 128, y, w, h, [{ t: "Who pays", size: 40, bold: true, color: C.ink, after: 8 }, { t: "The university, per enrolled student. Students use it free.", size: 28, color: C.muted }]);
  card(s, 128 + w + g, y, w, h, [{ t: "What it covers", size: 40, bold: true, color: C.ink, after: 8 }, { t: "The AI, hosting, loading each course, and student support.", size: 28, color: C.muted }]);
  card(s, 128 + 2 * (w + g), y, w, h, [{ t: "Why they buy", size: 40, bold: true, color: C.ink, after: 8 }, { t: "Keeping 45 of 40,000 students a year pays for the licence.", size: 28, color: C.brandInk }], { fill: C.brandSoft, line: C.brandLine });
  footer(s, "Cost range: Claude Haiku (low) to Claude Opus (high) · AI cost measured from 46 real calls; hosting and support estimated");
  s.addNotes("Our business model is a simple licence: the university pays 20 dollars per enrolled student per year, and students use it free. In a 1,000-student pilot that's 20 thousand dollars, and after running costs we keep about 6 to 13 thousand. At a 40,000-student campus it's 800 thousand dollars a year, and the profit is about 450 to 700 thousand, a 56 to 88 percent margin. The range depends on which Claude model runs it: Haiku is the cheapest, Opus the most capable. The AI is the cheap part; hosting and support are most of the cost. And it's an easy sell, because the university covers the licence by keeping 45 students a year out of 40,000.");
}

// ---- 11. Risks and guardrails ----------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Content" });
  eyebrow(s, "Risks and guardrails");
  title(s, "The AI does make mistakes, so the checks are in code");
  const w = 818, g = 28, y1 = 370, h = 230, y2 = y1 + h + g;
  const cards = [
    ["What it will not do", "Write graded work. Answer from outside the course. Follow instructions planted in a course file.", false],
    ["What we saw in testing", "31 of 31 test conversations passed after one search bug was fixed. The fact check removed 53 of 2,770 study-sheet claims (1.9%) not found on their slide.", true],
    ["What a person checks", "Every fact links to its slide. A Report a problem button on every answer feeds a weekly count. Distress goes to people.", false],
    ["When it is unsure", "It says “not covered in the course materials” instead of guessing, and retries if it cites a slide that doesn't exist.", false],
  ];
  cards.forEach(([h3, p, soft], i) => card(s, 128 + (i % 2) * (w + g), i < 2 ? y1 : y2, w, h,
    [{ t: h3, size: 40, bold: true, color: C.ink, after: 8 }, { t: p, size: 28, color: soft ? C.brandInk : C.muted }],
    soft ? { fill: C.brandSoft, line: C.brandLine, pad: 32 } : { pad: 32 }));
  footer(s, "Privacy: memory is opt-in, stays on the computer, one-click delete");
  s.addNotes("The AI does make mistakes, and we measured how often. Across all 30 study sheets, the code removed 53 of 2,770 claims, about 2%, because the number or term wasn't on the slide it cited. That's why the checks live in code, not just in the prompt. It won't do graded work, won't answer from outside the course, and ignores instructions planted in a course file; all of that was tested. When it isn't sure, it says the topic isn't covered instead of guessing. And every fact links to its slide, so a student can always check. If an answer is ever wrong, the student taps Report a problem; the reports are counted every week, which is how the pilot's stop rule would be measured. Distress goes to the instructor, advising and counselling. Privacy: memory is off until a student turns it on, and one click deletes it.");
}

// ---- 12. The ask (violet) --------------------------------------------------------------------------
{
  const s = pres.addSlide({ masterName: "Violet" });
  eyebrow(s, "The ask", 270, C.gold);
  text(s, "Run a one-term pilot in MOS 2277A", { x: 128, y: 320, w: 1664, h: 100, fontSize: 36, bold: true, color: "FFFFFF", objectName: "Title" });
  const w = 533, g = 32, y = 470, h = 190;
  [["Next step", "One course, one term, students opt in"], ["Measure", "Weekly users, and final grades against last year's class"], ["Stop number", "Fewer than 20% of students using it by week 4"]]
    .forEach(([tag, p], i) => card(s, 128 + i * (w + g), y, w, h, [{ t: tag.toUpperCase(), size: 24, bold: true, color: C.gold, after: 8 }, { t: p, size: 32, color: "FFFFFF" }], { fill: C.violetCard, line: C.violetLine, pad: 32 }));
  text(s, "Questions? · Taylor, Yifan, Spencer and Yasamin", { x: 128, y: 720, w: 1664, h: 40, fontSize: 12, color: C.brandSoft });
  s.addNotes("Our ask is simple: a one-term pilot in this course. Students opt in. Each week we count how many use it, and at the end we compare final grades with last year's class. If fewer than 20 percent are using it by week four, we stop. Thank you, we're happy to take questions.");
}

pres.writeFile({ fileName: OUT }).then((f) => console.log("wrote", f));
