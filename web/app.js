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
// One chip per deck: "Deck · slides 5, 9, 10, 18 +16 more", so long summaries stay tidy.
// Each number opens that slide in the slide viewer; "+16 more" shows the rest.
const SHOW_SLIDES = 4;
function chips(cites) {
  if (!cites || !cites.length) return "";
  const decks = new Map();
  for (const c of cites) {
    const raw = String(c).match(/^\[(.+), (slide|page) (\d+)\]$/);
    const m = prettyCite(c).match(/^(.*), (slide|page) (\d+)$/);
    if (!m || !raw) { decks.set(c, { name: prettyCite(c), unit: "", nums: [] }); continue; }
    const d = decks.get(m[1]) || { name: m[1], src: raw[1], unit: m[2], nums: [] };
    if (!d.nums.includes(Number(m[3]))) d.nums.push(Number(m[3]));
    decks.set(m[1], d);
  }
  const html = [...decks.values()].map((d) => {
    d.nums.sort((a, b) => a - b);
    if (!d.nums.length) return `<span class="ssa-cite">${esc(d.name)}</span>`;
    const btn = (n) => `<button type="button" class="cite-n" data-slide-src="${esc(d.src)}" data-slide-n="${n}" aria-label="Open ${esc(d.name)}, ${d.unit} ${n}">${n}</button>`;
    const shown = d.nums.slice(0, SHOW_SLIDES).map(btn).join(", ");
    const rest = d.nums.slice(SHOW_SLIDES);
    const more = rest.length ? `<span class="cite-rest" hidden>, ${rest.map(btn).join(", ")}</span> <button type="button" class="cite-more" aria-label="Show ${rest.length} more ${d.unit}s">+${rest.length} more</button>` : "";
    return `<span class="ssa-cite" title="Tap a number to open that ${d.unit}"><span>${esc(d.name)} · ${d.unit}${d.nums.length > 1 ? "s" : ""}</span> ${shown}${more}</span>`;
  }).join("");
  return `<div class="ssa-cites">${html}</div>`;
}
document.addEventListener("click", (e) => {
  const more = e.target.closest(".cite-more");
  if (!more) return;
  const rest = more.previousElementSibling;
  if (rest) rest.hidden = false;
  more.remove();
});

