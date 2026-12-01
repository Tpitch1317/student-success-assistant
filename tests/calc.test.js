// Each test reproduces a worked example from the MOS 2277A slides (slide named in the test).
const test = require("node:test");
const assert = require("node:assert");
const path = require("node:path");
const C = require("../web/calc.js");
const F = require(path.join(__dirname, "../courses/mos2277a/tools.json")).figures;

const near = (got, want, tol, msg) => assert.ok(Math.abs(got - want) <= tol, `${msg || ""} got ${got}, want ${want} ±${tol}`);

test("federal tax on $130,000 is $24,143, marginal 26%, average 18.57% (Ch4 slide 34)", () => {
  const t = C.bracketTax(130000, F.federal_brackets);
  near(t.total, 24143, 1); assert.strictEqual(t.marginal, 0.26); near(t.average, 0.1857, 0.0001);
  near(t.parts[0].amount, 8778, 1); near(t.parts[1].amount, 11997, 1); near(t.parts[2].amount, 3368, 1);
});

test("Ontario tax on $130,000 is $10,131, marginal 11.16%, average 7.79% (Ch4 slide 36)", () => {
  const t = C.bracketTax(130000, F.ontario_brackets);
  near(t.total, 10131, 1); assert.strictEqual(t.marginal, 0.1116); near(t.average, 0.0779, 0.0001);
});

test("zero and negative income pay no tax", () => {
  assert.strictEqual(C.bracketTax(0, F.federal_brackets).total, 0);
  assert.strictEqual(C.bracketTax(-5, F.federal_brackets).total, 0);
});

test("RRSP room is 18% capped at $33,810; $15,000 off $100,000 is taxed as $85,000 (Ch4 slides 63, 65)", () => {
  assert.strictEqual(C.rrspRoom(100000, F), 18000);
  assert.strictEqual(C.rrspRoom(500000, F), 33810);
  const r = C.rrspRefund(100000, 15000, F);
  const direct = C.bracketTax(100000, F.federal_brackets).total + C.bracketTax(100000, F.ontario_brackets).total
    - C.bracketTax(85000, F.federal_brackets).total - C.bracketTax(85000, F.ontario_brackets).total;
  near(r.saved, direct, 0.01); assert.ok(r.saved > 0);
});

test("TFSA $7,000/yr at 10% less 2% inflation: ~$110k, $346k, $856k, $1,958k, $3,424k (Ch4 slide 85)", () => {
  const want = { 10: 110000, 20: 346000, 30: 856000, 40: 1958000, 47: 3424000 };
  for (const [y, v] of Object.entries(want)) near(C.tfsaGrowth(7000, 0.10, 0.02, Number(y)).final, v, v * 0.005, `year ${y}`);
  near(C.tfsaGrowth(7000, 0.10, 0.02, 60).final, 9474000, 9474000 * 0.005, "slide 87, 60 years");
});

test("CESG is 20% to $500 a year and $7,200 lifetime (Ch4 slide 54)", () => {
  const r = C.resp(2500, 18, 0, F);
  assert.strictEqual(r.rows[0].grant, 500);
  assert.strictEqual(r.totalGrant, 7200);
  assert.strictEqual(C.resp(1000, 1, 0, F).rows[0].grant, 200);
});

test("TD shares: capital gain $1,332.52, taxable $666.26 (Ch4 slide 25)", () => {
  const r = C.capitalGain({ lots: [{ shares: 100, cost: 6827 + 9.99 }, { shares: 100, cost: 6111 + 9.99 }], sold: 150, price: 73.74, costs: 9.99 }, F);
  near(r.proceeds, 11061, 0.001); near(r.acb, 9718.49, 0.001); near(r.gain, 1332.52, 0.001); near(r.taxable, 666.26, 0.001);
});

