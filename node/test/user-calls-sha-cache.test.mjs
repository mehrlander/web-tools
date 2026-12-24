// The user-calls read by blob sha (lib/kits/user-calls.js, UserCalls.fromTree).
// list() reads the store's directory as one git tree and each file's text by
// its blob sha, keeping the text under that sha so a later load fetches only
// files whose sha is new. Under test, against plain objects: a warm store
// costs no fetch, a changed or added file costs one, an answer file counts,
// a store that throws degrades to fetching, and the store is pruned to the
// tree it last saw.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow } from './bootstrap.mjs';

const { window } = makeWindow();
new Function('window', 'document', readFileSync(path.join(repoRoot, 'lib/kits/user-calls.js'), 'utf8'))(window, window.document);
const U = window.UserCalls;

// A blob store: sha -> text, and a fetcher that counts what it was asked for.
const remote = (blobs) => {
  const asked = [];
  return { asked, text: async (sha) => { asked.push(sha); if (!(sha in blobs)) throw new Error('404 ' + sha); return blobs[sha]; } };
};
const call = (id, extra = {}) => JSON.stringify({ schema: 'user-call/1', id, kind: 'decision', status: 'open', created: '2026-11-0' + id.slice(-1) + 'T00:00:00Z', question: id + '?', ...extra });
const BLOBS = {
  s1: call('c1'), s2: call('c2'), s3: call('c3', { status: 'closed' }),
  a2: JSON.stringify({ answer: 'yes', at: 't' }) + '\n',
  s2b: call('c2', { question: 'edited?' }), s4: call('c4'),
};
const tree = (files) => Object.entries(files).map(([p, sha]) => ({ path: p, type: 'blob', sha }))
  .concat([{ path: 'README', type: 'tree', sha: 'dir' }]);

test('a cold store fetches each blob once; a warm one fetches none and returns the same list', async () => {
  const store = U.memStore();
  const T = tree({ 'c1.json': 's1', 'c2.json': 's2', 'c2.answers.jsonl': 'a2', 'c3.json': 's3', 'user-call.py': 'py' });
  const r1 = remote(BLOBS);
  const cold = await U.fromTree(T, { text: r1.text, store });
  assert.deepEqual(r1.asked.sort(), ['a2', 's1', 's2', 's3'], 'the call files and the answer file, nothing else');
  assert.deepEqual(cold.map((c) => [c.id, c.open, c.answers.length]), [['c3', false, 0], ['c2', false, 1], ['c1', true, 0]]);
  assert.equal(cold[0]._path, 'user-calls/c3.json');
  const r2 = remote(BLOBS);
  const warm = await U.fromTree(T, { text: r2.text, store });
  assert.deepEqual(r2.asked, [], 'every sha is held');
  assert.deepEqual(warm, cold);
});

test('a changed file and a new one cost one fetch each; the old sha is pruned', async () => {
  const store = U.memStore();
  await U.fromTree(tree({ 'c1.json': 's1', 'c2.json': 's2' }), { text: remote(BLOBS).text, store });
  const r = remote(BLOBS);
  const out = await U.fromTree(tree({ 'c1.json': 's1', 'c2.json': 's2b', 'c4.json': 's4' }), { text: r.text, store });
  assert.deepEqual(r.asked.sort(), ['s2b', 's4']);
  assert.equal(out.find((c) => c.id === 'c2').question, 'edited?');
  assert.deepEqual([...store.map.keys()].sort(), ['s1', 's2b', 's4'], 'the store holds the current tree only');
});

test('a blob that fails to fetch drops its call, is not stored, and is asked for again next time', async () => {
  const store = U.memStore();
  const T = tree({ 'c1.json': 's1', 'c9.json': 'missing' });
  const out = await U.fromTree(T, { text: remote(BLOBS).text, store });
  assert.deepEqual(out.map((c) => c.id), ['c1']);
  assert.deepEqual(out.unread, [{ id: 'c9', error: '404 missing' }], 'and is named beside the list');
  assert.ok(!store.map.has('missing'));
  const r = remote(BLOBS);
  await U.fromTree(T, { text: r.text, store });
  assert.deepEqual(r.asked, ['missing']);
});

test('a store that throws on every call reads as empty: everything is fetched and the list still comes back', async () => {
  const boom = async () => { throw new Error('blocked'); };
  const r = remote(BLOBS);
  const out = await U.fromTree(tree({ 'c1.json': 's1', 'c2.json': 's2', 'c2.answers.jsonl': 'a2' }),
    { text: r.text, store: { getMany: boom, putMany: boom, keep: boom } });
  assert.deepEqual(r.asked.sort(), ['a2', 's1', 's2']);
  assert.deepEqual(out.map((c) => [c.id, c.open]), [['c2', false], ['c1', true]]);
});

test('two files with one sha are fetched once', async () => {
  const r = remote(BLOBS);
  const out = await U.fromTree(tree({ 'c1.json': 's1', 'copy.json': 's1' }), { text: r.text, store: U.memStore() });
  assert.deepEqual(r.asked, ['s1']);
  assert.equal(out.length, 2);
});

// Taken as no answer, an answers file that did not read would put a question
// back to the owner that they have already answered.
test('a call whose answers cannot be read is neither open nor answered: it is named as unread', async () => {
  const T = tree({ 'c1.json': 's1', 'c2.json': 's2', 'c2.answers.jsonl': 'a9' });
  const refused = await U.fromTree(T, { text: remote(BLOBS).text, store: U.memStore() });
  assert.deepEqual(refused.map((c) => [c.id, c.open]), [['c1', true]]);
  assert.deepEqual(refused.unread, [{ id: 'c2', error: '404 a9' }]);
  const torn = await U.fromTree(T, { text: remote({ ...BLOBS, a9: '{"answer": "ye' }).text, store: U.memStore() });
  assert.deepEqual(torn.unread, [{ id: 'c2', error: 'the answers file is not JSON' }]);
  const empty = await U.fromTree(T, { text: remote({ ...BLOBS, a9: '\n' }).text, store: U.memStore() });
  assert.deepEqual(empty.map((c) => [c.id, c.open]), [['c2', true], ['c1', true]], 'an empty file is no answer yet');
});

test('one call asked for by id: a missing answers file is no answer, and a refused one is a failure', async () => {
  let answers = () => { throw Object.assign(new Error('404'), { status: 404 }); };
  window.GH = class {
    static FRESH = { cache: 'no-store' };
    async get(p) { return { text: p.endsWith('.answers.jsonl') ? answers() : BLOBS.s1 }; }
  };
  assert.equal((await U.get('c1', { fresh: true })).open, true);
  answers = () => { throw Object.assign(new Error('403: API rate limit exceeded'), { status: 403 }); };
  await assert.rejects(() => U.get('c1', { fresh: true }), /rate limit/);
  answers = () => BLOBS.a2;
  assert.equal((await U.get('c1', { fresh: true })).open, false);
});

test('a badge count says when some of it did not read', () => {
  assert.deepEqual([U.atLeast(3, false), U.atLeast(0, false), U.atLeast(3, true), U.atLeast(0, true)], [3, 0, '3+', '?']);
});
