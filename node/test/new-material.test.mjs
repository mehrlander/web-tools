// The New badge (inquiry new-badge-k5o3y2): data/new-material.csv's rows are
// well formed, kits/new-material.js rolls a mark up by unit prefix and keeps
// reviewed rows out, its browser store adds without losing earlier reviews,
// and node/new-material.mjs derives candidates from units.csv's added rows and
// single-owner files only.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { candidates, guideLine } from '../new-material.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const win = { esc: s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]) };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/new-material.js'), 'utf8'))(win);
const N = win.NewMaterial, Csv = win.Csv;
const rows = Csv.rows(readFileSync(path.join(repoRoot, 'data/new-material.csv'), 'utf8'));

test('every new-material row names a merged pull request, a unit, its one line and who confirmed it', () => {
  assert.ok(rows.length);
  const seen = new Set();
  for (const r of rows) {
    const id = N.idOf(r);
    assert.ok(!seen.has(id), `duplicate row ${id}`); seen.add(id);
    assert.ok(N.pull(r.pr), `${id}: pr is owner/repo#n`);
    assert.match(r.unit, /^[\w.-]+:[\w-]+(\/[\w-]+)*$/, `${id}: unit is <repo>:<path>`);
    assert.match(r.merged, /^\d{4}-\d{2}-\d{2}$/, `${id}: merged is a date`);
    assert.ok(r.line.endsWith('.'), `${id}: line is the guide's sentence`);
    assert.match(r.session, /^session_\w+$/, `${id}: session id`);
    assert.match(r.confirmed, /^session_\w+$/, `${id}: confirmed by a session`);
    if (r.inquiry) assert.match(r.inquiry, /^[a-z0-9-]+-[a-z0-9]{6}$/, `${id}: inquiry id`);
    if (r.look) assert.match(r.look, /^https:\/\/mehrlander\.github\.io\/web-tools\/.+#.*(show|tap|steps|walkthrough)=/, `${id}: look link`);
  }
  for (const [pr, g] of Object.entries(Object.groupBy(rows, r => r.pr)))
    assert.equal(new Set(g.map(r => r.line)).size, 1, `${pr}: one line per pull request`);
});

test('a mark is the chip on its own unit and a dot on each prefix above it', () => {
  const open = [{ pr: 'a/b#1', unit: 'web-tools:view/rendered/walkthroughs', merged: '2026-12-05' }];
  assert.equal(N.mark(open, 'web-tools:view/rendered/walkthroughs'), 'new');
  assert.equal(N.mark(open, 'web-tools:view/rendered'), 'dot');
  assert.equal(N.mark(open, 'web-tools:view/render'), '');
  assert.equal(N.mark(open, ''), '');
  assert.equal(N.viewOf('web-tools:view/rendered/walkthroughs'), 'rendered');
  assert.equal(N.viewOf('web-tools:map/showing'), 'map');
  assert.equal(N.viewOf('web-tools:fab/recent'), '');
});

test('reviewed rows leave the open set, newest merge first, grouped by pull request', () => {
  const open = N.open(rows, { [N.idOf(rows[0])]: '2026-12-05T00:00:00Z' });
  assert.equal(open.length, rows.length - 1);
  assert.ok(!open.some(r => N.idOf(r) === N.idOf(rows[0])));
  for (let i = 1; i < open.length; i++) assert.ok(open[i - 1].merged >= open[i].merged);
  const groups = N.byPr(open);
  assert.equal(groups.length, new Set(open.map(r => r.pr)).size);
  assert.equal(N.pull('a/b#7').url, 'https://github.com/a/b/pull/7');
  assert.equal(N.lineHtml('a `b` <c>'), 'a <code>b</code> &lt;c&gt;');
});

test('the browser store adds reviews and keeps earlier ones', async () => {
  const mem = {};
  globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  try {
    const s = N.reviews({});
    assert.equal(s.kind, 'browser');
    await s.add(['x 1']);
    const first = (await s.load())['x 1'];
    await s.add(['x 1', 'y 2']);
    const got = await s.load();
    assert.deepEqual(Object.keys(got).sort(), ['x 1', 'y 2']);
    assert.equal(got['x 1'], first);
  } finally { delete globalThis.localStorage; }
});

test('candidates are added units and units whose own, unshared files changed', () => {
  const head = 'unit,attribution,files\n';
  const before = head + 'w:view/a,declared,a.js\nw:view/b,declared,shared.js\nw:view/c,declared,shared.js\nw:view/s,shell,app/index.html\n';
  const after = before + 'w:view/n,declared,n.js\n';
  const got = candidates({ before, after, files: ['a.js', 'shared.js', 'app/index.html'] });
  assert.deepEqual([...got], [['w:view/n', 'added'], ['w:view/a', 'changed']]);
  assert.equal(guideLine('## What this PR does\nIt does X.\n## Why'), 'It does X.');
});
