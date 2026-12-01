// Learning-tool math. Pure functions, no AI, no network. Tested against the slides' worked examples in tests/calc.test.js.
(function (root) {
  const round2 = (x) => Math.round(x * 100) / 100;
  const monthlyRate = (annual) => Math.pow(1 + annual, 1 / 12) - 1;  // "annualized" return -> effective monthly
  const sum = (xs) => xs.reduce((a, b) => a + b, 0);
  // Learning tools never need more than 100 years; capping keeps a typo like 1000000 years from freezing the page.
  const MAX_YEARS = 100, MAX_AGE = 120;
  const capYears = (y, round = true) => { const v = Math.min(MAX_YEARS, Math.max(0, Number(y) || 0)); return round ? Math.round(v) : v; };

  // Progressive tax. brackets = {upTo:[...,null], rates:[...]} (Ch4 slides 33-36)
  function bracketTax(income, brackets) {
    income = Math.max(0, Number(income) || 0);
    let prev = 0, total = 0, marginal = brackets.rates[0];
    const parts = [];
    brackets.rates.forEach((rate, i) => {
      const top = brackets.upTo[i] == null ? Infinity : brackets.upTo[i];
      const taxed = Math.max(0, Math.min(income, top) - prev);
      if (income > prev) marginal = rate;
      parts.push({ from: prev, to: top, rate, taxed, amount: taxed * rate });
      total += taxed * rate;
      prev = top;
    });
    return { total, marginal, average: income ? total / income : 0, parts };
  }
  const combinedTax = (income, F) => bracketTax(income, F.federal_brackets).total + bracketTax(income, F.ontario_brackets).total;

  const rrspRoom = (prevIncome, F) => Math.min(Math.max(0, prevIncome) * F.rrsp_room_pct, F.rrsp_max);
  function rrspRefund(income, contribution, F) {
    const c = Math.max(0, Math.min(contribution, income));
    const before = combinedTax(income, F), after = combinedTax(income - c, F);
    return { before, after, saved: before - after, taxableAfter: income - c };
  }
  // Same pre-tax dollars: RRSP deducts now and taxes later; TFSA taxes now and never again.
  function rrspVsTfsa(pretax, rateNow, rateLater, ret, years) {
    const g = Math.pow(1 + ret, years);
    return { rrsp: pretax * g * (1 - rateLater), tfsa: pretax * (1 - rateNow) * g };
  }

  // Yearly contributions at the start of each year, real return = nominal - inflation (Ch4 slide 85)
  function tfsaGrowth(annual, ret, inflation, years, start = 0) {
    const r = ret - inflation; let bal = start; const series = []; years = capYears(years);
    for (let y = 1; y <= years; y++) { bal = (bal + annual) * (1 + r); series.push({ year: y, balance: bal, contributed: start + annual * y }); }
    return { final: bal, contributed: start + annual * years, series };
  }

  function resp(annual, years, ret, F, start = 0) {
    let grantTotal = 0, contribTotal = 0, bal = start; const rows = []; years = capYears(years);
    for (let y = 1; y <= years; y++) {
      const c = Math.max(0, Math.min(annual, F.resp_lifetime - contribTotal));
      const grant = Math.min(c * F.cesg_rate, F.cesg_max_year, F.cesg_lifetime - grantTotal);
      contribTotal += c; grantTotal += grant; bal = (bal + c + grant) * (1 + ret);
      rows.push({ year: y, contribution: c, grant, balance: bal });
    }
    return { rows, totalGrant: grantTotal, totalContrib: contribTotal, final: bal };
  }

  // Ch4 slides 22, 25: proceeds - ACB (average cost, rounded to cents) - costs to sell; 50% taxable
  function capitalGain({ lots, sold, price, costs }, F) {
    const shares = sum(lots.map((l) => l.shares)), cost = sum(lots.map((l) => l.cost));
    const acb = round2(shares ? cost * sold / shares : 0), proceeds = round2(sold * price);
    const gain = round2(proceeds - acb - costs);
    return { proceeds, acb, gain, taxable: round2(gain * F.capital_gain_inclusion), avgCost: shares ? cost / shares : 0 };
  }

  // Canadian mortgages compound semi-annually (matches Ch7 slide 56 to the dollar)
  // (variable-rate mortgages usually compound monthly: pass comp = 12)
  const periodRate = (rate, perYear, comp = 2) => Math.pow(1 + rate / comp, comp / perYear) - 1;
  function mortgage(principal, rate, years, perYear = 12, comp = 2, extra = 0) {
    const r = periodRate(rate, perYear, comp), n = Math.max(1, Math.round(capYears(years, false) * perYear));
    const payment = r ? principal * r / (1 - Math.pow(1 + r, -n)) : principal / n;
    return { payment, interest: payment * n - principal, total: payment * n, ...payoff(principal, rate, payment + extra, perYear, comp) };
  }
  function payoff(principal, rate, payment, perYear, comp = 2) {
    const r = periodRate(rate, perYear, comp); let b = principal, n = 0, interest = 0; const balances = [principal];
    while (b > 0.005 && n < perYear * 100) {
      const i = b * r; interest += i; b = b + i - payment; n++;
      if (n % perYear === 0) balances.push(Math.max(0, b));
    }
    if (b > 0.005) return { years: Infinity, interestPaid: Infinity, balances };
    if (n % perYear) balances.push(0);
    return { years: n / perYear, interestPaid: interest, balances };
  }
  function frequencies(principal, rate, years, comp = 2) {
    const m = mortgage(principal, rate, years, 12, comp).payment;
    const rows = [["monthly", "Monthly", m, 12], ["semimonthly", "Semi-monthly", m / 2, 24],
      ["biweekly", "Accelerated bi-weekly", m / 2, 26], ["weekly", "Accelerated weekly", m / 4, 52]];
    return rows.map(([key, label, pay, k]) => { const p = payoff(principal, rate, pay, k, comp); return { key, label, payment: pay, perYear: k, years: p.years, interest: p.interestPaid, balances: p.balances }; });
  }

  function cmhc(price, down, F) {
    const d = F.cmhc_down;
    const minDown = d.low * Math.min(price, d.first) + d.high * Math.max(0, price - d.first);
    const pct = price ? down / price : 0;
    const tier = [...F.cmhc_premiums].sort((a, b) => a.below - b.below).find((t) => pct < t.below);
    const rate = tier ? tier.rate : 0, loan = Math.max(0, price - down);
    return { ok: down >= minDown - 0.005, minDown, pct, rate, loan, premium: loan * rate, mortgage: loan * (1 + rate) };
  }

  // Monthly deposits at month end, effective monthly rate; optional withdrawals after a given month
  function monthlySavings(monthly, ret, years, withdrawals = [], start = 0) {
    const r = monthlyRate(ret); let b = start; const series = []; years = capYears(years, false);
    for (let k = 1; k <= years * 12; k++) {
      b = b * (1 + r) + monthly;
      for (const w of withdrawals) if (w.month === k) b -= w.amount;
      if (k % 12 === 0) series.push({ year: k / 12, balance: b, contributed: start + monthly * k - sum(withdrawals.filter((w) => w.month <= k).map((w) => w.amount)) });
    }
    return { final: b, contributed: start + monthly * years * 12, series };
  }

  function yearlyByAge(amount, ret, startAge, stopAge, endAge) {
    let b = 0; const series = []; startAge = Math.max(0, Math.min(MAX_AGE, startAge)); endAge = Math.min(MAX_AGE, endAge);
    for (let age = startAge; age <= endAge; age++) {
      if (age >= startAge && age <= stopAge) b += amount;
      b *= 1 + ret; series.push({ age, balance: b });
    }
    return { final: b, contributed: amount * (stopAge - startAge + 1), series };
  }
  // Ch10 slides 30-31: Ben 19-26, Arthur 27-65, $2,000 at the start of each year
  const benArthur = (amount, ret) => ({ ben: yearlyByAge(amount, ret, 19, 26, 65), arthur: yearlyByAge(amount, ret, 27, 65, 65) });

  function portfolio(mix, fee) {
    const gross = sum(mix.map(([w, r]) => w * r));
    return { gross, net: gross - fee };
  }
  function growthCompare(start, monthly, gross, fee, years) {
    const a = [], b = []; let x = start, y = start; const rg = monthlyRate(gross), rn = monthlyRate(gross - fee); years = capYears(years, false);
    for (let k = 1; k <= years * 12; k++) { x = x * (1 + rg) + monthly; y = y * (1 + rn) + monthly; if (k % 12 === 0) { a.push(x); b.push(y); } }
    return { noFee: x, withFee: y, lost: x - y, series: a.map((v, i) => ({ year: i + 1, noFee: v, withFee: b[i] })) };
  }

  function bondPrice(face, coupon, market, years, perYear = 1) {
    const c = face * coupon / perYear, y = market / perYear, n = Math.round(capYears(years, false) * perYear);
    let p = 0; for (let t = 1; t <= n; t++) p += c / Math.pow(1 + y, t);
    return p + face / Math.pow(1 + y, n);
  }
  const dividendYield = (dividend, price, perYear) => ({ period: dividend / price, annual: dividend * perYear / price });

  const termCost = (rows) => ({ rows: rows.map(([ages, monthly, annual, years]) => ({ ages, monthly, years, annual, total: annual * years })), get total() { return sum(this.rows.map((r) => r.total)); } });
  // Ch9 slide 56: monthly difference invested at 10% for the decade, then left to grow to 65
  function termVsWhole(rows, ret, endAge) {
    const r = monthlyRate(ret);
    const out = rows.map(([from, to, diff]) => {
      const n = (to - from) * 12;
      const atEnd = diff ? diff * ((Math.pow(1 + r, n) - 1) / r) * (1 + r) : 0;
      return { from, to, diff, atEnd, at65: atEnd * Math.pow(1 + ret, endAge - to) };
    });
    return { rows: out, total: sum(out.map((x) => x.at65)) };
  }

  const preTax = (afterTax, taxRate) => afterTax / (1 - taxRate);
  const inflate = (pv, rate, years) => pv * Math.pow(1 + rate, years);
  const nestEgg = (annual, withdrawal) => Math.round(annual / withdrawal * 100) / 100;
  // Part V's 7 steps
  function retirement({ afterTax, taxRate, otherIncome, inflation, years, withdrawal, ret, saved }) {
    const p = preTax(afterTax, taxRate), fromSavings = Math.max(0, p - otherIncome);
    const futureMonthly = inflate(fromSavings, inflation, years), annual = futureMonthly * 12, target = annual / withdrawal;
    const r = monthlyRate(ret), n = years * 12, grownSaved = saved * Math.pow(1 + ret, years);
    const gap = Math.max(0, target - grownSaved);
    const monthlyNeeded = n ? (r ? gap * r / (Math.pow(1 + r, n) - 1) : gap / n) : gap;
    return { preTax: p, fromSavings, futureMonthly, annual, target, grownSaved, monthlyNeeded };
  }

  function debtOrder(debts, method) {
    const list = debts.map((d, i) => ({ ...d, i }));
    if (method === "snowball") return list.sort((a, b) => a.balance - b.balance || a.i - b.i);
    if (method === "avalanche") return list.sort((a, b) => b.rate - a.rate || a.balance - b.balance);
    return list;
  }
  // Minimum payments on everything; freed-up payments (plus any extra) roll to the next debt in order ("none" = no rollover)
  function debtPayoff(debts, method, extra = 0) {
    const ds = debtOrder(debts, method).map((d) => ({ ...d, bal: d.balance }));
    let month = 0, interest = 0; const paidOff = {}, series = [sum(ds.map((d) => d.bal))];
    while (ds.some((d) => d.bal > 0.005) && month < 1200) {
      month++;
      let pool = method === "none" ? 0 : extra + sum(ds.filter((d) => d.bal <= 0.005).map((d) => d.payment));
      for (const d of ds) {
        if (d.bal <= 0.005) continue;
        const i = d.bal * d.rate / 12; interest += i; d.bal += i;
        const pay = Math.min(d.bal, d.payment); d.bal -= pay; pool += d.payment - pay;
      }
      if (method !== "none") for (const d of ds) {
        if (d.bal <= 0.005 || pool <= 0) continue;
        const pay = Math.min(d.bal, pool); d.bal -= pay; pool -= pay;
      }
      for (const d of ds) if (d.bal <= 0.005 && !paidOff[d.name]) paidOff[d.name] = month;
      series.push(sum(ds.map((d) => Math.max(0, d.bal))));
    }
    return { months: month, interest, paidOff, order: ds.map((d) => d.name), series, stuck: month >= 1200 };
  }

  const carValue = (price, y1, y2) => { const year1 = price * (1 - y1); return { year1, year2: year1 * (1 - y2) }; };
  // Value at the end of each year; after the listed years, the last rate keeps applying
  function carValues(price, rates, years) {
    const out = [price]; let v = price; years = capYears(years);
    for (let y = 1; y <= years; y++) { const r = rates.length ? rates[Math.min(y, rates.length) - 1] : 0; v *= 1 - r; out.push(v); }
    return out;
  }
  // Brackets typed by a student: [{upTo, rate}] in any order; a blank top means "and up"
  function makeBrackets(rows) {
    const rs = rows.filter((r) => isFinite(r.rate)).sort((a, b) => (a.upTo == null ? Infinity : a.upTo) - (b.upTo == null ? Infinity : b.upTo));
    if (!rs.length) return { upTo: [null], rates: [0] };
    return { upTo: rs.map((r, i) => (i === rs.length - 1 ? null : r.upTo)), rates: rs.map((r) => r.rate) };
  }

  function budgetCheck(b, F) {
    const inc = b.income || 0;
    const transportPct = inc ? (b.transport || 0) / inc : 0, investPct = inc ? (b.investing || 0) / inc : 0;
    return { transportPct, investPct, transportOk: transportPct <= F.transport_max_pct, investOk: investPct >= F.invest_min_pct };
  }
  // Each of the three slide-35 questions scores 0 (safe), 1 (some risk) or 2 (high risk)
  function emergencyMonths(jobRisk, rehire, volatility, [lo, hi]) {
    const score = (jobRisk + rehire + volatility) / 6;
    return Math.round(lo + (hi - lo) * score);
  }

  const api = { bracketTax, combinedTax, rrspRoom, rrspRefund, rrspVsTfsa, tfsaGrowth, resp, capitalGain, mortgage, payoff, frequencies, cmhc,
    monthlySavings, yearlyByAge, benArthur, portfolio, growthCompare, bondPrice, dividendYield, termCost, termVsWhole, preTax, inflate, nestEgg,
    retirement, debtOrder, debtPayoff, carValue, carValues, makeBrackets, budgetCheck, emergencyMonths, monthlyRate, MAX_YEARS };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.SSACalc = api;
})(typeof window !== "undefined" ? window : globalThis);
