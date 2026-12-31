// lib/kits/limit-rates.js: tokens to API dollars to percent of the week. The
// fixture's stretches were made backwards from known rates ($50 a point, and
// $20 for Fable, in the busy period; $25 in the plain one), so a fit that
// drifts, a price written into the kit, or a stretch that should be left out
// and is not, shows as a wrong rate.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><body></body>' });
window.eval(readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'));
runLib(window, 'lib/kits/session-usage.js', 'lib/kits/limit-rates.js');
const FILE = JSON.parse(readFileSync(path.join(repoRoot, 'node/test/fixtures/limit/stretches.json'), 'utf8'));
const L = window.LimitRates;
const near = (a, b, what, by = 0.01) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);
test.after(() => window.close());

test('tokens are priced from SessionUsage, a cache write at its own rate', () => {
  const p = L.priced('claude-opus-5-6', { input: 1e6, output: 1e6, read: 1e6, w1: 1e6, w5: 1e6 });
  const { input, output, cacheRead } = window.SessionUsage.PRICES['claude-opus-5-6'];
  near(p.d.fresh, input * (1 + 2 + 1.25), 'fresh'); near(p.d.output, output, 'output'); near(p.d.read, cacheRead, 'read');
  assert.equal(L.priced('no-such-model', {}), null);
});

test('the two rates come back, without the stretch marked apart or the open one', () => {
  const busy = L.fold(FILE).periods.find((p) => p.key === 'busy');
  near(busy.rate.other, 50, 'other models'); near(busy.rate.fable, 20, 'Fable');
  assert.equal(busy.n, 3); assert.equal(busy.assumed, false); near(busy.miss, 0, 'the widest miss');
});

test('a period with too little Fable takes the ratio and says so', () => {
  const r = L.fold(FILE), plain = r.periods.find((p) => p.key === 'plain');
  assert.equal(plain.assumed, true); near(plain.rate.other, 25, 'other models', 0.1); near(plain.rate.other / plain.rate.fable, 2.5, 'the ratio');
  assert.match(L.html(r), /Too little Fable to fit/);
});

test('a week adds its stretches, and use the records lack shows as unexplained', () => {
  const r = L.fold(FILE), [now, before] = r.weeks;
  assert.deepEqual([now.start, now.end, now.rows.length, before.points], [0, 92, 5, 40]);
  near(now.sum, now.rows.reduce((a, x) => a + x.sum, 0), 'the week and its stretches');
  near(now.lines.reduce((a, l) => a + l.points, 0), now.sum, 'the week and its models');
  const html = L.html(r, { pick: '2026-11-11T00:00:00Z' });
  assert.match(html, /Not explained by the records<\/span><span[^>]*>30%/);
  assert.match(html, /href="https:\/\/example\.com\/report"/);
});

test('a model with no price is named, not counted as free', () => {
  const f = structuredClone(FILE);
  f.stretches[2].tokens['claude-new-9'] = { input: 5, output: 5, read: 5, w1: 0, w5: 0 };
  assert.match(L.html(L.fold(f), { pick: f.stretches[2].from }), /No price: claude-new-9/);
});

test('the pane opens on what 1% buys, then the newest week worked through', () => {
  const html = L.html(L.fold(FILE));
  assert.ok(html.indexOf('data-limit-rates') < html.indexOf('data-limit-sheet="week:'), 'the rates come first');
  assert.doesNotMatch(html, /of the week used/);
  const [week] = L.fold(FILE).weeks, line = (h) => /data-limit-fable>.*?font-medium">([\d.]+)%/s.exec(h)?.[1];
  near(+line(html), 2 * week.est.fable, 'Fable against its own limit, half the week', 0.6);
  assert.equal(line(L.html(L.fold(FILE), { pick: week.rows[0].id })), undefined, 'a stretch is not held against a week\'s limit');
  assert.match(L.html(L.fold({ ...FILE, stretches: [] })), /No readings/);
});
