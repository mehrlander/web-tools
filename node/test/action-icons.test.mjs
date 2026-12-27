// docs/action-icons.csv: one Phosphor glyph per action a control performs.
// node/build/action-icons.mjs pairs each glyph a control in app/, lib/ and
// pages/ wears with the control's label, and reports four findings: a member
// glyph whose label names another member's action, a retired glyph whose label
// names the action that retired it, the leaving-the-app glyph on a link that
// stays in the app, and a member glyph on a status mark (an icon outside any
// control that names itself by role="img", an aria-label or a title-tip).
// KNOWN lists the findings let stand; it has been empty since 2026-12-24. A new
// finding fails, and so does a listed one that is gone.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, parseCsvLine } from '../build/registries-load.mjs';
import { scan, findings, loadFamily } from '../build/action-icons.mjs';
import { scratchRepo } from './scratch-git.mjs';

const KNOWN = [];

const family = loadFamily(repoRoot);
const key = f => JSON.stringify([f.file, f.glyph, f.kind, f.label]);

test('the family gives each action one glyph and each glyph one action', () => {
  const text = readFileSync(path.join(repoRoot, 'docs', 'action-icons.csv'), 'utf8');
  assert.deepEqual(parseCsvLine(text.split('\n')[0]), ['action', 'glyph', 'label', 'leaves', 'words', 'retires', 'gloss']);
  const glyphs = family.map(f => f.glyph);
  assert.equal(new Set(glyphs).size, glyphs.length, 'no glyph serves two actions');
  for (const f of family) {
    assert.match(f.glyph, /^ph-[a-z0-9-]+$/, `${f.action}: glyph is a ph- class`);
    assert.ok(!f.re.test(''), `${f.action}: words do not match an empty label`);
    for (const g of f.retires ? f.retires.split(';') : [])
      assert.notEqual(g, f.glyph, `${f.action}: does not retire its own glyph`);
  }
  assert.equal(family.filter(f => f.leaves === 'yes').length, 1, 'one action leaves the app');
});

test('controls in this checkout wear the glyph their label names, or are listed', t => {
  const found = findings(scan(repoRoot, family), family);
  const now = found.map(key).sort(), known = KNOWN.map(k => JSON.stringify(k)).sort();
  const added = now.filter(k => !known.includes(k)), gone = known.filter(k => !now.includes(k));
  t.diagnostic(`${found.length} listed finding(s): ${Object.entries(found.reduce((a, f) => (a[f.kind] = (a[f.kind] || 0) + 1, a), {})).map(([k, n]) => k + ' ' + n).join(', ')}`);
  assert.deepEqual(added, [], 'new findings: wear the family glyph, or reword the label (node node/build/action-icons.mjs lists them with lines)');
  assert.deepEqual(gone, [], 'fixed findings: delete their lines from KNOWN');
  assert.deepEqual(now, known, 'each listed finding occurs as often as it is listed');
});

// A detector tested only on clean data can pass after it stops detecting, so
// each finding is also produced from a synthetic use.
test('each finding fires on a synthetic use', () => {
  const use = (glyph, via, label, href = '') => ({ file: 'x.html', line: 1, glyph, via, label, href });
  const kinds = u => findings([u], family).map(f => f.kind);
  assert.deepEqual(kinds(use('ph-arrow-square-out', 'object', 'Open this table in the Data view')), ['other-action']);
  assert.deepEqual(kinds(use('ph-arrow-square-out', 'a', 'Open on GitHub')), []);
  assert.deepEqual(kinds(use('ph-arrow-square-out', 'a', 'Results', '#results')), ['in-app-link']);
  assert.deepEqual(kinds(use('ph-arrows-out-simple', 'button', 'Swipe through these')), ['retired']);
  assert.deepEqual(kinds(use('ph-x', 'button', "open ? 'Collapse' : 'Expand'")), [], 'a label that switches with state is not read');
  assert.deepEqual(kinds(use('ph-x', 'mark', 'Dismissed')), ['status-mark']);
  assert.deepEqual(kinds(use('ph-caret-down', 'mark', "shut ? 'Expand' : 'Collapse'")), [], 'a disclosure caret whose label switches is not a mark finding');
});

// The scan decides what a mark is from markup, so its shapes are tested on a
// throwaway checkout: a labelled icon outside a control is a mark, on its own
// tag or on a wrapper whose only child it is; anything tappable is not. A
// button, a link and an action object each give the glyph with their label.
test('the scan reads a control with its label, and tells a status mark from a tappable icon', () => {
  const { dir } = scratchRepo({ files: { 'pages/x.html': [
    '<i class="ph ph-x" role="img" aria-label="Rejected"></i>',
    '<span data-title-tip="Removed"><i class="ph ph-trash"></i></span>',
    '<i class="ph ph-copy"></i>',
    '<span @click="go()" aria-label="Close"><i class="ph ph-x"></i></span>',
    '<label for="drawer" aria-label="Close sidebar"><i class="ph ph-x"></i></label>',
    '<span class="chip cursor-pointer" data-title-tip="Download"><i class="ph ph-download-simple"></i></span>',
    '<span data-title-tip="Copied">Done <i class="ph ph-copy"></i></span>',
    '<button aria-label="Copy link"><i class="ph ph-copy"></i></button>',
    '<a href="#results"><i class="ph ph-arrow-square-out"></i> Results</a>',
    "const act = { icon: 'ph-trash', label: 'Remove' };",
  ].join('\n') } });
  assert.deepEqual(scan(dir, family, ['pages']).map(u => [u.line, u.via, u.glyph, u.label, u.href]), [
    [1, 'mark', 'ph-x', 'Rejected', ''], [2, 'mark', 'ph-trash', 'Removed', ''],
    [8, 'button', 'ph-copy', 'Copy link', ''], [9, 'a', 'ph-arrow-square-out', 'Results', '#results'], [10, 'object', 'ph-trash', 'Remove', '']]);
});