async function api(path, body) {
  let opts = {};
  if (body) {
    const { _method, ...rest } = body;
    opts = { method: _method || "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(rest) };
  }
  const r = await fetch(path, opts);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Something went wrong (${r.status}). Try again.`);
  return data;
}
async function apiDelete(path) {
  const r = await fetch(path, { method: "DELETE" });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.detail || `Something went wrong (${r.status}). Try again.`);
  return data;
}

// ---------- panel ----------
function openPanel(wide = false) {
  if (panel.hidden) { panel.hidden = false; fx.panel(panel); }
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
  fx.msg(div);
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
  const buttons = [...document.querySelectorAll("#send, .ssa-quick button, .tile, [data-action='summarize']")];  // includes follow-ups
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

// Under each answer: follow-ups (only on the latest answer, since they build on it) and a helpful / report row.
const FOLLOW_UPS = [["Explain it more simply", "Explain that more simply."], ["Give me an example", "Give me an example from the slides."]];
function answerExtras(el, question, r) {
  el._fb = { question, answer: r.text, citations: r.citations || [] };
  const follow = r.kind === "answer" ? `<div class="ssa-quick ssa-follow">${FOLLOW_UPS.map(([label, msg]) =>
    `<button type="button" data-follow="${esc(msg)}">${label}</button>`).join("")}<button type="button" data-action="quiz" data-topic="${esc(question.slice(0, 100))}">Quiz me on this</button></div>` : "";
  el.insertAdjacentHTML("afterend", `<div class="ssa-after">${follow}${fbButtons()}</div>`);
  el.nextElementSibling._fb = el._fb;
}
const fbButtons = () => `<div class="fb-row"><span class="small muted">Was this useful?</span><button type="button" data-fb="helpful">Helpful</button><button type="button" data-fb="problem">Report a problem</button></div>`;
let fbReasons = null;
document.addEventListener("click", async (e) => {
  const f = e.target.closest("[data-follow]");
  if (f && !f.disabled) { ask(f.dataset.follow); return; }
  const b = e.target.closest("[data-fb]");
  if (!b) return;
  const box = b.closest(".ssa-after"), row = b.closest(".fb-row"), fb = box && box._fb;
  if (!fb) return;
  const send = async (extra) => api("/api/feedback", { course_id: state.course, ...fb, ...extra });
  const act = b.dataset.fb;
  if (act === "helpful") {
    row.innerHTML = '<span class="small muted" role="status">Thanks, noted.</span>';
    send({ helpful: true }).catch(() => {});
  } else if (act === "problem") {
    fbReasons = fbReasons || await api("/api/feedback/reasons");
    const name = `fbr${Date.now()}`;
    row.outerHTML = `<form class="fb-form"><fieldset><legend class="small"><b>What's wrong with this answer?</b></legend>
        ${Object.entries(fbReasons).map(([k, l], i) => `<label class="small"><input type="radio" name="${name}" value="${k}"${i ? "" : " required"}> ${esc(l)}</label>`).join("")}</fieldset>
        <textarea class="ssa-input" rows="2" maxlength="500" placeholder="Optional: what should it have said?" aria-label="Optional note"></textarea>
        <div class="fb-actions"><button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-fb="cancel">Cancel</button><button class="ssa-btn ssa-btn--primary ssa-btn--sm">Send report</button></div>
        <p class="small muted">Saved on this computer for your instructor to review, with your question and this answer. Never sent to the AI.</p></form>`;
    const form = box.querySelector(".fb-form");
    form.querySelector("input").focus();
    form.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const reason = form.querySelector("input:checked")?.value;
      try {
        await send({ helpful: false, reason, note: form.querySelector("textarea").value });
        form.outerHTML = '<p class="small fb-done" role="status">Reported. Thank you. In the pilot, the instructor reviews these every week. You can always check the slide yourself with the numbered links above.</p>';
      } catch (err) { form.querySelector(".fb-actions").insertAdjacentHTML("beforebegin", `<p class="small status-err">${esc(err.message)}</p>`); }
    });
  } else if (act === "cancel") {
    b.closest(".fb-form").outerHTML = fbButtons();
  }
});

async function ask(text) {
  openPanel();
  log.querySelectorAll(".ssa-follow").forEach((x) => x.remove());  // follow-ups refer to the latest answer only
  say("student", render(text));
  await run("Thinking", async (pending) => {
    // Answers take a while, so show which slides are being read (the same keyword search, which is instant).
    if (text.trim().split(/\s+/).length >= 3) {
      api(`/api/search?${q(state.course)}&q=${encodeURIComponent(text)}&k=6`).then((hits) => {
        if (!pending.isConnected || !hits.length) return;
        const decks = new Map();
        hits.forEach((h) => decks.set(h.title, [...(decks.get(h.title) || []), h.n]));
        const list = [...decks].slice(0, 3).map(([t, ns]) => `${esc(t.replace(/\s*-\s*Fall 2026.*$/, ""))} (${ns.length > 1 ? "slides" : "slide"} ${ns.sort((a, b) => a - b).join(", ")})`).join("; ");
        pending.insertAdjacentHTML("beforeend", `<span class="thinking-src">Reading ${list}</span>`);
      }).catch(() => {});
    }
    const r = await api("/api/chat", { course_id: state.course, message: text, history: state.history });
    const el = reply(pending, r);
    if (r.kind === "answer" && typeof toolsForText === "function") {
      const tools = await toolsForText(text);
      if (tools.length) el.insertAdjacentHTML("beforeend", `<div class="tool-suggest small">Try it yourself: ${tools.map((t) => `<a href="#tools/${t.id}">${esc(t.title)}</a>`).join(" · ")}</div>`);
    }
    if (r.cached) el.insertAdjacentHTML("beforeend", '<p class="cached-note">Saved answer: this exact question was answered and checked before, so it opened instantly.</p>');
    if (r.kind === "answer" || r.kind === "not_covered") answerExtras(el, text, r);
    // The server signs each exchange it may see again; refusals come back unsigned and are not kept.
    if (r.turn) state.history = [...state.history, r.turn].slice(-3);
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
const CITE_PARTS = /^\[(.+), (slide|page) (\d+)\]$/;
// A citation badge that opens that slide in the slide viewer (plain text if it isn't a slide/page citation).
function citeChip(cite) {
  if (!cite) return "";
  const m = String(cite).match(CITE_PARTS), label = `${/page/.test(cite) ? "p." : "slide"} ${esc(slideNo(cite))}`;
  if (!m) return `<span class="sheet-cite" title="${esc(prettyCite(cite))}">${label}</span>`;
  return `<button type="button" class="sheet-cite" data-slide-src="${esc(m[1])}" data-slide-n="${m[3]}" title="Open ${esc(prettyCite(cite))}" aria-label="Open ${esc(prettyCite(cite))}">${label}</button>`;
}

// ---------- slide viewer: opens the cited slide's text, tables, pictures and speaker notes ----------
async function openSlide(source, n, returnFocus) {
  let dlg = $("#slideDlg");
  if (!dlg) {
    document.body.insertAdjacentHTML("beforeend", `<dialog id="slideDlg" class="slide-dialog" aria-labelledby="slideDlgTitle"><div class="ssa-card slide-card" id="slideBody"></div></dialog>`);
    dlg = $("#slideDlg");
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    dlg.addEventListener("keydown", (e) => {
      if (e.key === "ArrowLeft" && dlg.dataset.n > 1) openSlide(dlg.dataset.src, +dlg.dataset.n - 1);
      if (e.key === "ArrowRight" && +dlg.dataset.n < +dlg.dataset.total) openSlide(dlg.dataset.src, +dlg.dataset.n + 1);
    });
    dlg.addEventListener("close", () => { const r = dlg._return; if (r && r.isConnected) setTimeout(() => r.focus(), 0); });
  }
  if (returnFocus) dlg._return = returnFocus;
  dlg.dataset.src = source; dlg.dataset.n = n;
  const deck = (state.materials || []).find((x) => x.source === source);
  const name = deck ? deck.title : prettyCite(`[${source}, slide 1]`).replace(/, slide 1$/, "");
  const body = $("#slideBody");
  body.innerHTML = `<p class="muted">Opening slide ${n}…</p>`;
  if (!dlg.open) dlg.showModal();
  let s;
  try { s = await api(`/api/slide?${q(state.course)}&source=${encodeURIComponent(source)}&n=${n}`); }
  catch (e) { body.innerHTML = `<p class="status-err">${esc(e.message)}</p><button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-close>Close</button>`; body.querySelector("[data-close]").addEventListener("click", () => dlg.close()); return; }
  if (dlg.dataset.src !== source || +dlg.dataset.n !== n) return;  // a newer slide was asked for
  dlg.dataset.total = s.total;
  const unit = s.unit === "page" ? "Page" : "Slide";
  const blocks = s.blocks.map((b) => b.type === "table"
    ? `<div class="ttable-wrap"><table class="ssa-table slide-table"><tbody>${b.rows.map((r, i) => `<tr>${r.map((c) => (i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`)).join("")}</tr>`).join("")}</tbody></table></div>`
    : (b.lines.length > 1 ? `<ul>${b.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>` : `<p>${esc(b.lines[0])}</p>`)).join("");
  const pics = Array.from({ length: s.images }, (_, i) => `<img src="/api/slide/image?${q(state.course)}&source=${encodeURIComponent(source)}&n=${n}&i=${i}" alt="Picture ${i + 1} from ${unit.toLowerCase()} ${n}" loading="lazy">`).join("");
  body.innerHTML = `<div class="slide-top"><p class="eyebrow-sm">${esc(name)} · ${unit} ${n} of ${s.total}</p>
      <button type="button" class="slide-x" data-close aria-label="Close">×</button></div>
    <h3 id="slideDlgTitle" class="slide-heading" tabindex="-1">${esc(s.heading || `${unit} ${n}`)}</h3>
    <div class="slide-content">${blocks || (pics ? "" : '<p class="muted">This slide has no text.</p>')}${pics ? `<div class="slide-pics">${pics}</div>` : ""}</div>
    ${s.notes ? `<details class="slide-notes"><summary>Instructor's speaker notes</summary><p>${esc(s.notes).replace(/\n+/g, "</p><p>")}</p></details>` : ""}
    <p class="muted small">The slide's text and pictures, taken from the course file. The layout and design aren't shown.</p>
    <div class="slide-nav">
      <button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-go="${n - 1}"${n <= 1 ? " disabled" : ""}>← ${unit} ${n - 1 || ""}</button>
      <button type="button" class="ssa-btn ssa-btn--primary ssa-btn--sm" data-close>${sheetSource() ? "Back to the study sheet" : "Close"}</button>
      <button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-go="${n + 1}"${n >= s.total ? " disabled" : ""}>${unit} ${n < s.total ? n + 1 : ""} →</button>
    </div>`;
  body.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  body.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => openSlide(source, +b.dataset.go)));
  body.querySelector(".slide-heading").focus?.();
}
document.addEventListener("click", (e) => {
  const b = e.target.closest("[data-slide-src]");
  if (!b) return;
  e.preventDefault();
  openSlide(b.dataset.slideSrc, +b.dataset.slideN, b);
});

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
  const deckTools = typeof toolsForDeck === "function" ? await toolsForDeck(source) : [];
  if (sheetSource() !== source) return;
  const tryIt = deckTools.length ? `<section class="ssa-card try-it"><h3 class="ssa-card__title">Try it</h3><p class="muted small">Calculators that use this deck's numbers.</p>
    <div class="tiles">${deckTools.map((t) => `<a class="tile" href="#tools/${t.id}"><span class="tile__icon" aria-hidden="true">=</span><span><b>${esc(t.title)}</b><span>${esc(t.blurb)}</span></span></a>`).join("")}</div></section>` : "";
  const gaps = (qy.gaps || []).map(([a, b]) => (a === b ? `slide ${a}` : `slides ${a}–${b}`)).join(", ");
  const sections = s.sections.map((sec, i) => `<details class="ssa-card sheet-section sheet-fold">
      <summary class="sheet-section__head"><span class="sheet-num">${i + 1}</span><span class="sheet-title"><h3>${esc(sec.title)}</h3><span class="sheet-meta">${sec.points.length} point${sec.points.length === 1 ? "" : "s"}${sec.slides ? ` · slides ${esc(sec.slides)}` : ""}</span></span><span class="sheet-chev" aria-hidden="true"></span></summary>
      <ul class="sheet-points">${sec.points.map((p) => `<li>${esc(p.text)} ${citeChip(p.cite)}</li>`).join("")}</ul></details>`).join("");
  const fold = (title, count, inner) => `<details class="ssa-card sheet-fold"><summary class="sheet-section__head"><span class="sheet-title"><h3>${title}</h3><span class="sheet-meta">${count} item${count === 1 ? "" : "s"}</span></span><span class="sheet-chev" aria-hidden="true"></span></summary>${inner}</details>`;
  const terms = s.terms.length ? fold("Key terms", s.terms.length, `<dl class="sheet-terms">${s.terms.map((t) =>
      `<div><dt>${esc(t.term)} ${citeChip(t.cite)}</dt><dd>${esc(t.definition)}</dd></div>`).join("")}</dl>`) : "";
  const numbers = s.numbers.length ? fold("Numbers to remember", s.numbers.length, `<ul class="sheet-numbers">${s.numbers.map((n) =>
      `<li><span class="sheet-value${String(n.value).length > 22 ? " sheet-value--long" : ""}">${esc(n.value)}</span><span>${esc(n.meaning)} ${citeChip(n.cite)}</span></li>`).join("")}</ul>`) : "";
  const questions = s.questions.length ? `<section class="ssa-card"><h3 class="ssa-card__title">Check yourself</h3>${s.questions.map((x, i) =>
      `<details class="sheet-q"><summary><b>${i + 1}.</b> ${esc(x.q)} <span class="sheet-show">Show answer</span></summary><p>${esc(x.a)} ${citeChip(x.cite)}</p></details>`).join("")}</section>` : "";
  view.innerHTML = `${back}<section class="sheet-head">
      <p class="eyebrow-sm">Study sheet</p><h2>${esc(title)}</h2>
      <p class="muted small">Fact-checked against the slides · covers ${qy.covered_pct ?? "?"}% of ${qy.content_slides ?? "?"} content slides · made ${esc(s.generated_at || "")}</p>
      <div class="row-between" style="justify-content:flex-start">
        <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-action="quiz" data-topic="${esc(title)}">Quiz me on this deck</button>
        ${cardCount(s) ? `<a class="ssa-btn ssa-btn--secondary ssa-btn--sm" href="#cards/${encodeURIComponent(source)}">Flashcards (${cardCount(s)})</a>` : ""}
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="sheetRegen">Regenerate</button>
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="sheetPrint">Print</button>
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="sheetFold" aria-pressed="false">Open all sections</button>
      </div>
      <p class="muted small">Tap a section to open it. Tap any slide badge to see that slide.</p>
      ${gaps ? `<div class="notice small">Not in this sheet: ${esc(gaps)}. These are often title, discussion or activity slides; glance at them to be sure nothing is missing.</div>` : ""}
    </section>
    <div class="sheet-layout"><div class="sheet-main">${sections}</div><div class="sheet-side">${tryIt}${numbers}${terms}</div></div>
    ${questions}`;
  $("#sheetRegen").addEventListener("click", () => sheetView(source, true));
  $("#sheetPrint").addEventListener("click", () => window.print());
  const folds = () => [...document.querySelectorAll(".sheet-fold")];
  const syncFold = () => { const all = folds().every((d) => d.open); $("#sheetFold").textContent = all ? "Close all sections" : "Open all sections"; $("#sheetFold").setAttribute("aria-pressed", String(all)); };
  $("#sheetFold").addEventListener("click", () => { const open = !folds().every((d) => d.open); folds().forEach((d) => { d.open = open; }); syncFold(); });
  folds().forEach((d) => d.addEventListener("toggle", syncFold));
}
// Printing a study sheet prints every section, open or not.
window.addEventListener("beforeprint", () => document.querySelectorAll(".sheet-fold").forEach((d) => { d.dataset.wasOpen = d.open; d.open = true; }));
window.addEventListener("afterprint", () => document.querySelectorAll(".sheet-fold").forEach((d) => { d.open = d.dataset.wasOpen === "true"; }));

// ---------- flashcards: the study sheet's terms, numbers and questions. No AI, nothing saved. ----------
const cardsSource = () => (location.hash.startsWith("#cards/") ? decodeURIComponent(location.hash.slice(7)) : null);
const CARD_KINDS = { all: "All", terms: "Terms", numbers: "Numbers", questions: "Questions" };
function shuffle(xs) { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function sheetCards(s) {
  return [
    ...s.terms.map((t) => ({ kind: "terms", label: "Key term", front: t.term, ask: "What does it mean?", back: t.definition, cite: t.cite })),
    ...s.numbers.map((n) => ({ kind: "numbers", label: "Number to remember", front: n.meaning, ask: "What's the number?", back: n.value, cite: n.cite })),
    ...s.questions.map((x) => ({ kind: "questions", label: "Check yourself", front: x.q, ask: "", back: x.a, cite: x.cite })),
  ].map((c, id) => ({ ...c, id }));
}
const cardCount = (s) => s.terms.length + s.numbers.length + s.questions.length;

async function cardsView(source) {
  state.materials = state.materials || await api(`/api/materials?${q(state.course)}`);
  const m = state.materials.find((x) => x.source === source);
  const title = m ? m.title : source, sheetHref = `#sheet/${encodeURIComponent(source)}`;
  const back = `<p class="small"><a href="${sheetHref}">← Back to the study sheet</a></p>`;
  if (m && !m.sheet_ready) {
    view.innerHTML = `${back}<section class="ssa-card"><h2 class="ssa-card__title">${esc(title)}</h2>
      <p class="muted">Flashcards are made from this deck's study sheet, which hasn't been built yet. It takes about a minute the first time.</p>
      <a class="ssa-btn ssa-btn--primary ssa-btn--sm" href="${sheetHref}">Build the study sheet</a></section>`;
    return;
  }
  view.innerHTML = `${back}<p class="muted">Loading flashcards…</p>`;
  const s = await api(`/api/studysheet?${q(state.course)}&source=${encodeURIComponent(source)}`);
  if (cardsSource() !== source) return;
  const all = sheetCards(s);
  const counts = Object.fromEntries(Object.keys(CARD_KINDS).map((k) => [k, k === "all" ? all.length : all.filter((c) => c.kind === k).length]));
  const st = { kind: "all", queue: [], total: 0, flipped: false, tries: {}, missed: new Set(), firstTry: 0 };
  const start = (cards) => Object.assign(st, { queue: shuffle(cards), total: cards.length, flipped: false, tries: {}, missed: new Set(), firstTry: 0 });

  view.innerHTML = `${back}<section class="sheet-head">
      <p class="eyebrow-sm">Flashcards</p><h2>${esc(title)}</h2>
      <p class="muted small">Made from the fact-checked study sheet, so every card links to its slide. No AI, and nothing is saved.</p>
      <div class="cal-seg" role="group" aria-label="Which cards">${Object.entries(CARD_KINDS).filter(([k]) => counts[k]).map(([k, l]) =>
        `<button data-kind="${k}" aria-pressed="${k === "all"}">${l} (${counts[k]})</button>`).join("")}</div>
    </section><div id="fc" class="fc"></div>`;
  const box = $("#fc");

  function render(focus = true, turned = false) {
    if (!st.queue.length) return summary();
    const c = st.queue[0], done = st.total - new Set(st.queue.map((x) => x.id)).size;
    box.innerHTML = `<div class="fc-progress"><span>Card ${done + 1} of ${st.total}</span><span>${st.firstTry} right first time${st.missed.size ? ` · ${st.missed.size} to practise` : ""}</span></div>
      <div class="fc-bar" role="progressbar" aria-label="Cards done" aria-valuemin="0" aria-valuemax="${st.total}" aria-valuenow="${done}"><i style="width:${(done / st.total) * 100}%"></i></div>
      <button type="button" class="fc-card${st.flipped ? " is-flipped" : ""}" id="fcCard" aria-describedby="fcHint">
        <span class="fc-label">${esc(c.label)}</span>
        <span class="fc-front">${esc(c.front)}</span>
        ${st.flipped ? `<span class="fc-back">${esc(c.back)}</span>` : c.ask ? `<span class="fc-ask">${esc(c.ask)}</span>` : ""}
        <span class="fc-tap">${st.flipped ? "Tap to see the question again" : "Tap or press Space to show the answer"}</span>
      </button>
      <div class="fc-actions">${st.flipped
        ? `<span class="fc-cite">${citeChip(c.cite)}</span><button type="button" class="ssa-btn ssa-btn--secondary" data-fc="again">Again <kbd>1</kbd></button><button type="button" class="ssa-btn ssa-btn--primary" data-fc="got">Got it <kbd>2</kbd></button>`
        : `<button type="button" class="ssa-btn ssa-btn--primary" data-fc="flip">Show answer</button>`}</div>
      <p class="muted small" id="fcHint">Say the answer to yourself first, then check. "Again" brings the card back a few cards later.</p>`;
    if (focus) $(st.flipped ? '[data-fc="got"]' : "#fcCard", box).focus();
    if (turned) fx.flip($("#fcCard", box)); else fx.msg($("#fcCard", box));
  }
  function answer(got) {
    const c = st.queue.shift();
    st.tries[c.id] = (st.tries[c.id] || 0) + 1;
    if (got) { if (st.tries[c.id] === 1) st.firstTry++; }
    else { st.missed.add(c.id); st.queue.splice(Math.min(3, st.queue.length), 0, c); }
    st.flipped = false;
    render();
  }
  function summary() {
    const missed = all.filter((c) => st.missed.has(c.id));
    box.innerHTML = `<section class="ssa-card fc-done">
        <h3 class="ssa-card__title">Done: ${st.total} card${st.total === 1 ? "" : "s"}</h3>
        <p><span class="stat">${st.firstTry}</span> right first time${missed.length ? `, ${missed.length} needed another go.` : ". Nice work."}</p>
        ${missed.length ? `<h4 class="tsub">Review these</h4><ul class="fc-missed">${missed.map((c) => `<li><b>${esc(c.front)}</b><span>${esc(c.back)} ${citeChip(c.cite)}</span></li>`).join("")}</ul>` : ""}
        <div class="row-between" style="justify-content:flex-start">
          ${missed.length ? `<button type="button" class="ssa-btn ssa-btn--primary ssa-btn--sm" data-fc="missed">Practise the ${missed.length} I missed</button>` : ""}
          <button type="button" class="ssa-btn ssa-btn--${missed.length ? "secondary" : "primary"} ssa-btn--sm" data-fc="restart">Start again</button>
          <button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="quiz" data-topic="${esc(title)}">Quiz me on this deck</button>
          <a class="ssa-btn ssa-btn--secondary ssa-btn--sm" href="${sheetHref}">Back to the study sheet</a>
        </div></section>`;
    $("[data-fc]", box)?.focus();
  }
  const pick = () => all.filter((c) => st.kind === "all" || c.kind === st.kind);
  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-slide-src]")) return;
    const b = e.target.closest("[data-fc], #fcCard");
    if (!b) return;
    const act = b.id === "fcCard" ? "flip" : b.dataset.fc;
    if (act === "flip") { st.flipped = !st.flipped; render(true, true); }
    else if (act === "again" || act === "got") answer(act === "got");
    else if (act === "missed") { start(all.filter((c) => st.missed.has(c.id))); render(); }
    else if (act === "restart") { start(pick()); render(); }
  });
  view.querySelectorAll("[data-kind]").forEach((b) => b.addEventListener("click", () => {
    st.kind = b.dataset.kind;
    view.querySelectorAll("[data-kind]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    start(pick()); render(false);
  }));
  view._cardKeys = (e) => {
    const el = e.target instanceof Element ? e.target : document.body;
    if (el.closest("input, textarea, select, dialog") || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!st.queue.length) return;
    if ((e.key === " " || e.key === "Enter") && !el.closest("button, a")) { e.preventDefault(); st.flipped = !st.flipped; render(true, true); }
    else if (st.flipped && (e.key === "1" || e.key === "2")) { e.preventDefault(); answer(e.key === "2"); }
  };
  start(pick()); render(false);
}
document.addEventListener("keydown", (e) => { if (cardsSource() && view._cardKeys) view._cardKeys(e); });

