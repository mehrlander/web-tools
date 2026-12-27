// components-index.test.mjs: the generator of docs/components.csv
// (node/build/components-index.mjs) covers library components (lib/alpineComponents/*.js), inline shell
// components (app/index.html), and standalone page components (pages/*.html).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { repoRoot } from '../repo-root.mjs';
import { splitList } from '../build/registries-load.mjs';
import { deriveComponents, mountTest } from '../build/components-index.mjs';

// The rows as the generator makes them now; the committed docs/components.csv
// is written on main only.
const rows = deriveComponents(repoRoot).map(r => ({
  ...r,
  names: splitList(r.names).filter(Boolean),
  leads: splitList(r.leads).filter(Boolean),
  pages: splitList(r.pages).filter(Boolean),
}));
const byPath = new Map(rows.map(r => [r.path, r]));

test('the index covers library, shell, and page components with closed source values', () => {
  assert.ok(rows.length >= 90, 'expected library + shell + page components in index');
  const sources = new Set(rows.map(r => r.source));
  assert.deepEqual([...sources].sort(), ['library', 'page', 'shell']);

  const map = byPath.get('lib/alpineComponents/map.js');
  assert.ok(map, 'map.js is indexed');
  assert.equal(map.source, 'library');
  assert.ok(map.leads.includes('map'), 'map.js leads the map view');
  assert.ok(map.pages.length > 0, 'map.js has resolved page reach');

  const fab = byPath.get('lib/alpineComponents/fab.js');
  assert.ok(fab && fab.source === 'library', 'fab.js is indexed as library');
  assert.ok(fab.pages.length > 10, 'fab.js reaches many pages');
});

test('the shell, the one component written in app/index.html, is indexed with a #fragment locator', () => {
  const [row, ...more] = rows.filter((r) => r.path.startsWith('app/index.html#'));
  assert.deepEqual([row.path, row.source, more], ['app/index.html#app', 'shell', []]);
  assert.ok(Number(row.lines) > 0 && row.pages.length > 0, 'with its lines and the views it draws');
});

test('standalone pages/*.html inline components are indexed as source page with empty leads', () => {
  const pageRows = rows.filter(r => r.source === 'page');
  assert.ok(pageRows.length >= 30, 'expected at least 30 standalone page components');
  for (const r of pageRows) {
    assert.match(r.path, /^pages\/[^/]+\.html$/, `page source path stays top-level: ${r.path}`);
    assert.equal(r.leads.length, 0, `${r.path} page-source component must not declare view leads`);
    assert.ok(r.names.length >= 1, `${r.path} declares an Alpine component name`);
  }
  const dictate = byPath.get('pages/dictate.html');
  assert.ok(dictate && dictate.source === 'page' && dictate.names.includes('dictate'));
  const chatResults = byPath.get('pages/chat-results.html');
  assert.ok(chatResults && chatResults.source === 'page' && chatResults.names.includes('app'));
});

// Until 2026-12-25 any line holding x-data and a component's name counted, so
// 20 of 166 recorded mounts were comments, lookups, or the same word inside
// another component's arguments, and estate did not lead the Sessions view.
test('a mount is a name that opens an x-data value, in code', () => {
  const mounts = mountTest(['estate', 'estateRow']);
  for (const src of ['<div x-data="estate()"></div>', "<div x-data='estate({ a: 1 })'>", '<div x-data="estate">', '<div\n  x-data="\n    estateRow(cfg)">',
    "el.setAttribute('x-data', 'estate(' + arg + ')')", 'html = "<div x-data=\\"estate()\\">"', "files: { file: 'alpineComponents/estate.js', data: 'estate' },"])
    assert.equal(mounts(src), true, src);
  for (const src of ['  //   the Activity row   x-data="compactions(cfg)", cfg from estate.js:', '  // <div x-data="estate()"></div>', '<!-- mount it:\n <div x-data="estate()"></div> -->',
    `document.querySelector('[x-data^="estate("]')`, '<div x-data="pathPicker({ base: { estate } })">', '<div x-data="{ estate: 0 }">', '<div x-data="estates()">'])
    assert.equal(mounts(src), false, src);
  assert.equal(mountTest([])('<div x-data="estate()">'), false);
});

test('the index holds no mount a file only mentions', () => {
  const mountedBy = f => splitList(byPath.get('lib/alpineComponents/' + f).mounted_by).filter(Boolean);
  assert.deepEqual(mountedBy('estate.js'), ['app/index.html']);
  assert.ok(byPath.get('lib/alpineComponents/estate.js').leads.includes('sessions'), 'estate draws the Sessions view');
  assert.ok(!mountedBy('repo.js').includes('lib/alpineComponents/stage.js'), 'stage hands the path picker a repo and does not mount one');
});

test('a file loads a component where it writes the load path as a string, not where a note or comment names it', () => {
  const loads = f => +byPath.get('lib/alpineComponents/' + f).loads;
  assert.equal(loads('transform-workbench.js'), 3, 'stage, stage-transform and pages/transform.html');
  assert.equal(loads('data-view.js'), 1, 'pages/toss-render.html; data-payload names it in a comment');
  assert.equal(loads('idb-tree.js'), 0, 'a table in pages/guides/code-layers.html lists it');
});

test('a description is stored whole', () => {
  assert.deepEqual(rows.filter(r => r.gloss.endsWith('…')).map(r => r.path), []);
});
