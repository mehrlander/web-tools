// InquiryRecords.readAll: the inquiry records in one tree read and the blobs
// the browser's sha store lacks. A second reader on the page shares the first
// one's read, a fresh read re-reads the tree but no unchanged blob, and a
// store without the folder falls back to tracker/inquiries/.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const window = { GH: { FRESH: { cache: 'no-store' } } };
globalThis.window = window;
new Function(readFileSync(path.join(repoRoot, 'lib/kits/inquiry-records.js'), 'utf8'))();
new Function(readFileSync(path.join(repoRoot, 'lib/kits/user-calls.js'), 'utf8'))();
new Function(readFileSync(path.join(repoRoot, 'lib/kits/kept-files.js'), 'utf8'))();
const R = window.InquiryRecords, U = window.UserCalls;

const fakeGh = (repo, files, { oldDir = false } = {}) => {
  const calls = { tree: 0, blob: 0 };
  return {
    repo, calls,
    async req(p) {
      calls.tree++;
      if (oldDir && p === 'git/trees/main:inquiries') throw Object.assign(new Error('404 Not Found'), { status: 404 });
      return { tree: Object.entries(files).map(([name, sha]) => ({ path: name, type: 'blob', sha })).concat([{ path: 'sub', type: 'tree', sha: 't' }]) };
    },
    async _blobBytes(sha) { calls.blob++; return new TextEncoder().encode('text of ' + sha); },
  };
};

test('one tree read, a blob per new sha, shared by a second reader', async () => {
  const store = U.memStore(), gh = fakeGh('o/a', { 'a.md': 's1', 'b.md': 's2', 'notes.txt': 's3' });
  const first = await R.readAll(gh, { store });
  assert.deepEqual(first.records.map((r) => [r.name, r.text]), [['a.md', 'text of s1'], ['b.md', 'text of s2']]);
  assert.equal(first.dir, 'inquiries');
  const again = await R.readAll(gh, { store });
  assert.equal(again, first);
  assert.deepEqual(gh.calls, { tree: 1, blob: 2 });
  await R.readAll(gh, { store, fresh: true });
  assert.deepEqual(gh.calls, { tree: 2, blob: 2 }, 'a fresh read re-reads the tree only');
});

test('the old folder answers when inquiries/ is missing', async () => {
  const gh = fakeGh('o/b', { 'c.md': 's9' }, { oldDir: true });
  const out = await R.readAll(gh, { store: U.memStore() });
  assert.equal(out.dir, 'tracker/inquiries');
  assert.equal(out.records.length, 1);
});
