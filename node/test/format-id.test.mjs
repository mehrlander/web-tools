// lib/kits/format-id.js and the `opens` column of docs/formats.csv: what a
// document says it is, and the page pages/open.html sends it to.
//
// The corpus test reads every tracked JSON file here, so a producer that
// starts writing an id under a key its row does not name, or a row whose
// `opens` page goes missing, fails without a fixture to update.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit } from '../build/kit-shim.mjs';

const { FormatId } = loadKit(repoRoot, 'lib/kits/format-id.js');
const { Csv } = loadKit(repoRoot, 'lib/kits/csv.js');
const rows = Csv.rows(readFileSync(path.join(repoRoot, 'docs/formats.csv'), 'utf8'));
const ADDR = 'mehrlander/web-tools@main:x.json';

test('a surface names its profile before its schema', () => {
  const doc = { manifest: { schema: { name: 'surface', version: 2 }, profile: { name: 'branch-review', version: 1 } }, items: [] };
  assert.deepEqual(FormatId.identify(doc), [{ id: 'branch-review/1', key: 'profile' }, { id: 'surface/2', key: 'schema' }]);
  assert.equal(FormatId.pick(doc, rows).id, 'branch-review/1');
});

test('a claim under a key its row does not name is not a match', () => {
  assert.equal(FormatId.pick({ kind: 'user-call/1' }, rows), null, 'user-call/1 is written under schema');
  assert.equal(FormatId.pick({ schema: 'user-call/1' }, rows).id, 'user-call/1');
});

test('an unversioned string and a bare array identify as nothing', () => {
  assert.deepEqual(FormatId.identify({ kind: 'documentation' }), []);
  assert.deepEqual(FormatId.identify([{ schema: 'user-call/1' }]), []);
  assert.equal(FormatId.pick(null, rows), null);
});

test('a shape match needs the fields its contract requires', () => {
  assert.equal(FormatId.pick({ ideas: [], selection: { pick: [1] } }, rows).id, 'idea-board');
  assert.equal(FormatId.pick({ ideas: [] }, rows), null);
});

test('every opens value names a page that exists and one parameter; no row has a route and opens both', () => {
  for (const r of rows.filter((r) => r.opens)) {
    assert.ok(!r.route, `${r.id}: has route ${r.route} and opens ${r.opens}; the route wins, so drop opens`);
    const m = /^(pages\/[\w./-]+\.html)[#?][a-z][\w-]*$/.exec(r.opens);
    assert.ok(m, `${r.id}: opens ${r.opens} is not pages/x.html#param or pages/x.html?param`);
    assert.ok(existsSync(path.join(repoRoot, m[1])), `${r.id}: ${m[1]} does not exist`);
  }
});

test('target prefers the toss route, and a row with neither opens nowhere', () => {
  const by = (id) => rows.find((r) => r.id === id);
  assert.equal(FormatId.target(by('audit/1'), ADDR), `pages/toss-render.html#audit=${ADDR}`);
  assert.equal(FormatId.target(by('user-call/1'), ADDR), `pages/user-call.html#src=${ADDR}`);
  assert.equal(FormatId.target(by('swarm/1'), ADDR), `pages/swarm.html?src=${ADDR}`);
  assert.equal(FormatId.target(by('note'), ADDR), null);
});

// Formats with a page and at least one tracked document here today. A format
// leaves this list only when its last document does.
const OPENED_HERE = ['approval/1', 'idea-board', 'dome/1', 'ladder/1', 'ladder/2', 'swarm/1', 'stepwise/2', 'flow/1',
  'inspection/1', 'shorter/1', 'audit/1', 'passage-reading/1'];

test('the tracked corpus: every recognized document of a format with a page resolves to it', () => {
  const files = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '*.json', '*.surface'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1e8 })
    .stdout.split('\0').filter((f) => f && !/^(dist|data\/comments)\//.test(f));
  const seen = new Set();
  for (const f of files) {
    const p = path.join(repoRoot, f);
    if (statSync(p).size > 3e6) continue;
    let doc;
    try { doc = JSON.parse(readFileSync(p, 'utf8')); } catch { continue; }
    const hit = FormatId.pick(doc, rows);
    if (!hit) continue;
    const t = FormatId.target(hit.row, `mehrlander/web-tools:${f}`);
    if (t) seen.add(hit.id);
  }
  for (const id of OPENED_HERE) assert.ok(seen.has(id), `no tracked document opens as ${id}`);
});
