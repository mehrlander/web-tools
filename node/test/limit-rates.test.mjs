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
  const r = L.fold(FILE), plain = r.periods.find((p) => p.key === 'plain'), old = r.weeks[0];
  assert.equal(plain.assumed, true); near(plain.rate.other, 25, 'other models', 0.1); near(plain.rate.other / plain.rate.fable, 2.5, 'the ratio');
  assert.match(L.tip(r, old.id, 'calc'), /Too little Fable to fit[^>]*>≈/);
});

test('a week adds its stretches, and use the records lack shows as unexplained', () => {
  const r = L.fold(FILE), [before, now] = r.weeks;
  assert.deepEqual([now.points, now.rows.length, before.points], [92, 5, 40]);
  near(now.sum, now.rows.reduce((a, x) => a + x.sum, 0), 'the week and its stretches');
  near(now.lines.reduce((a, l) => a + l.points, 0), now.sum, 'the week and its models');
  const html = L.card(r, now.id, { pick: '2026-11-11T00:00:00Z' });
  assert.match(html, /data-limit-tip="gap"[\s\S]*?30%/);
  assert.match(L.tip(r, '2026-11-11T00:00:00Z', 'gap'), /Not in the session records[\s\S]*href="https:\/\/example\.com\/report"/);
});

// Opus output that costs `usd`, in the hour given, as an extract holds it.
const ran = (hours) => ({ prompts: [{ at: Object.keys(hours)[0] + ':05:00Z', hours: Object.fromEntries(Object.entries(hours).map(([h, usd]) =>
  [h, { steps: 1, models: { 'claude-opus-5-6': { output: usd / window.SessionUsage.PRICES['claude-opus-5-6'].output * 1e6 } } }])) }] });

test('hours: a turn counts in each hour it ran, its helpers and a turn with no hours too', () => {
  const out = (n) => ({ 'claude-opus-5-6': { output: n, cache_read: 1, cache_write_5m: 2 } });
  const got = L.hours([{ prompts: [{ at: '2026-11-08T01:10:00Z', hours: { '2026-11-08T01': { models: out(1), agents: { models: out(10) } }, '2026-11-08T02': { models: out(100) } } }] },
    { prompts: [{ at: '2026-11-08T02:59:00Z', models: out(1000) }], unowned: { models: out(5) }, last_step_at: '2026-11-08T03:30:00Z' }]);
  assert.deepEqual([...got].map((x) => [new Date(x.t).toISOString().slice(11, 13), x.tokens['claude-opus-5-6'].output, x.tokens['claude-opus-5-6'].w5]), [['01', 11, 4], ['02', 1100, 4], ['03', 5, 2]]);
});

test('dollars turn to percent at the rate of the hour they were spent in', () => {
  const turn = Date.parse(FILE.periods[1].from), hour = (n) => new Date(turn + n * 36e5).toISOString().slice(0, 13);
  const r = L.fold(FILE, { hours: L.hours([ran({ [hour(-1)]: 100, [hour(1)]: 100 })]) }), rate = Object.fromEntries(r.periods.map((p) => [p.key, p.rate.other]));
  const sum = r.weeks.reduce((a, w) => a + w.sum, 0);
  near(sum, 100 / rate.plain + 100 / rate.busy, 'one hour each side of the change');
  near(r.days.reduce((a, d) => a + d.sum, 0), sum, 'the days and the weeks');
});

test('a week whose reset no reading saw starts where the first reading works back to, and says so', () => {
  const f = structuredClone(FILE), i = f.readings.findLastIndex((x) => x.reset);
  Object.assign(f.readings[i], { at: '2026-11-08T12:00:00Z', percent: 4 });
  f.stretches.find((x) => x.from === '2026-11-08T00:00:00Z').from = '2026-11-08T12:00:00Z';
  // Each hour here is 2 points, so 4% is two hours of work.
  const r = L.fold(f, { hours: L.hours([ran(Object.fromEntries(['06', '08', '10', '11', '13'].map((h) => ['2026-11-08T' + h, 100])))]) }), w = r.weeks.at(-1);
  assert.equal(new Date(w.from).toISOString(), '2026-11-08T10:00:00.000Z');
  assert.equal(w.guess, true);
  near(w.sum, 300 / r.periods.at(-1).rate.other, 'the hours since', 0.05);
  assert.match(L.tip(r, w.id, 'read'), /Reset ≈/);
  assert.equal(L.fold(FILE).weeks.at(-1).guess, false);
});

