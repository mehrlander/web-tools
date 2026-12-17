// docs/figures.csv: the figures the Web Tools app draws, one row each
// (inquiry diagram-kit-o08dnw, question 3, option A). The gate holds each row
// to the code it names: the file exists and still contains the function, so a
// renamed or deleted figure fails here rather than leaving a stale row. The
// completeness check (question 3, option C) runs the other way: every
// function, getter or method under lib/ whose name ends in Svg has a row
// naming it in its file, or is listed in NOT_DIAGRAMS with the reason.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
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

// Names ending in Svg that draw a part of a registered diagram, or no diagram,
// keyed by file and name.
const NOT_DIAGRAMS = {
  'lib/kits/xlsx-chart.js:markerSvg': 'a marker inside renderSvg, which has a row',
  'lib/kits/xlsx-chart.js:openSvg': 'the opening tag renderSvg writes',
  'lib/kits/xlsx-chart.js:titleSvg': 'the title lines renderSvg writes',
  'lib/kits/xlsx-chart.js:labelSvg': 'a label renderSvg writes',
  'lib/kits/repo-mark.js:readSvg': 'reads a repository mark file; draws nothing',
};

const jsFiles = dir => readdirSync(path.join(repoRoot, dir), { withFileTypes: true }).flatMap(d =>
  d.isDirectory() ? jsFiles(path.join(dir, d.name)) : d.name.endsWith('.js') ? [path.join(dir, d.name)] : []);
// A definition, not a use: a getter, a method, or a const, let or function.
const DEF = /(?:\bget\s+|^\s*|\b(?:const|let|function)\s+)([A-Za-z0-9_]*Svg)\s*(?:\(|=)/gm;

test('every Svg function, getter or method under lib/ has a figure row or a stated reason', () => {
  const rows = new Set(ROWS.map(r => r.file + ':' + r.function));
  const found = [];
  for (const f of jsFiles('lib')) {
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    for (const m of src.matchAll(DEF)) found.push(f.split(path.sep).join('/') + ':' + m[1]);
  }
  const names = [...new Set(found)];
  assert.ok(names.length >= 10, 'the scan found too few Svg definitions: ' + names.length);
  const missing = names.filter(n => !rows.has(n) && !NOT_DIAGRAMS[n]);
  assert.deepEqual(missing, [], 'add a row to docs/figures.csv, or a reason to NOT_DIAGRAMS, for each');
  const stale = Object.keys(NOT_DIAGRAMS).filter(n => !names.includes(n));
  assert.deepEqual(stale, [], 'NOT_DIAGRAMS names a definition the scan no longer finds');
});
