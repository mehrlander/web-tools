// Three habits the launcher and its floor panel keep, read from the source: a
// file of the library asked for again after a dropped read, a pull request's
// files read in one place, and a panel tab the header's ring can read again.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const under = (dir) => readdirSync(path.join(repoRoot, dir), { recursive: true }).filter((f) => /\.(js|html)$/.test(f)).map((f) => dir + '/' + f);
const code = (file) => readFileSync(path.join(repoRoot, file), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l));
const LIB = under('lib'), LAUNCHER = LIB.filter((f) => /\/(fab|floor)[-\w]*\.js$/.test(f));
const at = (files, re) => files.flatMap((f) => code(f).filter((l) => re.test(l)).map((l) => f + ': ' + l.trim()));

test('the launcher asks again for a file that did not load', () => {
  const calls = at(LAUNCHER, /\bgh\??\.load\??\.?\(/);
  assert.ok(calls.length > 2);
  assert.deepEqual(calls.filter((l) => !/retry/.test(l)), [], 'the loader answers a path that failed with the same failure unless `retry` is set; _need and _selfLoad (fab.js) set it');
});

test('what a pull request changed is read by kits/pulls.js alone', () => {
  assert.deepEqual(at([...LIB, ...under('app'), ...under('pages')], /['"`]\/files\?/).map((l) => l.split(':')[0]), ['lib/kits/pulls.js']);
});

test('every tab of the panel with a file of its own can be read again by the header\'s ring', () => {
  const parts = [...readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8').matchAll(/^ {2}\w+: \{ file: '(alpineComponents\/floor-[\w-]+\.js)'/gm)].map((m) => 'lib/' + m[1]);
  assert.ok(parts.length > 4);
  assert.deepEqual(parts.filter((f) => !at([f], /floorPartHandle\('\w+', \{ refresh:/).length), []);
});
