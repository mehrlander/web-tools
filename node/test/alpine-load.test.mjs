// Alpine's load: pinned, parallel, ordered, and preloaded by the app shell at
// the same addresses (a preload at another address is a second download).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const bundle = readFileSync(path.join(repoRoot, 'lib/alpine-bundle.js'), 'utf8');
const shell = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');
const list = bundle.match(/const ALPINE = \[([\s\S]*?)\]/);

test('alpine-bundle loads pinned addresses, collapse first, in order without waiting', () => {
  assert.ok(list, 'the ALPINE list was not found');
  const urls = [...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /^https:\/\/unpkg\.com\/@alpinejs\/collapse@\d+\.\d+\.\d+\//, 'collapse first, at an exact version');
  assert.match(urls[1], /^https:\/\/unpkg\.com\/alpinejs@\d+\.\d+\.\d+\//, 'Alpine second, at an exact version');
  assert.match(bundle, /s\.async = false/, 'async off keeps execution in insertion order');
});

test('the app shell preloads exactly the addresses the bundle inserts', () => {
  const urls = [...list[1].matchAll(/'([^']+)'/g)].map(m => m[1]);
  for (const u of urls) assert.ok(shell.includes(`<link rel="preload" as="script" href="${u}">`), 'no preload for ' + u);
});
