// docs/app-routes.csv: no component file renders more than one route.
//
// The app's largest component files grew by holding several views behind one
// shared `this` (estate.js held five), so a change to one view could reach
// state another view depended on. The inquiry one-view-per-file-exc9kl in
// web-tools-private (tracker/inquiries/) splits them along the sitemap, one
// view per file, starting with the Lists view (lists-view.js, 2026-12-10).
//
// The rule, read off the `files` column: a file under lib/alpineComponents/
// appears in at most one route's row. SHARED lists the files that broke it
// when this test was written, each with the routes it served then. A file in
// SHARED may serve those routes or fewer, never another. When one serves fewer,
// the test fails until its entry is narrowed to match, so the list only shrinks.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, splitList } from '../build/registries-load.mjs';

const SHARED = {
  'lib/alpineComponents/estate.js': ['repos', 'branches', 'sessions', 'chats'],
  'lib/alpineComponents/local-work.js': ['sessions', 'map'],
  'lib/alpineComponents/path-picker.js': ['files', 'search'],
  'lib/alpineComponents/session-brief.js': ['sessions', 'search'],
  'lib/alpineComponents/viewer.js': ['files', 'search', 'inquiries'],
  'lib/alpineComponents/waiting.js': ['calls', 'docs'],
};

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8'));
const routesOf = new Map();
for (const r of rows) {
  for (const f of splitList(r.files).filter(Boolean)) {
    if (!f.startsWith('lib/alpineComponents/')) continue;
    if (!routesOf.has(f)) routesOf.set(f, []);
    routesOf.get(f).push(r.key);
  }
}

test('a component file outside SHARED renders at most one route', () => {
  const over = [...routesOf].filter(([f, keys]) => keys.length > 1 && !(f in SHARED))
    .map(([f, keys]) => `${f}: ${keys.join(', ')}`);
  assert.deepEqual(over, [], 'one view per file: split the file, or (only for a shared sub-component) say why in the inquiry');
});

test('a file in SHARED serves no route beyond its entry', () => {
  for (const [f, allowed] of Object.entries(SHARED)) {
    const extra = (routesOf.get(f) || []).filter(k => !allowed.includes(k));
    assert.deepEqual(extra, [], `${f} gained a route`);
  }
});

test('SHARED only shrinks: an entry lists exactly the routes its file still serves', () => {
  for (const [f, allowed] of Object.entries(SHARED)) {
    const now = routesOf.get(f) || [];
    const gone = allowed.filter(k => !now.includes(k));
    assert.deepEqual(gone, [], `${f} no longer serves these; remove them from SHARED`);
    assert.ok(now.length > 1, `${f} serves one route or none now; remove its SHARED entry`);
  }
});
