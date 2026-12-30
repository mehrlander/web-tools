// The Compactions card's context chart: kits/usage-chart.js drawing a usage
// extract (web-tools-private sessions/usage/YYYY/MM/<record name>.json) read
// through SessionUsage.fromExtract, inside alpineComponents/compactions.js.
// The kit is driven as a string builder at widths the test names; the
// component over a fake store, with the card's width set by hand, since jsdom
// has no layout.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, runLib, tick, until, repoRoot } from './bootstrap.mjs';

const { window } = makeWindow();
let factory = null;
window.Alpine = { data: (name, f) => { if (name === 'compactions') factory = f; } };
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/session-usage.js', 'lib/kits/usage-chart.js', 'lib/alpineComponents/compactions.js');
window.document.dispatchEvent(new window.Event('alpine:init'));

window.GH = {};   // its statics, which the page's client has
const extract = JSON.parse(readFileSync(path.join(repoRoot, 'node/test/fixtures/session-usage/extract.json'), 'utf8'));
const u = window.SessionUsage.fromExtract(extract);
const C = window.UsageChart;
const FIRST = '2026-11-04-0ddba11a-20261104T120000Z', SECOND = '2026-11-04-0ddba11a-20261104T140000Z';
const OTHER = '2026-10-01-feedbeef-20261001T100000Z';

test('the context panel alone: no cost panel, no legend, its own prompt axis', () => {
  const s = C.svg(u, 390, { ph: 96 });
  assert.match(s, /Context after each prompt/);
  assert.doesNotMatch(s, />Cost of each prompt<|>normal cost<|>idle re-load</);
  assert.match(s, /height="142"/, '22 above, 96 of panel, 24 for the prompt numbers');
  assert.equal((s.match(/data-k="\d+"/g) || []).length, u.prompts.length, 'one hit area per prompt');
});

