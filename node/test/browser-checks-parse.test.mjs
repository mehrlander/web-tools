// browser-checks-parse.test.mjs — every browser-driven check under node/test
// at least parses.
//
// The suite skips those checks by design (they are named without `.test.`, so
// `node --test` never runs them, and CI needs no browser). The cost is that
// nothing reads them between manual runs: on 2026-09-28 a one-line label edit
// left an apostrophe inside a single-quoted string in
// showing-selection-probe.mjs, and the broken file was committed and pushed
// with the suite green. A syntax check needs no browser, so it runs here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { repoRoot } from '../repo-root.mjs';
import { browserChecks, firstFailure } from '../testing/browser.mjs';

const dir = path.join(repoRoot, 'node', 'test');
const checks = readdirSync(dir).filter(f => f.endsWith('.mjs') && !f.includes('.test.'));

test('the browser checks are found', () => {
  // Most have a command of their own in package.json, which names them again.
  const named = [...readFileSync(path.join(repoRoot, 'package.json'), 'utf8').matchAll(/\bnode node\/test\/([\w-]+\.mjs)/g)].map(m => m[1]);
  assert.ok(named.length > 40, `package.json names only ${named.length} checks`);
  assert.deepEqual(named.filter(f => !checks.includes(f)), []);
});

test('every browser check parses', () => {
  const broken = checks.flatMap(f => {
    try { acorn.parse(readFileSync(path.join(dir, f), 'utf8'), { ecmaVersion: 'latest', sourceType: 'module' }); return []; } catch (e) { return [`${f}: ${e.message}`]; }
  });
  assert.deepEqual(broken, [], 'these browser checks do not parse');
});

// What a script takes from a script beside it, which may hold the throw.
const imported = (file, text) => [...text.matchAll(/from '(\.\/[\w-]+\.mjs)'/g)]
  .map(m => readFileSync(path.join(repoRoot, path.dirname(file), m[1]), 'utf8')).join('\n');

test('a screenshot script that says how to open its page is run on a page that is there, and it can fail', () => {
  const shots = browserChecks().filter(c => c.tool);
  assert.ok(shots.length > 40, `only ${shots.length} screenshot scripts are checks`);
  const wrong = shots.flatMap(c => {
    const text = readFileSync(path.join(repoRoot, c.path), 'utf8'), [page] = c.args;
    try { acorn.parse(text, { ecmaVersion: 'latest', sourceType: 'module' }); } catch (e) { return [`${c.path}: ${e.message}`]; }
    return [...existsSync(path.join(repoRoot, page)) ? [] : [`${c.path}: no page ${page}`],
      ...Object.values(c.env).filter(v => !existsSync(path.join(repoRoot, v))).map(v => `${c.path}: no file ${v}`),
      ...c.args.at(-1) === c.path ? [] : [`${c.path}: not the script run`],
      ...c.args.some(a => /^['"]/.test(a)) ? [`${c.path}: its words are split at spaces, so none is quoted`] : [],
      .../\bthrow\b|\bassert\b/.test(text + imported(c.path, text)) ? [] : [`${c.path}: throws nothing, so it cannot fail`]];
  });
  assert.deepEqual(wrong, []);
});

test('a part of a job is refused, since it would run no check and pass', () => {
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'node/testing/browser.mjs'), 'viewer-pptx', '--jobs', '0.5'], { encoding: 'utf8' });
  assert.equal(r.status, 2, r.stdout);
  assert.match(r.stderr, /--jobs takes a whole number/);
});

test('the reason printed for a failed check is the browser call that failed, not the tail of the dump', () => {
  const dump = (line) => `file:///x.mjs:3\n  await go()\n        ^\n\n${line}\n    at x.mjs:3:9 {\n  name: 'Error'\n}\n`;
  for (const line of ["browserType.launch: Executable doesn't exist at /x", 'page.goto: net::ERR_CONNECTION_REFUSED at http://x/', 'page.click: Timeout 5000ms exceeded.', 'TypeError: a is not a function'])
    assert.equal(firstFailure(dump(line)), line);
  assert.equal(firstFailure('viewer.js: 3 rows\nFAIL the table is empty'), 'FAIL the table is empty');
  assert.equal(firstFailure('viewer.js: 3 rows\nan error came back'), 'an error came back');
});
