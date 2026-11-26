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

// ---------- the tools: inputs [key, label, default, options] and a compute function ----------
const RISK = [["0", "Low"], ["1", "Medium"], ["2", "High"]];
const TOOLS = {
  budget: {
    keywords: ["budget", "15%", "transportation", "spending plan"],
    inputs: [["income", "Take-home pay per month", 4000, { pre: "$" }], ["housing", "Basic accommodation", 1200, { pre: "$" }], ["transport", "Transportation (car, fuel, insurance, repairs)", 500, { pre: "$" }],
      ["food", "Food, utilities, clothing", 700, { pre: "$" }], ["debt", "Debt payments", 300, { pre: "$" }], ["emergency", "Emergency fund", 200, { pre: "$" }],
      ["investing", "Investing (RRSP/TFSA)", 400, { pre: "$" }], ["life", "Nice house, nice car, life", 500, { pre: "$" }]],
    compute(v, F) {
      const parts = [["Accommodation", v.housing], ["Transportation", v.transport], ["Food, utilities, clothing", v.food], ["Debt", v.debt], ["Emergency fund", v.emergency], ["Investing", v.investing], ["Life", v.life]];
      const spent = parts.reduce((a, p) => a + p[1], 0), left = v.income - spent, chk = C.budgetCheck(v, F);
      return {
        stats: [stat("Left over each month", money(left), left < 0 ? "bad" : "good"), stat("Transportation", pct(chk.transportPct), chk.transportOk ? "good" : "bad"), stat("Investing", pct(chk.investPct), chk.investOk ? "good" : "bad")],
        body: `<p>${yesNo(chk.transportOk, "Transportation at or under 15%", "Transportation over 15%")} ${yesNo(chk.investOk, "Investing at least 10%", "Investing under 10%")} ${left < 0 ? yesNo(false, "", "Spending more than you earn") : ""}</p>
          ${bars(parts.map(([label, x], i) => ({ label: `${label} · ${v.income ? pct(x / v.income, 0) : "0%"}`, value: x, color: SERIES[i < 2 ? 0 : i < 3 ? 4 : i < 6 ? 2 : 1] })))}
          <p class="muted small">Budget in this order: basic accommodation and transportation, then food, utilities and clothing, then debt, emergency fund and investing, and only then the nice house, nice car and life. The instructor spends 20% on housing and 10% on vehicles.</p>`,
      };
    },
  },
  emergency: {
    keywords: ["emergency fund", "rainy day", "months of spending"],
    inputs: [["spend", "Monthly spending", 2500, { pre: "$" }], ["job", "How risky is your job?", "1", { choices: RISK }], ["rehire", "How hard to find a similar job?", "1", { choices: RISK }], ["vol", "How volatile is your income?", "0", { choices: RISK }]],
    compute(v, F) {
      const m = C.emergencyMonths(+v.job, +v.rehire, +v.vol, F.emergency_months);
      return {
        stats: [stat("Suggested months", `${m} months`), stat("Fully funded target", money(v.spend * m), "good"), stat("Start with", money(F.starter_emergency))],
        body: bars([{ label: "Low end (3 months)", value: v.spend * 3 }, { label: `You (${m} months)`, value: v.spend * m, color: "var(--citrus)" }, { label: "High end (24 months)", value: v.spend * 24, color: "var(--ink-muted)" }]) +
          `<p class="muted small">Step one after graduating is a $1,000 starter fund; the fully funded fund comes after paying off all debt except the mortgage. Where you land between 3 and 24 months depends on these three questions. This tool spreads them evenly; your own judgement matters more.</p>`,
      };
    },
  },
  networth: {
    keywords: ["net worth", "balance sheet", "assets", "liabilities"],
    inputs: [["cash", "Cash", 500, { pre: "$" }], ["chequing", "Chequing account", 3500, { pre: "$" }], ["savings", "Savings account", 0, { pre: "$" }], ["home", "Home", 0, { pre: "$" }], ["car", "Car", 1000, { pre: "$" }], ["furniture", "Furniture", 1000, { pre: "$" }],
      ["stocks", "Investments (stocks, funds)", 3000, { pre: "$" }], ["card", "Credit card balance", 2000, { pre: "$" }], ["carloan", "Car loan", 0, { pre: "$" }], ["student", "Student loans", 0, { pre: "$" }], ["mortgage", "Mortgage", 0, { pre: "$" }]],
    compute(v) {
      const liquid = v.cash + v.chequing + v.savings, house = v.home + v.car + v.furniture, inv = v.stocks;
      const assets = liquid + house + inv, liab = v.card + v.carloan + v.student + v.mortgage, nw = assets - liab;
      return {
        stats: [stat("Total assets", money(assets)), stat("Total liabilities", money(liab)), stat("Net worth", money(nw), nw < 0 ? "bad" : "good")],
        body: bars([{ label: "Liquid assets", value: liquid }, { label: "Household assets", value: house, color: "var(--ink-muted)" }, { label: "Investment assets", value: inv, color: "var(--success)" }, { label: "Liabilities", value: liab, color: "var(--danger)" }]) +
          `<p class="muted small">The starting numbers are Rhea Kennedy's from the textbook: $9,000 of assets less a $2,000 credit card gives a $7,000 net worth. Swap in your own.</p>`,
      };
    },
  },
  pizza: {
    keywords: ["cut investing", "pizza", "$250", "shortfall"],
    inputs: [["monthly", "Amount you'd otherwise cut", 250, { pre: "$" }], ["years", "Years", 40], ["ret", "Annualized return", 10, { post: "%" }]],
    compute(v) {
      const r = C.monthlySavings(v.monthly, v.ret / 100, v.years);
      return {
        stats: [stat("You put in", money(r.contributed)), stat("It grows to", money(r.final), "good"), stat("Growth", money(r.final - r.contributed))],
        body: line([{ name: "Balance", points: r.series.map((s) => [s.year, s.balance]) }, { name: "Money you put in", points: r.series.map((s) => [s.year, s.contributed]), color: "var(--ink-muted)", dash: 1 }]) +
          `<p class="muted small">Short $250 a month? You can cut spending or raise income. Cutting your investing is the costly choice; a couple of nights delivering pizza is the lecture's alternative. The slide leaves the answer for class, so this shows the math.</p>`,
      };
    },
  },
  tax: {
    keywords: ["income tax", "tax bracket", "marginal tax", "average tax", "marginal rate", "average rate"],
    inputs: [["income", "Taxable income", 130000, { pre: "$" }]],
    compute(v, F) {
      // Like the slides, each bracket's tax is rounded down to the dollar before adding (gives $24,143 and $10,131 at $130,000).
      const whole = (t) => { t.parts.forEach((p) => { p.amount = Math.floor(p.amount); }); t.total = t.parts.reduce((x, p) => x + p.amount, 0); return t; };
      const fed = whole(C.bracketTax(v.income, F.federal_brackets)), on = whole(C.bracketTax(v.income, F.ontario_brackets)), tot = fed.total + on.total;
      const rows = (t, name) => t.parts.filter((p) => p.taxed > 0).map((p) => [name, `${money(p.from)} to ${isFinite(p.to) ? money(p.to) : "and up"}`, pct(p.rate, 2), money(p.amount)]);
      return {
        stats: [stat("Federal tax", money(fed.total)), stat("Ontario tax", money(on.total)), stat("Marginal rate", pct(fed.marginal + on.marginal, 2), "bad"), stat("Average rate", pct(v.income ? tot / v.income : 0, 2), "good")],
        body: table(["Level", "Bracket", "Rate", "Tax"], [...rows(fed, "Federal"), ...rows(on, "Ontario"), ["<b>Total</b>", "", "", `<b>${money(tot)}</b>`]]) +
          `<p class="muted small">Marginal rate: what your next dollar is taxed. Average rate: total tax divided by income. Before credits: non-refundable credits are worth the base amount times the lowest rate (15% federal, 5.05% Ontario), which is why deductions are worth more than credits. At $130,000 the slides show $24,143 federal (18.57%) and $10,131 Ontario (7.79%).</p>`,
      };
    },
  },
  rrsp: {
    keywords: ["rrsp", "contribution room", "tax refund", "deduction"],
    inputs: [["last", "Last year's earned income", 100000, { pre: "$" }], ["income", "This year's taxable income", 100000, { pre: "$" }], ["contrib", "RRSP contribution", 15000, { pre: "$" }]],
    compute(v, F) {
      const room = C.rrspRoom(v.last, F), r = C.rrspRefund(v.income, v.contrib, F);
      return {
        stats: [stat("Your new room", money(room)), stat("Taxed on", money(r.taxableAfter)), stat("Tax saved", money(r.saved), "good"), stat("Saved per $1", money(v.contrib ? r.saved / v.contrib : 0, true))],
        body: `${v.contrib > room ? `<p>${yesNo(false, "", `Over this year's new room by ${money(v.contrib - room)}`)} <span class="muted small">Unused room from past years carries forward, so you may still have space.</span></p>` : ""}` +
          bars([{ label: "Tax without the RRSP", value: r.before, color: "var(--danger)" }, { label: "Tax with the RRSP", value: r.after }, { label: "Saved (your refund)", value: r.saved, color: "var(--success)" }]) +
          `<p class="muted small">Room is 18% of last year's earned income, up to $33,810 for 2026, and unused room carries forward until 71. Every dollar you contribute is deducted, so with $100,000 of income and $15,000 in the RRSP you're taxed on $85,000, and since your employer withheld tax on the full $100,000 you get a refund. Federal and Ontario brackets, before credits.</p>`,
      };
    },
  },
  rrsptfsa: {
    keywords: ["rrsp or tfsa", "rrsp vs tfsa", "tfsa vs rrsp", "rrsp and tfsa", "difference between a tfsa and an rrsp"],
    inputs: [["amount", "Money before tax", 10000, { pre: "$" }], ["now", "Your tax rate now", 30, { post: "%" }], ["later", "Your tax rate when you withdraw", 20, { post: "%" }], ["ret", "Annual return", 6, { post: "%" }], ["years", "Years invested", 30]],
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
    inputs: [["annual", "Invest each year", 7000, { pre: "$" }], ["ret", "Return", 10, { post: "%" }], ["infl", "Less inflation", 2, { post: "%" }], ["years", "Years", 47]],
    compute(v) {
      const r = C.tfsaGrowth(v.annual, v.ret / 100, v.infl / 100, v.years);
      const marks = [10, 20, 30, 40, 47, 60, 80].filter((y) => y <= v.years);
      return {
        stats: [stat("You put in", money(r.contributed)), stat(`After ${v.years} years`, money(r.final), "good"), stat("Tax on the growth", "$0")],
        body: line([{ name: "TFSA (today's dollars)", points: r.series.map((s) => [s.year, s.balance]) }, { name: "Money you put in", points: r.series.map((s) => [s.year, s.contributed]), color: "var(--ink-muted)", dash: 1 }]) +
          (marks.length ? table(["Years", "Balance"], marks.map((y) => [y, money(r.series[y - 1].balance)])) : "") +
          `<p class="muted small">The lecture's table: $7,000 a year, all equity, 10% long-term return less 2% inflation, from age 18. It reaches about $110,000 after 10 years and $3,424,000 by 65.</p>`,
      };
    },
  },
  resp: {
    keywords: ["resp", "cesg", "education savings", "grant"],
    inputs: [["annual", "You contribute each year", 2500, { pre: "$" }], ["years", "Years", 17], ["ret", "Annual return", 5, { post: "%" }]],
    compute(v, F) {
      const r = C.resp(v.annual, v.years, v.ret / 100, F);
      return {
        stats: [stat("You contribute", money(r.totalContrib)), stat("Free grant (CESG)", money(r.totalGrant), "good"), stat("RESP at the end", money(r.final))],
        body: line([{ name: "RESP balance", points: r.rows.map((x) => [x.year, x.balance]) }, { name: "Grant so far", points: r.rows.map((x, i) => [x.year, r.rows.slice(0, i + 1).reduce((a, b) => a + b.grant, 0)]), color: "var(--success)" }]) +
          `<p class="muted small">The government adds 20% of what you put in each year, up to $500 a year (that's what $2,500 earns) and $7,200 per child over a lifetime. You can contribute up to $50,000 per child.</p>`,
      };
    },
  },
  capgain: {
    keywords: ["capital gain", "adjusted cost base", "acb", "selling shares"],
    inputs: [["s1", "Lot 1: shares bought", 100], ["c1", "Lot 1: total cost incl. commission", 6836.99, { pre: "$" }], ["s2", "Lot 2: shares bought", 100], ["c2", "Lot 2: total cost incl. commission", 6120.99, { pre: "$" }],
      ["sold", "Shares sold", 150], ["price", "Sale price per share", 73.74, { pre: "$" }], ["costs", "Costs to sell", 9.99, { pre: "$" }], ["rate", "Your marginal tax rate", 30, { post: "%" }]],
    compute(v, F) {
      const r = C.capitalGain({ lots: [{ shares: v.s1, cost: v.c1 }, { shares: v.s2, cost: v.c2 }], sold: v.sold, price: v.price, costs: v.costs }, F);
      return {
        stats: [stat("Capital gain", money(r.gain, true), r.gain < 0 ? "bad" : "good"), stat("Taxable (50%)", money(r.taxable, true)), stat("Rough tax", money(Math.max(0, r.taxable) * v.rate / 100))],
        body: table(["Step", "Amount"], [["Proceeds from sale", money(r.proceeds, true)], [`Less adjusted cost base (average ${money(r.avgCost, true)} a share × ${v.sold})`, `(${money(r.acb, true)})`], ["Less costs to sell", `(${money(v.costs, true)})`], ["<b>Capital gain (loss)</b>", `<b>${money(r.gain, true)}</b>`], ["× 50% = taxable capital gain", money(r.taxable, true)]]) +
          `<p class="muted small">Starts with the lecture's TD example: two lots of 100 shares, 150 sold at $73.74, giving a $1,332.52 gain and $666.26 taxable. The cost base is the average cost of all shares you hold, commissions included.</p>`,
      };
    },
  },
  mortgage: {
    keywords: ["mortgage", "amortization", "amortisation", "mortgage payment"],
    inputs: [["p", "Mortgage amount", 500000, { pre: "$" }], ["rate", "Interest rate", 5, { post: "%" }], ["years", "Amortization", 25, { post: "yrs" }]],
    compute(v) {
      const m = C.mortgage(v.p, v.rate / 100, v.years);
      return {
        stats: [stat("Monthly payment", money(m.payment)), stat("Total interest", money(m.interest), "bad"), stat("Total paid", money(m.total))],
        body: line([{ name: "Balance owing", points: m.balances.map((b, i) => [i, b]) }]) +
          table(["Amortization", "Monthly payment", "Total interest"], [30, 25, 20, 15, 10, 5].map((y) => { const x = C.mortgage(v.p, v.rate / 100, y); return [`${y} years`, money(x.payment), money(x.interest)]; })) +
          `<p class="muted small">Canadian mortgages compound twice a year, which is why this matches the slide exactly: $500,000 at 5% costs $2,908 a month and $372,409 of interest over 25 years, but $460,645 over 30.</p>`,
      };
    },
  },
  frequency: {
    keywords: ["bi-weekly", "biweekly", "payment frequency", "accelerated"],
    inputs: [["p", "Mortgage amount", 500000, { pre: "$" }], ["rate", "Interest rate", 5, { post: "%" }], ["years", "Original amortization", 25, { post: "yrs" }]],
    compute(v) {
      const f = C.frequencies(v.p, v.rate / 100, v.years), base = f[0].interest;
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
    inputs: [["price", "House price", 650000, { pre: "$" }], ["down", "Your down payment", 40000, { pre: "$" }]],
    compute(v, F) {
      const r = C.cmhc(v.price, v.down, F);
      const opts = [["Minimum", r.minDown], ["10%", v.price * 0.1], ["15%", v.price * 0.15], ["20%", v.price * 0.2]].map(([l, d]) => { const x = C.cmhc(v.price, d, F); return [`${l} (${money(d)})`, pct(x.rate, 1), money(x.premium), money(d + x.premium)]; });
      return {
        stats: [stat("Minimum down payment", money(r.minDown)), stat("Your down payment", pct(r.pct), r.ok ? "" : "bad"), stat("Insurance added", money(r.premium), r.premium ? "bad" : "good"), stat("Mortgage incl. insurance", money(r.mortgage))],
        body: (r.ok ? "" : `<p>${yesNo(false, "", "Below the minimum down payment")}</p>`) +
          table(["Down payment", "Premium rate", "Insurance", "Down + insurance"], opts) +
          `<p class="muted small">Minimum down: 5% of the first $500,000 and 10% of the rest ($40,000 on a $650,000 house). Under 20% down, default insurance is added to the mortgage. The rates here (4.0%, 3.1%, 2.8%) are the ones behind the slide's $24,400, $18,135 and $15,470.</p>`,
      };
    },
  },
  debt: {
    keywords: ["snowball", "avalanche", "pay off debt", "debt repayment", "doug"],
    inputs: [
      ...[["OSAP", 40000, 6.5, 500], ["VISA", 4000, 18, 160], ["Sister", 1000, 0, 50], ["Line of credit", 2500, 5, 47], ["Car", 12500, 0.9, 175]].flatMap(([n, b, r, p], i) =>
        [[`b${i}`, `${n}: balance`, b, { pre: "$", row: n }], [`r${i}`, "rate", r, { post: "%", row: n }], [`p${i}`, "payment", p, { pre: "$", row: n }]]),
      ["extra", "Extra you can add each month", 0, { pre: "$" }]],
    names: ["OSAP", "VISA", "Sister", "Line of credit", "Car"],
    compute(v) {
      const debts = this.names.map((name, i) => ({ name, balance: v[`b${i}`], rate: v[`r${i}`] / 100, payment: v[`p${i}`] }));
      const s = C.debtPayoff(debts, "snowball", v.extra), a = C.debtPayoff(debts, "avalanche", v.extra), n = C.debtPayoff(debts, "none", 0);
      const when = (r, d) => (r.paidOff[d] ? yrs(r.paidOff[d] / 12) : "never");
      return {
        stats: [stat("Snowball: debt-free in", yrs(s.months / 12)), stat("Avalanche: debt-free in", yrs(a.months / 12)), stat("Interest, snowball", money(s.interest)), stat("Interest, avalanche", money(a.interest), "good")],
        body: table(["Debt", "Order: snowball", "Order: avalanche", "Paid off: snowball", "Paid off: avalanche", "No rollover"], this.names.map((d) => [d, s.order.indexOf(d) + 1, a.order.indexOf(d) + 1, when(s, d), when(a, d), when(n, d)])) +
          line([{ name: "Snowball", points: s.series.map((b, i) => [i / 12, b]) }, { name: "Avalanche", points: a.series.map((b, i) => [i / 12, b]), color: "var(--citrus)" }, { name: "Minimums only", points: n.series.map((b, i) => [i / 12, b]), color: "var(--ink-muted)", dash: 1 }]) +
          `<p class="muted small">Snowball: smallest balance first, for quick wins. Avalanche: highest interest rate first, which costs the least interest. In both, when a debt is gone its payment rolls onto the next one; that's what pays the VISA off about 30% faster in the lecture. The slide leaves the sister's payment as "???", so it's set to $50 here.</p>`,
      };
    },
  },
  car: {
    keywords: ["car", "depreciation", "credit score", "credit card", "buy used"],
    inputs: [["price", "New car price", 66000, { pre: "$" }], ["y1", "Value lost in year 1", 25, { post: "%" }], ["y2", "Value lost in year 2", 15, { post: "%" }], ["pay", "Take-home pay per month", 4000, { pre: "$" }], ["costs", "All car costs per month (payment, fuel, insurance, repairs)", 900, { pre: "$" }]],
    compute(v, F) {
      const r = C.carValue(v.price, v.y1 / 100, v.y2 / 100), share = v.pay ? v.costs / v.pay : 0, ok = share <= F.transport_max_pct;
      return {
        stats: [stat("Worth after 1 year", money(r.year1)), stat("Worth after 2 years", money(r.year2)), stat("Saved buying 2 years used", money(v.price - r.year2), "good"), stat("Car costs vs pay", pct(share), ok ? "good" : "bad")],
        body: `<p>${yesNo(ok, "Within the 15% transportation rule", `Over the 15% rule by ${money(v.costs - v.pay * F.transport_max_pct)} a month`)}</p>` +
          bars([{ label: "New price", value: v.price, color: "var(--ink-muted)" }, { label: "After 1 year", value: r.year1 }, { label: "After 2 years", value: r.year2, color: "var(--success)" }]) +
          `<h4 class="tsub">What makes up a credit score</h4>` + bars(F.credit_weights.map(([l, w]) => ({ label: l, value: w })), (x) => x + "%") +
          `<p class="muted small">Cars lose 20 to 30% in year one and another 15% in year two, so a two-year-old car saves about 35% (about $23,000 on the average $66,000 new car). Never miss a payment, even by a day: payment history is 35% of your score. And people spend about 20% more paying with plastic than with cash.</p>`,
      };
    },
  },
  fees: {
    keywords: ["mer", "fees", "management expense", "mutual fund", "realized return"],
    inputs: [["start", "Starting amount", 10000, { pre: "$" }], ["monthly", "Added each month", 500, { pre: "$" }], ["years", "Years", 40], ["stocks", "Stocks in the portfolio", 60, { post: "%" }],
      ["rs", "Stock return", 10, { post: "%" }], ["rb", "Bond return", 6.5, { post: "%" }], ["fee", "Fees (MER)", 2, { post: "%" }]],
    compute(v) {
      const p = C.portfolio([[v.stocks / 100, v.rs / 100], [1 - v.stocks / 100, v.rb / 100]], v.fee / 100), g = C.growthCompare(v.start, v.monthly, p.gross, v.fee / 100, v.years);
      return {
        stats: [stat("Portfolio return", pct(p.gross, 2)), stat("After fees", pct(p.net, 2)), stat("Fees cost you", money(g.lost), "bad"), stat("Share of your money lost", pct(g.noFee ? g.lost / g.noFee : 0, 0), "bad")],
        body: line([{ name: "No fee", points: g.series.map((s) => [s.year, s.noFee]) }, { name: `With ${v.fee}% fee`, points: g.series.map((s) => [s.year, s.withFee]), color: "var(--danger)" }]) +
          `<p class="muted small">60% stocks at 10% and 40% bonds at 6.5% earn 8.6%; a 2% fee leaves 6.6%. Mutual funds charge about 2.5% on average. A small yearly percentage compounds into a large share of your money over decades.</p>`,
      };
    },
  },
  early: {
    keywords: ["start early", "ben", "arthur", "alex", "salma", "early investing", "time value"],
    inputs: [["amount", "Invested each year (Ben and Arthur)", 2000, { pre: "$" }], ["ret", "Return (100% equity)", 10, { post: "%" }], ["monthly", "Monthly deposit (Alex and Salma)", 200, { pre: "$" }], ["ret2", "Their return", 6, { post: "%" }], ["wd", "Salma's withdrawal at 32", 15000, { pre: "$" }]],
    compute(v) {
      const r = C.benArthur(v.amount, v.ret / 100), years = 43;
      const alex = C.monthlySavings(v.monthly, v.ret2 / 100, years), salma = C.monthlySavings(v.monthly, v.ret2 / 100, years, [{ month: 120, amount: v.wd }]);
      return {
        stats: [stat(`Ben at 65 (put in ${money(r.ben.contributed)})`, money(r.ben.final), "good"), stat(`Arthur at 65 (put in ${money(r.arthur.contributed)})`, money(r.arthur.final)), stat("Alex at 65", money(alex.final)), stat("Salma at 65", money(salma.final), "bad")],
        body: line([{ name: "Ben (19 to 26)", points: r.ben.series.map((s) => [s.age, s.balance]) }, { name: "Arthur (27 to 65)", points: r.arthur.series.map((s) => [s.age, s.balance]), color: "var(--citrus)" }], { x: "Age" }) +
          line([{ name: "Alex", points: alex.series.map((s) => [22 + s.year, s.balance]) }, { name: "Salma", points: salma.series.map((s) => [22 + s.year, s.balance]), color: "var(--danger)" }], { x: "Age" }) +
          `<p class="muted small">Ben invests $16,000 and stops; Arthur invests $78,000 starting eight years later. The slides ask who has more at 65; at the 10% long-term equity return, Ben does. Alex and Salma each save $200 a month from 22 at 6%; Salma's $15,000 car withdrawal at 32 costs her more than $100,000 by 65.</p>`,
      };
    },
  },
  bond: {
    keywords: ["bond", "coupon", "interest rate risk", "dividend yield"],
    inputs: [["face", "Bond face value", 1000, { pre: "$" }], ["coupon", "Coupon rate", 5, { post: "%" }], ["market", "Rate the market wants now", 6, { post: "%" }], ["years", "Years to maturity", 10],
      ["div", "Dividend per payment", 1.02, { pre: "$" }], ["price", "Share price", 82.74, { pre: "$" }], ["per", "Payments per year", 4]],
    compute(v) {
      const price = C.bondPrice(v.face, v.coupon / 100, v.market / 100, v.years), y = C.dividendYield(v.div, v.price, v.per);
      const curve = []; for (let m = 1; m <= 10; m += 0.5) curve.push([m, C.bondPrice(v.face, v.coupon / 100, m / 100, v.years)]);
      return {
        stats: [stat("Your bond sells for", money(price, true), price < v.face - 0.005 ? "bad" : "good"), stat(price < v.face - 0.005 ? "Discount" : price > v.face + 0.005 ? "Premium" : "At par", money(Math.abs(v.face - price), true)), stat("Dividend yield per payment", pct(y.period, 2)), stat("Dividend yield per year", pct(y.annual, 2))],
        body: line([{ name: "Bond price", points: curve }], { x: "Market rate %", fmt: (x) => money(x, true) }) +
          `<p class="muted small">You hold a $1,000 bond paying 5% for 10 years. If similar bonds now pay 6%, nobody pays $1,000 for yours; you sell below face value. Rates and bond prices move in opposite directions. Dividend yield is the dividend over today's price: TD's $1.02 quarterly over $82.74 is 1.23% a quarter, about 4.92% a year.</p>`,
      };
    },
  },
  life: {
    keywords: ["life insurance", "term insurance", "whole life", "term vs whole"],
    inputs: [["income", "Your annual income", 80000, { pre: "$" }], ["ret", "Return on the invested difference", 10, { post: "%" }]],
    compute(v, F) {
      const [lo, hi] = F.life_income_multiple, tc = C.termCost(F.term_costs), tw = C.termVsWhole(F.term_vs_whole, v.ret / 100, 65);
      return {
        stats: [stat(`Coverage (${lo} to ${hi} × income)`, `${money(v.income * lo)} to ${money(v.income * hi)}`), stat("$1M term, age 20 to 65", money(tc.total)), stat("Term + invest the difference", money(tw.total), "good")],
        body: table(["Age", "Term, monthly", "Per year", "Years", "Total"], tc.rows.map((r) => [r.ages, money(r.monthly), money(r.annual), r.years, money(r.total)])) +
          table(["Age", "Whole minus term, monthly", "Invested for the decade", "Grown to 65"], tw.rows.map((r) => [`${r.from} to ${r.to}`, money(r.diff), money(r.atEnd), money(r.at65)])) +
          `<p class="muted small">Life insurance exists to protect your dependants. The income method says 10 to 12 times income but ignores age and family; the budget method adds up living costs, future expenses, debts and savings. Insure a stay-at-home partner too. Buying term and investing what whole life would have cost grows to about $3.2 million in the lecture's example (male, non-smoker).</p>`,
      };
    },
  },
  retire: {
    keywords: ["retirement", "withdrawal rate", "4% rule", "how much do i need", "nest egg"],
    inputs: [["after", "Monthly spending goal, after tax (today's $)", 12000, { pre: "$" }], ["tax", "Tax rate in retirement", 26, { post: "%" }], ["other", "CPP, OAS and pensions per month", 3000, { pre: "$" }],
      ["infl", "Inflation", 2.5, { post: "%" }], ["years", "Years until retirement", 14], ["wd", "Withdrawal rate", "0.04", { choices: [["0.03", "3%"], ["0.04", "4% (leave a legacy)"], ["0.05", "5%"], ["0.06", "6% (most you can safely take)"]] }],
      ["ret", "Expected return while saving", 8, { post: "%" }], ["saved", "Already invested", 0, { pre: "$" }]],
    compute(v) {
      const r = C.retirement({ afterTax: v.after, taxRate: v.tax / 100, otherIncome: v.other, inflation: v.infl / 100, years: v.years, withdrawal: +v.wd, ret: v.ret / 100, saved: v.saved });
      return {
        stats: [stat("You need invested", money(r.target), "good"), stat("Invest each month", money(r.monthlyNeeded), "bad")],
        body: table(["Step", "Result"], [["1. Spending goal (after tax)", money(v.after) + " a month"], [`2. Before tax: ÷ (1 − ${v.tax}%)`, money(r.preTax) + " a month"], ["3. Less CPP, OAS, pensions", money(r.fromSavings) + " from your investments"],
          [`4. Inflate ${v.infl}% for ${v.years} years`, `${money(r.futureMonthly)} a month, ${money(r.annual)} a year`], [`5. ÷ ${pct(+v.wd, 0)} withdrawal rate`, `<b>${money(r.target)}</b>`], [`6. Years to go`, `${v.years}`], [`7. Monthly investment at ${v.ret}%`, `<b>${money(r.monthlyNeeded)}</b>`]]) +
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
      `<a class="tool-card" href="#tools/${t.id}"><b>${esc(t.title)}</b><span>${esc(t.blurb)}</span></a>`).join("")}</div>`).join("")}`;
}

function inputHtml([key, label, def, o = {}]) {
  const id = `t_${key}`;
  if (o.choices) return `<label class="field"><span>${esc(label)}</span><select id="${id}" data-key="${key}" class="ssa-select">${o.choices.map(([v, l]) => `<option value="${v}"${v === def ? " selected" : ""}>${esc(l)}</option>`).join("")}</select></label>`;
  return `<label class="field"><span>${esc(label)}</span><span class="tinput">${o.pre ? `<i>${o.pre}</i>` : ""}<input id="${id}" data-key="${key}" class="ssa-input" type="number" inputmode="decimal" step="any" min="0" value="${def}">${o.post ? `<i>${o.post}</i>` : ""}</span></label>`;
}
function inputsHtml(tool) {
  const rows = new Map(), plain = [];
  for (const i of tool.inputs) { const r = i[3] && i[3].row; if (r) { if (!rows.has(r)) rows.set(r, []); rows.get(r).push(i); } else plain.push(i); }
  const grid = rows.size ? `<div class="tdebts">${[...rows].map(([name, ins]) => `<fieldset><legend>${esc(name)}</legend>${ins.map((i) => inputHtml([i[0], i[1].replace(/^.*: /, ""), i[2], i[3]])).join("")}</fieldset>`).join("")}</div>` : "";
  return grid + plain.map(inputHtml).join("");
}

function toolView(d, id) {
  const meta = d.tools.find((t) => t.id === id), tool = TOOLS[id];
  view.innerHTML = `<p class="small"><a href="#tools">← All tools</a></p>
    <section class="sheet-head"><p class="eyebrow-sm">${esc(d.groups[meta.group])}</p><h2>${esc(meta.title)}</h2><p class="muted small">${esc(meta.blurb)}</p>${toolLabel(d)}</section>
    <div class="tool-layout">
      <form class="ssa-card tool-inputs" id="toolForm" onsubmit="return false"><h3 class="ssa-card__title">Your numbers</h3>${inputsHtml(tool)}
        <button type="button" class="ssa-btn ssa-btn--secondary ssa-btn--sm" id="toolReset">Back to the lecture example</button></form>
      <section class="ssa-card tool-out" aria-live="polite"><div id="toolOut"></div>
        <h4 class="tsub">From the slides</h4>${chips(meta.checks.map((c) => c.cite))}</section>
    </div>`;
  const form = $("#toolForm");
  const calc = () => {
    const v = {};
    form.querySelectorAll("[data-key]").forEach((el) => { v[el.dataset.key] = el.tagName === "SELECT" ? el.value : Math.max(0, parseFloat(el.value) || 0); });
    let out;
    try { out = tool.compute(v, d.figures); } catch (e) { $("#toolOut").innerHTML = `<p class="status-err">Check your numbers: ${esc(e.message)}</p>`; return; }
    $("#toolOut").innerHTML = `<div class="tstats">${out.stats.map((s) => `<div class="tstat tstat--${s.tone || "plain"}"><span>${esc(s.label)}</span><b>${esc(s.value)}</b></div>`).join("")}</div>${out.body}`;
  };
  form.addEventListener("input", calc);
  $("#toolReset").addEventListener("click", () => { form.querySelectorAll("[data-key]").forEach((el) => { const i = tool.inputs.find((x) => x[0] === el.dataset.key); el.value = i[2]; }); calc(); });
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