test('the picked compaction: a tinted column at its prompt and a filled mark, the others hollow', () => {
  const s = C.svg(u, 600, { ph: 96, pick: 1, href: (c) => '?view=compactions&item=' + c.name });
  assert.equal((s.match(/data-usage-pick/g) || []).length, 1);
  const marks = s.match(/<a [^>]*data-cost-compaction[^>]*>/g) || [];
  assert.equal(marks.length, 2);
  assert.match(marks[1], /data-picked/);
  assert.doesNotMatch(marks[0], /data-picked/);
  assert.match(marks[0], new RegExp('data-name="' + FIRST + '"'));
  assert.match(marks[0], /href="\?view=compactions&amp;item=/, 'an ampersand in an address is escaped');
  assert.doesNotMatch(C.svg(u, 600, { ph: 96 }), /data-usage-pick|data-picked/, 'nothing picked by default');
});

test('the context panel alone is lettered in the text colours, never a series hue', () => {
  assert.doesNotMatch(C.svg(u, 600, { ph: 96 }), /<text[^>]*fill="#/);
});

test('combined: one short panel, the bars behind the line, dollars on a right axis, each series named', () => {
  const s = C.svg(u, 328, { ph: 48, combined: true, pick: 1 });
  assert.match(s, /height="82"/, '18 of legend, 48 of panel, 16 for the prompt numbers');
  assert.doesNotMatch(s, />Context after each prompt<|>Cost of each prompt</);
  assert.equal((s.match(/data-k="\d+"/g) || []).length, u.prompts.length, 'one hit area per prompt, not two');
  assert.ok((s.match(/data-usage-bar/g) || []).length > 0, 'the cost bars are drawn');
  assert.equal((s.match(/data-usage-right/g) || []).length, 3, 'three dollar labels on the right, level with the three on the left');
  assert.match(s, /data-usage-legend="line"[^>]*>context</);
  const grey = +(/data-usage-legend="bar"[^>]*>normal cost \$([\d.,]+)</.exec(s) || [])[1].replace(/,/g, '');
  const orange = +(/data-usage-legend="idle"[^>]*>idle re-load \$([\d.,]+)</.exec(s) || [])[1].replace(/,/g, '');
  assert.ok(Math.abs(grey + orange - u.totals.modelled) <= 1, "beside each cost entry, what its colour adds up to: the two make the session's cost");
  assert.ok(Math.abs(orange - u.totals.reload) <= 0.5);
  const narrow = C.svg(u, 150, { ph: 48, combined: true });
  assert.match(narrow, /data-usage-legend="bar"[^>]*>normal cost</, 'a row too narrow for the figures keeps the names');
  assert.match(s, /<path [^>]*stroke-opacity="0\.55"/, 'the context line is lighter than its hue');
  assert.equal((s.match(/data-usage-pick/g) || []).length, 1, 'the picked compaction is still picked out');
});

test('the record name and the extract path come from a summary id', () => {
  const X = window.Compactions;
  assert.equal(X.recordName(FIRST), '2026-11-04-0ddba11a');
  assert.equal(X.usagePath({ id: FIRST, day: '2026-11-04' }), 'sessions/usage/2026/11/2026-11-04-0ddba11a.json');
});

function component(files) {
  const reads = [];
  const c = factory(null);
  c.gh = { get: async (p) => { reads.push(p); if (!(p in files)) throw Object.assign(new Error('404'), { status: 404 }); return { text: files[p] }; } };
  c.rows = [FIRST, SECOND, OTHER].map((id) => ({ id, path: 'p/' + id + '.json', size: 1,
    day: id.slice(0, 10), short: id.slice(11, 19), at: new Date(0) }));
  c.sel = FIRST;
  return { c, reads };
}
const card = (c, id, width = 600) => {
  const box = window.document.createElement('div');
  Object.defineProperty(box, 'clientWidth', { value: width });
  window.document.body.append(box);
  const host = c.chartEl(id, false);
  box.append(host);
  return host;
};
// A host draws on the next animation frame once its card is in the page.
const drawn = (host) => until(() => host.querySelector('svg'), 'the chart');

test('the extract is read once a card is current, once per session, and drawn with its summary picked', async () => {
  const { c, reads } = component({ 'sessions/usage/2026/11/2026-11-04-0ddba11a.json': JSON.stringify(extract) });
  c.sel = OTHER;
  const far = window.document.createElement('div');
  window.document.body.append(far);
  c.fill(FIRST, far, false);
  await tick(12);
  assert.deepEqual(reads, [], 'nothing read for a card two away from the current one');
  const host = card(c, SECOND);
  c.read(SECOND);
  c.read(FIRST);
  await drawn(host);
  assert.deepEqual(reads.filter((p) => p.startsWith('sessions/usage/')), ['sessions/usage/2026/11/2026-11-04-0ddba11a.json']);
  const svg = host.querySelector('svg');
  assert.ok(svg, 'drawn once the extract arrived');
  assert.match(host.querySelector('[data-picked]').getAttribute('data-name'), new RegExp(SECOND));
  assert.equal(host.querySelector('[data-usage-link]'), null, 'the cost panel is on the card, so no link leads to it');
  assert.equal(svg.getAttribute('width'), '600');
  assert.equal(svg.getAttribute('height'), '82', 'one short panel for context and cost together');
  assert.ok(host.querySelector('[data-usage-bar]'), 'the cost bars are in it');
  const phone = card(c, SECOND, 328);
  await drawn(phone);
  assert.ok(phone.querySelector('[data-usage-bar]'), 'at phone width too');
});

test('a session without an extract draws nothing and says nothing', async () => {
  const { c } = component({});
  const host = card(c, OTHER);
  c.read(OTHER);
  await until(() => window.Compactions.USAGE.has('2026-10-01-feedbeef'), 'the answer that there is no extract');
  await tick(12);
  assert.equal(host.childElementCount, 0);
  assert.equal(host.textContent, '');
  assert.match(host.className, /empty:hidden/);
});

test('a tap on another compaction\'s mark opens that summary\'s card', async () => {
  const { c } = component({ 'sessions/usage/2026/11/2026-11-04-0ddba11a.json': JSON.stringify(extract) });
  const picks = [];
  c._swiper = { pick: (session, via, id) => picks.push(id) };
  const host = card(c, FIRST);
  c.read(FIRST);
  await drawn(host);
  const other = host.querySelector(`[data-name="${SECOND}"] circle`);
  other.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
  assert.deepEqual(picks, [SECOND], 'the strip is asked to go to it');
});

test('a session on a model with no price draws its context and no dollars', () => {
  const bare = { ...u, prompts: u.prompts.map((p) => ({ ...p, cost: 0, rest: 0, reload: 0, unpriced: true })) };
  const s = C.svg(bare, 328, { ph: 48, combined: true });
  assert.doesNotMatch(s, /\$|normal cost|data-usage-bar|data-usage-right/);
  assert.match(s, /no price for its model/);
  assert.match(s, /height="82"/, 'the panel keeps its height');
});

// The place of each compaction's circle and the outline of its hit area.
const compactionMarks = (s) => [...s.matchAll(/<polygon points="([^"]*)" fill="transparent"\/><circle cx="([\d.]+)" cy="([\d.]+)"/g)]
  .map((m) => ({ x: +m[2], y: +m[3], hit: m[1].split(' ').map((p) => p.split(',').map(Number)) }));
const within = (x, y, hit) => hit.reduce((c, [ax, ay], i) => { const [bx, by] = hit.at(i - 1); return (ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax ? !c : c; }, false);

test('compactions that crowd on a phone stand apart, and a tap at a circle reaches its own', () => {
  const near = Array.from({ length: 60 }, (_, i) => ({ ...u.prompts[i % u.prompts.length], n: i + 1 }));
  const crowded = { ...u, prompts: near, compactions: [50, 51, 52, 53].map((n) => ({ ...u.compactions[0], prompt: n, name: FIRST })) };
  const phone = compactionMarks(C.svg(crowded, 328, { ph: 48, combined: true }));
  assert.equal(phone.length, 4);
  assert.doesNotMatch(C.svg(crowded, 328, { ph: 48, combined: true }), /<polygon[^>]*\/><circle (?![^>]*pointer-events="none")/, 'a circle over its neighbour takes no tap');
  phone.forEach((m, i) => {
    if (i) assert.ok(m.x - phone[i - 1].x > 9.5, 'about 10 px between one circle and the next');
    assert.deepEqual(phone.map((o) => within(m.x, m.y, o.hit)), phone.map((o) => o === m), 'only its own area holds a circle\'s centre');
  });
  const wide = compactionMarks(C.svg(crowded, 1000, { ph: 96 }));
  const step = wide[1].x - wide[0].x;
  assert.ok(wide.every((m, i) => !i || Math.abs(m.x - wide[i - 1].x - step) < 0.3), 'a wide chart keeps each at its prompt');
});
