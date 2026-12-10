// components-index.test.mjs — verifies the unified docs/components.csv index
// covers library components (lib/alpineComponents/*.js), inline shell
// components (app/index.html), and standalone page components (pages/*.html).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, splitList } from '../build/registries-load.mjs';

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs/components.csv'), 'utf8')).map(r => ({
  ...r,
  names: splitList(r.names).filter(Boolean),
  leads: splitList(r.leads).filter(Boolean),
  pages: splitList(r.pages).filter(Boolean),
}));
const byPath = new Map(rows.map(r => [r.path, r]));

test('docs/components.csv covers library, shell, and page components with closed source values', () => {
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

test('inline shell components in app/index.html are indexed with #fragment locators', () => {
  const expected = ['app/index.html#app', 'app/index.html#findPill', 'app/index.html#gallery', 'app/index.html#overview'];
  for (const key of expected) {
    const row = byPath.get(key);
    assert.ok(row, `${key} should be indexed`);
    assert.equal(row.source, 'shell', `${key} has source shell`);
    assert.ok(Number(row.lines) > 0, `${key} reports a positive line count`);
    assert.ok(row.pages.length > 0, `${key} resolves to app view pages`);
  }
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