test("$500,000 at 5%: payments and interest by amortization (Ch7 Realities slide 56)", () => {
  const want = { 30: [2668, 460645], 25: [2908, 372409], 20: [3286, 288550], 15: [3941, 209311], 10: [5291, 134890], 5: [9424, 65432] };
  for (const [y, [p, i]] of Object.entries(want)) {
    const m = C.mortgage(500000, 0.05, Number(y));
    near(m.payment, p, 0.5, `${y}y payment`); near(m.interest, i, 3, `${y}y interest`);
  }
});

test("payment frequency: semi-monthly 25y/$370,640, accelerated bi-weekly ~21.5y (Ch7 Realities slide 59)", () => {
  const f = C.frequencies(500000, 0.05, 25);
  const by = Object.fromEntries(f.map((x) => [x.key, x]));
  near(by.monthly.interest, 372409, 3); near(by.semimonthly.interest, 370640, 5);
  near(by.biweekly.years, 21.5, 0.15); near(by.biweekly.interest, 310238, 310238 * 0.01);
  near(by.weekly.years, 21.5, 0.15); near(by.weekly.interest, 309553, 309553 * 0.01);
});

test("CMHC on a $650,000 house: $40,000 minimum; premiums $24,400 / $18,135 / $15,470 / $0 (Ch7 Realities slide 23)", () => {
  assert.strictEqual(C.cmhc(650000, 40000, F).minDown, 40000);
  near(C.cmhc(650000, 40000, F).premium, 24400, 0.5);
  near(C.cmhc(650000, 65000, F).premium, 18135, 0.5);
  near(C.cmhc(650000, 97500, F).premium, 15470, 0.5);
  assert.strictEqual(C.cmhc(650000, 130000, F).premium, 0);
  assert.strictEqual(C.cmhc(650000, 30000, F).ok, false);
});

test("$250/month for 40 years at 10% annualized", () => {
  const r = C.monthlySavings(250, 0.10, 40);
  near(r.final, 1387587, 2); assert.strictEqual(r.contributed, 120000);
});

test("Alex > $460,000 and Salma just under $360,000 (Ch14 slide 65)", () => {
  const a = C.monthlySavings(200, 0.06, 43).final;
  const s = C.monthlySavings(200, 0.06, 43, [{ month: 120, amount: 15000 }]).final;
  assert.ok(a > 460000 && a < 470000, `Alex ${a}`);
  assert.ok(s < 360000 && s > 350000, `Salma ${s}`);
  assert.ok(a - s > 100000);
});

test("Ben ($16,000) ends with more than Arthur ($78,000) at 10% (Ch10 slides 30-31)", () => {
  const r = C.benArthur(2000, 0.10);
  assert.strictEqual(r.ben.contributed, 16000); assert.strictEqual(r.arthur.contributed, 78000);
  assert.ok(r.ben.final > r.arthur.final);
});

test("60/40 portfolio realizes 8.6%, 6.6% after a 2% fee (Part II slide 144)", () => {
  const r = C.portfolio([[0.6, 0.10], [0.4, 0.065]], 0.02);
  near(r.gross, 0.086, 1e-9); near(r.net, 0.066, 1e-9);
});

test("bond: 5% coupon sells below $1,000 when the market wants 6%; above when it wants 4% (Part II slides 60-62)", () => {
  const lo = C.bondPrice(1000, 0.05, 0.06, 10), hi = C.bondPrice(1000, 0.05, 0.04, 10);
  assert.ok(lo < 1000 && hi > 1000); near(C.bondPrice(1000, 0.05, 0.05, 10), 1000, 1e-6); near(lo, 926.4, 0.1);
});

test("TD dividend yield $1.02/$82.74 = 1.23% quarterly, 4.92% a year (Part II slide 41)", () => {
  const y = C.dividendYield(1.02, 82.74, 4);
  near(y.period, 0.0123, 0.00005); near(y.annual, 0.0493, 0.0001);
});

