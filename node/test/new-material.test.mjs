// The New badge's review store (inquiry new-badge-k5o3y2, question 7):
// kits/new-material.js's browser store adds without losing earlier reviews.
// The floor New page's use of it is node/test/fab-pages-review.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runLib } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

const N = runLib({}, 'lib/kits/new-material.js').NewMaterial;

test('the browser store adds reviews and keeps earlier ones', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 0, 1) });
  const mem = {};
  globalThis.localStorage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v); } };
  try {
    const s = N.reviews({});
    assert.equal(s.kind, 'browser');
    await s.add(['x 1']);
    const first = (await s.load())['x 1'];
    t.mock.timers.tick(60000);
    await s.add(['y 2']);
    assert.equal((await s.load())['x 1'], first, 'another review leaves it as it was');
    await s.add(['x 1']);
    const got = await s.load();
    assert.deepEqual(Object.keys(got).sort(), ['x 1', 'y 2']);
    assert.equal(got['x 1'], first, 'a second review keeps the first one\'s time');
  } finally { delete globalThis.localStorage; }
});

const FILE = 'reviews/new-material.json';
// The store over a GitHub holding `reviewed`, on a page that keeps its own last
// writes; `answers` as fakeGH takes them.
function shared(t, reviewed, answers = {}) {
  const page = { NewMaterial: N }, was = globalThis.window;
  page.gh = { load: async (p) => { runLib(page, 'lib/' + p); } };
  runLib(page, 'lib/kits/new-material.js');
  globalThis.window = page;
  t.after(() => { globalThis.window = was; });
  const gh = fakeGH({ files: { [FILE]: { reviewed } }, answers });
  page.GH = gh.GH;
  return { gh, store: page.NewMaterial.reviews({ gh: new gh.GH({ repo: 'me/reg', ref: 'main' }) }) };
}

test('two reviews written together are both kept, even where the second read is the file before the first write', async (t) => {
  const first = { reviewed: { 'x 0': 't' } };
  const old = { type: 'file', path: FILE, sha: blobSha(first), encoding: 'base64', content: Buffer.from(JSON.stringify(first, null, 2)).toString('base64') };
  const { gh, store } = shared(t, first.reviewed, { ['contents/' + FILE]: () => old });
  await Promise.all([store.add(['x 1']), store.add(['y 2'])]);
  assert.deepEqual(gh.writes.map((w) => Object.keys(w.value.reviewed)), [['x 0', 'x 1'], ['x 0', 'x 1', 'y 2']]);
});

test('a review another device wrote between the read and the write is kept', async (t) => {
  const { gh, store } = shared(t, { 'x 0': 't' }, { ['PUT contents/' + FILE]: () => {
    if (!late) { late = true; gh.files[FILE] = { reviewed: { 'x 0': 't', 'phone 1': 't' } }; }
  } });
  let late = false;
  const got = await store.add(['x 1']);
  assert.deepEqual(Object.keys(gh.writes.at(-1).value.reviewed), ['x 0', 'phone 1', 'x 1']);
  assert.deepEqual(Object.keys(got), ['x 0', 'phone 1', 'x 1']);
});

test('the per-unit registry and its candidate script are retired', () => {
  for (const f of ['data/new-material.csv', 'node/new-material.mjs'])
    assert.throws(() => readFileSync(path.join(repoRoot, f)), /ENOENT/, `${f} is gone`);
  assert.deepEqual(Object.keys(N).sort(), ['LOCAL', 'PATH', 'reviews']);
});
