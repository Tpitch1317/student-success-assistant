// Tools tab: calculators and charts built on the course's own figures (courses/<id>/tools.json) and web/calc.js.
// Runs fully in the browser: no AI, nothing sent anywhere. Loaded after app.js and uses its helpers ($, esc, api, q, chips, state, view).
const T = { data: null, course: null };
const C = window.SSACalc;
const SERIES = ["var(--brand)", "var(--citrus)", "var(--success)", "var(--danger)", "var(--ink-muted)"];

const money = (x, cents = false) => (!isFinite(x) ? "never" : (x < 0 ? "−$" : "$") + Math.abs(x).toLocaleString("en-CA", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 }));
const pct = (x, d = 1) => (x * 100).toFixed(d).replace(/\.0+$/, "") + "%";
const yrs = (y) => (!isFinite(y) ? "never" : `${Math.round(y * 10) / 10} years`);
const stat = (label, value, tone = "") => ({ label, value, tone });

// ---------- charts (plain SVG/HTML, theme colours) ----------
function bars(rows, fmt = money) {
  const max = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  return `<div class="tbars">${rows.map((r, i) => `<div class="tbar"><span class="tbar__label">${esc(r.label)}</span>
    <span class="tbar__track"><i style="width:${Math.max(0.5, Math.abs(r.value) / max * 100)}%;background:${r.color || SERIES[i % SERIES.length]}"></i></span>
    <b class="tbar__value">${fmt(r.value)}</b></div>`).join("")}</div>`;
}
function line(series, { x = "Year", fmt = money } = {}) {
  series = series.filter((s) => s.points.length);
  const W = 640, H = 260, L = 72, B = 30, R = 12, Tp = 12;
  const pts = series.flatMap((s) => s.points);
  if (!pts.length) return "";
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]).filter(isFinite);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y1 = Math.max(...ys, 1) * 1.05, y0 = Math.min(0, ...ys);
  const sx = (v) => L + (v - x0) / (x1 - x0 || 1) * (W - L - R), sy = (v) => Tp + (1 - (v - y0) / (y1 - y0)) * (H - Tp - B);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => y0 + f * (y1 - y0));
  const short = (v) => Math.abs(v) >= 1e6 ? "$" + (v / 1e6).toFixed(1) + "M" : Math.abs(v) >= 1e3 ? "$" + Math.round(v / 1e3) + "k" : fmt(v);
  const grid = ticks.map((v) => `<line x1="${L}" x2="${W - R}" y1="${sy(v)}" y2="${sy(v)}" class="tgrid"/><text x="${L - 6}" y="${sy(v) + 4}" text-anchor="end" class="taxis">${short(v)}</text>`).join("");
  const xt = [x0, x0 + (x1 - x0) / 2, x1].map((v, i) => `<text x="${sx(v)}" y="${H - 8}" text-anchor="${["start", "middle", "end"][i]}" class="taxis">${x} ${Math.round(v * 10) / 10}</text>`).join("");
  const paths = series.map((s, i) => `<path d="${s.points.filter((p) => isFinite(p[1])).map((p, j) => `${j ? "L" : "M"}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join("")}" fill="none" stroke="${s.color || SERIES[i]}" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"${s.dash ? ' stroke-dasharray="6 6"' : ""}/>`).join("");
  const legend = `<div class="tlegend">${series.map((s, i) => `<span><i style="background:${s.color || SERIES[i]}"></i>${esc(s.name)}${Math.abs(s.points.at(-1)[1]) > 0.5 ? ` <b>${fmt(s.points.at(-1)[1])}</b>` : ""}</span>`).join("")}</div>`;
  return `<figure class="tchart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(series.map((s) => s.name).join(" vs "))} by ${x.toLowerCase()}">${grid}${xt}${paths}</svg>${legend}</figure>`;
}
const table = (head, rows) => `<div class="ttable-wrap"><table class="ssa-table ttable"><thead><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead><tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
const yesNo = (ok, good, bad) => `<span class="ssa-badge ${ok ? "ssa-badge--correct" : "ssa-badge--exam"}">${ok ? good : bad}</span>`;

// ---------- the tools ----------
// Each input is [key, label, default, options]. The default may be a function of the course figures (F).
// Options: pre/post (units), neg (allow negatives), blank (empty = no limit), choices, adv (goes under "Rules and assumptions"),
// list: [[col, label, options], ...] makes an editable table; its default is an array of rows and `add` is a new row.
const RISK = [["0", "Low"], ["1", "Medium"], ["2", "High"]];
const total = (rows, col = "amount") => rows.reduce((a, r) => a + (r[col] || 0), 0);
const nameOf = (r, i, word) => (r.name || "").trim() || `${word} ${i + 1}`;
const pc = (x) => Math.round(x * 1e6) / 1e4;  // 0.205 -> 20.5 for a default shown in %
const RET = { post: "%", neg: 1 };
const KINDS = [["housing", "Housing"], ["transport", "Transportation"], ["needs", "Food, utilities, clothing"], ["debt", "Debt payments"],
  ["emergency", "Emergency fund"], ["investing", "Investing"], ["life", "Wants and lifestyle"], ["other", "Other"]];
const KIND_COLOR = { housing: 0, transport: 0, needs: 4, debt: 2, emergency: 2, investing: 2, life: 1, other: 4 };
const bracketRows = (b) => b.rates.map((r, i) => [b.upTo[i] == null ? "" : b.upTo[i], pc(r)]);
const BRACKET_COLS = [["upTo", "Income up to", { pre: "$", blank: 1 }], ["rate", "Rate", { post: "%" }]];
const toBrackets = (rows) => C.makeBrackets(rows.map((r) => ({ upTo: r.upTo, rate: r.rate / 100 })));
const COMP = [["2", "Twice a year (Canadian fixed rate)"], ["12", "Monthly (most variable rates)"]];

