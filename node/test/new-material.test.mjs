// The New badge's review store (inquiry new-badge-k5o3y2, question 7):
// kits/new-material.js's browser store adds without losing earlier reviews.
// The floor New page's use of it is node/test/fab-pages-review.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/new-material.js'), 'utf8'))(win);
const N = win.NewMaterial;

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

// The file on GitHub: refuses a PUT under any sha but its own, as GitHub does.
// `lag` answers a read with the version before the last write.
function remote(reviewed) {
  const at = { v: 1, reviewed, was: null, lag: false, saves: 0, between: null };
  const gh = { repo: 'me/reg',
    get: async () => { const f = at.lag && at.was || at; return { text: JSON.stringify({ reviewed: f.reviewed }), sha: 's' + f.v }; },
    save: async (p, value, message, { sha, strict }) => {
      at.between?.(); at.between = null;
      assert.ok(strict, 'a write over a version that was not read is refused');
      if (sha !== 's' + at.v) throw Object.assign(new Error('409'), { status: 409 });
      at.was = { v: at.v, reviewed: at.reviewed };
      Object.assign(at, { v: at.v + 1, reviewed: JSON.parse(JSON.stringify(value.reviewed)), saves: at.saves + 1 });
      win.LastWrite.wrote(gh.repo, p, { was: sha, sha: 's' + at.v, text: JSON.stringify(value) });
    } };
  return { at, gh };
}
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/last-write.js'), 'utf8'))(win);

test('two reviews written together are both kept, even where the second read is the file before the first write', async () => {
  const { at, gh } = remote({ 'x 0': 't' }), s = N.reviews({ gh });
  at.lag = true;
  await Promise.all([s.add(['x 1']), s.add(['y 2'])]);
  assert.deepEqual([at.saves, Object.keys(at.reviewed)], [2, ['x 0', 'x 1', 'y 2']]);
});

test('a review another device wrote between the read and the write is kept', async () => {
  const { at, gh } = remote({ 'x 0': 't' }), s = N.reviews({ gh });
  gh.repo = 'me/other';
  at.between = () => { at.v++; at.reviewed = { ...at.reviewed, 'phone 1': 't' }; };
  const got = await s.add(['x 1']);
  assert.deepEqual(Object.keys(at.reviewed), ['x 0', 'phone 1', 'x 1']);
  assert.deepEqual(Object.keys(got), ['x 0', 'phone 1', 'x 1']);
});

test('the per-unit registry and its candidate script are retired', () => {
  for (const f of ['data/new-material.csv', 'node/new-material.mjs'])
    assert.throws(() => readFileSync(path.join(repoRoot, f)), /ENOENT/, `${f} is gone`);
  assert.deepEqual(Object.keys(N).sort(), ['LOCAL', 'PATH', 'reviews']);
});
