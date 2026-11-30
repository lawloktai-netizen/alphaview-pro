/* node calc/sopdelta.test.js */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const S = require('./sopdelta.js');
const M = require('./optmath.js');
const OC = require('./chain.js');

const src = fs.readFileSync(path.join(__dirname, 'sopdelta.js'), 'utf8');
assert.ok(!/60\s*[-–]\s*120/.test(src), 'no invented 60-120 DTE window');
assert.ok(!/365\s*[-–]\s*730/.test(src), 'no invented 365-730 DTE window');
assert.ok(!/40\s*[-–]\s*55/.test(src), 'no invented 40-55 DTE window');
assert.strictEqual(S.resolve('collar').structure, 'collar');
assert.ok(S.resolve('collar').legs.every(l => l.mode !== 'delta'), 'collar has no delta target');
assert.ok(!/target:\s*0\.15\b/.test(src), 'wheel is not a hard-coded 0.15');

function row(strike, delta, mid) {
  const rec = { strike: strike, bid: mid, ask: mid, mid: mid, iv: 0.25 };
  if (delta != null) rec.delta = delta;
  return rec;
}
function book(puts, calls) {
  return { puts: puts, calls: calls };
}
const chain = {
  '2026-12-18': book(
    [row(130, -0.9, 32), row(120, -0.7, 22), row(110, -0.55, 12), row(100, -0.48, 6),
      row(95, -0.3, 4), row(90, -0.2, 3), row(85, -0.16, 2), row(80, -0.15, 1.5), row(75, -0.1, 1)],
    [row(70, 0.9, 32), row(80, 0.75, 22), row(90, 0.6, 12), row(95, 0.5, 8), row(100, 0.45, 6),
      row(105, 0.3, 4), row(110, 0.2, 2.5), row(115, 0.15, 1.6), row(120, 0.1, 1)],
  ),
  '2027-12-17': book(
    [],
    [row(70, 0.9, 40), row(80, 0.78, 30), row(85, 0.74, 26), row(100, 0.55, 12)],
  ),
  '2026-12-04': book([], [row(110, 0.28, 1.2), row(115, 0.19, 0.8), row(120, 0.08, 0.3)]),
};

const expirations = ['2026-12-04', '2026-12-18', '2027-01-15', '2027-12-17'];
const today = '2026-11-29';
function run(id, variant, symbol, near) {
  const rule = S.resolve(id, variant, symbol || 'SPY');
  const tpl = {
    bull_put: [{ t: 'put' }, { t: 'put' }],
    bear_call: [{ t: 'call' }, { t: 'call' }],
    long_call: [{ t: 'call' }],
    long_put: [{ t: 'put' }],
    bull_call: [{ t: 'call' }, { t: 'call' }],
    bear_put: [{ t: 'put' }, { t: 'put' }],
    iron_condor: [{ t: 'put' }, { t: 'put' }, { t: 'call' }, { t: 'call' }],
    long_straddle: [{ t: 'call' }, { t: 'put' }],
    csp: [{ t: 'put' }],
    covered_call: [{ t: 'stock' }, { t: 'call' }],
    pmcc: [{ t: 'call', far: 365 }, { t: 'call' }],
    protective_put: [{ t: 'stock' }, { t: 'put' }],
    collar: [{ t: 'stock' }, { t: 'put' }, { t: 'call' }],
  }[id];
  return S.plan({
    templateLegs: tpl, rule: rule, expirations: expirations, today: today,
    nearExpiry: near || '2026-12-18', spot: 100, r: 0.04, q: 0, iv: 0.25,
    chain: exp => chain[exp] || chain['2026-12-18'],
    bs: M.bs, impliedVol: M.impliedVol, daysBetween: M.daysBetween,
    farExpiry: (nearIso, days) => '2027-12-17',
  });
}
function strikes(plan) { return plan.legs.map(l => l.strike); }

const lazy = run('bull_put', 'lazy');
assert.deepStrictEqual(strikes(lazy), [85, 80], 'lazy short put is 0.16, wing $5, not 6% spot');
assert.strictEqual(lazy.legs[0].measured.src, 'chain');
assert.ok(lazy.legs[0].spec.label.includes('0.16'));
assert.ok(!/0\.60|目標 0\.6/.test(lazy.legs[0].spec.label));

