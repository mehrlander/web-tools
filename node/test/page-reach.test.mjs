import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../repo-root.mjs';
import { deriveComponents } from '../build/components-index.mjs';
import { parseCsv } from '../build/registries-load.mjs';
const window = {};
new Function('window', readFileSync(repoRoot + '/lib/kits/page-reach.js', 'utf8'))(window);
const R = window.PageReach;

const rows = [
  { path: 'lib/alpineComponents/local-work.js', pages: 'web-tools:view/local', kits: 'local-work' },
  { path: 'lib/alpineComponents/fab.js', pages: 'web-tools:view/app;web-tools:pages/branch.html', kits: 'look' },
  { path: 'lib/alpineComponents/map.js', pages: 'web-tools:map/categories;web-tools:map/components', kits: 'look' },
];
const kits = [{ path: 'lib/kits/turn-only.js', used_by: 'pages/turn.html' }];

test('a file reaching one target is that target\'s own; one reaching several is shared', () => {
  const reach = R.index(rows, kits);
  const lw = R.of(reach, 'lib/alpineComponents/local-work.js');
  assert.deepEqual([lw.kind, lw.targets], ['own', ['web-tools:view/local']]);
  assert.equal(R.of(reach, 'lib/kits/local-work.js').kind, 'own', 'a kit one component loads belongs to that component\'s target');
  assert.equal(R.of(reach, 'lib/alpineComponents/fab.js').kind, 'shared');
  assert.equal(R.of(reach, 'lib/kits/look.js').targets.length, 3, 'a kit reaches every target of every component that loads it');
  assert.deepEqual(R.of(reach, 'lib/alpineComponents/map.js').targets, ['web-tools:view/map'], 'Map tabs roll up to the Map view');
  assert.equal(R.of(reach, 'lib/alpineComponents/map.js').units.length, 2, 'the tabs stay as finer units');
  assert.equal(R.of(reach, 'lib/alpineComponents/map.js').kind, 'own', 'two tabs of one view are one target');
  const sub = R.index([{ path: 'lib/x.js', pages: 'web-tools:view/project/app;web-tools:view/project/wa' }]);
  assert.deepEqual(R.of(sub, 'lib/x.js').targets, ['web-tools:view/project'], 'a view\'s subpaths roll up to the view');
  assert.equal(R.of(reach, 'lib/kits/turn-only.js').kind, 'own', 'a kit a page loads directly is that page\'s own');
  assert.equal(R.of(reach, 'pages/walkthrough.html').kind, 'own', 'a page file reaches itself');
  assert.equal(R.of(reach, 'docs/APP.md').kind, 'none');
});

test('the registries keep the columns the index reads', () => {
  const text = readFileSync(repoRoot + '/docs/components.csv', 'utf8').split('\n');
  const head = text[0].split(',');
  const at = k => head.indexOf(k);
  assert.ok(at('pages') > 0 && at('kits') > 0, 'components.csv keeps its pages and kits columns');
  assert.ok(readFileSync(repoRoot + '/docs/kits.csv', 'utf8').split('\n')[0].split(',').includes('used_by'), 'kits.csv names each kit\'s users');
});

