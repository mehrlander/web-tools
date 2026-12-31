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
  const r = L.fold(FILE), plain = r.periods.find((p) => p.key === 'plain'), old = r.weeks.at(-1);
  assert.equal(plain.assumed, true); near(plain.rate.other, 25, 'other models', 0.1); near(plain.rate.other / plain.rate.fable, 2.5, 'the ratio');
  assert.match(L.tip(r, old.id, 'calc'), /Too little Fable to fit[^>]*>≈/);
});

test('a week adds its stretches, and use the records lack shows as unexplained', () => {
  const r = L.fold(FILE), [now, before] = r.weeks;
  assert.deepEqual([now.start, now.end, now.rows.length, before.points], [0, 92, 5, 40]);
  near(now.sum, now.rows.reduce((a, x) => a + x.sum, 0), 'the week and its stretches');
  near(now.lines.reduce((a, l) => a + l.points, 0), now.sum, 'the week and its models');
  const html = L.card(r, now.id, { pick: '2026-11-11T00:00:00Z' });
  assert.match(html, /data-limit-tip="gap"[\s\S]*?30%/);
  assert.match(L.tip(r, '2026-11-11T00:00:00Z', 'gap'), /Not in the session records[\s\S]*href="https:\/\/example\.com\/report"/);
});

test('a model with no price is named, not counted as free', () => {
  const f = structuredClone(FILE);
  f.stretches[2].tokens['claude-new-9'] = { input: 5, output: 5, read: 5, w1: 0, w5: 0 };
  const r = L.fold(f), w = r.weeks.find((x) => x.rows.some((y) => y.id === f.stretches[2].from));
  assert.match(L.card(r, w.id, { pick: f.stretches[2].from }), /No price: claude-new-9/);
});

test('the list is a row a week, newest first', () => {
  const r = L.fold(FILE), rows = [...L.list(r).matchAll(/data-limit-row="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(rows, [...r.weeks.map((w) => w.id)]); assert.deepEqual([...L.ids(r)], rows);
  assert.ok(r.weeks[0].from > r.weeks[1].from);
});

test('a week is held against the Fable limit, half of it, and a stretch is not', () => {
  const r = L.fold(FILE), [week] = r.weeks, line = (h) => /data-limit-tip="fable".*?([\d.]+)%/s.exec(h)?.[1];
  near(+line(L.card(r, week.id)), 2 * week.est.fable, 'Fable against its own limit', 0.6);
  assert.equal(line(L.card(r, week.id, { pick: week.rows[0].id })), undefined);
});

test('a calculated figure opens on its tokens, prices, rate and fit; a reported one on its two readings', () => {
  const r = L.fold(FILE), [week] = r.weeks, links = { records: 'https://example.com/r', prices: 'https://example.com/p', readings: 'https://example.com/l', live: 'https://example.com/a' };
  const calc = L.tip(r, week.id, 'calc', links), read = L.tip(r, week.id, 'read', links), p = r.periods.find((x) => x.key === week.rows[0].period);
  for (const k of ['records', 'prices', 'readings']) assert.ok(calc.includes(links[k]), k);
  assert.equal(calc.split('data-limit-full')[1].split('±').length - 1, r.periods.length, 'a full week for each period'); assert.ok(calc.includes(`over ${p.n} stretches`)); assert.ok(calc.includes(Math.round(week.sum) + '%'));
  assert.match(read, />0%<[\s\S]*>92%<[\s\S]*Used between/); assert.ok(read.includes(links.live));
  assert.match(calc, /Anthropic does not publish/);
});

test('on the plan basis a full week is one price for every model, and the percents hold', () => {
  const r = L.fold(FILE), [week] = r.weeks;
  const read = (plan) => [...L.card(r, week.id, { plan }).matchAll(/data-limit-model="([^"]+)".*?>\$([\d.,]+)<span[^>]*>of \$([\d,]+)<\/span><\/span>\s*<span[^>]*>([\d.]+)%/gs)]
    .map((m) => ({ key: m[1], cost: +m[2].replaceAll(',', ''), of: +m[3].replaceAll(',', ''), pct: +m[4] }));
  const api = read(false), plan = read(true);
  assert.equal(api.length, week.lines.length); assert.equal(plan.length, api.length);
  assert.ok(new Set(api.map((l) => l.of)).size > 1, 'at API prices Fable has its own full week');
  assert.deepEqual([...new Set(plan.map((l) => l.of))], [46]);
  assert.deepEqual(plan.map((l) => l.pct), api.map((l) => l.pct));
  for (const l of [...api, ...plan]) near(100 * l.cost / l.of, l.pct, l.key, 1);
});

test('a model is set against Opus on Opus\'s own tokens, by price or by share of the week', () => {
  const r = L.fold(FILE), week = r.weeks.find((w) => ['opus', 'fable'].every((k) => w.lines.some((l) => l.key === k)));
  const [opus, fable] = ['opus', 'fable'].map((k) => week.lines.find((l) => l.key === k)), P = window.SessionUsage.PRICES;
  const last = (plan) => +/tokens as Fable.*?([\d.]+)×/s.exec(L.tip(r, week.id, 'times', {}, { model: 'fable', plan }))[1];
  const [a, b] = [opus, fable].map((l) => P[l.models.at(-1)]);
  const api = (opus.d.read * b.cacheRead / a.cacheRead + opus.d.fresh * b.input / a.input + opus.d.output * b.output / a.output) / opus.cost;
  near(last(false), api, 'at API prices', 0.06); near(last(true), api * opus.rate / fable.rate, 'of the week', 0.06);
  const html = L.card(r, week.id, { plan: true });
  assert.match(html, />1×</); assert.ok(html.includes(last(true) + '×'));
});