document.addEventListener("click", (e) => {
  const a = e.target.closest("[data-action]");
  if (!a || a.disabled) return;
  const act = a.dataset.action;
  if (act === "plan") studyPlan();
  else if (act === "quiz") quizPrompt(a.dataset.topic || "");
  else if (act === "ask") ask(a.dataset.text);
  else if (act === "summarize") location.hash = "sheet/" + encodeURIComponent(a.dataset.source);
  else if (act === "focus-ask") { openPanel(); $("#msg").focus(); }
});
document.addEventListener("click", (e) => { const g = e.target.closest("[data-go]"); if (g) location.hash = g.dataset.go; });

// ---------- views ----------
const views = { home: homeView, content: contentView, tools: () => toolsView(), calendar: calendarView, grades: gradesView };
const sheetSource = () => (location.hash.startsWith("#sheet/") ? decodeURIComponent(location.hash.slice(7)) : null);
function currentTab() { return sheetSource() || cardsSource() ? "content" : location.hash.startsWith("#tools/") ? "tools" : (location.hash.slice(1) in views) ? location.hash.slice(1) : "home"; }

async function route(soft) {
  soft = soft === true;  // a refresh of the same page (after a quiz): no motion, no scroll jump
  const tab = currentTab();
  document.querySelectorAll(".ssa-tabs a").forEach((a) => { if (a.dataset.tab === tab) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current"); });
  if (!state.course) return;
  fx.tabs($(".ssa-tabs"));
  try { await (sheetSource() ? sheetView(sheetSource()) : cardsSource() ? cardsView(cardsSource()) : views[tab]()); } catch (e) { view.innerHTML = `<div class="ssa-card">${esc(e.message)}</div>`; }
  // A new page starts at its top (the tabs stay pinned), not wherever the last page was scrolled to.
  const navTop = $(".ssa-tabs").offsetTop;
  if (!soft && window.scrollY > navTop) window.scrollTo({ top: navTop, behavior: "instant" });
  if (!soft) { fx.page(view); fx.reveal(view, ".deck-group, .ssa-card, .tool-card"); }
  fx.lift(view);
}
window.addEventListener("resize", () => fx.tabs($(".ssa-tabs"), true));
window.addEventListener("hashchange", route);
function refreshIfVisible() { if (["home", "grades"].includes(currentTab())) route(true); }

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

// Small line icons for the home tiles (decorative; each tile also has a text label).
const ICON = {
  ask: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  plan: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h3"/>',
  quiz: '<circle cx="12" cy="12" r="8.5"/><path d="m8.5 12.2 2.4 2.4 4.8-5"/>',
  cards: '<rect x="3" y="7" width="13" height="13" rx="2"/><path d="M8 4h11a2 2 0 0 1 2 2v11"/>',
  tools: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8M8 11h2M12 11h2M8 15h2M12 15h2M16 11v4"/>',
  sheet: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h5"/>',
};
const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const classTitle = (d) => d.title.replace(/^Class:\s*/, "");
// Dates are the student's local dates: in the evening in Ontario, UTC is already tomorrow.
const localIso = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysUntil = (iso) => Math.round((new Date(iso + "T12:00:00") - new Date(localIso() + "T12:00:00")) / 864e5);
const whenLabel = (n) => (n === 0 ? "Today" : n === 1 ? "Tomorrow" : n === -1 ? "Yesterday" : n < 0 ? `${-n} days ago` : `In ${n} days`);

// The course banner's right side: the next class and how far through the term you are.
function heroSide() {
  const classes = state.deadlines.filter((d) => d.kind === "class");
  if (!classes.length) return "";
  const done = classes.filter((d) => d.past).length, pct = Math.round((100 * done) / classes.length);
  const next = state.deadlines.find((d) => !d.past && d.kind === "class");
  return `${next ? `<a class="hero-next lift" href="#content"><span class="hero-next__label">Next class · ${whenLabel(daysUntil(next.date))}</span>
      <b>${esc(fmtDate(next.date))}</b><span>${esc(classTitle(next))}</span></a>` : ""}
    <div class="hero-ring" role="img" aria-label="${done} of ${classes.length} classes done">
      <svg viewBox="0 0 64 64"><circle class="ring-bg" cx="32" cy="32" r="27"/><circle class="ring-fg" cx="32" cy="32" r="27"/></svg>
      <span><b data-count="${pct}" data-suffix="%">${pct}%</b><small>of term</small></span></div>`;
}
function paintHero() {
  const side = $("#heroSide");
  side.innerHTML = heroSide();
  const classes = state.deadlines.filter((d) => d.kind === "class");
  if (!classes.length) return;
  fx.ring(side.querySelector(".ring-fg"), classes.filter((d) => d.past).length / classes.length);
  fx.count(side.querySelector("[data-count]"));
  fx.lift(side);
}

async function homeView() {
  const [progress, mats] = await Promise.all([api(`/api/progress?${q(state.course)}`), state.materials || api(`/api/materials?${q(state.course)}`)]);
  state.consent = progress.consent; state.materials = mats;
  const today = new Date(); const horizon = new Date(); horizon.setDate(today.getDate() + 21);
  const todayIso = localIso(today);
  const upcoming = state.deadlines.filter((d) => !d.past && new Date(d.date) <= horizon);
  const grace = state.deadlines.filter((d) => d.past && d.note && graceOpen(d.note, todayIso));
  const nextClass = state.deadlines.find((d) => !d.past && d.kind === "class");
  const lastClass = [...state.deadlines].reverse().find((d) => d.past && d.kind === "class");
  const hour = today.getHours(), hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  // Decks for the next class (and the last one, to catch up); for a student's own course, its first few files.
  const decksFor = (d) => (d ? mats.filter((m) => m.week === d.date && m.readable) : []);
  const focus = state.uploaded ? mats.filter((m) => m.readable).slice(0, 3) : decksFor(nextClass);
  const catchUp = state.uploaded ? [] : decksFor(lastClass).filter((m) => !focus.includes(m)).slice(0, 1);
  const deckRow = (m, tag) => `<li class="deck-row">
      <span class="deck-row__icon">${icon("sheet")}</span>
      <span class="deck-row__main"><b>${esc(m.title)}</b><span class="muted small">${tag ? `${tag} · ` : ""}${m.slides} ${/\.pptx$/i.test(m.source) ? "slides" : "sections"}${m.sheet_ready ? " · study sheet ready" : ""}</span></span>
      <span class="deck-row__actions">
        <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-action="summarize" data-source="${esc(m.source)}">Study sheet</button>
        ${m.sheet_ready ? `<a class="ssa-btn ssa-btn--secondary ssa-btn--sm" href="#cards/${encodeURIComponent(m.source)}">Flashcards</a>` : ""}
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="quiz" data-topic="${esc(m.title)}">Quiz me</button>
      </span></li>`;
  const focusCard = focus.length || catchUp.length ? `<section class="ssa-card home-focus">
      <p class="eyebrow-sm">${state.uploaded ? "Your files" : nextClass ? `Get ready for ${esc(fmtDate(nextClass.date))}` : "Study"}</p>
      <h2 class="home-focus__title">${state.uploaded ? "Pick up where you left off" : nextClass ? esc(classTitle(nextClass)) : "Review the course"}</h2>
      <ul class="deck-rows">${focus.map((m) => deckRow(m, state.uploaded ? "" : "Next class")).join("")}${catchUp.map((m) => deckRow(m, "Last class")).join("")}</ul>
      <a class="small" href="#content">All course content →</a></section>` : "";

  const tile = (k, title, sub, attrs) => `<button class="bento__tile lift" ${attrs}><span class="bento__icon">${icon(k)}</span><b>${title}</b><span>${sub}</span></button>`;
  const firstSheet = focus.find((m) => m.sheet_ready) || mats.find((m) => m.sheet_ready);
  const bento = `<section class="bento" aria-label="Study tools">
      ${tile("ask", "Ask a question", "Answers from the slides, with sources", 'data-action="focus-ask"')}
      ${tile("plan", "Build my study plan", "From the real course calendar", 'data-action="plan"')}
      ${tile("quiz", "Practice quiz", "5 questions, not graded", 'data-action="quiz"')}
      ${firstSheet ? tile("cards", "Flashcards", esc(firstSheet.title), `data-go="#cards/${encodeURIComponent(firstSheet.source)}"`) : ""}
      ${state.uploaded ? "" : tile("tools", "Calculators", "Try the numbers yourself", 'data-go="#tools"')}
    </section>`;

  const studied = !progress.consent
    ? `<p class="muted small">Memory is off, so practice isn't tracked. Turn it on to see your quiz scores and the topics to review first.</p><a class="ssa-btn ssa-btn--secondary ssa-btn--sm" href="#grades">Turn on memory</a>`
    : `<div class="stat-row"><div><span class="stat" data-count="${progress.topics.length}">${progress.topics.length}</span><span class="stat-label">topics studied</span></div><div><span class="stat" data-count="${progress.quizzes.length}">${progress.quizzes.length}</span><span class="stat-label">practice quizzes</span></div></div>
       ${progress.weak_topics.length ? `<p class="small">Review first: ${progress.weak_topics.map((t) => `<button class="ssa-badge ssa-badge--neutral badge-btn" data-action="quiz" data-topic="${esc(t)}">${esc(t)}</button>`).join(" ")}</p>` : '<p class="muted small">No weak topics. Keep it up.</p>'}`;

  view.innerHTML = `<section class="home-hello">
      <p class="eyebrow-sm">${esc(today.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }))}</p>
      <h2>${hello}.</h2>
      <p class="muted">${nextClass ? `Next class is ${daysUntil(nextClass.date) === 0 ? "today" : esc(fmtDate(nextClass.date))}: ${esc(classTitle(nextClass))}.` : state.uploaded ? "Ask about your files, or open a study sheet." : "Classes are over. Time to review for the final."}</p>
    </section>
    <div class="home-grid">
      ${focusCard}
      <section class="ssa-card home-upcoming"><h2 class="ssa-card__title">Coming up</h2>
        <ul class="ssa-list timeline">${[...grace, ...upcoming].map(deadlineRow).join("") || '<li class="ssa-row muted">Nothing in the next 3 weeks.</li>'}</ul>
        <a class="small" href="#calendar">Full calendar →</a></section>
      ${bento}
      <section class="ssa-card home-progress"><h2 class="ssa-card__title">Your practice</h2>${studied}</section>
    </div>`;
  view.querySelectorAll(".home-progress [data-count]").forEach(fx.count);
}

async function contentView() {
  state.materials = await api(`/api/materials?${q(state.course)}`);  // fresh: "sheet ready" changes after a build
  const mats = state.materials;
  const isText = (m) => /^Chapter \d+$/.test(m.title);
  const byNum = (a, b) => a.title.localeCompare(b.title, undefined, { numeric: true });
  const unit = (m) => (/\.pptx$/i.test(m.source) ? "slide" : "section") + (m.slides === 1 ? "" : "s");
  const topicOf = (iso) => { const d = (state.deadlines || []).find((x) => x.kind === "class" && x.date === iso); return d ? d.title.replace(/^Class:\s*/, "") : ""; };
  const nextClass = (state.deadlines || []).find((x) => x.kind === "class" && !x.past);
  const kindOf = (m) => (m.week ? "lecture" : isText(m) ? "textbook" : "document");
  const card = (m) => `<article class="deck-card lift${nextClass && m.week === nextClass.date ? " deck-card--now" : ""}" data-kind="${kindOf(m)}" data-ready="${m.sheet_ready}" data-text="${esc((m.title + " " + topicOf(m.week)).toLowerCase())}">
      <h4 class="deck-card__title">${esc(m.title)}</h4>
      <p class="deck-card__meta">${m.readable ? `${m.slides} ${unit(m)}` : "No readable text (scanned or image-only)"}</p>
      ${m.sheet_ready ? '<span class="ssa-badge ssa-badge--correct">✓ Sheet ready</span>' : ""}
      ${m.readable ? `<div class="deck-card__actions">
        <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-action="summarize" data-source="${esc(m.source)}" data-title="${esc(m.title)}">Study sheet</button>
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="quiz" data-topic="${esc(m.title)}">Quiz me</button>
        ${m.sheet_ready ? `<a class="ssa-btn ssa-btn--secondary ssa-btn--sm" href="#cards/${encodeURIComponent(m.source)}">Flashcards</a>` : ""}</div>` : ""}
    </article>`;
  const group = (title, sub, items, opts = {}) => items.length ? `<section class="deck-group" ${opts.attr || ""}>
      <div class="deck-group__head"><h3>${esc(title)}</h3>${sub ? `<span class="muted small">${esc(sub)}</span>` : ""}${opts.badge || ""}</div>
      <div class="deck-grid">${items.map(card).join("")}</div></section>` : "";

  let body = "";
  if (state.uploaded) {
    body = group("Your files", `${mats.length} file${mats.length === 1 ? "" : "s"}`, [...mats].sort(byNum));
  } else {
    const weeks = [...new Set(mats.filter((m) => m.week).map((m) => m.week))].sort().reverse();
    body = `<div class="deck-weeks">${weeks.map((w) => group(`Week of ${fmtDate(w).replace(/^\w+,\s*/, "")}`, topicOf(w), mats.filter((m) => m.week === w),
      nextClass && w === nextClass.date ? { badge: '<span class="ssa-badge ssa-badge--brand">Next class</span>', attr: 'data-week="now"' } : { attr: "data-week" })).join("")}</div>`;
    body += group("Course documents", "Syllabus, schedule and handouts", mats.filter((m) => kindOf(m) === "document").sort(byNum));
    const tb = mats.filter(isText).sort(byNum);
    if (tb.length) body += `<details class="deck-group deck-group--textbook" id="textbookGroup"><summary class="deck-group__head"><h3>Textbook slides</h3><span class="muted small">${tb.length} decks · supplementary</span></summary>
      <div class="deck-grid">${tb.map(card).join("")}</div></details>`;
  }
  const mine = state.uploaded ? `<div class="notice"><b>You added this course.</b> Its files stay on this computer.
      <div class="row-between" style="justify-content:flex-start;margin-top:8px">
        <label class="ssa-btn ssa-btn--primary ssa-btn--sm">Add files<input id="moreFiles" type="file" multiple hidden accept=".pptx,.pdf,.docx,.html,.htm,.txt,.md"></label>
        <button class="ssa-btn ssa-btn--danger ssa-btn--sm" id="removeCourse">Remove this course</button>
      </div><div id="uploadStatus" class="small" role="status"></div></div>` : "";
  const chips = state.uploaded ? ["all", "ready"] : ["all", "lecture", "textbook", "ready"];
  const chipLabel = { all: "All", lecture: "Lectures", textbook: "Textbook", ready: "Sheet ready" };
  view.innerHTML = `${mine}<section class="content-head">
      <h2 class="cal-title">Course content</h2>
      ${mats.length ? `<div class="content-tools"><input class="ssa-input content-search" id="filter" type="search" placeholder="Search the slides, e.g. Home Buyers' Plan" aria-label="Search decks and inside the slides">
        <div class="cal-seg" role="group" aria-label="Filter">${chips.map((c) => `<button data-filter="${c}" aria-pressed="${c === "all"}">${chipLabel[c]}</button>`).join("")}</div></div>` : ""}
    </section>
    ${mats.length ? body : '<p class="muted">No files yet. Use <b>Add files</b> above to upload your slides, notes or course outline.</p>'}
    <p class="muted small" id="noMatch" hidden>No decks match. Try another search.</p>`;
  view.querySelector(".content-head").insertAdjacentHTML("afterend", '<section class="slide-hits" id="slideHits" aria-live="polite" hidden></section>');
  let mode = "all";
  const apply = () => {
    const t = ($("#filter")?.value || "").trim().toLowerCase();
    let shown = 0;
    view.querySelectorAll(".deck-card").forEach((c) => {
      const okKind = mode === "all" || (mode === "ready" ? c.dataset.ready === "true" : c.dataset.kind === mode);
      const ok = okKind && (!t || c.dataset.text.includes(t));
      c.hidden = !ok; if (ok) shown++;
    });
    view.querySelectorAll(".deck-group").forEach((g) => { g.hidden = ![...g.querySelectorAll(".deck-card")].some((c) => !c.hidden); });
    const tbg = $("#textbookGroup"); if (tbg && (mode === "textbook" || (t && !tbg.hidden))) tbg.open = true;
    $("#noMatch").hidden = shown > 0;
  };
  view.querySelectorAll("[data-filter]").forEach((b) => b.addEventListener("click", () => {
    mode = b.dataset.filter;
    view.querySelectorAll("[data-filter]").forEach((x) => x.setAttribute("aria-pressed", x === b));
    apply();
  }));
  $("#filter")?.addEventListener("input", apply);
  // Search inside the slides (keyword search on the server; no AI). Each result opens its slide.
  let timer, asked = "";
  $("#filter")?.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const text = $("#filter").value.trim(), box = $("#slideHits");
      if (!box) return;
      if (text.length < 3) { box.hidden = true; box.innerHTML = ""; return; }
      asked = text;
      const hits = await api(`/api/search?${q(state.course)}&q=${encodeURIComponent(text)}&k=8`).catch(() => []);
      if (asked !== text || !box.isConnected) return;  // a newer search replaced this one
      const words = text.toLowerCase().split(/\W+/).filter((w) => w.length > 2);
      const mark = (t) => esc(t).replace(new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|") || "(?!)"})`, "gi"), "<mark>$1</mark>");
      box.hidden = false;
      box.innerHTML = hits.length
        ? `<h3 class="slide-hits__title">In the slides <span class="muted small">${hits.length} best match${hits.length === 1 ? "" : "es"} · tap to open</span></h3>
           <ol class="slide-hits__list">${hits.map((h) => `<li><button type="button" class="slide-hit" data-slide-src="${esc(h.source)}" data-slide-n="${h.n}">
             <span class="slide-hit__where">${esc(h.title)} · ${esc(h.locator)}</span><span class="slide-hit__text">${mark(h.snippet)}</span></button></li>`).join("")}</ol>`
        : `<p class="muted small">No slide mentions "${esc(text)}". Try fewer or different words.</p>`;
      fx.page(box);
    }, 250);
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

// ---------- calendar: month grid + agenda, with the student's own items ----------
const KIND_LABEL = { class: "Class", assignment: "Assignment", exam: "Exam", mine: "Yours", other: "Course" };
const MY_KINDS = { study: "Study session", deadline: "Personal deadline", reminder: "Reminder" };
const isoOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const todayIso = () => isoOf(new Date());
const shortTitle = (e) => e.title.replace(/^Class:\s*/, "");

async function loadCalendar() {
  const [official, mine] = await Promise.all([
    api(`/api/deadlines?${q(state.course)}&all=true`), api(`/api/events?${q(state.course)}`)]);
  const items = official.map((d) => ({ ...d, source: "course", cls: d.kind in KIND_LABEL ? d.kind : "other" }))
    .concat(mine.map((m) => ({ ...m, source: "mine", cls: "mine", title: m.title, label: MY_KINDS[m.kind] })));
  items.sort((a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || "")));
  return items;
}

function calItem(e, compact = false) {
  const time = e.time ? `${e.time} · ` : "";
  if (compact) return `<button class="cal-pill cal-pill--${e.cls}" data-cal="${e.source === "mine" ? `edit:${e.id}` : `day:${e.date}`}" title="${esc(shortTitle(e))}">${esc(time + shortTitle(e))}</button>`;
  const kind = e.source === "mine" ? e.label : KIND_LABEL[e.cls];
  const sheet = e.kind === "class" && /\(ch ([\d/ ,]+)\)/i.test(e.title) ? "" : "";
  return `<li class="cal-item"><span class="cal-dot cal-dot--${e.cls}"></span><span class="cal-item__main"><b>${esc(time + shortTitle(e))}</b>
    <span class="muted small">${esc(kind)}${e.note ? ` · ${esc(e.note)}` : ""}</span></span>
    ${e.source === "mine" ? `<button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-cal="edit:${e.id}">Edit</button>` : ""}${sheet}</li>`;
}

async function calendarView() {
  state.cal = state.cal || { month: new Date(new Date().getFullYear(), new Date().getMonth(), 1), mode: "month", selected: todayIso() };
  const c = state.cal;
  const items = await loadCalendar();
  state.calItems = items;
  const byDay = {};
  items.forEach((e) => (byDay[e.date] ||= []).push(e));
  const today = todayIso();
  const tomorrow = isoOf(new Date(Date.now() + 864e5));
  const horizon = isoOf(new Date(Date.now() + 28 * 864e5));
  const monthName = c.month.toLocaleDateString(undefined, { month: "long", year: "numeric" });

  // month grid: 6 rows starting on the Sunday on or before the 1st
  const first = new Date(c.month); first.setDate(1 - first.getDay());
  let cells = "";
  for (let i = 0; i < 42; i++) {
    const d = new Date(first); d.setDate(first.getDate() + i);
    const iso = isoOf(d), evs = byDay[iso] || [];
    const out = d.getMonth() !== c.month.getMonth();
    cells += `<div class="cal-day${out ? " cal-day--out" : ""}${iso === today ? " cal-day--today" : ""}${iso === c.selected ? " cal-day--sel" : ""}" data-cal="day:${iso}" role="gridcell" tabindex="0" aria-label="${esc(d.toDateString())}${evs.length ? `, ${evs.length} item${evs.length > 1 ? "s" : ""}` : ""}">
      <span class="cal-num">${d.getDate()}</span>${evs.slice(0, 3).map((e) => calItem(e, true)).join("")}${evs.length > 3 ? `<span class="cal-more">+${evs.length - 3} more</span>` : ""}</div>`;
  }
  const agendaGroups = {};
  items.filter((e) => e.date >= today).forEach((e) => { const k = new Date(e.date + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }); (agendaGroups[k] ||= []).push(e); });
  const main = c.mode === "month"
    ? `<div class="cal-grid" role="grid">${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => `<div class="cal-dow" role="columnheader">${d}</div>`).join("")}${cells}</div>
       <div class="cal-legend">${["class", "assignment", "exam", "mine"].map((k) => `<span><i class="cal-dot cal-dot--${k}"></i>${k === "mine" ? "Your items" : KIND_LABEL[k]}</span>`).join("")}</div>`
    : (Object.entries(agendaGroups).map(([k, es]) => `<h3 class="group-title">${esc(k)}</h3><ul class="cal-list">${es.map((e) => calItem(e)).join("")}</ul>`).join("")
       || '<p class="muted">Nothing coming up.</p>');
  const soon = items.filter((e) => e.date === today || e.date === tomorrow);
  const upcoming = items.filter((e) => e.date > tomorrow && e.date <= horizon);
  const sel = byDay[c.selected] || [];
  const selName = new Date(c.selected + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });

  view.innerHTML = `<div class="cal-layout">
    <section class="ssa-card cal-main">
      <div class="cal-bar"><h2 class="cal-title">${esc(c.mode === "month" ? monthName : "Agenda")}</h2>
        <div class="cal-controls">
          <div class="cal-seg" role="group" aria-label="View"><button data-cal="mode:month" aria-pressed="${c.mode === "month"}">Month</button><button data-cal="mode:agenda" aria-pressed="${c.mode === "agenda"}">Agenda</button></div>
          ${c.mode === "month" ? `<div class="cal-seg" role="group" aria-label="Change month"><button data-cal="nav:-1" aria-label="Previous month">‹</button><button data-cal="nav:0">Today</button><button data-cal="nav:1" aria-label="Next month">›</button></div>` : ""}
          <button class="ssa-btn ssa-btn--primary ssa-btn--sm" data-cal="add:${c.selected}">+ Add</button>
        </div></div>
      ${main}
    </section>
    <aside class="cal-side">
      <section class="ssa-card"><h3 class="ssa-card__title">Today and tomorrow</h3>${soon.length ? `<ul class="cal-list">${soon.map((e) => calItem(e)).join("")}</ul>` : '<p class="muted small">Nothing scheduled.</p>'}</section>
      <section class="ssa-card"><h3 class="ssa-card__title">Up next <span class="muted small">· 4 weeks</span></h3>${upcoming.length ? `<ul class="cal-list">${upcoming.map((e) => calItem(e)).join("")}</ul>` : '<p class="muted small">Nothing in the next 4 weeks.</p>'}
        <button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-action="plan">Build my study plan</button></section>
      <section class="ssa-card"><div class="row-between"><h3 class="ssa-card__title" style="margin:0">${esc(selName)}</h3><button class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-cal="add:${c.selected}">+ Add</button></div>
        ${sel.length ? `<ul class="cal-list">${sel.map((e) => calItem(e)).join("")}</ul>` : '<p class="muted small">Nothing on this day.</p>'}</section>
      <p class="muted small">${state.uploaded
        ? "You added this course yourself, so it has no checked schedule. Add your own dates with + Add."
        : "Course dates come from the syllabus and weekly schedule. The final exam date is set by the Registrar and isn't listed yet. Your items are green and stay on this computer."}</p>
    </aside></div>
    <dialog id="evDialog" class="add-dialog" aria-labelledby="evTitle"><form id="evForm" class="ssa-card add-form">
      <h2 id="evTitle" class="ssa-card__title">Add to your calendar</h2>
      <label class="field"><span>Title</span><input id="evName" class="ssa-input" maxlength="120" placeholder="Review RRSP rules" required></label>
      <div class="field-row"><label class="field"><span>Date</span><input id="evDate" class="ssa-input" type="date" required></label>
        <label class="field"><span>Time <span class="muted">(optional)</span></span><input id="evTime" class="ssa-input" type="time"></label></div>
      <label class="field"><span>Type</span><select id="evKind" class="ssa-select">${Object.entries(MY_KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
      <label class="field"><span>Note <span class="muted">(optional)</span></span><input id="evNote" class="ssa-input" maxlength="500" placeholder="Library, 3rd floor"></label>
      <p id="evStatus" class="small status-err" role="status"></p>
      <div class="row-between"><button type="button" id="evDelete" class="ssa-btn ssa-btn--danger ssa-btn--sm" hidden>Delete</button>
        <span class="row-between" style="margin-left:auto"><button type="button" id="evCancel" class="ssa-btn ssa-btn--secondary">Cancel</button><button type="submit" class="ssa-btn ssa-btn--primary">Save</button></span></div>
    </form></dialog>`;
  wireCalendar();
}