const adv = run('bull_put', 'adv_up');
assert.deepStrictEqual(strikes(adv), [90, 85], 'advanced short put 0.2 then $5 lower');
assert.strictEqual(S.indexWing('SPX'), 50);
assert.strictEqual(S.indexWing('^SPX'), 50);
assert.strictEqual(S.indexWing('SPY'), 5);
const spx = S.plan({
  templateLegs: [{ t: 'put' }, { t: 'put' }],
  rule: S.resolve('bull_put', 'lazy', 'SPX'),
  expirations: expirations, today: today, nearExpiry: '2026-12-18', spot: 100,
  chain: () => book(
    [row(90, -0.16, 2), row(80, -0.1, 1), row(40, -0.02, 0.2), row(45, -0.03, 0.3)],
    [],
  ),
  bs: M.bs, impliedVol: M.impliedVol, daysBetween: M.daysBetween,
});
assert.strictEqual(spx.legs[0].strike, 90);
assert.strictEqual(spx.legs[1].strike, 40, 'SPX wing is $50, closest listed strike');

const guide = run('bull_put', 'guide');
assert.deepStrictEqual(strikes(guide), [90, 80], 'guide short 0.2 long 0.15');
assert.ok(guide.legs[1].spec.label.includes('0.15'));

const bcs = run('bear_call', 'adv_down');
assert.deepStrictEqual(strikes(bcs), [110, 115]);
const bcsGuide = run('bear_call', 'guide');
assert.deepStrictEqual(strikes(bcsGuide), [110, 115]);

const call = run('long_call');
assert.strictEqual(call.legs[0].strike, 90, 'inside 0.5-0.8, closest to the middle of 0.5-0.7');
assert.ok(call.legs[0].spec.label.includes('0.5–0.7'));
assert.ok(call.legs[0].spec.label.includes('0.8'));
assert.ok(!call.legs[0].spec.label.includes('0.60'));

const put = run('long_put');
assert.strictEqual(put.legs[0].strike, 110, '0.55 is inside 0.5-0.8 and closer to the middle than 0.70');

const bullCall = run('bull_call');
assert.deepStrictEqual(strikes(bullCall), [90, 105], 'long 0.5-0.7, short 0.2-0.4');
assert.ok(bullCall.legs[1].spec.range[0] === 0.2 && bullCall.legs[1].spec.range[1] === 0.4);

const bearPut = run('bear_put');
assert.strictEqual(bearPut.legs[0].strike, 110);
assert.strictEqual(bearPut.legs[1].strike, 95, 'short put stays inside 0.25-0.4, not the guide 0.2');
assert.deepStrictEqual(bearPut.legs[1].spec.range, [0.25, 0.4]);

const ic = run('iron_condor');
assert.deepStrictEqual(strikes(ic), [80, 90, 110, 115]);
assert.ok(ic.legs.every(l => !/鐵鷹.*0\.\d\d$/.test(l.spec.label)));
assert.ok(S.resolve('iron_condor').summary.includes('冇獨立'));

const straddle = run('long_straddle');
assert.strictEqual(straddle.legs[0].strike, 100);
assert.strictEqual(straddle.legs[1].strike, 100);

const wheel = run('csp', 'wheel');
assert.strictEqual(wheel.legs[0].strike, 80, 'the contract inside 0.1-0.2 nearest the range centre');
assert.ok(wheel.legs[0].spec.label.includes('0.1–0.2'));
assert.ok(!/0\.15/.test(wheel.legs[0].spec.label), 'label stays the range, not a single 0.15');
const csp = run('csp', 'guide');
assert.strictEqual(csp.legs[0].strike, 90);

const cc = run('covered_call');
assert.strictEqual(cc.legs[1].strike, 115, '0.15 is inside 0.1-0.2; 0.20 is the other edge');

const pm = run('pmcc', null, 'AAPL', '2026-12-04');
assert.strictEqual(pm.legs[0].expiry, '2027-12-17');
assert.strictEqual(pm.legs[0].strike, 85);
assert.strictEqual(pm.legs[1].expiry, '2026-12-18');
assert.strictEqual(pm.legs[1].strike, 110);
assert.ok(pm.legs[0].spec.guidance.includes('0.4'));

assert.strictEqual(run('protective_put', 'otm').legs[1].strike, 95);
assert.strictEqual(run('protective_put', 'atm').legs[1].strike, 100);
assert.strictEqual(run('protective_put', 'itm').legs[1].strike, 120);
assert.ok(S.resolve('protective_put', 'atm').summary.includes('0.5'));

const collarChain = book(
  [row(95, -0.25, 5), row(90, -0.2, 3.0), row(80, -0.1, 1.0), row(10, -0.01, 0.01)],
  [row(105, 0.25, 2.0), row(110, 0.2, 3.1), row(120, 0.1, 1.8), row(400, 0.01, 0.01)],
);
const collar = S.plan({
  templateLegs: [{ t: 'stock' }, { t: 'put' }, { t: 'call' }],
  rule: S.resolve('collar'),
  expirations: expirations, today: today, nearExpiry: '2026-12-18', spot: 100,
  chain: () => collarChain,
  bs: M.bs, impliedVol: M.impliedVol, daysBetween: M.daysBetween,
});
assert.strictEqual(collar.legs[1].strike, 90, 'put premium 3 vs call 3.1, not the ±0.25 pair');
assert.strictEqual(collar.legs[2].strike, 110);
assert.ok(collar.legs[1].strike < collar.legs[2].strike);

