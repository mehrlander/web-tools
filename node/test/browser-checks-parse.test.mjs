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
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import * as acorn from 'acorn';
import { repoRoot } from '../repo-root.mjs';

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
