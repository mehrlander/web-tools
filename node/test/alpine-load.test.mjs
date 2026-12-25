// Alpine's load: pinned, parallel, ordered, and preloaded by the app shell at
// the same addresses (a preload at another address is a second download).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { JSDOM } from 'jsdom';
import { repoRoot } from '../repo-root.mjs';

const bundle = readFileSync(path.join(repoRoot, 'lib/alpine-bundle.js'), 'utf8');
const shell = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');
// The scripts the bundle inserts, in a page that has Alpine or not.
const inserted = (alpine) => {
  const { window } = new JSDOM('', { runScripts: 'outside-only' });
  if (alpine) window.Alpine = alpine;
  window.eval(bundle);
  return [...window.document.scripts];
};

test('alpine-bundle loads pinned addresses, collapse first, in order without waiting', () => {
  const scripts = inserted(), urls = scripts.map(s => s.src);
  assert.equal(urls.length, 2);
  assert.match(urls[0], /^https:\/\/unpkg\.com\/@alpinejs\/collapse@\d+\.\d+\.\d+\//, 'collapse first, at an exact version');
  assert.match(urls[1], /^https:\/\/unpkg\.com\/alpinejs@\d+\.\d+\.\d+\//, 'Alpine second, at an exact version');
  assert.deepEqual(scripts.map(s => s.async), [false, false], 'async off keeps execution in insertion order');
  assert.equal(inserted({}).length, 0, 'a page that has Alpine gets no second copy');
});

test('the app shell preloads exactly the addresses the bundle inserts', () => {
  const urls = inserted().map(s => s.src);
  assert.ok(urls.length);
  for (const u of urls) assert.ok(shell.includes(`<link rel="preload" as="script" href="${u}">`), 'no preload for ' + u);
});
