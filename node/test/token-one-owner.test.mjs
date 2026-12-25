// ONE READER OF THE SAVED TOKEN: lib/gh-auth.js, as window.ghAuth.resolve().
// On 2026-10-20 about twenty places outside it read localStorage.ghToken for
// themselves, and docs/loader.md showed new files the inline read, so it kept
// spreading. They now ask gh-auth, which gh-boot loads second on every page
// that boots the library. Each kept the order it had (window.TOKEN first, or a
// client's own token first), since those orders were chosen per surface; what
// moved is only the read of storage itself.
//
// The files below still touch storage directly, each because it runs where
// gh-auth cannot be: before any library has loaded, or on a page that loads
// none. A file that boots the library has no such reason.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const READ = /localStorage\.getItem\(\s*['"]ghToken['"]\s*\)/g;
const WRITE = /localStorage\.(?:setItem|removeItem)\(\s*['"]ghToken['"]/g;

// file -> how many direct reads it may hold, and why.
const READERS = {
  'lib/gh-auth.js': [1, 'the owner'],
  'lib/alpineComponents/fab.js': [1, "_savedToken's one fallback, for a host that loads the FAB without gh-boot"],
  // Boot preambles: they seed window.TOKEN before the library is imported.
  'app/index.html': [1, 'boot preamble'],
  'pages/repo-atlas.html': [1, 'boot preamble'],
  'pages/demos/mention-demo.html': [1, 'boot preamble'],
  // Pages that load no library at all.
  'pages/toss-render.html': [2, 'its render path loads no lib, by design'],
  'pages/doc-growth.html': [1, 'loads no lib'],
  'pages/delivery.html': [1, 'loads no lib'],
  'pages/launcher.html': [1, 'loads no lib; it is the token form'],
  'pages/shortcut-edit.html': [1, 'loads no lib'],
};
const WRITERS = { 'lib/gh-auth.js': 2, 'pages/launcher.html': 2 };

// Bracket and property forms read or write the same key; `localStorage.ghToken`
// is anchored to code position (not after a quote, backtick, or word char, and
// before an operator, a member or a line's end) so prose and comment mentions
// of it are not counted.
const READ_ALT = /localStorage\[\s*['"]ghToken['"]\s*\](?!\s*=[^=])|(?<![\w'"`.])(?:(?:window|self|globalThis)\.)?localStorage\??\.ghToken\b(?!\s*=[^=])(?=\s*[=!+;,)|&?:\]}]|\??\.\w|\s*$)/gm;
const WRITE_ALT = /localStorage\[\s*['"]ghToken['"]\s*\]\s*=(?!=)|(?<![\w'"`.])(?:delete\s+)?(?:(?:window|self|globalThis)\.)?localStorage\.ghToken\s*=(?!=)|\bdelete\s+(?:(?:window|self|globalThis)\.)?localStorage\.ghToken\b/g;

const files = execFileSync('git', ['ls-files', 'lib', 'pages', 'app', 'popups'], { cwd: repoRoot, encoding: 'utf8' })
  .split('\n').filter((f) => /\.(js|html)$/.test(f) && !f.startsWith('pages/scratch/'));
const count = (re) => Object.fromEntries(files
  .map((f) => [f, (readFileSync(path.join(repoRoot, f), 'utf8').match(re) || []).length])
  .filter(([, n]) => n));

test('only gh-auth.js reads the saved token, and each exception is where it was', () => {
  const want = Object.fromEntries(Object.entries(READERS).map(([f, [n]]) => [f, n]));
  assert.deepEqual(count(READ), want,
    'a file reads localStorage.ghToken itself; ask window.ghAuth.resolve() instead, or say here why it cannot');
});

test('only gh-auth.js and the library-free launcher write it', () => {
  assert.deepEqual(count(WRITE), WRITERS, 'a token write outside ghAuth.save skips its change notice');
});

test('no bracket-form or property-form access to the saved token hides outside the owners', () => {
  const reads = ["t = localStorage['ghToken']", 'a(localStorage.ghToken)', 'if (window.localStorage.ghToken) x()', 't = globalThis.localStorage.ghToken || ""',
    'localStorage.ghToken.trim()', 'localStorage?.ghToken?.length', 'localStorage.ghToken === t'];
  const writes = ["localStorage['ghToken'] = t", 'localStorage.ghToken = t', 'window.localStorage.ghToken = t', 'delete window.localStorage.ghToken'];
  for (const s of reads) assert.deepEqual([s.match(READ_ALT)?.length, s.match(WRITE_ALT)], [1, null], s);
  for (const s of writes) assert.equal(s.match(WRITE_ALT)?.length, 1, s);
  assert.equal('pasted into localStorage.ghToken to raise the limit'.match(READ_ALT), null);
  assert.deepEqual(count(READ_ALT), {}, "localStorage['ghToken'] read: ask window.ghAuth.resolve()");
  assert.deepEqual(count(WRITE_ALT), {}, 'a bracket or property write skips ghAuth.save');
});
