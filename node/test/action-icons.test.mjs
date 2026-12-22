// docs/action-icons.csv: one Phosphor glyph per action a control performs.
// node/build/action-icons.mjs pairs each glyph a control in app/, lib/ and
// pages/ wears with the control's label, and reports four findings: a member
// glyph whose label names another member's action, a retired glyph whose label
// names the action that retired it, the leaving-the-app glyph on a link that
// stays in the app, and a member glyph on a status mark (an icon outside any
// control that names itself by role="img", an aria-label or a title-tip). The findings below were present when the family was
// declared; they are listed, not fixed, so a page changes in its own pull
// request. A new finding fails, and so does a listed one that is gone: delete
// its line when the control is fixed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, parseCsvLine } from '../build/registries-load.mjs';
import { scan, findings, loadFamily } from '../build/action-icons.mjs';

const KNOWN = [
  ["app/index.html", "ph-arrow-square-out", "other-action", "Open in the viewer"],
  ["lib/alpineComponents/fab.js", "ph-x", "other-action", "'Go to ' + (defaultBranch || 'main')"],
  ["lib/alpineComponents/fab.js", "ph-link-simple", "retired", "Copy a link that points at this component"],
  ["lib/alpineComponents/fab.js", "ph-arrow-clockwise", "retired", "Hard refresh"],
  ["lib/alpineComponents/docs-held.js", "ph-note-pencil", "status-mark", "Drafted by a session from the release's own rationale, for the owner's review"],
  ["lib/alpineComponents/floor-matters.js", "ph-note-pencil", "status-mark", "Drafted by a session from the release's own rationale, for the owner's review"],
  ["lib/alpineComponents/here-view.js", "ph-arrows-out-simple", "retired", "Swipe through these, full screen"],
  ["lib/alpineComponents/idea-board.js", "ph-arrows-out", "other-action", "Expand"],
  ["lib/alpineComponents/map.js", "ph-clipboard-text", "other-action", "Copy as Markdown"],
  ["lib/alpineComponents/map.js", "ph-link-simple", "retired", "Copy GitHub link"],
  ["lib/alpineComponents/map.js", "ph-clipboard-text", "other-action", "Copy contents"],
  ["lib/alpineComponents/map.js", "ph-arrow-square-out", "other-action", "Open in the files view"],
  ["lib/alpineComponents/powershell-file.js", "ph-arrows-out-simple", "retired", "Open full screen"],
  ["lib/alpineComponents/powershell-file.js", "ph-clipboard-text", "other-action", "Copy draft text"],
  ["lib/alpineComponents/powershell-outpost-view.js", "ph-cards-three", "other-action", "Open full screen"],
  ["lib/alpineComponents/program.js", "ph-arrow-clockwise", "retired", "Read again"],
  ["lib/alpineComponents/state-view.js", "ph-arrow-clockwise", "retired", "Reload"],
  ["lib/alpineComponents/transform-workbench.js", "ph-download", "retired", "Download the result"],
  ["lib/alpineComponents/transform-workbench.js", "ph-download", "retired", "Download the bundle"],
  ["lib/alpineComponents/user-call-form.js", "ph-pencil-simple", "status-mark", "Changed before run ' + o.after + '"],
  ["lib/alpineComponents/viewer.js", "ph-clipboard-text", "other-action", "Copy all"],
  ["lib/alpineComponents/viewer.js", "ph-clipboard-text", "other-action", "Copy notes (${on.length})"],
  ["pages/dictate.html", "ph-clipboard-text", "other-action", "Copy"],
  ["pages/dictate.html", "ph-clipboard-text", "other-action", "Copy"],
  ["pages/matter.html", "ph-note-pencil", "status-mark", "Drafted by a session from the release's own rationale, for the owner's review"],
  ["pages/shortcut-edit.html", "ph-clipboard-text", "other-action", "1 · Copy the cards"],
  ["pages/sidecar.html", "ph-arrow-clockwise", "retired", "Read again"],
  ["pages/standing.html", "ph-arrow-clockwise", "retired", "Read again"],
  ["pages/stories/bookmarklets-story.html", "ph-link-simple", "retired", "MD Link"],
  ["pages/swarm.html", "ph-arrow-clockwise", "retired", "Reload"],
  ["pages/turn.html", "ph-arrow-clockwise", "retired", "Reload"],
];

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
  assert.deepEqual(kinds(use('ph-caret-down', 'button', "open ? 'Collapse' : 'Expand'")), [], 'a label that switches with state is not read');
  assert.deepEqual(kinds(use('ph-x', 'mark', 'Dismissed')), ['status-mark']);
  assert.deepEqual(kinds(use('ph-caret-down', 'mark', "shut ? 'Expand' : 'Collapse'")), [], 'a disclosure caret whose label switches is not a mark finding');
});

// The scan decides what a mark is from markup, so its shapes are tested on a
// throwaway checkout: a labelled icon outside a control is a mark, on its own
// tag or on a wrapper whose only child it is; anything tappable is not.
test('the scan tells a status mark from a tappable icon', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'action-icons-'));
  mkdirSync(path.join(root, 'pages'));
  writeFileSync(path.join(root, 'pages', 'x.html'), [
    '<i class="ph ph-x" role="img" aria-label="Rejected"></i>',
    '<span data-title-tip="Removed"><i class="ph ph-trash"></i></span>',
    '<i class="ph ph-copy"></i>',
    '<span @click="go()" aria-label="Close"><i class="ph ph-x"></i></span>',
    '<label for="drawer" aria-label="Close sidebar"><i class="ph ph-x"></i></label>',
    '<span class="chip cursor-pointer" data-title-tip="Download"><i class="ph ph-download-simple"></i></span>',
    '<span data-title-tip="Copied">Done <i class="ph ph-copy"></i></span>',
  ].join('\n'));
  execFileSync('git', ['-C', root, 'init', '-q']);
  execFileSync('git', ['-C', root, 'add', '.']);
  const marks = scan(root, family, ['pages']).filter(u => u.via === 'mark').map(u => [u.line, u.glyph, u.label]);
  assert.deepEqual(marks, [[1, 'ph-x', 'Rejected'], [2, 'ph-trash', 'Removed']]);
});