test("term life costs total $131,320; investing the difference grows to $3,176,600 (Ch9 slides 49, 56)", () => {
  assert.strictEqual(C.termCost(F.term_costs).total, 131320);
  const r = C.termVsWhole(F.term_vs_whole, 0.10, 65);
  near(r.rows[0].atEnd, 72525, 2); near(r.rows[0].at65, 2038000, 1000);
  near(r.rows[1].atEnd, 71520, 5);
  near(r.total, 3176600, 1500);
});

test("retirement: $13,300 x 1.025^14 = $18,793; $230,000 / 4% = $5,750,000 (Part V slides 19-29)", () => {
  near(C.preTax(12000, 0.26), 16216, 1);
  const r = C.retirement({ afterTax: 12000, taxRate: 0.26, otherIncome: 3000, inflation: 0.025, years: 14, withdrawal: 0.04, ret: 0.08, saved: 0 });
  near(r.preTax - 3000, r.fromSavings, 1e-9);
  near(C.inflate(13300, 0.025, 14), 18793, 1);
  assert.strictEqual(C.nestEgg(230000, 0.04), 5750000);
  assert.ok(r.monthlyNeeded > 0);
});

test("debt snowball pays the smallest balance first; avalanche the highest rate first (Ch6 slides 26, 32)", () => {
  const doug = [
    { name: "OSAP", balance: 40000, rate: 0.065, payment: 500 }, { name: "VISA", balance: 4000, rate: 0.18, payment: 160 },
    { name: "Sister", balance: 1000, rate: 0, payment: 50 }, { name: "Line of Credit", balance: 2500, rate: 0.05, payment: 47 },
    { name: "Car", balance: 12500, rate: 0.009, payment: 175 }];
  assert.deepStrictEqual(C.debtOrder(doug, "snowball").map((d) => d.name), ["Sister", "Line of Credit", "VISA", "Car", "OSAP"]);
  assert.deepStrictEqual(C.debtOrder(doug, "avalanche").map((d) => d.name), ["VISA", "OSAP", "Line of Credit", "Car", "Sister"]);
  const s = C.debtPayoff(doug, "snowball", 0), a = C.debtPayoff(doug, "avalanche", 0), none = C.debtPayoff(doug, "none", 0);
  assert.ok(s.months < none.months && a.months <= s.months + 1);
  assert.ok(a.interest <= s.interest + 1e-6);
  assert.ok(Object.values(s.paidOff).every((m) => m > 0));
});

test("car: 25% then 15% depreciation; buying 2 years used saves about 35% (Ch6 slide 74)", () => {
  const r = C.carValue(66000, 0.25, 0.15);
  near(r.year1, 49500, 0.01); near(r.year2, 42075, 0.01); near(1 - r.year2 / 66000, 0.3625, 0.001);
});

test("budget flags transportation over 15% and investing under 10%", () => {
  const b = C.budgetCheck({ income: 4000, transport: 800, investing: 200, housing: 1000 }, { transport_max_pct: 0.15, invest_min_pct: 0.10 });
  assert.strictEqual(b.transportOk, false); assert.strictEqual(b.investOk, false);
  near(b.transportPct, 0.2, 1e-9);
});

test("emergency months stay within 3 to 24", () => {
  assert.strictEqual(C.emergencyMonths(0, 0, 0, [3, 24]), 3);
  assert.strictEqual(C.emergencyMonths(2, 2, 2, [3, 24]), 24);
  const mid = C.emergencyMonths(1, 1, 1, [3, 24]);
  assert.ok(mid > 3 && mid < 24);
});

test("RRSP vs TFSA: same tax rate now and later gives the same result", () => {
  const r = C.rrspVsTfsa(10000, 0.3, 0.3, 0.06, 30);
  near(r.rrsp, r.tfsa, 0.01);
  assert.ok(C.rrspVsTfsa(10000, 0.4, 0.2, 0.06, 30).rrsp > C.rrspVsTfsa(10000, 0.4, 0.2, 0.06, 30).tfsa);
});

