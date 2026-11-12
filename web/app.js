const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const log = $("#log");
const panel = $("#panel");
const state = { course: null, history: [], deadlines: [], materials: null };

// ---------- utilities ----------
const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const prettyCite = (c) => c.replace(/^\[MOS\d+_/, "[");
const q = (id) => `course_id=${encodeURIComponent(id)}`;
const fmtDate = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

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
const chips = (cites) => (cites && cites.length)
  ? `<div class="cites">${cites.map((c) => `<span class="cite">${esc(prettyCite(c))}</span>`).join("")}</div>` : "";

async function api(path, body) {
  const opts = body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {};
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Request failed (${r.status})`);
  return data;
}

// ---------- panel ----------
function openPanel(wide = false) {
  panel.hidden = false;
  panel.classList.toggle("wide", wide);
  $("#openPanel").setAttribute("aria-expanded", "true");
}
$("#openPanel").addEventListener("click", () => (panel.hidden ? openPanel() : closePanel()));
$("#closePanel").addEventListener("click", closePanel);
function closePanel() { panel.hidden = true; $("#openPanel").setAttribute("aria-expanded", "false"); }

function say(role, html, kind = "") {
  const div = document.createElement("div");
  div.className = `msg ${role} ${kind}`;
  div.innerHTML = html;
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}
const thinking = (label = "Thinking") => say("bot", `<span class="muted thinking">${esc(label)}</span>`);

async function run(label, fn) {
  const pending = thinking(label);
  const buttons = [...document.querySelectorAll("#send, .chip-btn, .action, [data-summarize]")];
  buttons.forEach((b) => (b.disabled = true));
  try { await fn(pending); }
  catch (e) { pending.className = "msg bot error"; pending.innerHTML = esc(e.message); }
  finally { buttons.forEach((b) => (b.disabled = false)); log.scrollTop = log.scrollHeight; }
}

function showReply(el, r) {
  el.className = `msg bot ${r.kind}`;
  el.innerHTML = render(r.text) + chips(r.citations);
}

async function ask(text) {
  openPanel();
  say("user", render(text));
  await run("Thinking", async (pending) => {
    const r = await api("/api/chat", { course_id: state.course, message: text, history: state.history });
    showReply(pending, r);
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
  say("user", "Build my study plan");
  await run("Building your plan", async (pending) => {
    const r = await api(`/api/plan?${q(state.course)}`);
    pending.className = "msg bot plan";
    pending.innerHTML = `<pre class="plan">${esc(r.text)}</pre>`;
  });
}

function quizPrompt(prefill = "") {
  openPanel();
  const el = say("bot", `<p>What topic should the practice quiz cover?</p>
    <form class="quiz-start"><input maxlength="100" placeholder="e.g. mortgages" value="${esc(prefill)}" required><button class="ssa-btn">Start</button></form>`);
  const form = $("form", el);
  $("input", form).focus();
  form.addEventListener("submit", (e) => { e.preventDefault(); const t = $("input", form).value.trim(); if (t) { form.remove(); quiz(t); } }, { once: true });
}

async function quiz(topic) {
  openPanel(true);
  say("user", render(`Practice quiz: ${topic}`));
  await run("Writing your practice quiz", async (pending) => {
    const r = await api("/api/quiz", { course_id: state.course, topic, n: 5 });
    if (!r.quiz || !r.quiz.length) { showReply(pending, r); panel.classList.remove("wide"); return; }
    pending.className = "msg bot quiz";
    pending.innerHTML = `<p><strong>${esc(r.text)}</strong></p><ol>${r.quiz.map((item, i) => `
      <li><div>${esc(item.question)}</div>${item.options.map((o, j) =>
        `<label><input type="radio" name="q${i}-${Date.now()}" data-q="${i}" value="${j}"> <span>${esc(o)}</span></label>`).join("")}
      <div class="fb" data-i="${i}"></div></li>`).join("")}</ol><button class="ssa-btn check">Check answers</button>`;
    $(".check", pending).addEventListener("click", async (ev) => {
      let correct = 0;
      r.quiz.forEach((item, i) => {
        const pick = pending.querySelector(`input[data-q="${i}"]:checked`);
        const ok = pick && Number(pick.value) === item.answer_index;
        if (ok) correct++;
        $(`.fb[data-i="${i}"]`, pending).innerHTML =
          (ok ? '<span class="right">Correct</span>' : `<span class="wrong">Answer: ${esc(item.options[item.answer_index])}</span>`) + chips([item.citation]);
      });
      ev.target.disabled = true;
      pending.querySelectorAll("input").forEach((x) => (x.disabled = true));
      panel.classList.remove("wide");
      say("bot", render(`You scored **${correct} / ${r.quiz.length}** on ${topic}. ${state.consent ? "Saved to your Grades tab." : "Turn on memory in the Grades tab to track scores."}`));
      await api("/api/quiz/result", { course_id: state.course, topic, correct, total: r.quiz.length }).catch(() => {});
      refreshIfVisible();
    });
  });
}

async function summarize(source, title) {
  openPanel();
  say("user", render(`Summarize: ${title}`));
  await run("Reading the deck", async (pending) => {
    showReply(pending, await api("/api/summarize", { course_id: state.course, source }));
  });
}

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-action]");
  if (!a) return;
  const act = a.dataset.action;
  if (act === "plan") studyPlan();
  else if (act === "quiz") quizPrompt(a.dataset.topic || "");
  else if (act === "ask") ask(a.dataset.text);
  else if (act === "summarize") summarize(a.dataset.source, a.dataset.title);
});

// ---------- views ----------
const views = { home: homeView, content: contentView, calendar: calendarView, grades: gradesView };

function currentTab() { return (location.hash.slice(1) in views) ? location.hash.slice(1) : "home"; }

async function route() {
  const tab = currentTab();
  document.querySelectorAll(".tabs a").forEach((a) => { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (!state.course) return;
  view.innerHTML = '<p class="muted">Loading…</p>';
  try { await views[tab](); } catch (e) { view.innerHTML = `<div class="card">${esc(e.message)}</div>`; }
}
window.addEventListener("hashchange", route);
function refreshIfVisible() { if (["home", "grades"].includes(currentTab())) route(); }

function deadlineItem(d) {
  const kind = d.kind !== "class" ? `<span class="tag ${esc(d.kind)}">${esc(d.kind)}</span>` : "";
  return `<li class="${d.past ? "past" : ""}"><span class="date">${esc(fmtDate(d.date))}</span>${esc(d.title)}${kind}${d.note ? `<span class="note">${esc(d.note)}</span>` : ""}</li>`;
}

async function homeView() {
  const [progress] = await Promise.all([api(`/api/progress?${q(state.course)}`)]);
  state.consent = progress.consent;
  const today = new Date(); const horizon = new Date(); horizon.setDate(today.getDate() + 21);
  const todayIso = today.toISOString().slice(0, 10);
  // Upcoming: next 3 weeks, plus any deadline still inside its no-penalty window.
  const upcoming = state.deadlines.filter((d) => !d.past && new Date(d.date) <= horizon);
  const grace = state.deadlines.filter((d) => d.past && d.note && /until|by (\w+ \d+)/i.test(d.note) && graceOpen(d.note, todayIso));
  const nextClass = state.deadlines.find((d) => !d.past && d.kind === "class");
  const progressHtml = !progress.consent
    ? `<p class="muted">Memory is off, so nothing is tracked yet.</p><a href="#grades">Turn on memory</a>`
    : `<p><b>${progress.topics.length}</b> topics studied · <b>${progress.quizzes.length}</b> practice quizzes</p>
       ${progress.weak_topics.length ? `<p>Review first: ${progress.weak_topics.map(esc).join(", ")}</p>` : '<p class="muted">No weak topics yet.</p>'}
       <a href="#grades">See practice scores</a>`;
  view.innerHTML = `<div class="grid">
    <section class="card"><h2>Upcoming (next 3 weeks)</h2>
      <ul class="list">${[...grace, ...upcoming].map(deadlineItem).join("") || '<li class="muted">Nothing in the next 3 weeks.</li>'}</ul>
      <p><a href="#calendar">Full calendar</a></p></section>
    <section class="card"><h2>Your progress</h2>${progressHtml}</section>
    <section class="card"><h2>Student Success Assistant</h2>
      <div class="actions">
        <button class="action" data-action="plan"><b>Build my study plan</b><br><span class="muted small">From the course schedule</span></button>
        <button class="action" data-action="quiz"><b>Practice quiz</b><br><span class="muted small">5 questions from the slides, not graded</span></button>
        ${nextClass ? `<button class="action" data-action="ask" data-text="${esc(`What are the key ideas I should know for this class: ${nextClass.title.replace(/^Class:\s*/, "")}?`)}"><b>Prepare for the next class</b><br><span class="muted small">${esc(fmtDate(nextClass.date))}: ${esc(nextClass.title.replace(/^Class:\s*/, ""))}</span></button>` : ""}
      </div></section></div>`;
}
function graceOpen(note, todayIso) {
  const m = note.match(/by (\w{3})\w* (\d{1,2})/i);
  if (!m) return false;
  const months = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const mon = months[m[1].toLowerCase()];
  if (mon === undefined) return false;
  const end = new Date(new Date(todayIso).getFullYear(), mon, Number(m[2]));
  return end >= new Date(todayIso);
}

async function contentView() {
  state.materials = state.materials || await api(`/api/materials?${q(state.course)}`);
  const lectures = state.materials.filter((m) => !/^Chapter \d+$/.test(m.title));
  const textbook = state.materials.filter((m) => /^Chapter \d+$/.test(m.title)).sort((a, b) => parseInt(a.title.slice(8)) - parseInt(b.title.slice(8)));
  const item = (m) => `<li class="deck"><span class="deck-name">${esc(m.title)} <span class="muted small">· ${m.slides} slides</span></span>
    <button class="btn" data-action="summarize" data-summarize data-source="${esc(m.source)}" data-title="${esc(m.title)}">Summarize</button></li>`;
  view.innerHTML = `<section class="card"><h2>Course content</h2>
    <input class="search" id="filter" placeholder="Filter materials…" aria-label="Filter materials">
    <h3 class="group">Lectures and handouts</h3><ul class="list" id="lectures">${lectures.map(item).join("")}</ul>
    <h3 class="group">Textbook slides (supplementary)</h3><ul class="list" id="textbook">${textbook.map(item).join("")}</ul></section>`;
  $("#filter").addEventListener("input", (e) => {
    const t = e.target.value.toLowerCase();
    view.querySelectorAll("li.deck").forEach((li) => (li.hidden = !li.textContent.toLowerCase().includes(t)));
  });
}

async function calendarView() {
  const all = await api(`/api/deadlines?${q(state.course)}&all=true`);
  const byMonth = {};
  all.forEach((d) => { const k = new Date(d.date + "T12:00:00").toLocaleDateString(undefined, { month: "long", year: "numeric" }); (byMonth[k] ||= []).push(d); });
  view.innerHTML = `<section class="card"><div class="row" style="justify-content:space-between"><h2>Course calendar</h2>
    <button class="btn" data-action="plan">Build my study plan</button></div>
    ${Object.entries(byMonth).map(([m, ds]) => `<h3 class="group">${esc(m)}</h3><ul class="list">${ds.map(deadlineItem).join("")}</ul>`).join("") || '<p class="muted">No dates in the course schedule.</p>'}
    <p class="muted small">From the course syllabus and weekly schedule. The final exam date is set by the Registrar and isn't listed yet.</p></section>`;
}

async function gradesView() {
  const p = await api(`/api/progress?${q(state.course)}`);
  state.consent = p.consent;
  const rows = [...p.quizzes].reverse().map((x) => {
    const pct = Math.round((100 * x.correct) / x.total);
    return `<tr><td>${esc(new Date(x.ts * 1000).toLocaleDateString())}</td><td>${esc(x.topic)}</td>
      <td class="num ${pct < 60 ? "score-low" : "score-ok"}">${x.correct} / ${x.total} (${pct}%)</td></tr>`;
  }).join("");
  view.innerHTML = `<div class="notice"><b>Practice only.</b> These are your practice-quiz scores from the Student Success Assistant, not your official grades.</div>
    <div class="grid">
      <section class="card"><h2>Memory</h2>
        <label class="toggle"><input type="checkbox" id="consent" ${p.consent ? "checked" : ""}> Remember my progress in this course</label>
        <p class="muted small">Stored only on this computer: topics studied and practice-quiz scores. Never sent to the AI model except a short list of topic names to tailor help.</p>
        <div class="row"><button class="btn" id="export">Export my data</button><button class="btn danger" id="forget">Forget me</button></div></section>
      <section class="card"><h2>Weak topics</h2>${p.weak_topics.length ? `<ul class="list">${p.weak_topics.map((t) => `<li class="row" style="justify-content:space-between">${esc(t)} <button class="btn" data-action="quiz" data-topic="${esc(t)}">Retry quiz</button></li>`).join("")}</ul>` : '<p class="muted">None yet. Weak = under 60% across your last 3 attempts.</p>'}</section>
      <section class="card"><h2>Topics studied</h2>${p.topics.length ? `<p>${p.topics.map(esc).join(", ")}</p>` : '<p class="muted">Nothing recorded yet.</p>'}</section>
    </div>
    <section class="card" style="margin-top:16px"><h2>Practice-quiz history</h2>
      ${rows ? `<table><thead><tr><th>Date</th><th>Topic</th><th>Score</th></tr></thead><tbody>${rows}</tbody></table>` : `<p class="muted">${p.consent ? "No practice quizzes yet." : "Turn on memory to keep a history."}</p>`}</section>`;
  $("#consent").addEventListener("change", async (e) => { await api("/api/memory/consent", { course_id: state.course, on: e.target.checked }); route(); });
  $("#export").addEventListener("click", async () => {
    const data = await api(`/api/memory/export?${q(state.course)}`);
    Object.assign(document.createElement("a"), {
      href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" })), download: `${state.course}-memory.json`,
    }).click();
  });
  $("#forget").addEventListener("click", async () => {
    if (!confirmForget()) return;
    await api("/api/memory/forget", { course_id: state.course });
    route();
  });
}
// Inline two-step confirm (avoids a blocking browser dialog).
function confirmForget() {
  const b = $("#forget");
  if (b.dataset.armed) return true;
  b.dataset.armed = "1"; b.textContent = "Click again to delete everything";
  setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = "Forget me"; } }, 4000);
  return false;
}

// ---------- course switching ----------
async function switchCourse(id) {
  state.course = id; state.history = []; state.materials = null; log.innerHTML = "";
  if (!id) return;
  const [info, dl] = await Promise.all([api(`/api/course?${q(id)}`), api(`/api/deadlines?${q(id)}&all=true`)]);
  state.deadlines = dl;
  $("#courseName").textContent = info.name;
  $("#instructor").textContent = info.instructor ? `Instructor: ${info.instructor}` : "";
  say("bot", render("Hi! I'm the Student Success Assistant for this course. Ask me anything about the course material and I'll answer from the slides, with citations. I can also build a study plan or a practice quiz. I never complete graded work."));
  route();
}

async function init() {
  const list = await api("/api/courses");
  $("#course").innerHTML = list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
  $("#course").addEventListener("change", (e) => switchCourse(e.target.value));
  if (window.matchMedia("(max-width: 900px)").matches) closePanel();
  await switchCourse(list[0]?.id);
}
init().catch((e) => { view.innerHTML = `<div class="card">${esc(e.message)}</div>`; });