const TOOLS = {
  budget: {
    keywords: ["budget", "15%", "transportation", "spending plan"],
    inputs: [
      ["income", "Money coming in each month", [["Take-home pay", 4000]], { list: [["name", "Source", { text: 1 }], ["amount", "Per month", { pre: "$" }]], add: ["", 0] }],
      ["items", "Spending and saving each month", [["Rent", 1200, "housing"], ["Car, fuel, insurance", 500, "transport"], ["Food, utilities, clothing", 700, "needs"], ["Debt payments", 300, "debt"],
        ["Emergency fund", 200, "emergency"], ["RRSP / TFSA", 400, "investing"], ["Nice house, nice car, life", 500, "life"]],
        { list: [["name", "Item", { text: 1 }], ["amount", "Per month", { pre: "$" }], ["kind", "Type", { choices: KINDS }]], add: ["", 0, "other"] }],
      ["tmax", "Transportation should be at most", (F) => pc(F.transport_max_pct), { post: "% of income", adv: 1 }],
      ["imin", "Investing should be at least", (F) => pc(F.invest_min_pct), { post: "% of income", adv: 1 }]],
    compute(v) {
      const income = total(v.income), spent = total(v.items), left = income - spent;
      const by = (k) => total(v.items.filter((x) => x.kind === k));
      const chk = C.budgetCheck({ income, transport: by("transport"), investing: by("investing") }, { transport_max_pct: v.tmax / 100, invest_min_pct: v.imin / 100 });
      const share = (x) => (income ? pct(x / income, 0) : "0%");
      return {
        stats: [stat("Coming in", money(income)), stat("Left over each month", money(left), left < 0 ? "bad" : "good"), stat("Transportation", pct(chk.transportPct), chk.transportOk ? "good" : "bad"), stat("Investing", pct(chk.investPct), chk.investOk ? "good" : "bad")],
        body: `<p>${yesNo(chk.transportOk, `Transportation at or under ${v.tmax}%`, `Transportation over ${v.tmax}%`)} ${yesNo(chk.investOk, `Investing at least ${v.imin}%`, `Investing under ${v.imin}%`)} ${left < 0 ? yesNo(false, "", "Spending more than you earn") : ""}</p>
          ${bars(v.items.map((x, i) => ({ label: `${nameOf(x, i, "Item")} · ${share(x.amount)}`, value: x.amount, color: SERIES[KIND_COLOR[x.kind] ?? 4] })))}
          <h4 class="tsub">By type</h4>${bars(KINDS.map(([k, l]) => ({ label: `${l} · ${share(by(k))}`, value: by(k), color: SERIES[KIND_COLOR[k]] })).filter((r) => r.value))}
          <p class="muted small">Add, rename or remove any line and pick its type; the checks use the type. The course's order: basic accommodation and transportation, then food, utilities and clothing, then debt, emergency fund and investing, and only then the nice house, nice car and life. The instructor spends 20% on housing and 10% on vehicles.</p>`,
      };
    },
  },
  emergency: {
    keywords: ["emergency fund", "rainy day", "months of spending"],
    inputs: [["spend", "Monthly spending", 2500, { pre: "$" }], ["method", "How to set the size", "q", { choices: [["q", "Answer the three questions"], ["own", "Choose my own number of months"]] }],
      ["months", "My own number of months", 6, { post: "months" }],
      ["job", "How risky is your job?", "1", { choices: RISK }], ["rehire", "How hard to find a similar job?", "1", { choices: RISK }], ["vol", "How volatile is your income?", "0", { choices: RISK }],
      ["saved", "Already saved", 0, { pre: "$" }], ["save", "You can add each month", 300, { pre: "$" }],
      ["lo", "Smallest fund", (F) => F.emergency_months[0], { post: "months", adv: 1 }], ["hi", "Largest fund", (F) => F.emergency_months[1], { post: "months", adv: 1 }],
      ["starter", "Starter fund (first step after graduating)", (F) => F.starter_emergency, { pre: "$", adv: 1 }]],
    compute(v) {
      const lo = Math.min(v.lo, v.hi), hi = Math.max(v.lo, v.hi);
      const m = v.method === "own" ? v.months : C.emergencyMonths(+v.job, +v.rehire, +v.vol, [lo, hi]);
      const target = v.spend * m, need = Math.max(0, target - v.saved), toStarter = Math.max(0, v.starter - v.saved);
      const time = (x) => (!x ? "done" : v.save ? `${Math.ceil(x / v.save)} months` : "never");
      return {
        stats: [stat(v.method === "own" ? "Your months" : "Suggested months", `${Math.round(m * 10) / 10} months`), stat("Fully funded target", money(target), "good"), stat("Still to save", money(need), need ? "bad" : "good"), stat("Time to get there", time(need))],
        body: bars([{ label: `Smallest (${lo} months)`, value: v.spend * lo }, { label: `You (${Math.round(m * 10) / 10} months)`, value: target, color: "var(--citrus)" }, { label: `Largest (${hi} months)`, value: v.spend * hi, color: "var(--ink-muted)" }, { label: "Saved so far", value: v.saved, color: "var(--success)" }]) +
          `<p class="muted small">${v.starter ? `Starter fund of ${money(v.starter)}: ${toStarter ? `${money(toStarter)} to go, about ${time(toStarter)}` : "reached"}. ` : ""}In the course, step one after graduating is a $1,000 starter fund; the fully funded fund (3 to 24 months of spending) comes after paying off all debt except the mortgage. Where you land depends on how risky your job is, how fast you could find a similar one and how volatile your income is. The questions spread you evenly across the range; choose your own number if your situation says otherwise.</p>`,
      };
    },
  },
  networth: {
    keywords: ["net worth", "balance sheet", "assets", "liabilities"],
    inputs: [
      ["assets", "What you own", [["Cash", 500, "liquid"], ["Chequing account", 3500, "liquid"], ["Car", 1000, "household"], ["Furniture", 1000, "household"], ["Investments", 3000, "investment"]],
        { list: [["name", "Asset", { text: 1 }], ["amount", "Value", { pre: "$" }], ["kind", "Type", { choices: [["liquid", "Liquid"], ["household", "Household"], ["investment", "Investment"]] }]], add: ["", 0, "liquid"] }],
      ["debts", "What you owe", [["Credit card", 2000]], { list: [["name", "Liability", { text: 1 }], ["amount", "Balance", { pre: "$" }]], add: ["", 0] }]],
    compute(v) {
      const by = (k) => total(v.assets.filter((a) => a.kind === k)), assets = total(v.assets), liab = total(v.debts), nw = assets - liab;
      return {
        stats: [stat("Total assets", money(assets)), stat("Total liabilities", money(liab)), stat("Net worth", money(nw), nw < 0 ? "bad" : "good")],
        body: bars([{ label: "Liquid assets", value: by("liquid") }, { label: "Household assets", value: by("household"), color: "var(--ink-muted)" }, { label: "Investment assets", value: by("investment"), color: "var(--success)" }, { label: "Liabilities", value: liab, color: "var(--danger)" }]) +
          (v.debts.length ? `<h4 class="tsub">What you owe</h4>${bars(v.debts.map((d, i) => ({ label: nameOf(d, i, "Debt"), value: d.amount, color: "var(--danger)" })))}` : "") +
          `<p class="muted small">The starting numbers are Rhea Kennedy's from the textbook: $9,000 of assets less a $2,000 credit card gives a $7,000 net worth. Add, rename or remove anything to make it yours.</p>`,
      };
    },
  },
  pizza: {
    keywords: ["cut investing", "pizza", "$250", "shortfall"],
    inputs: [["monthly", "Amount you'd otherwise cut, per month", 250, { pre: "$" }], ["start", "Already invested", 0, { pre: "$" }], ["years", "Years", 40], ["ret", "Annualized return", 10, RET]],
    compute(v) {
      const r = C.monthlySavings(v.monthly, v.ret / 100, v.years, [], v.start);
      return {
        stats: [stat("You put in", money(r.contributed)), stat("It grows to", money(r.final), "good"), stat("Growth", money(r.final - r.contributed))],
        body: line([{ name: "Balance", points: [[0, v.start], ...r.series.map((s) => [s.year, s.balance])] }, { name: "Money you put in", points: [[0, v.start], ...r.series.map((s) => [s.year, s.contributed])], color: "var(--ink-muted)", dash: 1 }]) +
          `<p class="muted small">Short each month? You can cut spending or raise income. Cutting your investing is the costly choice; a couple of nights delivering pizza is the lecture's alternative to cutting $250. The slide leaves the answer for class, so this shows the math.</p>`,
      };
    },
  },
  tax: {
    keywords: ["income tax", "tax bracket", "marginal tax", "average tax", "marginal rate", "average rate"],
    inputs: [["income", "Income", 130000, { pre: "$" }], ["deduct", "Deductions (RRSP, union dues, child care...)", 0, { pre: "$" }], ["credits", "Non-refundable credit amounts (basic personal amount, tuition...)", 0, { pre: "$" }],
      ["fed", "Federal brackets", (F) => bracketRows(F.federal_brackets), { list: BRACKET_COLS, add: ["", 0], adv: 1 }],
      ["provName", "Province or territory", "Ontario", { text: 1, adv: 1 }],
      ["prov", "Provincial brackets", (F) => bracketRows(F.ontario_brackets), { list: BRACKET_COLS, add: ["", 0], adv: 1 }]],
    compute(v) {
      // Like the slides, each bracket's tax is rounded down to the dollar before adding (gives $24,143 and $10,131 at $130,000).
      const whole = (t) => { t.parts.forEach((p) => { p.amount = Math.floor(p.amount); }); t.total = t.parts.reduce((x, p) => x + p.amount, 0); return t; };
      const fb = toBrackets(v.fed), pb = toBrackets(v.prov), prov = (v.provName || "").trim() || "Provincial";
      const taxable = Math.max(0, v.income - v.deduct);
      const fed = whole(C.bracketTax(taxable, fb)), on = whole(C.bracketTax(taxable, pb));
      const cf = Math.min(fed.total, v.credits * Math.min(...fb.rates)), cp = Math.min(on.total, v.credits * Math.min(...pb.rates));
      const nf = fed.total - cf, np = on.total - cp, tot = nf + np;
      const rows = (t, name) => t.parts.filter((p) => p.taxed > 0).map((p) => [name, `${money(p.from)} to ${isFinite(p.to) ? money(p.to) : "and up"}`, pct(p.rate, 2), money(p.amount)]);
      const credit = v.credits ? [["Federal", `Less credits: ${money(v.credits)} × ${pct(Math.min(...fb.rates), 2)}`, "", `(${money(cf)})`], [prov, `Less credits: ${money(v.credits)} × ${pct(Math.min(...pb.rates), 2)}`, "", `(${money(cp)})`]] : [];
      return {
        stats: [stat("Federal tax", money(nf)), stat(`${prov} tax`, money(np)), stat("Marginal rate", pct(fed.marginal + on.marginal, 2), "bad"), stat("Average rate", pct(v.income ? tot / v.income : 0, 2), "good")],
        body: (v.deduct ? `<p class="small">Taxed on ${money(taxable)} after ${money(v.deduct)} of deductions.</p>` : "") +
          table(["Level", "Bracket", "Rate", "Tax"], [...rows(fed, "Federal"), ...rows(on, prov), ...credit, ["<b>Total</b>", "", "", `<b>${money(tot)}</b>`]]) +
          `<p class="muted small">Marginal rate: what your next dollar is taxed. Average rate: total tax divided by income. Deductions come off your income at your marginal rate; non-refundable credits are worth the credit amount times the lowest rate (15% federal, 5.05% Ontario), which is why deductions are worth more. At $130,000 with no deductions or credits the slides show $24,143 federal (18.57%) and $10,131 Ontario (7.79%). Edit the brackets under Rules and assumptions for another year or province.</p>`,
      };
    },
  },
  rrsp: {
    keywords: ["rrsp", "contribution room", "tax refund", "deduction"],
    inputs: [["last", "Last year's earned income", 100000, { pre: "$" }], ["carry", "Unused room from past years", 0, { pre: "$" }], ["income", "This year's taxable income", 100000, { pre: "$" }], ["contrib", "RRSP contribution", 15000, { pre: "$" }],
      ["roomPct", "New room each year", (F) => pc(F.rrsp_room_pct), { post: "% of earned income", adv: 1 }], ["roomMax", "Up to a maximum of", (F) => F.rrsp_max, { pre: "$", adv: 1 }]],
    compute(v, F) {
      const fresh = C.rrspRoom(v.last, { rrsp_room_pct: v.roomPct / 100, rrsp_max: v.roomMax }), room = fresh + v.carry, r = C.rrspRefund(v.income, v.contrib, F);
      return {
        stats: [stat("Room available", money(room)), stat("Taxed on", money(r.taxableAfter)), stat("Tax saved", money(r.saved), "good"), stat("Saved per $1", money(v.contrib ? r.saved / v.contrib : 0, true))],
        body: `${v.contrib > room ? `<p>${yesNo(false, "", `Over your room by ${money(v.contrib - room)}`)} <span class="muted small">Over-contributions above a $2,000 buffer are penalized.</span></p>` : ""}` +
          bars([{ label: "Tax without the RRSP", value: r.before, color: "var(--danger)" }, { label: "Tax with the RRSP", value: r.after }, { label: "Saved (your refund)", value: r.saved, color: "var(--success)" }]) +
          `<p class="muted small">New room is ${v.roomPct}% of last year's earned income, up to ${money(v.roomMax)} (the course's 2026 figures are 18% and $33,810), plus unused room carried forward until 71. Every dollar you contribute is deducted, so with $100,000 of income and $15,000 in the RRSP you're taxed on $85,000. Uses the course's federal and Ontario brackets, before credits.</p>`,
      };
    },
  },
  rrsptfsa: {
    keywords: ["rrsp or tfsa", "rrsp vs tfsa", "tfsa vs rrsp", "rrsp and tfsa", "difference between a tfsa and an rrsp"],
    inputs: [["amount", "Money before tax", 10000, { pre: "$" }], ["now", "Your tax rate now", 30, { post: "%" }], ["later", "Your tax rate when you withdraw", 20, { post: "%" }], ["ret", "Annual return", 6, RET], ["years", "Years invested", 30]],
    compute(v) {
      const r = C.rrspVsTfsa(v.amount, v.now / 100, v.later / 100, v.ret / 100, v.years), win = Math.abs(r.rrsp - r.tfsa) < 1 ? "Tie" : r.rrsp > r.tfsa ? "RRSP" : "TFSA";
      return {
        stats: [stat("RRSP, after tax on withdrawal", money(r.rrsp)), stat("TFSA, tax paid up front", money(r.tfsa)), stat("Keeps more", win, "good")],
        body: bars([{ label: "RRSP", value: r.rrsp }, { label: "TFSA", value: r.tfsa, color: "var(--citrus)" }]) +
          table(["", "RRSP", "TFSA"], [["Contributions deductible?", "Yes", "No"], ["Withdrawals taxed?", "Yes, as income", "No"], ["Room back after withdrawing?", "No (except HBP/LLP)", "Yes, the next year"], ["Who can open", "Earned income, 71 or younger", "Residents 18 or older"]]) +
          `<p class="muted small">The RRSP invests the full pre-tax amount and taxes it on the way out; the TFSA invests what's left after tax and never taxes it again. If your rate is the same now and later they tie; a lower rate in retirement favours the RRSP, a higher one the TFSA.</p>`,
      };
    },
  },
  tfsa: {
    keywords: ["tfsa", "tax-free savings", "compound", "$7,000"],
    inputs: [["start", "Already in your TFSA", 0, { pre: "$" }], ["annual", "Invest each year", (F) => F.tfsa_annual, { pre: "$" }], ["ret", "Return", (F) => pc(F.equity_return), RET], ["infl", "Less inflation", (F) => pc(F.inflation_tfsa), RET], ["years", "Years", 47]],
    compute(v) {
      const r = C.tfsaGrowth(v.annual, v.ret / 100, v.infl / 100, Math.round(v.years), v.start), n = r.series.length;
      const marks = [...new Set([1, 2, 3, 4, 5, 6].map((k) => Math.round(n * k / 6)).filter((y) => y >= 1))];
      return {
        stats: [stat("You put in", money(r.contributed)), stat(`After ${n} years`, money(r.final), "good"), stat("Tax on the growth", "$0")],
        body: line([{ name: "TFSA (today's dollars)", points: [[0, v.start], ...r.series.map((s) => [s.year, s.balance])] }, { name: "Money you put in", points: [[0, v.start], ...r.series.map((s) => [s.year, s.contributed])], color: "var(--ink-muted)", dash: 1 }]) +
          (marks.length ? table(["Years", "Balance"], marks.map((y) => [y, money(r.series[y - 1].balance)])) : "") +
          `<p class="muted small">Contributions go in at the start of each year and grow at the return less inflation, so the balance is in today's dollars. The lecture's table: $7,000 a year, all equity, 10% long-term return less 2% inflation, from age 18. It reaches about $110,000 after 10 years and $3,424,000 by 65.</p>`,
      };
    },
  },
  resp: {
    keywords: ["resp", "cesg", "education savings", "grant"],
    inputs: [["start", "Already in the RESP", 0, { pre: "$" }], ["annual", "You contribute each year", 2500, { pre: "$" }], ["years", "Years", 17], ["ret", "Annual return", 5, RET],
      ["grantPct", "Grant rate", (F) => pc(F.cesg_rate), { post: "% of contributions", adv: 1 }], ["grantYear", "Grant limit per year", (F) => F.cesg_max_year, { pre: "$", adv: 1 }],
      ["grantLife", "Grant limit per child, lifetime", (F) => F.cesg_lifetime, { pre: "$", adv: 1 }], ["contribLife", "Contribution limit per child, lifetime", (F) => F.resp_lifetime, { pre: "$", adv: 1 }]],
    compute(v) {
      const r = C.resp(v.annual, Math.round(v.years), v.ret / 100, { cesg_rate: v.grantPct / 100, cesg_max_year: v.grantYear, cesg_lifetime: v.grantLife, resp_lifetime: v.contribLife }, v.start);
      const best = v.grantPct ? v.grantYear / (v.grantPct / 100) : 0;
      return {
        stats: [stat("You contribute", money(r.totalContrib)), stat("Free grant (CESG)", money(r.totalGrant), "good"), stat("RESP at the end", money(r.final))],
        body: line([{ name: "RESP balance", points: [[0, v.start], ...r.rows.map((x) => [x.year, x.balance])] }, { name: "Grant so far", points: [[0, 0], ...r.rows.map((x, i) => [x.year, r.rows.slice(0, i + 1).reduce((a, b) => a + b.grant, 0)])], color: "var(--success)" }]) +
          `<p class="muted small">The government adds ${v.grantPct}% of what you put in each year, up to ${money(v.grantYear)} a year${best ? ` (that's what ${money(best)} earns)` : ""} and ${money(v.grantLife)} per child over a lifetime. You can contribute up to ${money(v.contribLife)} per child. The course's figures: 20%, $500, $7,200 and $50,000.</p>`,
      };
    },
  },
  capgain: {
    keywords: ["capital gain", "adjusted cost base", "acb", "selling shares"],
    inputs: [["lots", "Shares you bought", [[100, 6836.99], [100, 6120.99]], { list: [["shares", "Shares"], ["cost", "Total cost incl. commission", { pre: "$" }]], add: [0, 0] }],
      ["sold", "Shares sold", 150], ["price", "Sale price per share", 73.74, { pre: "$" }], ["costs", "Costs to sell", 9.99, { pre: "$" }], ["rate", "Your marginal tax rate", 30, { post: "%" }],
      ["incl", "Share of the gain that's taxable", (F) => pc(F.capital_gain_inclusion), { post: "%", adv: 1 }]],
    compute(v) {
      const owned = total(v.lots, "shares"), r = C.capitalGain({ lots: v.lots, sold: v.sold, price: v.price, costs: v.costs }, { capital_gain_inclusion: v.incl / 100 });
      return {
        stats: [stat(r.gain < 0 ? "Capital loss" : "Capital gain", money(r.gain, true), r.gain < 0 ? "bad" : "good"), stat(`Taxable (${v.incl}%)`, money(r.taxable, true)), stat("Rough tax", money(Math.max(0, r.taxable) * v.rate / 100))],
        body: (v.sold > owned ? `<p>${yesNo(false, "", `You only own ${owned} shares`)}</p>` : "") +
          table(["Step", "Amount"], [["Proceeds from sale", money(r.proceeds, true)], [`Less adjusted cost base (average ${money(r.avgCost, true)} a share × ${v.sold})`, `(${money(r.acb, true)})`], ["Less costs to sell", `(${money(v.costs, true)})`], [`<b>Capital ${r.gain < 0 ? "loss" : "gain"}</b>`, `<b>${money(r.gain, true)}</b>`], [`× ${v.incl}% = taxable capital ${r.gain < 0 ? "loss" : "gain"}`, money(r.taxable, true)]]) +
          `<p class="muted small">Add a row for every purchase. The cost base is the average cost of all shares you hold, commissions included. The lecture's TD example: two lots of 100 shares, 150 sold at $73.74, giving a $1,332.52 gain and $666.26 taxable. A capital loss can offset gains in the previous 3 years or any future year.</p>`,
      };
    },
  },
  mortgage: {
    keywords: ["mortgage", "amortization", "amortisation", "mortgage payment"],
    inputs: [["p", "Mortgage amount", 500000, { pre: "$" }], ["rate", "Interest rate", 5, { post: "%" }], ["years", "Amortization", 25, { post: "yrs" }], ["extra", "Extra toward principal each month", 0, { pre: "$" }],
      ["comp", "Interest compounds", "2", { choices: COMP, adv: 1 }]],
    compute(v) {
      const comp = +v.comp, years = Math.max(1, v.years), m = C.mortgage(v.p, v.rate / 100, years, 12, comp, v.extra), saved = m.interest - m.interestPaid;
      const ams = [...new Set([30, 25, 20, 15, 10, 5, Math.round(years)])].filter((y) => y > 0).sort((a, b) => b - a);
      return {
        stats: [stat("Monthly payment", money(m.payment + v.extra)), stat("Total interest", money(v.extra ? m.interestPaid : m.interest), "bad"), ...(v.extra ? [stat("Paid off in", yrs(m.years), "good"), stat("Interest saved by the extra", money(saved), "good")] : [stat("Total paid", money(m.total))])],
        body: line([{ name: "Balance owing", points: m.balances.map((b, i) => [i, b]) }]) +
          table(["Amortization", "Monthly payment", "Total interest"], ams.map((y) => { const x = C.mortgage(v.p, v.rate / 100, y, 12, comp); return [`${y} years`, money(x.payment), money(x.interest)]; })) +
          `<p class="muted small">Canadian fixed-rate mortgages compound twice a year, which is why this matches the slide exactly: $500,000 at 5% costs $2,908 a month and $372,409 of interest over 25 years, but $460,645 over 30. Any extra you pay goes straight to principal.</p>`,
      };
    },
  },
  frequency: {
    keywords: ["bi-weekly", "biweekly", "payment frequency", "accelerated"],
    inputs: [["p", "Mortgage amount", 500000, { pre: "$" }], ["rate", "Interest rate", 5, { post: "%" }], ["years", "Original amortization", 25, { post: "yrs" }], ["comp", "Interest compounds", "2", { choices: COMP, adv: 1 }]],
    compute(v) {
      const f = C.frequencies(v.p, v.rate / 100, Math.max(1, v.years), +v.comp), base = f[0].interest;
      return {
        stats: [stat("Accelerated bi-weekly pays off in", yrs(f[2].years), "good"), stat("Interest saved vs monthly", money(base - f[2].interest), "good")],
        body: table(["Frequency", "Payment", "Paid off in", "Total interest"], f.map((x) => [x.label, money(x.payment), yrs(x.years), money(x.interest)])) +
          line(f.map((x) => ({ name: x.label, points: x.balances.map((b, i) => [i, b]) }))) +
          `<p class="muted small">"Accelerated" means half the monthly payment every two weeks: 26 half-payments is 13 monthly payments a year instead of 12. That extra month goes straight to principal. Semi-monthly is just the same money split in two, so it saves almost nothing. The slide shows 21.5 years and $310,238; small differences come from rounding.</p>`,
      };
    },
  },
  cmhc: {
    keywords: ["cmhc", "down payment", "mortgage insurance", "default insurance"],
    inputs: [["price", "House price", 650000, { pre: "$" }], ["down", "Your down payment", 40000, { pre: "$" }],
      ["low", "Minimum down on the first part", (F) => pc(F.cmhc_down.low), { post: "%", adv: 1 }], ["first", "First part is up to", (F) => F.cmhc_down.first, { pre: "$", adv: 1 }],
      ["high", "Minimum down on the rest", (F) => pc(F.cmhc_down.high), { post: "%", adv: 1 }],
      ["tiers", "Insurance premiums", (F) => F.cmhc_premiums.map((t) => [pc(t.below), pc(t.rate)]), { list: [["below", "Down payment under", { post: "%" }], ["rate", "Premium", { post: "%" }]], add: [0, 0], adv: 1 }]],
    compute(v) {
      const F = { cmhc_down: { low: v.low / 100, first: v.first, high: v.high / 100 }, cmhc_premiums: v.tiers.map((t) => ({ below: t.below / 100, rate: t.rate / 100 })) };
      const r = C.cmhc(v.price, v.down, F);
      const cuts = [...new Set(v.tiers.map((t) => t.below))].filter((b) => b > 0).sort((a, b) => a - b);
      const opts = [["Minimum", r.minDown], ...cuts.map((b) => [`${b}%`, v.price * b / 100])].map(([l, d]) => { const x = C.cmhc(v.price, d, F); return [`${l} (${money(d)})`, pct(x.rate, 2), money(x.premium), money(d + x.premium)]; });
      return {
        stats: [stat("Minimum down payment", money(r.minDown)), stat("Your down payment", pct(r.pct), r.ok ? "" : "bad"), stat("Insurance added", money(r.premium), r.premium ? "bad" : "good"), stat("Mortgage incl. insurance", money(r.mortgage))],
        body: (r.ok ? "" : `<p>${yesNo(false, "", "Below the minimum down payment")}</p>`) +
          table(["Down payment", "Premium rate", "Insurance", "Down + insurance"], opts) +
          `<p class="muted small">The course's rules: minimum down is 5% of the first $500,000 and 10% of the rest ($40,000 on a $650,000 house). Under 20% down, default insurance is added to the mortgage. The premium rates (4.0%, 3.1%, 2.8%) are the ones behind the slide's $24,400, $18,135 and $15,470. Change any of them under Rules and assumptions.</p>`,
      };
    },
  },
  debt: {
    keywords: ["snowball", "avalanche", "pay off debt", "debt repayment", "doug"],
    inputs: [
      ["debts", "Your debts", [["OSAP", 40000, 6.5, 500], ["VISA", 4000, 18, 160], ["Sister", 1000, 0, 50], ["Line of credit", 2500, 5, 47], ["Car", 12500, 0.9, 175]],
        { list: [["name", "Debt", { text: 1 }], ["balance", "Balance", { pre: "$" }], ["rate", "Rate", { post: "%" }], ["payment", "Payment", { pre: "$" }]], add: ["", 0, 0, 0] }],
      ["extra", "Extra you can add each month", 0, { pre: "$" }]],
    compute(v) {
      const debts = v.debts.map((d, i) => ({ name: nameOf(d, i, "Debt"), balance: d.balance, rate: d.rate / 100, payment: d.payment })).filter((d) => d.balance > 0);
      if (!debts.length) return { stats: [stat("Debt-free", "now", "good")], body: `<p class="muted">Add a debt to compare the two methods.</p>` };
      const s = C.debtPayoff(debts, "snowball", v.extra), a = C.debtPayoff(debts, "avalanche", v.extra), n = C.debtPayoff(debts, "none", 0);
      const when = (r, d) => (r.paidOff[d] ? yrs(r.paidOff[d] / 12) : "never"), done = (r) => (r.stuck ? "never" : yrs(r.months / 12));
      const stuck = debts.filter((d) => d.payment <= d.balance * d.rate / 12).map((d) => d.name);
      return {
        stats: [stat("Snowball: debt-free in", done(s)), stat("Avalanche: debt-free in", done(a)), stat("Interest, snowball", money(s.interest)), stat("Interest, avalanche", money(a.interest), "good")],
        body: (stuck.length ? `<p>${yesNo(false, "", `Payment doesn't cover the interest: ${stuck.join(", ")}`)}</p>` : "") +
          table(["Debt", "Order: snowball", "Order: avalanche", "Paid off: snowball", "Paid off: avalanche", "No rollover"], debts.map((d) => [esc(d.name), s.order.indexOf(d.name) + 1, a.order.indexOf(d.name) + 1, when(s, d.name), when(a, d.name), when(n, d.name)])) +
          line([{ name: "Snowball", points: s.series.map((b, i) => [i / 12, b]) }, { name: "Avalanche", points: a.series.map((b, i) => [i / 12, b]), color: "var(--citrus)" }, { name: "Minimums only", points: n.series.map((b, i) => [i / 12, b]), color: "var(--ink-muted)", dash: 1 }]) +
          `<p class="muted small">Add, rename or remove debts; give each a different name. Snowball: smallest balance first, for quick wins. Avalanche: highest interest rate first, which costs the least interest. In both, when a debt is gone its payment rolls onto the next one; that's what pays Doug's VISA off about 30% faster in the lecture. The slide leaves the sister's payment as "???", so it starts at $50 here.</p>`,
      };
    },
  },
  car: {
    keywords: ["car", "depreciation", "credit score", "credit card", "buy used"],
    inputs: [["price", "New car price", 66000, { pre: "$" }], ["drop", "Value lost each year (the last rate repeats)", [[25], [15]], { list: [["rate", "Lost that year", { post: "%" }]], add: [15] }],
      ["used", "Buying used: car's age", 2, { post: "yrs" }], ["years", "Years to chart", 6, { post: "yrs" }],
      ["pay", "Take-home pay per month", 4000, { pre: "$" }], ["costs", "All car costs per month (payment, fuel, insurance, repairs)", 900, { pre: "$" }],
      ["tmax", "Transportation should be at most", (F) => pc(F.transport_max_pct), { post: "% of income", adv: 1 }]],
    compute(v, F) {
      const n = Math.max(1, Math.min(C.MAX_YEARS, Math.round(Math.max(v.years, v.used)))), vals = C.carValues(v.price, v.drop.map((d) => d.rate / 100), n);
      const age = Math.min(Math.round(v.used), n), usedPrice = vals[age], share = v.pay ? v.costs / v.pay : 0, ok = share <= v.tmax / 100;
      return {
        stats: [stat("Worth after 1 year", money(vals[1])), stat(`Worth after ${age} years`, money(usedPrice)), stat(`Saved buying ${age} years used`, `${money(v.price - usedPrice)} (${pct(v.price ? 1 - usedPrice / v.price : 0, 0)})`, "good"), stat("Car costs vs pay", pct(share), ok ? "good" : "bad")],
        body: `<p>${yesNo(ok, `Within the ${v.tmax}% transportation rule`, `Over the ${v.tmax}% rule by ${money(v.costs - v.pay * v.tmax / 100)} a month`)}</p>` +
          bars(vals.map((x, y) => ({ label: y ? `After ${y} year${y > 1 ? "s" : ""}` : "New price", value: x, color: y === 0 ? "var(--ink-muted)" : y === age ? "var(--success)" : undefined }))) +
          `<h4 class="tsub">What makes up a credit score</h4>` + bars(F.credit_weights.map(([l, w]) => ({ label: l, value: w })), (x) => x + "%") +
          `<p class="muted small">Cars lose 20 to 30% in year one and another 15% in year two, so a two-year-old car saves about 35% (about $23,000 on the average $66,000 new car). Never miss a payment, even by a day: payment history is 35% of your score. And people spend about 20% more paying with plastic than with cash.</p>`,
      };
    },
  },
  fees: {
    keywords: ["mer", "fees", "management expense", "mutual fund", "realized return"],
    inputs: [["start", "Starting amount", 10000, { pre: "$" }], ["monthly", "Added each month", 500, { pre: "$" }], ["years", "Years", 40],
      ["mix", "What you hold", [["Stocks", 60, 10], ["Bonds", 40, 6.5]], { list: [["name", "Holding", { text: 1 }], ["weight", "Share", { post: "%" }], ["ret", "Return", RET]], add: ["", 0, 5] }],
      ["fee", "Fees (MER)", 2, { post: "%" }]],
    compute(v) {
      const w = total(v.mix, "weight"), mix = v.mix.map((h) => [w ? h.weight / w : 0, h.ret / 100]);
      const p = C.portfolio(mix, v.fee / 100), g = C.growthCompare(v.start, v.monthly, p.gross, v.fee / 100, Math.max(1, Math.round(v.years)));
      return {
        stats: [stat("Portfolio return", pct(p.gross, 2)), stat("After fees", pct(p.net, 2)), stat("Fees cost you", money(g.lost), "bad"), stat("Share of your money lost", pct(g.noFee ? g.lost / g.noFee : 0, 0), "bad")],
        body: (v.mix.length && Math.abs(w - 100) > 0.01 ? `<p>${yesNo(false, "", `Your shares add up to ${Math.round(w * 100) / 100}%, so they're scaled to 100%`)}</p>` : "") +
          line([{ name: "No fee", points: g.series.map((s) => [s.year, s.noFee]) }, { name: `With ${v.fee}% fee`, points: g.series.map((s) => [s.year, s.withFee]), color: "var(--danger)" }]) +
          `<p class="muted small">Your return is each holding's return times its share. The lecture's example: 60% stocks at 10% and 40% bonds at 6.5% earn 8.6%; a 2% fee leaves 6.6%. Mutual funds charge about 2.5% on average. A small yearly percentage compounds into a large share of your money over decades.</p>`,
      };
    },
  },
  early: {
    keywords: ["start early", "ben", "arthur", "alex", "salma", "early investing", "time value"],
    inputs: [
      ["people", "Investors (deposit at the start of each year)", [["Ben", 2000, 19, 26], ["Arthur", 2000, 27, 65]],
        { list: [["name", "Name", { text: 1 }], ["amount", "Per year", { pre: "$" }], ["from", "From age"], ["to", "To age"]], add: ["", 2000, 25, 65] }],
      ["end", "Compare at age", 65], ["ret", "Return (100% equity)", 10, RET],
      ["monthly", "Monthly deposit (Alex and Salma)", 200, { pre: "$" }], ["ret2", "Their return", 6, RET], ["from2", "They start at age", 22], ["to2", "Until age", 65],
      ["wds", "Salma's withdrawals", [[32, 15000]], { list: [["age", "At age"], ["amount", "Amount", { pre: "$" }]], add: [40, 5000] }]],
    compute(v) {
      const end = Math.round(v.end), ppl = v.people.map((x, i) => ({ name: nameOf(x, i, "Investor"), from: Math.round(x.from), to: Math.min(Math.round(x.to), end), amount: x.amount }));
      const res = ppl.map((x) => ({ ...x, r: C.yearlyByAge(x.amount, v.ret / 100, x.from, x.to, end) })).filter((x) => x.r.series.length);
      const from2 = Math.round(v.from2), years = Math.max(1, Math.round(v.to2) - from2);
      const wd = v.wds.filter((w) => w.age > from2 && w.age <= from2 + years).map((w) => ({ month: Math.round((w.age - from2) * 12), amount: w.amount }));
      const alex = C.monthlySavings(v.monthly, v.ret2 / 100, years), salma = C.monthlySavings(v.monthly, v.ret2 / 100, years, wd);
      const best = res.length ? res.reduce((a, b) => (b.r.final > a.r.final ? b : a)) : null;
      return {
        stats: [...res.map((x) => stat(`${x.name} at ${end} (put in ${money(Math.max(0, x.r.contributed))})`, money(x.r.final), x === best && res.length > 1 ? "good" : "")), stat(`Alex at ${from2 + years}`, money(alex.final)), stat(`Salma at ${from2 + years}`, money(salma.final), wd.length ? "bad" : "")],
        body: line(res.map((x, i) => ({ name: `${x.name} (${x.from} to ${x.to})`, points: x.r.series.map((s) => [s.age, s.balance]), color: SERIES[i % SERIES.length] })), { x: "Age" }) +
          line([{ name: "Alex", points: alex.series.map((s) => [from2 + s.year, s.balance]) }, { name: "Salma", points: salma.series.map((s) => [from2 + s.year, s.balance]), color: "var(--danger)" }], { x: "Age" }) +
          `<p class="muted small">Add as many investors as you like, each with their own ages. In the lecture, Ben invests $16,000 from 19 to 26 and stops; Arthur invests $78,000 from 27 to 65. At the 10% long-term equity return, Ben ends with more. Alex and Salma each save $200 a month from 22 at 6%; Salma's $15,000 car withdrawal at 32 costs her more than $100,000 by 65.</p>`,
      };
    },
  },
  bond: {
    keywords: ["bond", "coupon", "interest rate risk", "dividend yield"],
    inputs: [["face", "Bond face value", 1000, { pre: "$" }], ["coupon", "Coupon rate", 5, { post: "%" }], ["market", "Rate the market wants now", 6, { post: "%" }], ["years", "Years to maturity", 10],
      ["freq", "Coupon paid", "1", { choices: [["1", "Once a year"], ["2", "Twice a year"], ["4", "Four times a year"], ["12", "Monthly"]] }],
      ["div", "Dividend per payment", 1.02, { pre: "$" }], ["price", "Share price", 82.74, { pre: "$" }], ["per", "Payments per year", 4]],
    compute(v) {
      const k = +v.freq, n = Math.max(1, v.years), price = C.bondPrice(v.face, v.coupon / 100, v.market / 100, n, k), y = v.price ? C.dividendYield(v.div, v.price, v.per) : { period: 0, annual: 0 };
      const lo = Math.min(100, Math.max(0.5, Math.floor(Math.min(v.coupon, v.market)) - 4)), hi = Math.min(lo + 40, Math.ceil(Math.max(v.coupon, v.market)) + 4);  // at most 81 points
      const curve = []; for (let m = lo; m <= hi; m += 0.5) curve.push([m, C.bondPrice(v.face, v.coupon / 100, m / 100, n, k)]);
      return {
        stats: [stat("Your bond sells for", money(price, true), price < v.face - 0.005 ? "bad" : "good"), stat(price < v.face - 0.005 ? "Discount" : price > v.face + 0.005 ? "Premium" : "At par", money(Math.abs(v.face - price), true)), stat("Dividend yield per payment", pct(y.period, 2)), stat("Dividend yield per year", pct(y.annual, 2))],
        body: line([{ name: "Bond price", points: curve }], { x: "Market rate %", fmt: (x) => money(x, true) }) +
          `<p class="muted small">The lecture: you hold a $1,000 bond paying 5% for 10 years. If similar bonds now pay 6%, nobody pays $1,000 for yours; you sell below face value. Rates and bond prices move in opposite directions. Dividend yield is the dividend over today's price: TD's $1.02 quarterly over $82.74 is 1.23% a quarter, about 4.92% a year.</p>`,
      };
    },
  },
  life: {
    keywords: ["life insurance", "term insurance", "whole life", "term vs whole"],
    inputs: [["income", "Your annual income", 80000, { pre: "$" }], ["lo", "Income method: low multiple", (F) => F.life_income_multiple[0], { post: "× income" }], ["hi", "Income method: high multiple", (F) => F.life_income_multiple[1], { post: "× income" }],
      ["needs", "Budget method: what your family would need", [["Pay off the mortgage and debts", 300000], ["Children's education", 80000], ["Living costs while they adjust", 250000]],
        { list: [["name", "Need", { text: 1 }], ["amount", "Amount", { pre: "$" }]], add: ["", 0] }],
      ["have", "Budget method: what's already there", [["Savings and investments", 40000], ["Group insurance at work", 160000]], { list: [["name", "Resource", { text: 1 }], ["amount", "Amount", { pre: "$" }]], add: ["", 0] }],
      ["ret", "Return on the invested difference", 10, RET], ["end", "Grow it until age", 65],
      ["term", "Term premiums for $1M (the slide's quotes)", (F) => F.term_costs.map((r) => [...r]), { list: [["ages", "Ages", { text: 1 }], ["monthly", "Monthly", { pre: "$" }], ["annual", "Per year", { pre: "$" }], ["years", "Years"]], add: ["", 0, 0, 5], adv: 1 }],
      ["diff", "Whole life minus term, per month", (F) => F.term_vs_whole.map((r) => [...r]), { list: [["from", "From age"], ["to", "To age"], ["diff", "Difference", { pre: "$" }]], add: [0, 0, 0], adv: 1 }]],
    compute(v) {
      const need = Math.max(0, total(v.needs) - total(v.have));
      const tc = C.termCost(v.term.map((r) => [esc(r.ages), r.monthly, r.annual, r.years])), tw = C.termVsWhole(v.diff.map((r) => [r.from, r.to, r.diff]), v.ret / 100, Math.round(v.end));
      return {
        stats: [stat(`Income method (${v.lo} to ${v.hi} ×)`, `${money(v.income * v.lo)} to ${money(v.income * v.hi)}`), stat("Budget method", money(need)), stat("Term premiums, total", money(tc.total)), stat(`Term + invest the difference, at ${Math.round(v.end)}`, money(tw.total), "good")],
        body: bars([{ label: "Income method, low", value: v.income * v.lo, color: "var(--ink-muted)" }, { label: "Income method, high", value: v.income * v.hi, color: "var(--ink-muted)" }, { label: "Budget method", value: need, color: "var(--citrus)" }]) +
          table(["Age", "Term, monthly", "Per year", "Years", "Total"], tc.rows.map((r) => [r.ages, money(r.monthly), money(r.annual), r.years, money(r.total)])) +
          table(["Age", "Whole minus term, monthly", "Invested for the period", `Grown to ${Math.round(v.end)}`], tw.rows.map((r) => [`${r.from} to ${r.to}`, money(r.diff), money(r.atEnd), money(r.at65)])) +
          `<p class="muted small">Life insurance exists to protect your dependants. The income method says 10 to 12 times income but ignores age and family; the budget method adds up living costs, future expenses and debts, less what's already there. The budget-method lines are example numbers, not from the slides: replace them with yours. Insure a stay-at-home partner too. The premiums and the whole-vs-term differences are the lecture's quotes (male, non-smoker) and can be changed under Rules and assumptions; investing the difference grows to about $3.2 million in the lecture's example.</p>`,
      };
    },
  },
  retire: {
    keywords: ["retirement", "withdrawal rate", "4% rule", "how much do i need", "nest egg"],
    inputs: [["after", "Monthly spending goal, after tax (today's $)", 12000, { pre: "$" }], ["tax", "Tax rate in retirement", 26, { post: "%" }], ["other", "CPP, OAS and pensions per month", 3000, { pre: "$" }],
      ["infl", "Inflation", (F) => pc(F.inflation_retirement), RET], ["years", "Years until retirement", 14], ["wd", "Withdrawal rate", 4, { post: "%" }],
      ["ret", "Expected return while saving", 8, RET], ["saved", "Already invested", 0, { pre: "$" }]],
    compute(v) {
      const wd = Math.max(0.1, v.wd) / 100, r = C.retirement({ afterTax: v.after, taxRate: Math.min(v.tax, 99) / 100, otherIncome: v.other, inflation: v.infl / 100, years: Math.round(v.years), withdrawal: wd, ret: v.ret / 100, saved: v.saved });
      return {
        stats: [stat("You need invested", money(r.target), "good"), stat("Invest each month", money(r.monthlyNeeded), "bad")],
        body: table(["Step", "Result"], [["1. Spending goal (after tax)", money(v.after) + " a month"], [`2. Before tax: ÷ (1 − ${v.tax}%)`, money(r.preTax) + " a month"], ["3. Less CPP, OAS, pensions", money(r.fromSavings) + " from your investments"],
          [`4. Inflate ${v.infl}% for ${Math.round(v.years)} years`, `${money(r.futureMonthly)} a month, ${money(r.annual)} a year`], [`5. ÷ ${pct(wd, 2)} withdrawal rate`, `<b>${money(r.target)}</b>`], ["6. Already invested, grown", money(r.grownSaved)], [`7. Monthly investment at ${v.ret}%`, `<b>${money(r.monthlyNeeded)}</b>`]]) +
          `<p class="muted small">The Part V example: $12,000 a month after tax at 26% tax (the slide rounds to $16,300), less $3,000 of CPP leaves $13,300, inflated at 2.5% for 14 years to $18,793, rounded up to $230,000 a year; ÷ 4% = $5,750,000. 4% lets you leave a legacy; 5 to 6% is the most you can safely take; staying in the 3 to 4% range with enough stocks works whether you choose fixed or flexible withdrawals.</p>`,
      };
    },
  },
};

// ---------- views ----------
async function toolsData() {
  if (T.course !== state.course) { T.data = await api(`/api/tools?${q(state.course)}`); T.course = state.course; }
  return T.data;
}
const toolId = () => (location.hash.startsWith("#tools/") ? decodeURIComponent(location.hash.slice(7)) : null);
const toolLabel = (d) => `<p class="tlabel small">${esc(d.label)}</p>`;

async function toolsView() {
  const d = await toolsData();
  if (!d.tools.length) {
    view.innerHTML = `<section class="ssa-card"><h2 class="ssa-card__title">Tools</h2><p class="muted">Calculators are built for courses whose figures have been checked against the slides. This course doesn't have any yet.</p></section>`;
    return;
  }
  const id = toolId();
  if (id && TOOLS[id]) return toolView(d, id);
  view.innerHTML = `<section class="sheet-head"><p class="eyebrow-sm">Learning tools</p><h2>Try the numbers yourself</h2>
      <p class="muted small">${d.tools.length} calculators and charts built from this course's slides. Each starts with the instructor's own example, so you can check it against the lecture, then change the inputs.</p>${toolLabel(d)}</section>
    ${d.groups.map((g, gi) => `<h3 class="group-title">${esc(g)}</h3><div class="tool-grid">${d.tools.filter((t) => t.group === gi && TOOLS[t.id]).map((t) =>
      `<a class="tool-card lift" href="#tools/${t.id}"><b>${esc(t.title)}</b><span>${esc(t.blurb)}</span></a>`).join("")}</div>`).join("")}`;
}

// ---------- inputs: plain fields, editable lists, and the "Rules and assumptions" section ----------
const defaultsFor = (tool, F) => Object.fromEntries(tool.inputs.map((i) => [i[0], typeof i[2] === "function" ? i[2](F) : i[2]]));
function control(o, def, attr) {
  if (o.choices) return `<select ${attr} class="ssa-select">${o.choices.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(def) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  if (o.text) return `<input ${attr} class="ssa-input" type="text" value="${esc(def ?? "")}">`;
  return `<span class="tinput">${o.pre ? `<i>${o.pre}</i>` : ""}<input ${attr} class="ssa-input" type="number" inputmode="decimal" step="any"${o.neg ? (o.post === "%" ? ' min="-100"' : "") : ' min="0"'}${o.post === "%" ? ' max="100"' : ""}${o.blank ? ' placeholder="no limit"' : ""} value="${def ?? ""}">${o.post ? `<i>${esc(o.post)}</i>` : ""}</span>`;
}
const rowHtml = (o, vals) => `<div class="trow">${o.list.map(([c, l, co = {}], j) => `<label class="field${co.text ? " field--wide" : co.choices ? " field--choice" : ""}"><span>${esc(l)}</span>${control(co, vals[j], `data-col="${c}"`)}</label>`).join("")}<button type="button" class="trow__del" aria-label="Remove this row" title="Remove this row">×</button></div>`;
function inputHtml([key, label, def, o = {}]) {
  if (o.list) return `<fieldset class="tlist" data-list="${key}"><legend>${esc(label)}</legend><div class="tlist__rows">${def.map((r) => rowHtml(o, r)).join("")}</div><button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" data-add="${key}">+ Add a row</button></fieldset>`;
  return `<label class="field"><span>${esc(label)}</span>${control(o, def, `data-key="${key}"`)}</label>`;
}
function fieldsHtml(tool, F) {
  const d = defaultsFor(tool, F), h = (i) => inputHtml([i[0], i[1], d[i[0]], i[3]]);
  const main = tool.inputs.filter((i) => !(i[3] && i[3].adv)), adv = tool.inputs.filter((i) => i[3] && i[3].adv);
  return main.map(h).join("") + (adv.length ? `<details class="tadv"><summary>Rules and assumptions</summary><p class="muted small">These start at the course's figures. Change them to try another year, province or rule.</p>${adv.map(h).join("")}</details>` : "");
}
function readNum(el, o = {}) {
  const raw = el.value.trim(), x = parseFloat(raw);
  if (raw === "" || !isFinite(x)) return o.blank ? null : 0;
  const y = o.post === "%" ? Math.min(100, Math.max(-100, x)) : x;  // a rate over 100% is a typo, and it breaks the growth math
  return o.neg ? y : Math.max(0, y);
}
function readValues(form, tool) {
  const v = {};
  for (const [key, , , o = {}] of tool.inputs) {
    if (o.list) {
      v[key] = [...form.querySelectorAll(`[data-list="${key}"] .trow`)].map((row) => Object.fromEntries(o.list.map(([c, , co = {}]) => {
        const el = row.querySelector(`[data-col="${c}"]`);
        return [c, co.text || co.choices ? el.value : readNum(el, co)];
      })));
    } else {
      const el = form.querySelector(`[data-key="${key}"]`);
      v[key] = o.choices || o.text ? el.value : readNum(el, o);
    }
  }
  return v;
}

function toolView(d, id) {
  const meta = d.tools.find((t) => t.id === id), tool = TOOLS[id];
  view.innerHTML = `<p class="small"><a href="#tools">← All tools</a></p>
    <section class="sheet-head"><p class="eyebrow-sm">${esc(d.groups[meta.group])}</p><h2>${esc(meta.title)}</h2><p class="muted small">${esc(meta.blurb)}</p>${toolLabel(d)}</section>
    <div class="tool-layout">
      <form class="ssa-card tool-inputs" id="toolForm" onsubmit="return false"><h3 class="ssa-card__title">Your numbers</h3><div id="toolFields" class="tool-fields">${fieldsHtml(tool, d.figures)}</div>
        <button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="toolReset">Back to the lecture example</button></form>
      <section class="ssa-card tool-out" aria-live="polite"><div id="toolOut"></div>
        <h4 class="tsub">From the slides</h4>${chips(meta.checks.map((c) => c.cite))}</section>
    </div>`;
  const form = $("#toolForm");
  const calc = () => {
    let out;
    try { out = tool.compute(readValues(form, tool), d.figures); } catch (e) { $("#toolOut").innerHTML = `<p class="status-err">Check your numbers: ${esc(e.message)}</p>`; return; }
    $("#toolOut").innerHTML = `<div class="tstats">${out.stats.map((s) => `<div class="tstat tstat--${s.tone || "plain"}"><span>${esc(s.label)}</span><b>${esc(s.value)}</b></div>`).join("")}</div>${out.body}`;
  };
  form.addEventListener("input", calc);
  form.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]"), del = e.target.closest(".trow__del");
    if (add) {
      const spec = tool.inputs.find((i) => i[0] === add.dataset.add)[3];
      const rows = add.parentElement.querySelector(".tlist__rows");
      rows.insertAdjacentHTML("beforeend", rowHtml(spec, spec.add));
      const first = rows.lastElementChild.querySelector("input, select");
      if (first) first.focus();
      calc();
    } else if (del) {
      const list = del.closest(".tlist"); del.closest(".trow").remove();
      const next = list.querySelector(".trow input, [data-add]"); if (next) next.focus();
      calc();
    }
  });
  $("#toolReset").addEventListener("click", () => {
    const open = $("#toolFields .tadv")?.open;
    $("#toolFields").innerHTML = fieldsHtml(tool, d.figures);
    if (open) $("#toolFields .tadv").open = true;
    calc();
  });
  calc();
}

// Tools that match a deck (for study sheets) or a question (for the assistant).
async function toolsForDeck(source) {
  const d = await toolsData().catch(() => ({ tools: [] }));
  const name = source.replace(/^MOS\d+_/, "").replace(/\.[a-z]+$/i, "");
  return d.tools.filter((t) => TOOLS[t.id] && t.decks.includes(name));
}
async function toolsForText(text) {
  const d = await toolsData().catch(() => ({ tools: [] }));
  const low = text.toLowerCase();
  return d.tools.filter((t) => TOOLS[t.id] && TOOLS[t.id].keywords.some((k) => low.includes(k))).slice(0, 2);
}