function openEventDialog(item, dateIso) {
  const dlg = $("#evDialog");
  $("#evTitle").textContent = item ? "Edit your item" : "Add to your calendar";
  $("#evName").value = item ? item.title : "";
  $("#evDate").value = item ? item.date : dateIso || todayIso();
  $("#evTime").value = item ? item.time || "" : "";
  $("#evKind").value = item ? item.kind : "study";
  $("#evNote").value = item ? item.note || "" : "";
  $("#evStatus").textContent = "";
  $("#evDelete").hidden = !item;
  dlg.dataset.id = item ? item.id : "";
  delete $("#evDelete").dataset.armed; $("#evDelete").textContent = "Delete";
  dlg.showModal();
  $("#evName").focus();
}

function wireCalendar() {
  const c = state.cal;
  view.querySelectorAll("[data-cal]").forEach((el) => {
    const go = (ev) => {
      ev.stopPropagation();
      const [act, arg] = el.dataset.cal.split(/:(.*)/s);
      if (act === "mode") { c.mode = arg; route(); }
      else if (act === "nav") { const n = Number(arg); c.month = n === 0 ? new Date(new Date().getFullYear(), new Date().getMonth(), 1) : new Date(c.month.getFullYear(), c.month.getMonth() + n, 1); if (n === 0) c.selected = todayIso(); route(); }
      else if (act === "day") { c.selected = arg; route(); }
      else if (act === "add") openEventDialog(null, arg);
      else if (act === "edit") openEventDialog(state.calItems.find((e) => e.source === "mine" && e.id === arg));
    };
    el.addEventListener("click", go);
    if (el.classList.contains("cal-day")) el.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(ev); } });
  });
  $("#evCancel").addEventListener("click", () => $("#evDialog").close());
  $("#evForm").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const id = $("#evDialog").dataset.id;
    const body = { course_id: state.course, title: $("#evName").value, date: $("#evDate").value, time: $("#evTime").value, kind: $("#evKind").value, note: $("#evNote").value };
    try {
      await api(id ? `/api/events/${encodeURIComponent(id)}` : "/api/events", id ? { ...body, _method: "PUT" } : body);
      c.selected = body.date; $("#evDialog").close(); route();
    } catch (e) { $("#evStatus").textContent = e.message; }
  });
  $("#evDelete").addEventListener("click", async () => {
    const b = $("#evDelete");
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Click again to delete"; return; }
    try { await apiDelete(`/api/events/${encodeURIComponent($("#evDialog").dataset.id)}?${q(state.course)}`); $("#evDialog").close(); route(); }
    catch (e) { $("#evStatus").textContent = e.message; }
  });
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
  const parts = info.name.match(/^([^:]{2,24}):\s*(.+?)\s*(?:\(([^()]*)\))?$/);
  $("#courseCode").textContent = parts ? [parts[1], parts[3]].filter(Boolean).join(" · ") : (state.uploaded ? "Your course" : "");
  $("#courseName").textContent = parts ? parts[2] : info.name;
  $("#instructor").textContent = info.instructor ? `Instructor: ${info.instructor}` : "";
  paintHero();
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
