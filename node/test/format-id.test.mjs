// lib/kits/format-id.js and the `page` column of docs/formats.csv.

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
const routes = Csv.rows(readFileSync(path.join(repoRoot, 'docs/routes-routes.csv'), 'utf8'));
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

test('every page value is a page that exists, with at most the one parameter that takes an address, or a view of the app', () => {
  const views = new Set(Csv.rows(readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8')).map((r) => /[?&]view=([\w-]+)/.exec(r.address)?.[1]));
  for (const r of rows.filter((r) => r.page)) {
    const view = /^app\/\?view=([\w-]+)(&[a-z]+=[\w-]+)*$/.exec(r.page);
    if (view) { assert.ok(views.has(view[1]), `${r.id}: ${view[1]} is not a view in docs/app-routes.csv`); continue; }
    const m = /^(pages\/[\w./-]+\.html)([#?][a-z][\w-]*)?$/.exec(r.page);
    assert.ok(m, `${r.id}: page ${r.page} is not pages/x.html, pages/x.html#param, pages/x.html?param or app/?view=x`);
    assert.ok(existsSync(path.join(repoRoot, m[1])), `${r.id}: ${m[1]} does not exist`);
  }
});

test('a page with a toss route is written with the parameter it reads, and one page has one route', () => {
  assert.equal(new Set(routes.map((r) => r.path)).size, routes.length);
  for (const r of rows) {
    const route = routes.find((x) => r.page.split(/[#?]/)[0] === x.path);
    if (route) assert.equal(r.page, route.path + (route.path === 'pages/toss-render.html' ? '#' + route.key : '?src'), r.id);
  }
});

test('target goes by the page\'s toss route where it has one, and a row whose page takes no address opens nowhere', () => {
  const by = (id) => rows.find((r) => r.id === id);
  assert.equal(FormatId.target(by('audit/1'), ADDR, routes), `pages/toss-render.html#audit=${ADDR}`);
  assert.equal(FormatId.target(by('user-call/1'), ADDR, routes), `pages/user-call.html#src=${ADDR}`);
  assert.equal(FormatId.target(by('swarm/1'), ADDR, routes), `pages/swarm.html#src=${ADDR}`);
  assert.equal(FormatId.target(by('data-view/1'), ADDR, routes), `pages/toss-render.html#data=${ADDR}`);
  assert.equal(FormatId.target(by('sharded/1'), ADDR, routes), `pages/session.html#gh=${ADDR}`);
  for (const id of ['note', 'branch-brief/1', 'peek/1']) assert.equal(FormatId.target(by(id), ADDR, routes), null, id);
});

test('a page that reads its store by name takes the file name, and an address with no .json file opens nowhere', () => {
  const by = (id) => rows.find((r) => r.id === id);
  assert.equal(FormatId.pick({ schema: 'matter/1', id: 'held-wording-2' }, rows).id, 'matter/1');
  assert.equal(FormatId.target(by('matter/1'), 'mehrlander/web-tools-private@main:matters/held-wording-2.json'), 'pages/matter.html#id=held-wording-2');
  assert.equal(FormatId.target(by('compaction/1'), 'mehrlander/web-tools-private:sessions/compactions/2026/11/2026-11-26-28cc5a0f-20261128T045132Z.json'),
    'pages/compactions.html#at=2026-11-26-28cc5a0f-20261128T045132Z');
  assert.equal(FormatId.target(by('matter/1'), 'mehrlander/web-tools-private:matters/'), null);
});

// The ids a document writes, read here rather than by the kit, so a key the kit
// stops reading is a miss.
const written = (doc) => [doc?.manifest, doc].flatMap((at) => ['profile', 'schema', 'kind', 'format', 'envelope'].map((key) => {
  const v = at?.[key];
  return { key, id: typeof v === 'string' ? v : `${v?.name}/${v?.version}` };
}));

// Reads every tracked JSON file. Test selection cannot skip it on a JSON change.
test('the tracked corpus: a document that writes a registered id resolves to its row', (t) => {
  const ids = new Set(rows.map((r) => r.id));
  const files = spawnSync('git', ['-c', 'core.quotepath=off', 'ls-files', '-z', '*.json', '*.surface'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1e8 })
    .stdout.split('\0').filter((f) => f && !/^(dist|data\/comments)\//.test(f));
  for (const r of rows.filter((r) => r.id_key !== 'none' && r.id.includes('/'))) assert.equal(FormatId.pick({ [r.id_key]: r.id }, rows)?.id, r.id, `${r.id} under ${r.id_key}`);
  let parsed = 0, skipped = 0, resolved = 0;
  const misses = [];
  for (const f of files) {
    const p = path.join(repoRoot, f);
    let doc;
    try { if (statSync(p).size > 3e6) throw 0; doc = JSON.parse(readFileSync(p, 'utf8')); } catch { skipped++; continue; }
    parsed++;
    const claims = written(doc).filter((c) => ids.has(c.id));
    const hit = FormatId.pick(doc, rows);
    if (hit) resolved++;
    else if (claims.length) misses.push(`${f}: writes ${claims.map((c) => `${c.id} under ${c.key}`).join(', ')}; the row says ${claims.map((c) => rows.find((r) => r.id === c.id).id_key).join(', ')}`);
  }
  t.diagnostic(`${files.length} files: ${parsed} parsed, ${skipped} skipped (unparsable or over 3 MB), ${resolved} resolved`);
  assert.deepEqual(misses, []);
  assert.ok(resolved > 0, 'no tracked document resolved to any format');
});
