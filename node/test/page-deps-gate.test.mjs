// The ready gate of a page that takes the whole library in one file, checked statically.
//
// Importing dist/web-tools.js BOOTS ALPINE as part of the import, because
// alpine-bundle.js is the last entry in its auto-boot chain. So a component of the page
// has run its init() by the time lib/start.js loads the files the page listed. Whichever
// of them init() touches first is the one that appears undefined, so the same bug reports
// differently depending on the page and on how far init gets: measured 2026-08-07 as
// `reviewTarget.parse` on one path and `BranchBrief.fetchBrief` one await later on
// another, from a real browser.
//
// lib/start.js makes the promise, window.__depsReady, and opens it once the files are in
// or one has failed (page-starts.test.mjs). This holds each page to waiting for it. It is
// a STATIC check and that is its honest limit: it proves the gate is awaited, not that a
// given component awaits it before every kit it touches. The failure is a race, so a
// passing run proves nothing on its own and only the shape can be pinned.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const pagesDir = path.join(repoRoot, 'pages');

const atRisk = readdirSync(pagesDir)
  .filter(f => f.endsWith('.html'))
  // Read from code, not from comments, whole spans of them: a page's header says these
  // words too.
  .map(file => ({ file, code: readFileSync(path.join(pagesDir, file), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n').filter(l => !/^\s*(\/\/|\*|<!--)/.test(l)).join('\n') }))
  // The page lists files of its own, and has a component to race: with no Alpine
  // component there is no init(), and what follows the awaited start() is after them.
  .filter(({ code }) => /await start\(\[/.test(code) && /x-data|x-init|\bAlpine\b/.test(code));

test('a component of a page with files of its own waits for them', () => {
  assert.ok(atRisk.length >= 15, `expected the pages on the whole library, found ${atRisk.length}`);
  assert.deepEqual(atRisk.filter(({ code }) => !/await window\.__depsReady/.test(code)).map(({ file }) => file), []);
});
