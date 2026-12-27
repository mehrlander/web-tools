// Verifies kits/diagram-series.js on the two shapes its data file takes: the
// one that names no `pieces`, drawn with no mark, and the one that reads each
// turn as its pieces, marked in the file's own words while it is proposed.
// Every word here is made up.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { loadKit } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'))(win);
const { document } = new JSDOM('').window;
globalThis.requestAnimationFrame ||= f => setTimeout(f, 0);
const strip = { attach: () => ({ mount() {}, pick() {}, destroy() {} }) };
const { DiagramSeries: S } = loadKit('diagram-series.js', { window: { esc: win.esc, linkedSwiper: strip } });

const svg = '<g><text>a</text></g>';
const series = (steps, more = {}) => ({
  read: '2026-12-24', zones: [], ...more,
  overview: { title: 'From talk to thread', rows: steps.map(([deck, from]) => ({ deck, from, title: 'Step ' + deck, waits: [{ label: 'hourly' }], h: 48, svg, flow: { w: 226, h: 25, svg } })) },
  decks: steps.map(([key]) => ({ key, title: 'Step ' + key, chips: [], cards: [{ id: key + '-1', n: 1, icon: 'ph-dot', title: 'Part', h: 50, svg }] })),
});
const today = () => series([['record'], ['turns', 'record'], ['topics', 'turns'], ['threads', 'topics'], ['days', 'turns'], ['lists', 'record']]);
const pieces = state => {
  const s = series([['record'], ['turns', 'record'], ['lists', 'turns'], ['topics', 'turns'], ['threads', 'topics'], ['days', 'turns'], ['counts', 'record']],
    { pieces: { state, says: 'Proposed: <not> running', short: 'not running' } });
  s.decks[1].cards[0].made_up = true;
  return s;
};
const drawn = (s, width) => {
  const root = document.createElement('div');
  Object.defineProperty(root, 'clientWidth', { value: width });
  S.attach(root, s);
  return root;
};
const strays = html => { const d = document.createElement('div'); d.innerHTML = html; return [...d.querySelectorAll('[data-series-stray]')].map(x => ({ says: x.textContent.trim(), top: x.style.top })); };

test('a file with no pieces is drawn with no mark, its date in view', () => {
  assert.ok(S.usable(today()));
  const root = drawn(today(), 390);
  assert.equal(root.querySelector('[data-series-proposed]'), null);
  assert.doesNotMatch(root.querySelector('[data-series-read]').className, /hidden/);
  assert.doesNotMatch(S.cardHtml(today(), today().decks[1], 0), /data-series-made-up/);
});

test('a proposed file says so in its own words, escaped, and stops once its state changes', () => {
  assert.ok(S.usable(pieces('proposed')));
  const tag = drawn(pieces('proposed'), 390).querySelector('[data-series-proposed]');
  assert.match(tag.textContent, /not running/);
  assert.match(tag.innerHTML, /Proposed: &lt;not&gt; running/);
  assert.equal(drawn(pieces('running'), 390).querySelector('[data-series-proposed]'), null);
});

test('a made-up part is marked as one', () => {
  const s = pieces('running');
  assert.match(S.cardHtml(s, s.decks[1], 0), /data-series-made-up/);
  assert.doesNotMatch(S.cardHtml(s, s.decks[0], 0), /data-series-made-up/);
});

test('lines from one step share a height, under the line from a step before it', () => {
  assert.deepEqual(strays(S.listHtml(today(), true)), [{ says: 'from step 1', top: '-2px' }, { says: 'from step 2', top: '10px' }]);
  assert.deepEqual(strays(S.listHtml(pieces('proposed'), true)), [{ says: 'from step 1', top: '-2px' }, { says: 'from step 2', top: '10px' }, { says: 'from step 2', top: '10px' }]);
});

test('past six steps the waits wrap inside their card', () => {
  assert.match(S.listHtml(today(), true), /@\[75rem\]:shrink-0 flex flex-wrap gap-1/);
  assert.doesNotMatch(S.listHtml(pieces('proposed'), true), /@\[75rem\]:shrink-0 flex flex-wrap gap-1/);
});