const estRow = { strike: 100, bid: 2, ask: 2.2, mid: 2.1, iv: 0.2 };
const est = S.measureRow({ row: estRow, type: 'put', spot: 100, T: 30 / 365, r: 0.04, q: 0, iv: 0.2, bs: M.bs, impliedVol: M.impliedVol });
assert.strictEqual(est.src, 'est');
assert.ok(est.delta < 0);
const chained = S.measureRow({ row: Object.assign({ delta: -0.16 }, estRow), type: 'put', spot: 100, T: 30 / 365, r: 0.04, q: 0, iv: 0.9, bs: M.bs });
assert.strictEqual(chained.src, 'chain');
assert.strictEqual(chained.delta, -0.16);

assert.strictEqual(S.chooseExpiry([
  { iso: 'a', dte: 30 }, { iso: 'b', dte: 42 }, { iso: 'c', dte: 60 },
], { min: 40, aim: 45 }).iso, 'b');
assert.strictEqual(S.chooseExpiry([
  { iso: 'a', dte: 42 }, { iso: 'b', dte: 50 }, { iso: 'c', dte: 80 },
], { min: 45, aim: 45 }).iso, 'b');
assert.strictEqual(S.chooseExpiry([
  { iso: 'a', dte: 7 }, { iso: 'b', dte: 21 }, { iso: 'c', dte: 45 },
], { min: 14, max: 30, aim: 22 }).iso, 'b');
assert.strictEqual(S.chooseExpiry([
  { iso: 'a', dte: 30 }, { iso: 'b', dte: 180 }, { iso: 'c', dte: 400 }, { iso: 'd', dte: 700 },
], { min: 365, aim: 365 }).iso, 'c');
assert.strictEqual(S.resolve('short_strangle'), null);
assert.strictEqual(S.resolve('iron_fly'), null);

const baked = OC.chainsFromCompact(JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'chains', 'SPY.json'), 'utf8')));
const asOf = String(baked.asOf || '2026-11-09').slice(0, 10);
const liveExp = baked.expirations
  .map(iso => ({ iso: iso, dte: M.daysBetween(asOf, iso) }))
  .filter(x => x.dte >= 20 && x.dte <= 90)
  .sort((a, b) => a.dte - b.dte)[0];
assert.ok(liveExp, 'SPY chain needs a 20-90 DTE expiry');
const spyPlan = S.plan({
  templateLegs: [{ t: 'put' }, { t: 'put' }],
  rule: S.resolve('bull_put', 'guide', 'SPY'),
  expirations: baked.expirations, today: asOf, nearExpiry: liveExp.iso,
  spot: baked.spot, r: 0.04, q: 0.01, iv: 0.2,
  chain: exp => baked.chains[exp],
  bs: M.bs, impliedVol: M.impliedVol, daysBetween: M.daysBetween,
});
assert.ok(spyPlan.legs[0].strike > spyPlan.legs[1].strike);
const shortMag = Math.abs(spyPlan.legs[0].measured.delta);
const longMag = Math.abs(spyPlan.legs[1].measured.delta);
assert.ok(shortMag > longMag, 'short put delta ' + shortMag + ' should exceed long ' + longMag);
assert.ok(Math.abs(shortMag - 0.2) < 0.08, 'short put ' + shortMag + ' near 0.2 on ' + liveExp.iso);
assert.ok(Math.abs(longMag - 0.15) < 0.08, 'long put ' + longMag + ' near 0.15');
assert.strictEqual(spyPlan.legs[0].measured.src, 'est', 'baked SPY chain has no exchange delta');
const pctStrike = baked.spot * 0.95;
const pctRow = baked.chains[liveExp.iso].puts.reduce((a, b) => Math.abs(b.strike - pctStrike) < Math.abs(a.strike - pctStrike) ? b : a);
const pctMag = Math.abs(S.measureRow({
  row: pctRow, type: 'put', spot: baked.spot, T: liveExp.dte / 365, r: 0.04, q: 0.01, iv: 0.2, bs: M.bs, impliedVol: M.impliedVol,
}).delta);
if (Math.abs(pctMag - 0.2) > Math.abs(shortMag - 0.2) + 0.01) {
  assert.notStrictEqual(spyPlan.legs[0].strike, pctRow.strike);
}

console.log('sopdelta.test.js ok', {
  spy: liveExp.iso, dte: liveExp.dte, short: spyPlan.legs[0].strike, shortMag: +shortMag.toFixed(3),
  long: spyPlan.legs[1].strike, longMag: +longMag.toFixed(3), pctStrike: pctRow.strike, pctMag: +pctMag.toFixed(3),
});