test("the account's newest reading joins the week, and says when it ends", () => {
  const resets = Date.parse('2026-11-15T00:00:00Z'), at = Date.parse('2026-11-13T00:00:00Z');
  const w = L.fold(FILE, { live: { percent: 97, at, resets } }).weeks.at(-1);
  assert.deepEqual([w.points, w.to, w.seen.at], [97, resets, at]);
  assert.equal(L.fold(FILE, { live: { percent: 5, at: at - 5 * 864e5, resets } }).weeks.at(-1).points, 92, 'an older one does not');
});

test('a model with no price is named, not counted as free', () => {
  const f = structuredClone(FILE);
  f.stretches[2].tokens['claude-new-9'] = { input: 5, output: 5, read: 5, w1: 0, w5: 0 };
  const r = L.fold(f), w = r.weeks.find((x) => x.rows.some((y) => y.id === f.stretches[2].from));
  assert.match(L.card(r, w.id, { pick: f.stretches[2].from }), /No price: claude-new-9/);
});

test('the graph has every week, oldest first, a dot for every reading and a bar for every day', () => {
  const r = L.fold(FILE), html = L.graph(r), all = (re) => [...html.matchAll(re)].map((m) => m[1]);
  assert.deepEqual(all(/data-limit-row="([^"]+)"/g), [...L.ids(r)]);
  assert.ok(r.weeks[0].from < r.weeks[1].from);
  assert.equal(all(/(Claude reported) \d+%/g).length, FILE.readings.length);
  assert.deepEqual(all(/data-limit-day="([^"]+)"/g), [...r.days.map((d) => d.id)]);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test('work against the limit: a dot for each closed stretch, a line for each period, the picked one pressed', () => {
  const r = L.fold(FILE), week = r.weeks.at(-1), pick = week.rows[1].id;
  const html = L.card(r, week.id, { pick }).split('data-limit-fit')[1];
  assert.equal(html.split('data-limit-stretch="').length - 1, FILE.stretches.filter((x) => !x.open).length);
  assert.equal(html.split('<line ').length - 1, r.periods.length);
  assert.deepEqual([...html.matchAll(/data-limit-stretch="([^"]+)" aria-pressed="true"/g)].map((m) => m[1]), [pick]);
  assert.doesNotMatch(html, /NaN|undefined|Infinity/);
});

test('a day is worked through by its models, with no reading to hold it against', () => {
  const r = L.fold(FILE), d = r.days.at(-2), html = L.card(r, d.of, { pick: d.id });
  assert.ok(html.includes(`data-limit-sheet="${d.id}"`));
  assert.match(html, /data-limit-tip="calc"/);
  assert.doesNotMatch(html, /data-limit-tip="(read|gap|fable)"/);
});

test('a week is held against the Fable limit, half of it, and a stretch is not', () => {
  const r = L.fold(FILE), week = r.weeks.at(-1), line = (h) => /data-limit-tip="fable".*?([\d.]+)%/s.exec(h)?.[1];
  near(+line(L.card(r, week.id)), 2 * week.est.fable, 'Fable against its own limit', 0.6);
  assert.equal(line(L.card(r, week.id, { pick: week.rows[0].id })), undefined);
});

test('a calculated figure opens on its tokens, prices, rate and fit; a reported one on its two readings', () => {
  const r = L.fold(FILE), week = r.weeks.at(-1), links = { records: 'https://example.com/r', prices: 'https://example.com/p', readings: 'https://example.com/l', live: 'https://example.com/a' };
  const calc = L.tip(r, week.id, 'calc', links), read = L.tip(r, week.id, 'read', links), p = r.periods.find((x) => x.key === week.rows[0].period);
  for (const k of ['records', 'prices', 'readings']) assert.ok(calc.includes(links[k]), k);
  assert.equal(calc.split('data-limit-full')[1].split('±').length - 1, r.periods.length, 'a full week for each period'); assert.ok(calc.includes(`over ${p.n} stretches`)); assert.ok(calc.includes(Math.round(week.sum) + '%'));
  assert.match(read, /Reset [\s\S]*>0%<[\s\S]*>92%</); assert.ok(read.includes(links.live));
  assert.match(L.tip(r, week.rows[1].id, 'read', links), /Used between/);
  assert.match(calc, /Anthropic does not publish/);
});

test('on the plan basis a full week is one price for every model, and the percents hold', () => {
  const r = L.fold(FILE), week = r.weeks.at(-1);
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
