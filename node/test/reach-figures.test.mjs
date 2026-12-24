// kits/reach-figures.js: the Search dashboard's reach figures, as SVG strings.
// Pure, so the window here is a stub holding the bundle's esc.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = { esc: (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])) };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/reach-figures.js'), 'utf8'))(window);
const F = window.ReachFigures;

test('months walks the calendar across a year end', () => {
  assert.deepEqual(F.months('2025-11', '2026-02'), ['2025-11', '2025-12', '2026-01', '2026-02']);
  assert.deepEqual(F.months('2026-03', '2026-01'), []);
});

test('bytes reads as the unit a reader expects', () => {
  assert.equal(F.bytes(3239451), '3.2 MB');
  assert.equal(F.bytes(13219000), '13 MB');
  assert.equal(F.bytes(742000), '742 KB');
});

test('the violin fills only the chosen months, and a gap in the lane is a gap', () => {
  const lane = { months: { '2026-01': { bytes: 100 }, '2026-02': { bytes: 400 }, '2026-04': { bytes: 900 } } };
  const v = F.violin(lane, { axis: ['2026-01', '2026-04'], measure: 'bytes', sel: ['2026-04', '2026-04'], w: 400, id: 't' });
  assert.equal((v.svg.match(/<path d="M/g) || []).length >= 2, true);
  assert.equal((v.svg.match(/<clipPath/g) || []).length, 1, 'only the run holding April is filled');
  assert.equal((v.svg.match(/data-handle=/g) || []).length, 2);
  assert.ok(v.x('2026-02') < v.x('2026-04'));
  const none = F.violin(lane, { axis: ['2026-01', '2026-04'], measure: 'bytes', w: 400 });
  assert.ok(!none.svg.includes('clipPath') && !none.svg.includes('data-handle'), 'no range, no fill and no handles');
});

test('ticks split drawn from matched and lift the hot one', () => {
  const t = F.ticks([{ at: '2026-01-10', key: 'a', drawn: true }, { at: '2026-01-20', key: 'b' }, { at: '2026-02-01', key: 'c', drawn: true }],
    { axis: ['2026-01', '2026-02'], w: 200, hot: 'c' });
  const paths = [...t.svg.matchAll(/<path d="([^"]*)"/g)].map(m => (m[1].match(/M/g) || []).length);
  assert.deepEqual(paths, [1, 1, 1, 1], 'axis, one matched, one drawn, one hot');
});

test('the field lights the matched files and hands back points for hit testing', () => {
  const files = [{ p: 'a.md', at: '2026-05-01', w: 100 }, { p: 'b.md', at: '2026-06-01', w: 5000 }];
  const f = F.field(files, { lit: new Set(['b.md']), axis: ['2026-04', '2026-06'], w: 300, h: 120 });
  assert.equal(f.points.length, 2);
  assert.equal((f.svg.match(/var\(--color-accent\)/g) || []).length, 1);
  assert.equal(F.nearest(f.points, f.points[1].x + 2, f.points[1].y, 5).f.p, 'b.md');
  assert.equal(F.nearest(f.points, -50, -50, 5), null);
});

test('layers nests four bars per lane, each a share of what exists', () => {
  const l = F.layers([{ exists: 100, loaded: 25, matched: 4, drawn: 1 }], { w: 100 });
  const widths = [...l.svg.matchAll(/data-layer="(\w+)"[^>]*width="([\d.]+)"/g)].map(m => [m[1], +m[2]]);
  assert.deepEqual(widths, [['exists', 100], ['loaded', 50], ['matched', 20], ['drawn', 10]]);
});

test('a violin with no width given draws at 640', () => {
  const v = F.violin({ months: { '2026-01': { bytes: 100 } } }, { axis: ['2026-01', '2026-02'], measure: 'bytes', id: 't' });
  assert.match(v.svg, /viewBox="0 0 640 /);
  assert.doesNotMatch(v.svg, /NaN|undefined/);
});
