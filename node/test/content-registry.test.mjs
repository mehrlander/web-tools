// lib/kits/content-registry.js — the browser-side registry reader: the CSV parse
// (quoted fields, header-driven columns, fragment locators dropped), locator
// resolution (exact file beats any subtree, longest prefix wins among
// subtrees, null when nothing covers), and the display grouping (authored
// first, mechanical last and collapsed, the registry's description carried as
// the group note only when one locator covers the whole group). Pure logic;
// no network, no DOM.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';

const w = {};
// kits/csv.js first: the registry delegates its line splitter to it, the same
// order every runtime caller uses.
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/csv.js'), 'utf8'))(w);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/content-registry.js'), 'utf8'))(w);
const CR = w.ContentRegistry;

const CSV = `locator,creation_mode,analysis_use,description
lib/vendored/,supplied,exclude,Third-party code kept verbatim
lib/,hybrid-authored,exclude,Library JavaScript; code register
lib/vendored/ours.js,human-authored,exclude,The one file here that is not
dist/,mechanical,exclude,The pre-build
docs/plan.md,human-authored,prose-review,"The plan, hand-written"
skills/,mixed,concept-vocabulary,"Skill prose is authored, schemas are supplied"
notes.md#heading=quotes,supplied,exclude,A fragment row; ignored for paths
`;

test('parse: header-driven, quoted fields, fragment locators dropped', () => {
  const rows = CR.parse(CSV);
  assert.equal(rows.length, 6);
  assert.deepEqual(rows[4], { locator: 'docs/plan.md', mode: 'human-authored',
                              use: 'prose-review', description: 'The plan, hand-written' });
  assert.ok(!rows.some(r => r.locator.includes('#')));
  // Reordered columns still land in the right fields.
  const re = CR.parse('creation_mode,locator\nmechanical,gen/\n');
  assert.deepEqual(re, [{ locator: 'gen/', mode: 'mechanical', use: '', description: '' }]);
});

test('resolve: exact file beats subtrees, longest prefix wins, null when uncovered', () => {
  const rows = CR.parse(CSV);
  assert.equal(CR.resolve(rows, 'lib/gh-api.js').locator, 'lib/');
  assert.equal(CR.resolve(rows, 'lib/vendored/thing.js').locator, 'lib/vendored/');
  assert.equal(CR.resolve(rows, 'lib/vendored/ours.js').locator, 'lib/vendored/ours.js');
  assert.equal(CR.resolve(rows, 'docs/plan.md').mode, 'human-authored');
  assert.equal(CR.resolve(rows, 'README.md'), null);
});

test('group: authored leads, mechanical trails collapsed, undeclared is a normal state', () => {
  const rows = CR.parse(CSV);
  const files = [
    { path: 'dist/web-tools.js' },
    { path: 'lib/a.js' },
    { path: 'lib/b.js' },
    { path: 'docs/plan.md' },
    { path: 'README.md' },
    { path: 'lib/vendored/x.js' },
  ];
  const groups = CR.group(files, rows);
  assert.deepEqual(groups.map(g => g.mode),
    ['human-authored', 'hybrid-authored', 'supplied', 'undeclared', 'mechanical']);
  const mech = groups.find(g => g.mode === 'mechanical');
  assert.equal(mech.collapsed, true);
  assert.equal(mech.note, 'The pre-build');
  // Only mechanical collapses: supplied material is shown open.
  assert.deepEqual(groups.filter(g => g.collapsed).map(g => g.mode), ['mechanical']);
  const und = groups.find(g => g.mode === 'undeclared');
  assert.equal(und.collapsed, false);
  // A group drawn from ONE locator carries its description; several carry none.
  const hyb = groups.find(g => g.mode === 'hybrid-authored');
  assert.equal(hyb.note, 'Library JavaScript; code register');
  const two = CR.group([{ path: 'lib/a.js' }, { path: 'skills/x.md' }],
                       CR.parse('locator,creation_mode,description\nlib/,hybrid-authored,A\nskills/,hybrid-authored,B\n'));
  assert.equal(two[0].note, '');
  // Every file keeps its resolved row for finer display.
  assert.equal(mech.files[0].entry.locator, 'dist/');
});

test('the repo\'s own registry parses and classifies its own oddballs', () => {
  const rows = CR.parse(readFileSync(path.join(repoRoot, 'data/design/content.csv'), 'utf8'));
  assert.ok(rows.length >= 15);
  // The exact-file row wins over the data/ subtree it sits inside.
  assert.equal(CR.resolve(rows, 'data/design/content.csv').mode, 'hybrid-authored');
  assert.equal(CR.resolve(rows, 'dist/web-tools.js').mode, 'mechanical');
  assert.equal(CR.resolve(rows, 'lib/gh-api.js').mode, 'hybrid-authored');
});

test('registry.py reads a part named by heading or id whole, and corpus says what it cut and how many there were', () => {
  const root = put(scratch('content-registry-'), {
    'data/design/content.csv': ['locator,creation_mode,analysis_use,description', 'a.md#heading=setup,human-authored,prose-review,', 'p.html#html-id=box,human-authored,prose-review,',
      'long.md,human-authored,prose-review,'].join('\n') + '\n',
    'a.md': '# A\n\n## Setup\n\nRun this:\n\n```bash\n# a comment\nls\n```\n\nThen stop.\n\n## Next\n\nNo.\n',
    'p.html': '<div data-id="box">wrong one</div><div id="box"><p>One.</p><div>Two.</div></div>\n',
    'long.md': 'x'.repeat(1500) + '\n' });
  const out = execFileSync('python3', [path.join(repoRoot, 'skills/content-registry/registry.py'), 'corpus', root, 'prose-review'], { encoding: 'utf8' });
  assert.match(out, /===== a\.md#heading=setup \[human-authored\]\n[\s\S]*# a comment\nls\n```\n\nThen stop\.\n/);
  assert.doesNotMatch(out, /Next|wrong one/);
  assert.match(out, /html-id=box \[human-authored\]\n<p>One\.<\/p><div>Two\.<\/div>\n/);
  assert.match(out, /===== long\.md \[human-authored\] \(400 of 1501 characters\)\n/);
  assert.match(out, /\n3 items\n$/);
});
