// Verifies kits/diagram.js, the shared SVG kit (inquiry diagram-kit-o08dnw):
// wrapping keeps every line inside its width, box heights grow with their
// lines, text is escaped, colour comes only from token classes, and the org
// layout places every node once in both its wide and its phone variant.
// Loaded via the bootstrap's loadKit, so what is tested is what pages run.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'))(win);
const { Diagram } = loadKit('diagram.js', { window: { esc: win.esc } });

const TREE = {
  title: 'Root', tone: 'root',
  children: [
    { title: 'Left column', children: [{ title: 'a', addr: '?view=a' }, { title: 'b <b>' }] },
    { title: 'Wide column', span: 2, cols: 2, children: 'cdefgh'.split('').map(t => ({ title: t, sub: '?view=' + t })) },
    { title: 'Right column', lines: ['a longer line of words that has to wrap inside the box'] },
  ],
};

test('wrap keeps each line within the width it was given', () => {
  const lines = Diagram.wrap('one two three four five six seven eight nine ten supercalifragilistic', 80, 12);
  assert.ok(lines.length > 2);
  for (const l of lines) assert.ok(l.length <= Math.floor(80 / (12 * 0.56)), l);
});

test('a box grows with its lines and escapes its text', () => {
  const short = Diagram.boxHeight({ title: 'x' }, 200);
  const tall = Diagram.boxHeight({ title: 'x', sub: 'y', lines: ['z'] }, 200);
  assert.ok(tall > short);
  const { svg } = Diagram.box({ title: 'a <b> & "c"', addr: '?view=x' }, 0, 0, 200);
  assert.match(svg, /a &lt;b&gt; &amp; &quot;c&quot;/);
  assert.match(svg, /data-addr="\?view=x"/);
});

test('colour comes from daisyUI token classes, never a literal', () => {
  const { svg } = Diagram.org(TREE, { width: 900 });
  assert.doesNotMatch(svg, /#[0-9a-f]{3,6}\b|rgb\(|(fill|stroke)="(?!none)/i);
  assert.match(svg, /var\(--color-/);
});

test('the org layout draws every node once, wide and phone', () => {
  for (const opts of [{ width: 900 }, { width: 340, columns: false }]) {
    const { svg, w, h } = Diagram.org(TREE, opts);
    assert.equal(w, opts.width);
    assert.ok(h > 100);
    assert.equal((svg.match(/<rect /g) || []).length, 1 + 3 + 2 + 6);
    for (const m of svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g))
      assert.ok(+m[1] + +m[2] <= w + 0.5, 'a box runs past the right edge');
  }
});

test('elbow and rail draw orthogonal paths', () => {
  assert.equal(Diagram.elbow(0, 0, 10, 20), 'M0 0V10H10V20');
  assert.equal(Diagram.rail(5, 0, 20, 30), 'M5 0V30H20');
});

// Selection: a keyed node is a button stamped with its key, the selected one
// drawn in the primary stroke, and rows/find/step walk the same tree the
// chart draws, so the phone's list and the chart select one key.
test('a keyed node selects, and rows, find and step walk one tree', () => {
  const tree = { key: 'r', title: 'Root', children: [
    { key: 'a', title: 'A', children: [{ key: 'a1', title: 'A1' }] },
    { key: 'b', title: 'B' },
  ] };
  const { svg } = Diagram.org(tree, { width: 600, sel: 'a1' });
  assert.equal((svg.match(/data-node="/g) || []).length, 4);
  assert.match(svg, /data-node="a1" role="button" tabindex="0" aria-pressed="true"/);
  assert.match(svg, /data-node="b" role="button" tabindex="0" aria-pressed="false"/);
  assert.deepEqual(Diagram.rows(tree).map(r => [r.key, r.depth]), [['r', 0], ['a', 1], ['a1', 2], ['b', 1]]);
  const hit = Diagram.find(tree, 'a1');
  assert.deepEqual([hit.node.title, hit.path.map(p => p.key)], ['A1', ['r', 'a']]);
  assert.equal(Diagram.find(tree, 'zz'), null);
  const rows = Diagram.rows(tree);
  assert.equal(Diagram.step(rows, 'a1', 1), 'b');
  assert.equal(Diagram.step(rows, 'r', -1), 'b', 'stepping wraps');
  assert.equal(Diagram.keyAt({ target: { closest: () => ({ getAttribute: () => 'a' }) } }), 'a');
});

// A flow: layers by longest path, each node drawn once in both variants, a
// dashed edge stays dashed, and on a phone an edge from a second source is
// named in its target's box rather than drawn.
const FLOW_NODES = ['import', 'poller', 'step1', 'flags', 'step2', 'fix'].map(k => ({ key: k, title: k + ' <b>' }));
const FLOW_EDGES = [
  { from: 'import', to: 'poller', dashed: true },
  { from: 'poller', to: 'step1' }, { from: 'poller', to: 'fix' },
  { from: 'step1', to: 'step2' }, { from: 'step1', to: 'flags' }, { from: 'fix', to: 'step2' },
  { from: 'gone', to: 'step2' },
];

test('a flow layers its nodes by their longest path in', () => {
  const { cols } = Diagram.layers(FLOW_NODES, FLOW_EDGES.filter(e => e.from !== 'gone'));
  assert.deepEqual(cols.map(c => c.map(n => n.key).sort()), [['import'], ['poller'], ['fix', 'step1'], ['flags', 'step2']]);
});

test('a flow draws every node once, wide and phone, and keeps dashes', () => {
  for (const columns of [true, false]) {
    const f = Diagram.flow(FLOW_NODES, FLOW_EDGES, { width: columns ? 1200 : 360, columns });
    for (const n of FLOW_NODES) assert.equal(f.svg.split(`data-node="${n.key}"`).length - 1, 1, `${n.key} once (columns ${columns})`);
    assert.ok(!f.svg.includes('<b>'), 'text is escaped');
    assert.equal(f.svg.split('stroke-dasharray="4 3"').length - 1, 1, 'one dashed edge');
    assert.ok(f.h > 0 && Number.isInteger(f.h));
  }
  const phone = Diagram.flow(FLOW_NODES, FLOW_EDGES, { width: 360, columns: false });
  assert.equal(phone.svg.split('Also from').length - 1, 1, 'the second source of step2 is named once');
  assert.ok(!('_from' in FLOW_NODES[1]), 'the caller\'s nodes are not written to');
});
