const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const log = $("#log");
const panel = $("#panel");
const state = { course: null, history: [], deadlines: [], materials: null, consent: false, uploaded: false };

// ---------- utilities ----------
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const prettyCite = (c) => c.replace(/^\[MOS\d+_/, "[").replace(/\.(pptx|pdf|docx|html?|txt|md)(?=,)/i, "").replace(/^\[|\]$/g, "");
const q = (id) => `course_id=${encodeURIComponent(id)}`;
const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
const KIND = { answer: "answer", referral: "referral", refused: "referral", not_covered: "not-covered", error: "error", plan: "answer", quiz: "answer" };

// Safe mini-markdown: escape first, then bold, bullets, paragraphs. Citation tags become chips instead.
function render(text) {
  const lines = esc(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").split("\n");
  let html = "", inList = false;
  for (const l of lines) {
    const m = l.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (m) { if (!inList) { html += "<ul>"; inList = true; } html += `<li>${m[1]}</li>`; continue; }
    if (inList) { html += "</ul>"; inList = false; }
    if (l.trim()) html += `<p>${l.replace(/^#+\s*/, "")}</p>`;
  }
  return (inList ? html + "</ul>" : html).replace(/\s*\[([^\[\]]+?, (?:slide|page) \d+)\]/g, "");
}
// One chip per deck: "Deck · slides 5, 9, 10, 18 +16 more" (full list on hover), so long summaries stay tidy.
const SHOW_SLIDES = 4;
function chips(cites) {
  if (!cites || !cites.length) return "";
  const decks = new Map();
  for (const c of cites) {
    const m = prettyCite(c).match(/^(.*), (slide|page) (\d+)$/);
    if (!m) { decks.set(c, { name: prettyCite(c), unit: "", nums: [] }); continue; }
    const d = decks.get(m[1]) || { name: m[1], unit: m[2], nums: [] };
    if (!d.nums.includes(Number(m[3]))) d.nums.push(Number(m[3]));
    decks.set(m[1], d);
  }
  const html = [...decks.values()].map((d) => {
    d.nums.sort((a, b) => a - b);
    if (!d.nums.length) return `<span class="ssa-cite">${esc(d.name)}</span>`;
    const shown = d.nums.slice(0, SHOW_SLIDES).join(", ");
    const more = d.nums.length > SHOW_SLIDES ? ` +${d.nums.length - SHOW_SLIDES} more` : "";
    const label = `${d.name} · ${d.unit}${d.nums.length > 1 ? "s" : ""} ${shown}${more}`;
    return `<span class="ssa-cite" title="${esc(`${d.name}, ${d.unit}s ${d.nums.join(", ")}`)}">${esc(label)}</span>`;
  }).join("");
  return `<div class="ssa-cites">${html}</div>`;
}

async function api(path, body) {
  const opts = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Something went wrong (${r.status}). Try again.`);
  return data;
}

// ---------- panel ----------
function openPanel(wide = false) {
  panel.hidden = false;
  panel.classList.toggle("wide", wide);
  $("#openPanel").setAttribute("aria-expanded", "true");
}
function closePanel() { panel.hidden = true; $("#openPanel").setAttribute("aria-expanded", "false"); }
$("#openPanel").addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
$("#closePanel").addEventListener("click", closePanel);

function say(who, html, kind = "answer") {
  const div = document.createElement("div");
  div.className = `ssa-msg ssa-msg--${who === "student" ? "student" : (KIND[kind] || "answer")}`;
  div.innerHTML = html;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}
function thinking(label) {
  const el = document.createElement("span");
  el.className = "ssa-thinking";
  el.innerHTML = `${esc(label)} <i></i><i></i><i></i>`;
  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
  return el;
}

async function run(label, fn) {
  const pending = thinking(label);
  const buttons = [...document.querySelectorAll("#send, .ssa-quick button, .tile, [data-action='summarize']")];
  buttons.forEach((b) => (b.disabled = true));
  try { await fn(pending); }
  catch (e) { pending.replaceWith(say("bot", esc(e.message), "error")); }
  finally { buttons.forEach((b) => (b.disabled = false)); log.scrollTop = log.scrollHeight; }
}
function reply(pending, r) {
  const el = say("bot", render(r.text) + chips(r.citations), r.kind);
  pending.replaceWith(el);
  return el;
}

async function ask(text) {
  openPanel();
  say("student", render(text));
  await run("Thinking", async (pending) => {
    const r = await api("/api/chat", { course_id: state.course, message: text, history: state.history });
    reply(pending, r);
    state.history.push({ role: "user", content: text }, { role: "assistant", content: r.text });
    state.history = state.history.slice(-6);
    refreshIfVisible();
  });
}

$("#ask").addEventListener("submit", (e) => {
  e.preventDefault();
  const text = $("#msg").value.trim();
  if (!text) return;
  $("#msg").value = "";
  ask(text);
});
$("#msg").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); $("#ask").requestSubmit(); }
});

async function studyPlan() {
  openPanel();
  say("student", "Build my study plan");
  await run("Building your plan", async (pending) => {
    const r = await api(`/api/plan?${q(state.course)}`);
    pending.replaceWith(say("bot", `<pre class="plan">${esc(r.text)}</pre>`, "plan"));
  });
}

function quizPrompt(prefill = "") {
  openPanel();
  const el = say("bot", `<p>What should the practice quiz cover?</p>
    <form class="quiz-start"><input class="ssa-input" maxlength="100" placeholder="mortgages" aria-label="Quiz topic" value="${esc(prefill)}" required><button class="ssa-btn ssa-btn--primary ssa-btn--sm">Start</button></form>`);
  const form = $("form", el);
  $("input", form).focus();
  form.addEventListener("submit", (e) => { e.preventDefault(); const t = $("input", form).value.trim(); if (t) { form.remove(); quiz(t); } }, { once: true });
}

async function quiz(topic) {
  openPanel(true);
  say("student", render(`Practice quiz: ${topic}`));
  await run("Writing your practice quiz", async (pending) => {
    const r = await api("/api/quiz", { course_id: state.course, topic, n: 5 });
    if (!r.quiz || !r.quiz.length) { reply(pending, r); panel.classList.remove("wide"); return; }
    const stamp = Date.now();
    const card = document.createElement("div");
    card.className = "ssa-card ssa-quiz";
    card.innerHTML = `<span class="ssa-quiz__meta">Practice quiz · ${esc(topic)} · not graded</span><ol>${r.quiz.map((item, i) => `
      <li><p class="ssa-quiz__q">${i + 1}. ${esc(item.question)}</p><div class="opts">${item.options.map((o, j) =>
        `<label class="ssa-quiz__opt" data-q="${i}" data-o="${j}"><input type="radio" name="q${i}-${stamp}" value="${j}"> <span>${esc(o)}</span></label>`).join("")}</div>
      <div class="fb" data-i="${i}"></div></li>`).join("")}</ol><button class="ssa-btn ssa-btn--primary check">Check answers</button>`;
    pending.replaceWith(card);
    $(".check", card).addEventListener("click", async (ev) => {
      let correct = 0;
      r.quiz.forEach((item, i) => {
        const pick = card.querySelector(`input[name="q${i}-${stamp}"]:checked`);
        const ok = pick && Number(pick.value) === item.answer_index;
        if (ok) correct++;
        card.querySelectorAll(`.ssa-quiz__opt[data-q="${i}"]`).forEach((lab) => {
          const j = Number(lab.dataset.o);
          if (j === item.answer_index) { lab.classList.add("ssa-quiz__opt--right"); lab.querySelector("span").insertAdjacentText("afterbegin", "✓ "); }
          else if (pick && j === Number(pick.value)) { lab.classList.add("ssa-quiz__opt--wrong"); lab.querySelector("span").insertAdjacentText("afterbegin", "✗ "); }
        });
        $(`.fb[data-i="${i}"]`, card).innerHTML = chips([item.citation]);
      });
      ev.target.remove();
      card.querySelectorAll("input").forEach((x) => (x.disabled = true));
      panel.classList.remove("wide");
      const n = r.quiz.length;
      const good = correct / n >= 0.6;
      const scoreHtml = `<div class="ssa-quiz__score">${correct}/${n}${good && correct === n ? ' <span class="ssa-badge ssa-badge--streak">Perfect score</span>' : ""}</div>`;
      card.insertAdjacentHTML("beforeend", scoreHtml);
      const note = good
        ? `Nice, ${correct} out of ${n} on ${topic}.`
        : `${correct} out of ${n} on ${topic}. Review first: the slides cited above, then try again.`;
      say("bot", render(`${note} ${state.consent ? "Saved to your Grades tab." : "Turn on memory in Grades to track your scores."}`));
      await api("/api/quiz/result", { course_id: state.course, topic, correct, total: n }).catch(() => {});
      refreshIfVisible();
    });
  });
}

// ---------- study sheet (a page in the main area, not a chat bubble) ----------
const slideNo = (cite) => (String(cite).match(/(?:slide|page) (\d+)\]?$/) || [])[1] || "";
const citeChip = (cite) => cite ? `<span class="sheet-cite" title="${esc(prettyCite(cite))}">${/page/.test(cite) ? "p." : "slide"} ${esc(slideNo(cite))}</span>` : "";

async function sheetView(source, refresh = false) {
  state.materials = state.materials || await api(`/api/materials?${q(state.course)}`);
  const m = state.materials.find((x) => x.source === source);
  const title = m ? m.title : source;
  const back = '<p class="small"><a href="#content">← Back to course content</a></p>';
  view.innerHTML = `${back}<section class="ssa-card sheet-loading"><h2 class="ssa-card__title">${esc(title)}</h2>
    <span class="ssa-thinking">Reading all ${m ? m.slides : ""} slides and fact-checking your study sheet <i></i><i></i><i></i></span>
    <p class="muted small">The first time takes about a minute; after that it opens instantly.</p></section>`;
  let s;
  try {
    s = await api(`/api/studysheet?${q(state.course)}&source=${encodeURIComponent(source)}${refresh ? "&refresh=true" : ""}`);
  } catch (e) {
    view.innerHTML = `${back}<section class="ssa-card"><h2 class="ssa-card__title">${esc(title)}</h2><p class="status-err">${esc(e.message)}</p>
      <button class="ssa-btn ssa-btn--primary ssa-btn--sm" id="sheetRetry">Try again</button></section>`;
    $("#sheetRetry").addEventListener("click", () => sheetView(source, true));
    return;
  }
  if (sheetSource() !== source) return;  // the student navigated away while it was building
  const qy = s.quality || {};
  const gaps = (qy.gaps || []).map(([a, b]) => (a === b ? `slide ${a}` : `slides ${a}–${b}`)).join(", ");
  const sections = s.sections.map((sec, i) => `<section class="ssa-card sheet-section">
      <div class="sheet-section__head"><span class="sheet-num">${i + 1}</span><h3>${esc(sec.title)}</h3>${sec.slides ? `<span class="ssa-badge ssa-badge--neutral">slides ${esc(sec.slides)}</span>` : ""}</div>
      <ul class="sheet-points">${sec.points.map((p) => `<li>${esc(p.text)} ${citeChip(p.cite)}</li>`).join("")}</ul></section>`).join("");
  const terms = s.terms.length ? `<section class="ssa-card"><h3 class="ssa-card__title">Key terms</h3><dl class="sheet-terms">${s.terms.map((t) =>
      `<div><dt>${esc(t.term)} ${citeChip(t.cite)}</dt><dd>${esc(t.definition)}</dd></div>`).join("")}</dl></section>` : "";
  const numbers = s.numbers.length ? `<section class="ssa-card"><h3 class="ssa-card__title">Numbers to remember</h3><ul class="sheet-numbers">${s.numbers.map((n) =>
      `<li><span class="sheet-value${String(n.value).length > 22 ? " sheet-value--long" : ""}">${esc(n.value)}</span><span>${esc(n.meaning)} ${citeChip(n.cite)}</span></li>`).join("")}</ul></section>` : "";
  const questions = s.questions.length ? `<section class="ssa-card"><h3 class="ssa-card__title">Check yourself</h3>${s.questions.map((x, i) =>
      `<details class="sheet-q"><summary><b>${i + 1}.</b> ${esc(x.q)} <span class="sheet-show">Show answer</span></summary><p>${esc(x.a)} ${citeChip(x.cite)}</p></details>`).join("")}</section>` : "";
  view.innerHTML = `${back}<section class="sheet-head">
      <p class="eyebrow-sm">Study sheet</p><h2>${esc(title)}</h2>
      <p class="muted small">Fact-checked against the slides · covers ${qy.covered_pct ?? "?"}% of ${qy.content_slides ?? "?"} content slides · made ${esc(s.generated_at || "")}</p>
      <div class="row-between" style="justify-content:flex-start">
        <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-action="quiz" data-topic="${esc(title)}">Quiz me on this deck</button>
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="sheetRegen">Regenerate</button>
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="sheetPrint">Print</button>
      </div>
      ${gaps ? `<div class="notice small">Not in this sheet: ${esc(gaps)}. These are often title, discussion or activity slides; glance at them to be sure nothing is missing.</div>` : ""}
    </section>
    <div class="sheet-layout"><div class="sheet-main">${sections}</div><div class="sheet-side">${numbers}${terms}</div></div>
    ${questions}`;
  $("#sheetRegen").addEventListener("click", () => sheetView(source, true));
  $("#sheetPrint").addEventListener("click", () => window.print());
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-action]");
  if (!a || a.disabled) return;
  const act = a.dataset.action;
  if (act === "plan") studyPlan();
  else if (act === "quiz") quizPrompt(a.dataset.topic || "");
  else if (act === "ask") ask(a.dataset.text);
  else if (act === "summarize") location.hash = "sheet/" + encodeURIComponent(a.dataset.source);
});

// ---------- views ----------
const views = { home: homeView, content: contentView, calendar: calendarView, grades: gradesView };
const sheetSource = () => (location.hash.startsWith("#sheet/") ? decodeURIComponent(location.hash.slice(7)) : null);
function currentTab() { return sheetSource() ? "content" : (location.hash.slice(1) in views) ? location.hash.slice(1) : "home"; }

async function route() {
  const tab = currentTab();
  document.querySelectorAll(".ssa-tabs a").forEach((a) => { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (!state.course) return;
  try { await (sheetSource() ? sheetView(sheetSource()) : views[tab]()); } catch (e) { view.innerHTML = `<div class="ssa-card">${esc(e.message)}</div>`; }
}
window.addEventListener("hashchange", route);
function refreshIfVisible() { if (["home", "grades"].includes(currentTab())) route(); }

function deadlineRow(d) {
  const badge = d.kind === "assignment" ? '<span class="ssa-badge ssa-badge--assignment">Assignment</span>'
    : d.kind === "exam" ? '<span class="ssa-badge ssa-badge--exam">Exam</span>' : "";
  return `<li class="ssa-row${d.past ? " ssa-row--past" : ""}"><span class="ssa-row__main"><span class="ssa-row__date">${esc(fmtDate(d.date))}</span>${esc(d.title.replace(/^Class:\s*/, ""))}${d.note ? `<span class="ssa-row__note">${esc(d.note)}</span>` : ""}</span>${badge}</li>`;
}
function graceOpen(note, todayIso) {
  const m = note.match(/by (\w{3})\w* (\d{1,2})/i);
  if (!m) return false;
  const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const mon = months[m[1].toLowerCase()];
  if (mon === undefined) return false;
  return new Date(new Date(todayIso).getFullYear(), mon, Number(m[2])) >= new Date(todayIso);
}

async function homeView() {
  const progress = await api(`/api/progress?${q(state.course)}`);
  state.consent = progress.consent;
  const today = new Date(); const horizon = new Date(); horizon.setDate(today.getDate() + 21);
  const todayIso = today.toISOString().slice(0, 10);
  const upcoming = state.deadlines.filter((d) => !d.past && new Date(d.date) <= horizon);
  const grace = state.deadlines.filter((d) => d.past && d.note && graceOpen(d.note, todayIso));
  const classes = state.deadlines.filter((d) => d.kind === "class");
  const done = classes.filter((d) => d.past).length;
  const pct = classes.length ? Math.round((100 * done) / classes.length) : 0;
  const nextClass = state.deadlines.find((d) => !d.past && d.kind === "class");
  const studied = !progress.consent
    ? `<p class="muted small">Memory is off, so practice isn't tracked yet. <a href="#grades">Turn on memory</a></p>`
    : `<div class="stat-row"><div><span class="stat">${progress.topics.length}</span><span class="stat-label">topics studied</span></div><div><span class="stat">${progress.quizzes.length}</span><span class="stat-label">practice quizzes</span></div></div>
       ${progress.weak_topics.length ? `<p class="small">Review first: ${progress.weak_topics.map((t) => `<span class="ssa-badge ssa-badge--neutral">${esc(t)}</span>`).join(" ")}</p>` : '<p class="muted small">No weak topics. Keep it up.</p>'}`;
  view.innerHTML = `<div class="grid">
    <section class="ssa-card"><h2 class="ssa-card__title">Coming up</h2>
      <ul class="ssa-list">${[...grace, ...upcoming].map(deadlineRow).join("") || '<li class="ssa-row muted">Nothing in the next 3 weeks.</li>'}</ul>
      <p class="small"><a href="#calendar">Full calendar</a></p></section>
    <section class="ssa-card"><h2 class="ssa-card__title">Your progress</h2>
      <p class="small muted" style="margin:0 0 6px">Term: ${done} of ${classes.length} classes done</p>
      <div class="ssa-progress" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Term progress"><span style="width:${pct}%"></span></div>
      <div style="margin-top:16px">${studied}</div></section>
    <section class="ssa-card"><h2 class="ssa-card__title">Study with your assistant</h2>
      <div class="tiles">
        <button class="tile" data-action="plan"><span class="tile__icon" aria-hidden="true">1</span><span><b>Build my study plan</b><span>From the course schedule</span></span></button>
        <button class="tile" data-action="quiz"><span class="tile__icon" aria-hidden="true">2</span><span><b>Practice quiz</b><span>5 questions from the slides, not graded</span></span></button>
        ${nextClass ? `<button class="tile" data-action="ask" data-text="${esc(`What are the key ideas I should know for this class: ${nextClass.title.replace(/^Class:\s*/, "")}?`)}"><span class="tile__icon" aria-hidden="true">3</span><span><b>Prepare for the next class</b><span>${esc(fmtDate(nextClass.date))}: ${esc(nextClass.title.replace(/^Class:\s*/, ""))}</span></span></button>` : ""}
      </div></section></div>`;
}

async function contentView() {
  state.materials = state.materials || await api(`/api/materials?${q(state.course)}`);
  const isText = (m) => /^Chapter \d+$/.test(m.title);
  const byNum = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true });
  const lectures = state.materials.filter((m) => !isText(m)).sort(byNum);
  const textbook = state.materials.filter(isText).sort(byNum);
  const unit = (m) => (/\.pptx$/i.test(m.source) ? "slide" : "section") + (m.slides === 1 ? "" : "s");
  const row = (m) => `<li class="ssa-row"><span class="ssa-row__main">${esc(m.title)} <span class="muted small">· ${m.slides} ${unit(m)}</span></span>
    <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="summarize" data-source="${esc(m.source)}" data-title="${esc(m.title)}">Study sheet</button></li>`;
  const mine = state.uploaded ? `<div class="notice"><b>You added this course.</b> Its files stay on this computer.
      <div class="row-between" style="justify-content:flex-start;margin-top:8px">
        <label class="ssa-btn ssa-btn--primary ssa-btn--sm">Add files<input id="moreFiles" type="file" multiple hidden accept=".pptx,.pdf,.docx,.html,.htm,.txt,.md"></label>
        <button class="ssa-btn ssa-btn--danger ssa-btn--sm" id="removeCourse">Remove this course</button>
      </div><div id="uploadStatus" class="small" role="status"></div></div>` : "";
  view.innerHTML = `${mine}<section class="ssa-card"><h2 class="ssa-card__title">Course content</h2>
    ${state.materials.length ? `<input class="ssa-input deck-filter" id="filter" placeholder="${state.uploaded ? "search your files" : "mortgage"}" aria-label="Filter materials">` : ""}
    ${lectures.length ? `<h3 class="group-title">${state.uploaded ? "Your files" : "Lectures and handouts"}</h3><ul class="ssa-list">${lectures.map(row).join("")}</ul>` : ""}
    ${textbook.length ? `<h3 class="group-title">Textbook slides (supplementary)</h3><ul class="ssa-list">${textbook.map(row).join("")}</ul>` : ""}
    ${state.materials.length ? "" : '<p class="muted">No files yet. Use <b>Add files</b> above to upload your slides, notes or course outline.</p>'}</section>`;
  $("#filter")?.addEventListener("input", (e) => {
    const t = e.target.value.toLowerCase();
    view.querySelectorAll("li.ssa-row").forEach((li) => (li.hidden = !li.textContent.toLowerCase().includes(t)));
  });
  if (!state.uploaded) return;
  $("#moreFiles").addEventListener("change", async (e) => {
    const out = $("#uploadStatus");
    out.className = "small"; out.textContent = "Uploading and reading your files…";
    try {
      const r = await uploadFiles(state.course, e.target.files);
      out.innerHTML = uploadSummary(r);
      state.materials = null;
      setTimeout(route, 2500);
    } catch (err) { out.className = "small status-err"; out.textContent = err.message; }
  });
  $("#removeCourse").addEventListener("click", async () => {
    const b = $("#removeCourse");
    if (!b.dataset.armed) {
      b.dataset.armed = "1"; b.textContent = "Click again to delete this course and its files";
      setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Remove this course"; } }, 4000);
      return;
    }
    const r = await fetch(`/api/courses/${encodeURIComponent(state.course)}`, { method: "DELETE" });
    if (!r.ok) { $("#uploadStatus").textContent = (await r.json().catch(() => ({}))).detail || "Couldn't remove the course."; return; }
    history.replaceState(null, "", "#home");
    await loadCourses();
  });
}

