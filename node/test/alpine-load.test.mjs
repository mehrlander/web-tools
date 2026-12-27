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
  assert.deepEqual(scripts.map(s => s.crossOrigin), ['anonymous', 'anonymous'], 'else an error thrown there reaches the page as "Script error." and nothing keeps it');
  assert.equal(inserted({}).length, 0, 'a page that has Alpine gets no second copy');
});

test('a page drawn by Alpine says so when Alpine does not load, and any other page is left as it is', () => {
  for (const [html, says] of [['<div x-data></div>', 1], ['<p>plain</p>', 0]]) {
    const { window } = new JSDOM(html, { runScripts: 'outside-only' }), failed = [], notes = [];
    Object.assign(window, { ghAuth: { bootFailed: (e) => failed.push(e.message) }, __note: (e, { why }) => notes.push(why) });
    window.eval(bundle);
    const [collapse, alpine] = window.document.scripts;
    collapse.onerror();
    assert.deepEqual([failed.length, notes.length], [0, 1], 'the page works without its folding sections');
    alpine.onerror();
    assert.deepEqual(failed, says ? [alpine.src + ' did not load'] : []);
    assert.equal(notes.length, 2);
  }
});

test('the app shell preloads exactly the addresses the bundle inserts', () => {
  const urls = inserted().map(s => s.src);
  assert.ok(urls.length);
  for (const u of urls) assert.ok(shell.includes(`<link rel="preload" as="script" crossorigin href="${u}">`), 'no preload for ' + u);
});

test('the app shell preloads its bundle at the address it imports', () => {
  const at = [...shell.matchAll(/(?:href: |import\()'(\.\.\/dist\/app\.js[^']*)'/g)].map(m => m[1]);
  assert.deepEqual([at.length, at[0]], [2, at[1]]);
});
