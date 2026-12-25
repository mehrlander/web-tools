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

test('two reviews written together are both kept, even where the second read is the file before the first write', async () => {
  let file = { reviewed: { 'x 0': 't' } };
  const lagging = file, saves = [];
  const wait = () => new Promise((r) => setTimeout(r, 5));
  const s = N.reviews({ gh: {
    get: async () => { await wait(); return { text: JSON.stringify(lagging) }; },
    save: async (p, v) => { await wait(); saves.push(Object.keys(v.reviewed)); file = JSON.parse(JSON.stringify(v)); },
  } });
  await Promise.all([s.add(['x 1']), s.add(['y 2'])]);
  assert.deepEqual(saves, [['x 0', 'x 1'], ['x 0', 'x 1', 'y 2']]);
  assert.deepEqual(Object.keys(file.reviewed), ['x 0', 'x 1', 'y 2']);
});

test('the per-unit registry and its candidate script are retired', () => {
  for (const f of ['data/new-material.csv', 'node/new-material.mjs'])
    assert.throws(() => readFileSync(path.join(repoRoot, f)), /ENOENT/, `${f} is gone`);
  assert.deepEqual(Object.keys(N).sort(), ['LOCAL', 'PATH', 'reviews']);
});
