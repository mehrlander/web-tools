// ONE HOME FOR EACH SMALL HELPER. Each entry names the helper, the file that
// keeps it, and the line a copy of it takes. A copy fails here, so a view that
// needs the helper calls it. Files excused on purpose carry their reason, and
// the list may only shrink: an excuse a file no longer needs fails too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { excusesHold, linesMatching, sources } from './one-home.mjs';
import { runLib } from './bootstrap.mjs';

const VANILLA = 'lib/vanilla-bundle.js';
const HELPERS = [
  { call: 'window.mountTemplate(this)', home: VANILLA, shape: /nextTick\(.*isConnected\b.*initTree\(/,
    seen: ['this.$nextTick(() => { if (this.$el.isConnected) Alpine.initTree(this.$el); });'], not: ['Alpine.initTree(slide);'],
    others: { 'lib/alpineComponents/sheet-modal.js': 'keeps the nodes its host wrote, which a template would replace' } },
  { call: "window.GH.job(name, cause, fn)", home: 'lib/gh-api.js', shape: /window\.__job \?/,
    seen: ['const asJob = (name, cause, fn) => window.__job ? window.__job(name, { cause }, fn) : fn();'], not: ["return window.__job('Tending: findings', { cause }, () => this.read());"],
    others: { 'lib/kits/app-css-probe.js': 'a page loads it by a script tag, ahead of GH', 'lib/kits/look.js': 'the Lenovo\'s phone pages load it with no GH',
      'lib/kits/kept-files.js': 'being changed elsewhere; call GH.job', 'lib/kits/repo-sessions-cache.js': 'being changed elsewhere; call GH.job' } },
];

for (const { call, home, shape, seen, not = [], others = {} } of HELPERS) {
  test('a copy of ' + call + ' fails', () => {
    const offenders = linesMatching((line) => shape.test(line) && !/^\s*(\/\/|\*)/.test(line));
    const excused = new Map([[home, 'the home'], ...Object.entries(others)]);
    assert.deepEqual(offenders(sources(excused)), [], 'call ' + call + ' (' + home + ') instead');
    excusesHold(excused, home, offenders, 'holds a copy of ' + call);
    for (const line of seen) assert.equal(offenders(['x.js'], () => line).length, 1, 'the shape a copy took: ' + line);
    for (const line of not) assert.equal(offenders(['x.js'], () => line).length, 0, 'no copy: ' + line);
  });
}

test('mountTemplate starts the markup on the next tick, and not for an element gone by then', () => {
  const started = [], ticks = [], w = { Alpine: { initTree: (el) => started.push(el) } };
  runLib(w, VANILLA);
  const view = (isConnected) => ({ template: '<p></p>', $el: { isConnected }, $nextTick: (f) => ticks.push(f) });
  const here = view(true), gone = view(true);
  let drawn = 0;
  w.mountTemplate(here, undefined, () => drawn++);
  w.mountTemplate(gone, '<b></b>', () => drawn++);
  assert.deepEqual([here.$el.innerHTML, gone.$el.innerHTML, started.length], ['<p></p>', '<b></b>', 0]);
  gone.$el.isConnected = false;
  for (const f of ticks) f();
  assert.deepEqual([started, drawn], [[here.$el], 1]);
});
