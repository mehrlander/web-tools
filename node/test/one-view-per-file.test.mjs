// docs/app-routes.csv: a route's page component renders that route alone, or
// one complete set of routes that belong together.
//
// The app's largest component files grew by holding several views behind one
// shared `this` (estate.js held five), so a change to one view could reach
// state another view depended on. The inquiry one-view-per-file-exc9kl in
// web-tools-private (inquiries/) splits them along the sitemap, starting with
// the Lists view (lists-view.js, 2026-12-10), then Chats (chats-view.js,
// 2026-12-14) and Repos (repos-view.js, 2026-12-15), which left estate.js
// rendering the Branches and Sessions set alone.
//
// The rule, read off the `files` column for files under lib/alpineComponents/:
// - EMBEDDED lists pieces that several views embed, such as the file viewer.
//   That is reuse, and the rule does not count them.
// - SETS names each group of routes that belong together: routes that read one
//   data source and share one row design. A page component may render every
//   route of one set, never part of a set.
// - Any other file renders at most one route.
// - REMAINDER lists files that broke the rule when it was revised, each with
//   the routes it served then. An entry may only shrink; when its file obeys
//   the rule, remove the entry.
// No line limit applies: the owner declined one on 2026-12-11.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, splitList } from '../build/registries-load.mjs';

const EMBEDDED = [
  'lib/alpineComponents/gallery.js',
  'lib/alpineComponents/local-work.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/session-brief.js',
  'lib/alpineComponents/viewer.js',
];

// The owner's Go-ahead, 2026-12-13, on the Content session's criterion.
const SETS = {
  waiting: ['calls', 'props', 'docs'], // waiting.js: one queue design; the docs route became two on 2026-12-24
  documents: ['props', 'docs'],      // docs-held.js and held-doc.js: one row and one reader, held and as main holds it
  activity: ['branches', 'sessions'], // one activity source; Cards and Table over the same rows
};

// Empty: estate.js renders the activity set, which the rule allows.
const REMAINDER = {};

const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8'));
const routesOf = new Map();
for (const r of rows) {
  for (const f of splitList(r.files).filter(Boolean)) {
    if (!f.startsWith('lib/alpineComponents/') || EMBEDDED.includes(f)) continue;
    if (!routesOf.has(f)) routesOf.set(f, []);
    routesOf.get(f).push(r.key);
  }
}
const sameSet = (a, b) => a.length === b.length && a.every(k => b.includes(k));
const isCompleteSet = keys => Object.values(SETS).some(s => sameSet(s, keys));

test('a page component renders one route or one complete set', () => {
  const over = [...routesOf]
    .filter(([f, keys]) => keys.length > 1 && !(f in REMAINDER) && !isCompleteSet(keys))
    .map(([f, keys]) => `${f}: ${keys.join(', ')}`);
  assert.deepEqual(over, [], 'one view per file: split the file, name the set in SETS, or (for a piece several views embed) add it to EMBEDDED, and say why in the inquiry');
});

test('every SETS route exists in the sitemap', () => {
  const keys = new Set(rows.map(r => r.key));
  for (const [name, set] of Object.entries(SETS))
    assert.deepEqual(set.filter(k => !keys.has(k)), [], `SETS.${name} names a route the sitemap lacks`);
});

test('a file in REMAINDER serves no route beyond its entry', () => {
  for (const [f, allowed] of Object.entries(REMAINDER)) {
    const extra = (routesOf.get(f) || []).filter(k => !allowed.includes(k));
    assert.deepEqual(extra, [], `${f} gained a route`);
  }
});

test('REMAINDER only shrinks: an entry lists exactly the routes its file still serves', () => {
  for (const [f, allowed] of Object.entries(REMAINDER)) {
    const now = routesOf.get(f) || [];
    const gone = allowed.filter(k => !now.includes(k));
    assert.deepEqual(gone, [], `${f} no longer serves these; remove them from REMAINDER`);
    assert.ok(now.length > 1 && !isCompleteSet(now), `${f} now obeys the rule; remove its REMAINDER entry`);
  }
});
