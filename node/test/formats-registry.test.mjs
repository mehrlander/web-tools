// docs/formats.csv: the JSON formats web-tools defines or renders, one row per
// format, keyed by the id its documents write (`user-call/1`) or by a bare
// name where they write none. The properties gate checks the columns' domains
// and that each route is a key of docs/routes-routes.csv; this holds the rows
// to the tree.
//
// The check that derives is the scan: every versioned id a tracked file writes
// under schema, kind, format, profile or envelope must have a row, with that
// key as its id_key, so a new format written into code without a row fails
// here. A path in another repository (owner/repo:path) is checked where that
// checkout sits beside this one and holds its own origin/main, and skipped
// where it does not (CI), a stale checkout named in a skipped test.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { sibling, reportStale } from '../sibling-checkout.mjs';

const read = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const rows = parseCsv(read('docs/formats.csv'));
const byId = new Map(rows.map(r => [r.id, r]));
const routes = new Set(parseCsv(read('docs/routes-routes.csv')).map(r => r.key));
const tracked = spawnSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' }).stdout.split('\0').filter(Boolean);

// owner/repo:path names a file in a sibling checkout; anything else is a path here.
const CROSS = /^[\w.-]+\/([\w.-]+):(.+)$/;
function where(p) {
  const m = CROSS.exec(p);
  if (!m) return { file: path.join(repoRoot, p), here: true };
  const { root } = sibling(m[1]);
  return { file: root ? path.join(root, m[2]) : null, here: false };
}
reportStale(test, [...new Set(rows.flatMap(r => [r.contract, r.schema]).map(p => CROSS.exec(p || '')?.[1]).filter(Boolean))],
  'contracts and schemas');

test('every contract and schema exists, here or in a sibling checkout that is present', () => {
  for (const r of rows) {
    for (const col of ['contract', 'schema']) {
      if (col === 'schema' && r.schema === 'none') continue;
      const { file } = where(r[col]);
      if (file) assert.ok(existsSync(file), `${r.id}: ${col} ${r[col]} does not exist`);
    }
  }
});

test('a producer in this repository exists', () => {
  for (const r of rows.filter(r => r.producer !== 'none')) {
    const { file, here } = where(r.producer);
    if (here) assert.ok(existsSync(file), `${r.id}: producer ${r.producer} does not exist`);
  }
});

test('a schema lives under docs/envelopes/schemas/, and validated is yes only where a test reads it', () => {
  const tests = tracked.filter(f => f.startsWith('node/test/') && f !== 'node/test/formats-registry.test.mjs');
  const texts = tests.map(f => read(f));
  for (const r of rows) {
    if (r.schema === 'none') {
      assert.equal(r.validated, 'no', `${r.id}: validated is yes, but there is no schema to validate against`);
      continue;
    }
    assert.ok(r.schema.startsWith('docs/envelopes/schemas/'), `${r.id}: schema ${r.schema} is outside docs/envelopes/schemas/`);
    assert.equal(path.basename(r.schema), r.id.replace('/', '-v') + '.schema.json', `${r.id}: the schema is another format's`);
    // A comment that mentions the schema is not a test that reads it.
    const named = texts.some(t => t.split('\n').some(l => l.includes(path.basename(r.schema)) && !/^\s*(\/\/|\*)/.test(l)));
    assert.equal(r.validated, named ? 'yes' : 'no',
      `${r.id}: validated is ${r.validated}, but ${named ? 'a test names' : 'no test names'} ${r.schema}`);
  }
});

test('every route is a toss route of docs/routes-routes.csv', () => {
  for (const r of rows.filter(r => r.route)) assert.ok(routes.has(r.route), `${r.id}: route ${r.route} is not a toss route`);
});

test('a versioned id names the key its documents write it under', () => {
  for (const r of rows.filter(r => /\/\d+$/.test(r.id))) assert.notEqual(r.id_key, 'none', `${r.id}: a versioned id is written under a key`);
});

// Ids a test writes on purpose to see a reader refuse them. The list is exact
// both ways, so an entry cannot outlive the fixture it excuses.
const NOT_FORMATS = {
  'git-change/99': 'node/test/git-change.test.mjs gives a reader an unknown version',
  'local-evidence-gzip/2': 'desktop/Checks/local-session-codec-checks.py gives a reader an unknown evidence version',
  'other/1': 'node/test/errands.test.mjs pastes an envelope that is not an errand result',
  'unknown/1': 'node/test/session-evidence.test.mjs gives a reader an unknown evidence format',
};
// Derived copies of other files' text, which would only repeat what their sources write.
const DERIVED = ['dist/', 'data/comments/'];
const STRING_ID = /["']?(?<![\w$])\$?(schema|kind|format|profile|envelope)["']?\s*[:=]\s*["']([a-z][a-z0-9-]*\/\d+)["']/g;
const OBJECT_ID = /["']?\b(schema|profile)["']?\s*:\s*\{\s*["']?name["']?\s*:\s*["']([a-z][a-z0-9-]*)["']\s*,\s*["']?version["']?\s*:\s*(\d+)/g;

test('every versioned id a tracked file writes under one of the five keys is a row, with that key as its id_key', () => {
  const found = new Map();
  const isTest = f => f.startsWith('node/test/');
  const note = (id, key, file) => {
    if (!found.has(id)) found.set(id, new Map());
    if (!found.get(id).get(key) || isTest(found.get(id).get(key))) found.get(id).set(key, file);
  };
  for (const f of tracked) {
    if (!/\.(m?js|cjs|py|jsonl?|html)$/.test(f) || DERIVED.some(d => f.startsWith(d))) continue;
    const t = read(f);
    for (const m of t.matchAll(STRING_ID)) note(m[2], m[1], f);
    for (const m of t.matchAll(OBJECT_ID)) note(`${m[2]}/${m[3]}`, m[1], f);
  }
  for (const id of Object.keys(NOT_FORMATS)) assert.ok(found.has(id), `NOT_FORMATS names ${id}, which no file writes any more`);
  for (const [id, keys] of found) {
    if (NOT_FORMATS[id]) continue;
    const r = byId.get(id);
    assert.ok(r, `${id}, written in ${[...keys.values()][0]}, has no row in docs/formats.csv`);
    assert.ok(keys.has(r.id_key), `${id}: id_key is ${r.id_key}, but it is written under ${[...keys.keys()].join(', ')}`);
    // A test may write an id under the wrong key to see a reader refuse it.
    for (const [key, file] of keys)
      assert.ok(key === r.id_key || isTest(file), `${id}: id_key is ${r.id_key}, but ${file} writes it under ${key}`);
  }
});
