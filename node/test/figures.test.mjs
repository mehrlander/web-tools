// docs/figures.csv: the figures the Web Tools app draws, one row each
// (inquiry diagram-kit-o08dnw, question 3, option A). The gate holds each row
// to the code it names: the file exists and still contains the function, so a
// renamed or deleted figure fails here rather than leaving a stale row.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const ROWS = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'figures.csv'), 'utf8'));

test('every figure row names a file that holds its function', () => {
  assert.ok(ROWS.length >= 20, 'figures.csv parsed short: ' + ROWS.length);
  for (const r of ROWS) {
    const file = path.join(repoRoot, r.file);
    assert.ok(existsSync(file), `${r.id}: ${r.file} does not exist`);
    assert.ok(readFileSync(file, 'utf8').includes(r.function), `${r.id}: ${r.function} is not in ${r.file}`);
  }
});

test('every figure row gives an address and what its marks stand for', () => {
  for (const r of ROWS) {
    assert.match(r.view, /^\?(view|file)=/, `${r.id}: view is an app address`);
    assert.ok(r.gloss.trim().endsWith('.'), `${r.id}: gloss is one sentence`);
  }
});
