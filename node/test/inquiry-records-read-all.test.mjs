// InquiryRecords.readAll: the inquiry records in one tree read and the blobs
// the browser's sha store lacks. A second reader on the page shares the first
// one's read, a fresh read re-reads the tree but no unchanged blob, and an
// answer that left a record out is not kept for the next reader.

import test from 'node:test';
import assert from 'node:assert/strict';
import { runLib, withReads } from './bootstrap.mjs';

const window = withReads({ GH: { FRESH: { cache: 'no-store' } } });
globalThis.window = window;
runLib(window, 'lib/kits/inquiry-records.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js');
const R = window.InquiryRecords, U = window.UserCalls;

const fakeGh = (repo, files, { refuse = new Set() } = {}) => {
  const calls = { tree: 0, blob: 0 };
  return {
    repo, calls,
    async req() {
      calls.tree++;
      return { tree: Object.entries(files).map(([name, sha]) => ({ path: name, type: 'blob', sha })).concat([{ path: 'sub', type: 'tree', sha: 't' }]) };
    },
    async _blobBytes(sha) { calls.blob++; if (refuse.has(sha)) throw Object.assign(new Error('500'), { status: 500 }); return new TextEncoder().encode('text of ' + sha); },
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

test('a record with both forms is its data alone, and data that does not parse is one unread record', async () => {
  const gh = fakeGh('o/data', { 'a.md': 's1', 'a.json': 's2', 'b.json': 's3', 'c.md': 's4' });
  const texts = { s1: 'old', s2: '{"id":"a"}', s3: '{bad', s4: 'kept' };
  gh._blobBytes = async (sha) => new TextEncoder().encode(texts[sha]);
  const got = await R.readAll(gh, { store: U.memStore() });
  assert.deepEqual(got.records.map((r) => [r.name, r.text]), [['a.json', '{"id":"a"}'], ['c.md', 'kept']]);
  assert.deepEqual(got.unread.map((u) => u.id), ['b.json']);
});

test('a read that left a record out is not kept: the next reader asks again for that one', async () => {
  const refuse = new Set(['s9']), gh = fakeGh('o/b', { 'c.md': 's8', 'd.md': 's9' }, { refuse }), store = U.memStore();
  const short = await R.readAll(gh, { store });
  assert.deepEqual([short.records.length, short.unread.map((u) => u.id)], [1, ['d.md']]);
  refuse.clear();
  const whole = await R.readAll(gh, { store });
  assert.equal(whole.records.length, 2);
  assert.equal(gh.calls.blob, 3, 'the record that read was not read again');
});