test('a walkthrough\'s page names its target, and a page-focused list groups changes and walkthroughs by target', () => {
  assert.equal(R.ofPage('app/?view=map&tab=categories'), 'web-tools:view/map');
  assert.equal(R.ofPage('/app/index.html?view=calls'), 'web-tools:view/calls');
  assert.equal(R.ofPage('pages/turn.html#id=1'), 'web-tools:pages/turn.html');
  assert.equal(R.ofPage('docs/APP.md'), '');
  const table = /OLD_VIEWS = (\{[^}]*\})/.exec(readFileSync(repoRoot + '/lib/kits/link-route.js', 'utf8'))[1];
  for (const [old, now] of Object.entries(JSON.parse(table.replace(/(\w+):/g, '"$1":').replace(/'/g, '"').replace(/,\s*}/, '}'))))
    assert.equal(R.ofPage('app/?view=' + old), 'web-tools:view/' + now, 'an older key names the view it opens');
  const out = R.targets(R.index(rows), [
    { number: 1, title: 'one', merged: '2026-12-01', files: ['lib/alpineComponents/local-work.js', 'lib/alpineComponents/fab.js'] },
    { number: 2, title: 'two', merged: '2026-12-02', files: ['lib/alpineComponents/fab.js'] },
  ], [{ page: 'app/?view=map', made: '2026-11-30' }]);
  assert.deepEqual(out.rows.map(r => [r.target, r.changes.length, r.looks.length]),
    [['web-tools:view/local', 1, 0], ['web-tools:view/map', 0, 1]], 'newest first; a shared-only change lists under no target');
  assert.equal(out.sharedOnly, 1);
  const late = R.targets(R.index(rows), [
    { number: 1, title: 'one', merged: '2026-12-01', files: ['lib/alpineComponents/local-work.js'] },
  ], [{ page: 'app/?view=map', made: '2026-12-05' }, { page: 'app/?view=map', made: '2026-11-02' }]);
  assert.deepEqual(late.rows.map(r => [r.target, r.latest]), [['web-tools:view/map', '2026-12-05'], ['web-tools:view/local', '2026-12-01']],
    'a walkthrough made after the last change puts its target first, dated by the newest walkthrough');
});

test('a row keeps the changes that reached it through shared files apart from its own', () => {
  const out = R.targets(R.index(rows), [
    { number: 3, title: 'own and shared', merged: '2026-12-03', sentence: 'S', files: ['pages/branch.html', 'lib/alpineComponents/fab.js'] },
    { number: 4, title: 'shared only', merged: '2026-12-04', files: ['lib/alpineComponents/fab.js'] },
  ], []);
  const branch = out.rows.find(r => r.target === 'web-tools:pages/branch.html');
  assert.deepEqual(branch.changes.map(c => [c.number, c.files, c.sharedFiles, c.sentence]),
    [[3, ['pages/branch.html'], ['lib/alpineComponents/fab.js'], 'S']], 'an own change names the shared files it also touched, and keeps the PR\'s other keys');
  assert.deepEqual(branch.shared.map(c => [c.number, c.files, c.sharedFiles]), [[4, [], ['lib/alpineComponents/fab.js']]]);
  assert.ok(!out.rows.some(r => r.target === 'web-tools:view/app'), 'a shared file makes no row of its own');
  assert.equal(out.sharedOnly, 1);
});

test('a page\'s own files are the page and the registry files reaching it alone', () => {
  const reach = R.index(rows, kits);
  assert.deepEqual(R.ownFiles(reach, 'web-tools:pages/turn.html'), ['lib/kits/turn-only.js', 'pages/turn.html']);
  assert.deepEqual(R.ownFiles(reach, 'web-tools:view/local'), ['lib/alpineComponents/local-work.js', 'lib/kits/local-work.js']);
  assert.ok(!R.ownFiles(reach, 'web-tools:pages/branch.html').includes('lib/alpineComponents/fab.js'), 'a shared file is no page\'s own');
});

test('a Map tab names the file that draws it, so its change list has files to read', () => {
  // The committed components index is regenerated on main. Exercise the
  // branch’s actual tab-to-file mapping before the new tab reaches main.
  const reach = R.index(deriveComponents(repoRoot), parseCsv(readFileSync(repoRoot + '/docs/kits.csv', 'utf8')));
  const src = readFileSync(repoRoot + '/lib/alpineComponents/map.js', 'utf8');
  const parts = [...src.match(/const MAP_PARTS = \{([\s\S]*?)\n\s*\};/)[1].matchAll(/file: '([^']+)',.*?tabs: \[([^\]]*)\]/g)]
    .map(m => ['lib/' + m[1], [...m[2].matchAll(/'([\w-]+)'/g)].map(t => t[1])]);
  assert.ok(parts.length > 20, 'MAP_PARTS reads');
  // A file drawing tabs of both the Map and the Context view is shared by the two.
  const missing = parts.flatMap(([file, tabs]) => tabs.map(tab => {
    const units = [R.unitAt('map', tab), R.unitAt('docs', tab)].filter(u => reach.get(file)?.has(u));
    return units.length ? '' : file + ' ' + tab;
  })).filter(Boolean);
  assert.deepEqual(missing, [], 'refresh data/ui-units/units.csv: node node/ui-units.mjs --write --store public');
  assert.equal(R.ownFiles(reach, 'web-tools:view/map', R.unitAt('map', 'tests'))[0], 'lib/alpineComponents/map-tests.js');
  assert.ok(R.ownFiles(reach, 'web-tools:view/map').length > 8, 'with no tab, the whole Map');
});