// ---- open-ended inputs: the same functions take a student's own numbers, rules and rows ----
test("starting balances add to savings, TFSA and RESP growth", () => {
  const base = C.monthlySavings(100, 0.06, 10), more = C.monthlySavings(100, 0.06, 10, [], 5000);
  near(more.final - base.final, 5000 * Math.pow(1.06, 10), 0.01); assert.strictEqual(more.contributed, base.contributed + 5000);
  near(C.tfsaGrowth(0, 0.10, 0.02, 5, 1000).final, 1000 * Math.pow(1.08, 5), 1e-6);
  assert.strictEqual(C.resp(0, 3, 0, F, 1000).final, 1000);
});

test("mortgage: monthly compounding costs more than semi-annual; extra payments shorten it", () => {
  const semi = C.mortgage(500000, 0.05, 25), monthly = C.mortgage(500000, 0.05, 25, 12, 12), extra = C.mortgage(500000, 0.05, 25, 12, 2, 500);
  assert.ok(monthly.payment > semi.payment);
  assert.ok(extra.years < 25 && extra.interestPaid < semi.interest);
  assert.ok(C.frequencies(500000, 0.05, 25, 12)[0].interest > C.frequencies(500000, 0.05, 25)[0].interest);
});

test("brackets typed in any order, with a blank top, sort into a working tax table", () => {
  const b = C.makeBrackets([{ upTo: null, rate: 0.33 }, { upTo: 58523, rate: 0.15 }, { upTo: 117045, rate: 0.205 }, { upTo: 258482, rate: 0.29 }, { upTo: 181440, rate: 0.26 }]);
  assert.deepStrictEqual(b, { upTo: F.federal_brackets.upTo, rates: F.federal_brackets.rates });
  assert.deepStrictEqual(C.makeBrackets([]), { upTo: [null], rates: [0] });
  near(C.bracketTax(130000, C.makeBrackets([{ upTo: 50000, rate: 0.1 }, { upTo: null, rate: 0.2 }])).total, 5000 + 16000, 1e-9);
});

test("car values follow any list of yearly losses, repeating the last", () => {
  const v = C.carValues(66000, [0.25, 0.15], 3);
  near(v[1], 49500, 0.01); near(v[2], 42075, 0.01); near(v[3], 42075 * 0.85, 0.01);
  assert.deepStrictEqual(C.carValues(100, [], 2), [100, 100, 100]);
});

test("CMHC premium tiers work in any order and with other rules", () => {
  const F2 = { cmhc_down: F.cmhc_down, cmhc_premiums: [...F.cmhc_premiums].reverse() };
  near(C.cmhc(650000, 40000, F2).premium, 24400, 0.5);
  const F3 = { cmhc_down: { low: 0.1, first: 1e9, high: 0.1 }, cmhc_premiums: [] };
  assert.strictEqual(C.cmhc(650000, 65000, F3).minDown, 65000); assert.strictEqual(C.cmhc(650000, 65000, F3).premium, 0);
});

test("huge year counts are capped so a typo can't freeze the page", () => {
  const t0 = Date.now();
  assert.equal(C.tfsaGrowth(7000, 0.1, 0.02, 1e12).series.length, 100);
  assert.equal(C.resp(2500, 1e9, 0.05, { cesg_rate: 0.2, cesg_max_year: 500, cesg_lifetime: 7200, resp_lifetime: 50000 }).rows.length, 100);
  assert.equal(C.monthlySavings(250, 0.1, 1e12).series.length, 100);
  assert.equal(C.growthCompare(10000, 500, 0.08, 0.02, 1e12).series.length, 100);
  assert.equal(C.carValues(30000, [0.2], 1e12).length, 101);
  assert.equal(C.yearlyByAge(2000, 0.1, 19, 1e12, 1e12).series.length, 102);
  assert.ok(isFinite(C.bondPrice(1000, 0.05, 0.06, 1e12, 2)));
  assert.ok(isFinite(C.mortgage(500000, 0.05, 1e12).payment));
  assert.ok(Date.now() - t0 < 2000);
});
