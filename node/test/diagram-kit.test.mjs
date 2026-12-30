// Verifies kits/diagram.js, the shared SVG kit (inquiry diagram-kit-o08dnw):
// wrapping keeps every line inside its width, box heights grow with their
// lines, text is escaped, colour comes only from token classes, and the org
// layout places every node once in both its wide and its phone variant.
// Loaded via the bootstrap's loadKit, so what is tested is what pages run.

import test from 'node:test';
import { JSDOM } from 'jsdom';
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

// The phone variant is one stack, but a caller that passes splitMin keeps a
// cols: 2 node's children side by side inside it (the Map's Model tree).
test('the stacked org splits a cols: 2 node only when splitMin is passed', () => {
  const tree = { title: 'Root', children: [{ title: 'Pair', cols: 2, children: [{ title: 'Left' }, { title: 'Right' }] }] };
  const xOf = (svg, t) => +svg.match(new RegExp(`<rect x="([\\d.]+)"[^>]*/><text[^>]*>${t}<`))[1];
  const one = Diagram.org(tree, { width: 360, columns: false }).svg;
  assert.equal(xOf(one, 'Left'), xOf(one, 'Right'));
  const two = Diagram.org(tree, { width: 360, columns: false, splitMin: 240 }).svg;
  assert.ok(xOf(two, 'Right') > xOf(two, 'Left') + 100, 'the second child sits in its own column');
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
  // flags is reached from poller too, a shorter way in.
  const { cols } = Diagram.layers(FLOW_NODES, [{ from: 'poller', to: 'flags' }, ...FLOW_EDGES.filter(e => e.from !== 'gone')]);
  assert.deepEqual(cols.map(c => c.map(n => n.key).sort()), [['import'], ['poller'], ['fix', 'step1'], ['flags', 'step2']]);
});

test('a layer is ordered by where its sources sit, so parallel edges do not cross', () => {
  const nodes = ['a', 'b', 'from-b', 'from-a'].map(key => ({ key, title: key }));
  const { cols } = Diagram.layers(nodes, [{ from: 'b', to: 'from-b' }, { from: 'a', to: 'from-a' }]);
  assert.deepEqual(cols.map(c => c.map(n => n.key)), [['a', 'b'], ['from-a', 'from-b']]);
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

// A banded flow: each band's label once, every node once (an inner node
// inside its host's box), an edge to an inner node drawn to its host, and on
// a phone every source named in its target's box.
test('a banded flow draws each band once and nests a within node', () => {
  const nodes = [
    { key: 'poller', title: 'Poller', band: 'plumbing' }, { key: 'step1', title: 'Step 1', band: 'turn' },
    { key: 'flags', title: 'Flags', band: 'turn', within: 'step1' }, { key: 'step2', title: 'Step 2', band: 'session' },
    { key: 'stray', title: 'Stray', band: 'nowhere' }];
  const edges = [{ from: 'poller', to: 'step1' }, { from: 'poller', to: 'flags' }, { from: 'step1', to: 'flags' }, { from: 'step1', to: 'step2', dashed: true }];
  const bands = [{ key: 'plumbing', label: 'Plumbing', note: 'calls no model' }, { key: 'turn', label: 'One turn' }, { key: 'session', label: 'One session' }, { key: 'empty', label: 'Empty band' }];
  for (const columns of [true, false]) {
    const f = Diagram.flow(nodes, edges, { width: columns ? 1200 : 360, columns, bands });
    for (const n of nodes) assert.equal(f.svg.split(`data-node="${n.key}"`).length - 1, 1, `${n.key} once (columns ${columns})`);
    for (const l of ['Plumbing', 'One turn', 'One session', 'Other']) assert.equal(f.svg.split(`>${l}</text>`).length - 1, 1, `${l} once`);
    assert.ok(!f.svg.includes('Empty band'), 'a band with no node is left out');
    assert.ok(f.h > 0 && Number.isInteger(f.h));
    if (columns) assert.equal(f.svg.split('<path d="M').length - 1, 2 * 2, 'two edges, each a line and a head: poller to flags folds into poller to step1');
  }
  const phone = Diagram.flow(nodes, edges, { width: 360, columns: false, bands });
  assert.ok(phone.svg.includes('From Step 1 (unconfirmed)'), 'a phone names each source in its target');
  const wide = Diagram.flow(nodes, edges, { width: 1200, bands });
  const rect = k => wide.svg.split(`data-node="${k}"`)[1].match(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/).slice(1).map(Number);
  const [hx, hy, hw, hh] = rect('step1'), [ix, iy, iw, ih] = rect('flags');
  assert.ok(ix > hx && iy > hy && ix + iw < hx + hw && iy + ih <= hy + hh, 'the within node sits inside its host');
});

test('a flow edge that skips a layer runs below a box in its way', () => {
  const nodes = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B', lines: ['one', 'two', 'three'] }, { key: 'c', title: 'C' }];
  const edges = [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }, { from: 'a', to: 'c', tip: 'skip' }];
  const fig = Diagram.flow(nodes, edges, { width: 600 });
  const d = fig.svg.match(/data-title-tip="skip"[^>]*><path d="([^"]+)"/)[1];
  const bBottom = Diagram.boxHeight(nodes[1], (600 - 8 - 44 * 2) / 3) + 4;
  const ys = [...d.matchAll(/V([\d.]+)/g)].map(m => +m[1]);
  assert.ok(ys.some(y => y > bBottom), 'the skip edge drops below B: ' + d);
  assert.ok(fig.h >= Math.max(...ys), 'the figure grows to hold the lane');
});