// ---------- student-added courses ----------
async function uploadFiles(courseId, fileList) {
  const form = new FormData();
  [...fileList].forEach((f) => form.append("files", f));
  const r = await fetch(`/api/courses/${encodeURIComponent(courseId)}/materials`, { method: "POST", body: form });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Upload failed (${r.status}). Try again.`);
  return data;
}
function uploadSummary(r) {
  const items = [];
  if (r.saved.length) items.push(`<li class="status-ok">Added ${r.saved.length} file${r.saved.length > 1 ? "s" : ""}: ${r.saved.map(esc).join(", ")}</li>`);
  r.rejected.forEach((x) => items.push(`<li class="status-err">${esc(x.file)}: ${esc(x.reason)}</li>`));
  r.unreadable.forEach((f) => items.push(`<li class="status-err">${esc(f)}: no readable text (a scanned PDF or image), so the assistant can't use it.</li>`));
  items.push(`<li>The assistant can now search ${r.chunks} passage${r.chunks === 1 ? "" : "s"} from ${r.files} file${r.files === 1 ? "" : "s"}.</li>`);
  return `<ul class="upload-result">${items.join("")}</ul>`;
}

const dlg = $("#addCourse");
function showFiles(files) {
  $("#fileList").textContent = files.length ? [...files].map((f) => f.name).join(", ") : "";
}
$("#addCourseBtn").addEventListener("click", () => {
  $("#addForm").reset(); showFiles([]); $("#addStatus").textContent = ""; $("#addSubmit").disabled = false;
  dlg.showModal(); $("#newCode").focus();
});
$("#addCancel").addEventListener("click", () => dlg.close());
$("#newFiles").addEventListener("change", (e) => showFiles(e.target.files));
const drop = $("#drop");
["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("over"); }));
["dragleave", "drop"].forEach((t) => drop.addEventListener(t, () => drop.classList.remove("over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); $("#newFiles").files = e.dataTransfer.files; showFiles(e.dataTransfer.files); });

$("#addForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const status = $("#addStatus"), submit = $("#addSubmit"), files = $("#newFiles").files;
  if (!files.length) { status.className = "small status-err"; status.textContent = "Choose at least one file to upload."; return; }
  submit.disabled = true; status.className = "small"; status.textContent = "Creating the course and reading your files…";
  let created = null;
  try {
    created = await api("/api/courses", { code: $("#newCode").value, name: $("#newName").value, instructor: $("#newInstructor").value });
    const r = await uploadFiles(created.id, files);
    status.innerHTML = uploadSummary(r);
    history.replaceState(null, "", "#content");  // pick the tab first so only one view renders
    await loadCourses(created.id);
    setTimeout(() => dlg.close(), r.rejected.length || r.unreadable.length ? 4000 : 1200);
  } catch (err) {
    status.className = "small status-err"; status.textContent = err.message;
    if (created) await loadCourses(created.id);  // the course exists even if some files failed
    submit.disabled = false;
  }
});

async function calendarView() {
  const all = await api(`/api/deadlines?${q(state.course)}&all=true`);
  const byMonth = {};
  all.forEach((d) => { const k = new Date(d.date + "T12:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }); (byMonth[k] ||= []).push(d); });
  view.innerHTML = `<section class="ssa-card"><div class="row-between"><h2 class="ssa-card__title" style="margin:0">Course calendar</h2>
    <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-action="plan">Build my study plan</button></div>
    ${Object.entries(byMonth).map(([m, ds]) => `<h3 class="group-title">${esc(m)}</h3><ul class="ssa-list">${ds.map(deadlineRow).join("")}</ul>`).join("") || '<p class="muted">No dates in the course schedule.</p>'}
    <p class="muted small">${state.uploaded
      ? "You added this course yourself, so it has no checked schedule. Ask the assistant about dates in your course outline, and confirm them on OWL."
      : "From the course syllabus and weekly schedule. The final exam date is set by the Registrar and isn't listed yet."}</p></section>`;
}

async function gradesView() {
  const p = await api(`/api/progress?${q(state.course)}`);
  state.consent = p.consent;
  const rows = [...p.quizzes].reverse().map((x) => {
    const pct = Math.round((100 * x.correct) / x.total);
    return `<tr><td>${esc(new Date(x.ts * 1000).toLocaleDateString(undefined, { month: "short", day: "numeric" }))}</td><td>${esc(x.topic)}</td>
      <td class="${pct < 60 ? "ssa-score--low" : "ssa-score--ok"}">${x.correct} / ${x.total} (${pct}%)</td></tr>`;
  }).join("");
  view.innerHTML = `<div class="notice"><b>Practice only.</b> These are your practice-quiz scores from the Student Success Assistant, not your official grades.</div>
    <div class="grid">
      <section class="ssa-card"><h2 class="ssa-card__title">Memory</h2>
        <label class="ssa-toggle"><input type="checkbox" id="consent" ${p.consent ? "checked" : ""}> Remember my progress in this course</label>
        <p class="muted small">Stored only on this computer: topics studied and practice-quiz scores. Only a short list of topic names is ever sent to the AI model, to tailor help.</p>
        <div class="row-between" style="justify-content:flex-start"><button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="export">Export my data</button><button class="ssa-btn ssa-btn--danger ssa-btn--sm" id="forget">Forget me</button></div></section>
      <section class="ssa-card"><h2 class="ssa-card__title">Review first</h2>${p.weak_topics.length ? `<ul class="ssa-list">${p.weak_topics.map((t) => `<li class="ssa-row"><span class="ssa-row__main">${esc(t)}</span><button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="quiz" data-topic="${esc(t)}">Retry quiz</button></li>`).join("")}</ul>` : '<p class="muted small">Nothing yet. A topic lands here when you score under 60% across your last 3 tries.</p>'}</section>
      <section class="ssa-card"><h2 class="ssa-card__title">Topics studied</h2>${p.topics.length ? `<p>${p.topics.map((t) => `<span class="ssa-badge ssa-badge--brand">${esc(t)}</span>`).join(" ")}</p>` : '<p class="muted small">Nothing recorded yet.</p>'}</section>
    </div>
    <section class="ssa-card" style="margin-top:24px"><h2 class="ssa-card__title">Practice-quiz history</h2>
      ${rows ? `<table class="ssa-table"><thead><tr><th>Date</th><th>Topic</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted small">${p.consent ? "No practice quizzes yet. Start one from the assistant." : "Turn on memory to keep a history."}</p>`}</section>`;
  $("#consent").addEventListener("change", async (e) => { await api("/api/memory/consent", { course_id: state.course, on: e.target.checked }); route(); });
  $("#export").addEventListener("click", async () => {
    const data = await api(`/api/memory/export?${q(state.course)}`);
    Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })), download: `${state.course}-memory.json`,
    }).click();
  });
  $("#forget").addEventListener("click", async () => {
    const b = $("#forget");
    if (!b.dataset.armed) {
      b.dataset.armed = "1"; b.textContent = "Click again to delete everything";
      setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Forget me"; } }, 4000);
      return;
    }
    await api("/api/memory/forget", { course_id: state.course });
    route();
  });
}

// ---------- course switching ----------
async function switchCourse(id) {
  state.course = id; state.history = []; state.materials = null; log.innerHTML = "";
  if (!id) return;
  const [info, dl] = await Promise.all([api(`/api/course?${q(id)}`), api(`/api/deadlines?${q(id)}&all=true`)]);
  state.deadlines = dl;
  state.uploaded = !!info.uploaded;
  $("#courseName").textContent = info.name;
  $("#instructor").textContent = info.instructor ? `Instructor: ${info.instructor}` : "";
  say("bot", render("Hi! Ask me anything about this course and I'll answer from the slides, with sources. I can also build your study plan or a quick practice quiz. I never complete graded work."));
  route();
}

async function loadCourses(selectId) {
  const list = await api("/api/courses");
  $("#course").innerHTML = list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  const id = list.some((c) => c.id === selectId) ? selectId : list[0]?.id;
  if (id) $("#course").value = id;
  await switchCourse(id);
}

async function init() {
  $("#course").addEventListener("change", (e) => switchCourse(e.target.value));
  if (window.matchMedia("(max-width: 900px)").matches) closePanel();
  await loadCourses();
}
init().catch((e) => { view.innerHTML = `<div class="ssa-card">${esc(e.message)}</div>`; });
