// kits/cm6.js: the module loader the editor and the diff share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

// The kits with import() handed in, so a test says which address answers.
const boot = (answer) => {
  const asked = [], w = {}, now = (fn) => { fn(); };
  // own way: the kit imports by a name in a variable, which loadKit does not stand in for
  const run = (file) => new Function('window', 'setTimeout', '__import', readFileSync(path.join(repoRoot, 'lib/kits', file), 'utf8').replaceAll('await import(', 'await __import('))(
    w, now, async (url) => { asked.push(url); return answer(url); });
  run('cm6.js');
  w.gh = { load: async () => {} };
  run('cm6-merge.js');
  return { w, asked };
};

test('a load that failed is tried again by the next editor, and names what failed', async () => {
  let up = false;
  const { w, asked } = boot((url) => { if (!up && url.endsWith('/state')) throw new Error('dropped'); return {}; });
  const err = await w.cm6.preload().catch(e => e);
  assert.deepEqual(err.failedImports, [{ key: 'state', url: 'https://esm.sh/@codemirror/state', reason: 'dropped' }]);
  assert.equal(asked.filter(u => u.endsWith('/state')).length, 3, 'three tries');
  assert.equal(w.cm6.loadStatus().imports.state.state, 'rejected');
  up = true;
  await w.cm6.preload();
  assert.equal(w.cm6.loadStatus().imports.state.state, 'fulfilled');
  const was = asked.length;
  await w.cm6.preload();
  assert.equal(asked.length, was, 'a load that worked is kept');
});

test('a diff that could not load its modules asks for them again', async () => {
  const { w, asked } = boot(() => { throw new Error('dropped'); });
  const one = () => w.cm6Merge.unified({}, { original: '', doc: '' }).catch(e => e.message);
  assert.match(await one(), /module imports failed.*codemirror\/merge/);
  const was = asked.length;
  await one();
  assert.equal(asked.length, was * 2);
});