test('a chain draws every node once, in balanced rows that fit the width', () => {
  const nodes = Array.from({ length: 9 }, (_, i) => ({ key: 's' + i, title: `${i + 1} Step number ${i}` }));
  const phone = Diagram.chain(nodes, { width: 340, sel: 's2' });
  assert.equal(phone.per, 3);
  assert.equal((phone.svg.match(/data-node=/g) || []).length, 9);
  assert.equal((phone.svg.match(/aria-pressed="true"/g) || []).length, 1);
  // Every box sits inside the width: no sideways scroll.
  for (const m of phone.svg.matchAll(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/g)) assert.ok(Number(m[1]) + Number(m[2]) <= 340, m[0]);
  const desk = Diagram.chain(nodes, { width: 1200 });
  assert.equal(desk.per, 9);
  assert.ok(desk.h < phone.h);
  // Four boxes where three fit are two rows of two, not three and one.
  assert.equal(Diagram.chain(nodes.slice(0, 4), { width: 340 }).per, 2);
  assert.equal(Diagram.chain([], { width: 340 }).h, 0);
  // A node's mark is a count pill on its lower right border: the box keeps
  // its height, and the chain leaves the pill's overhang under its last row.
  const plain = Diagram.chain(nodes.slice(0, 4), { width: 340 });
  const marked = Diagram.chain(nodes.slice(0, 4).map((n, i) => i === 3 ? { ...n, mark: { n: 2, tip: '2 files linked from this step' } } : n), { width: 340 });
  assert.equal((marked.svg.match(/data-mark data-title-tip="2 files linked from this step"/g) || []).length, 1);
  assert.deepEqual(marked.svg.match(/<rect[^>]*rx="6"/g), plain.svg.match(/<rect[^>]*rx="6"/g), 'a mark changes no box');
  assert.equal(marked.h - plain.h, 9);
  assert.doesNotMatch(Diagram.box({ title: 'A', mark: { n: 0 } }, 0, 0, 120).svg, /data-mark/);
  // opts.then tips every arrow through the one edge writer: a title-tip on
  // the arrow's group over the same 18-unit tap target a flow's edge has.
  const tipped = Diagram.chain(nodes.slice(0, 4), { width: 340, then: 'leads to' }).svg;
  assert.equal((tipped.match(/data-title-tip="leads to"/g) || []).length, 3);
  assert.equal((tipped.match(/stroke="transparent" stroke-width="18"/g) || []).length, 3);
});

test('a tip is a title-tip a phone can open, never an SVG <title>', () => {
  const plain = Diagram.box({ title: 'x', tip: 'what x is' }, 0, 0, 200).svg;
  assert.match(plain, /<g data-title-tip="what x is">/);
  // A box that routes keeps its tap; the address alone is no tip.
  const routed = Diagram.box({ title: 'x', addr: '?view=x', tip: 'what x is' }, 0, 0, 200).svg;
  assert.match(routed, /data-title-tip="what x is" data-title-tip-tap="none"/);
  assert.doesNotMatch(Diagram.box({ title: 'x', addr: '?view=x' }, 0, 0, 200).svg, /data-title-tip/);
  // A keyed box is a button, whose tap the title-tip kit leaves to it.
  assert.match(Diagram.box({ key: 'k', title: 'x', tip: 't' }, 0, 0, 200).svg, /role="button"[^>]*data-title-tip="t"/);
  const nodes = [{ key: 'a', title: 'A' }, { key: 'b', title: 'B' }];
  const edges = [{ from: 'a', to: 'b', tip: 'a feeds b' }];
  for (const fig of [Diagram.flow(nodes, edges, { width: 600 }), Diagram.flow(nodes, edges, { width: 340, columns: false }),
    Diagram.flow(nodes.map(n => ({ ...n, band: 'r' })), edges, { width: 600, bands: [{ key: 'r', label: 'Row' }] })]) {
    assert.doesNotMatch(fig.svg, /<title>/);
    // The tipped edge carries an unseen stroke wide enough for a finger, along the line's own path.
    const m = fig.svg.match(/<g data-title-tip="a feeds b"[^>]*><path d="([^"]+)" fill="none" stroke="transparent" stroke-width="18" pointer-events="stroke"\/><path d="([^"]+)"/);
    assert.ok(m, fig.svg);
    assert.equal(m[1], m[2]);
  }
  assert.doesNotMatch(Diagram.flow(nodes, [{ from: 'a', to: 'b' }], { width: 600 }).svg, /data-title-tip|stroke="transparent"/);
});

test('a tap in a box reads the keyed line nearest it, and no line by the title or far off', () => {
  const { document } = new JSDOM('').window;
  const node = { key: 'k', title: 'Claude', sub: '2 files', lines: ['Start · 1', 'Stop · 2'], lineKeys: ['Start', 'Stop'] };
  document.body.innerHTML = '<svg>' + Diagram.box(node, 0, 0, 200, { h: 200 }).svg + '</svg>';
  const box = document.querySelector('[data-node]');
  for (const t of box.querySelectorAll('text')) { const y = +t.getAttribute('y'); t.getBoundingClientRect = () => ({ top: y - 10, bottom: y + 2 }); }
  const y = k => +box.querySelector('[data-line="' + k + '"]').getAttribute('y') - 4, at = clientY => Diagram.lineAt({ target: box, clientY });
  assert.deepEqual([at(y('Start')), at(y('Stop')), at(y('Stop') + 15)], ['Start', 'Stop', 'Stop']);
  assert.deepEqual([at(12), at(190), Diagram.lineAt({ target: box }), Diagram.lineAt({ target: document.body, clientY: 5 })], ['', '', '', '']);
});
