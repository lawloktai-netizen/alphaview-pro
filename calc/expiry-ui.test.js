/* node calc/expiry-ui.test.js — expiry controls stay on listed chain dates. */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
const app = fs.readFileSync(path.join(__dirname, 'app.js'), 'utf8');

assert.ok(!/type\s*=\s*["']date["']/.test(html), 'calc page has a calendar date input');
assert.ok(!/type\s*=\s*["']date["']/.test(app), 'calc script builds a calendar date input');
assert.ok(!html.includes('id="expiry"'), 'left 到期日期 control is still in the page');
assert.ok(!app.includes("$('expiry')"), 'script still binds the removed date input');
assert.ok(html.includes('id="expSelect"'), 'chain expiry dropdown missing');
assert.ok(html.includes('id="dteLine"'), 'countdown missing');
assert.ok(html.includes('id="expChips"'), 'quick-pick chips missing');
assert.ok(!html.includes('fields f2'), 'expiry section is still a two-column pair');
assert.ok(/<select data-f="expiry"/.test(app), 'leg expiry is not a listed-date dropdown');
assert.ok(app.includes('snapRuleExpiry(rule)'), 'SOP DTE window no longer picks the expiry');
assert.ok(app.includes('alignOpenStrikes()'), 'dropdown change no longer re-picks strikes');

global.window = {
  OptMath: require('./optmath.js'),
  SopDelta: require('./sopdelta.js'),
  OptChain: require('./chain.js'),
  HK_OPTION_SPECS: {},
};
process.env.OPTCALC_TEST = '1';
const calc = require('./app.js');
const M = window.OptMath;

function loadExpiries(file) {
  const j = JSON.parse(fs.readFileSync(path.join(__dirname, 'data/chains', file), 'utf8'));
  return Object.keys(j.expiries).sort();
}

const today = M.isoDate(new Date());
function liveOf(all) { return all.filter(e => e > today); }
function closest(pool, iso) {
  let best = pool[0], bd = Infinity;
  for (const e of pool) {
    const d = Math.abs(M.daysBetween(iso, e));
    if (d < bd) { bd = d; best = e; }
  }
  return best;
}

for (const file of ['SPY.json', 'AAPL.json', '0700.HK.json']) {
  const all = loadExpiries(file);
  const live = liveOf(all);
  assert.ok(live.length > 0, file + ' has no future expiry');
  calc.state.symbol = file.startsWith('0') ? '0700.HK' : file.replace('.json', '');
  calc.state.expirations = all;
  assert.deepStrictEqual(calc.liveExpirations(), live);
  const targets = [7, 14, 30, 45, 60, 90].map(n => M.isoDate(M.addDays(today, n)));
  for (const iso of targets) {
    const hit = calc.snapExpiry(iso);
    assert.ok(live.includes(hit), file + ' chip snapped off the chain: ' + iso + ' -> ' + hit);
    assert.strictEqual(hit, closest(live, iso));
    assert.ok(!all.includes(iso) || hit === iso, 'a non-listed target must not be kept as itself');
  }
  const far = calc.farExpiry(live[0], 180);
  assert.ok(live.includes(far), file + ' far expiry left the chain: ' + far);
  assert.ok(far > live[0]);
}

calc.state.expirations = [];
const invented = calc.snapExpiry(M.isoDate(M.addDays(today, 30)));
assert.ok(!/^\d{4}-\d{2}-\d{2}$/.test(invented) || invented > today);
assert.ok(!loadExpiries('SPY.json').includes('2026-12-25') || calc.state.expirations.length === 0);

console.log('expiry ui ok', { today, spy: closest(liveOf(loadExpiries('SPY.json')), M.isoDate(M.addDays(today, 45))) });
