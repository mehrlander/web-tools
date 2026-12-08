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
