// lib/kits/doc-index.js — the estate's Markdown with word counts in the
// registry: the folder-grouped encoding, the tip gate, the incremental read by
// blob, the fetch cap and the pending fill, and the material-change test.
// Driven over a fake GH; no network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { RealGH, runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const win = runLib({ GH: RealGH }, 'lib/kits/file-index.js', 'lib/kits/doc-index.js');
const D = win.DocIndex;

test('authorship survives a content refresh and author-only updates are material at an unchanged tip', async () => {
  const authorship = { version: 1, main: { sha: 'old', complete: true, files: { 'README.md': ['codex'] } }, refs: {} };
  const r = fakeRepo({ 'README.md': 'one two' });
  const changed = await D.crawlRepo('me/tools', 'new', { ...r, prev: { sha: 'old', dirs: {}, authorship } });
  assert.deepEqual(changed.authorship, authorship);
  const next = { ...authorship, refs: { 'docs/root': { sha: 'held', complete: true, files: {} } } };
  win.DocAuthors = { refresh: async () => ({ authorship: next, calls: 2 }) };
  try {
    const same = await D.crawlRepo('me/tools', 'new', { ...r, prev: changed });
    assert.equal(same.carried, false);
    assert.deepEqual(D.changedRepos({ repos: { 'me/tools': changed } }, { repos: { 'me/tools': same } }), ['me/tools']);
  } finally { delete win.DocAuthors; }
});

// A repository over a map of path to text, and what it was asked.
function fakeRepo(files) {
  const gh = fakeGH({ files });
  return { gh, files: gh.files, get calls() { return gh.requests.map((r) => r.path + (r.path.startsWith('contents/') ? '?ref=' + r.ref : '')); },
    makeGH: (repo) => new gh.GH({ repo }) };
}

test('only Markdown is indexed, grouped by folder, with whitespace word counts', async () => {
  const r = fakeRepo({ 'README.md': 'one two three', 'docs/a.md': 'déjà-vu au lait', 'lib/x.js': 'not a doc' });
  const e = await D.crawlRepo('o/r', 'c1', { makeGH: r.makeGH });
  assert.deepEqual(Object.keys(e.dirs), ['', 'docs']);
  assert.equal(e.dirs[''][ 'README.md'][0], 3);
  // Read as Latin-1, the second byte of à is a no-break space and splits the word.
  assert.equal(e.dirs.docs['a.md'][0], 3, 'UTF-8 decoded before splitting');
  assert.equal(e.docs, 2);
  assert.equal(e.words, 6);
  assert.equal(e.pending, 0);
});

test('an unmoved tip carries with no call; a moved tip reads only changed files', async () => {
  const files = { 'a.md': 'alpha', 'b.md': 'beta gamma' };
  const r = fakeRepo(files);
  const first = await D.crawlRepo('o/r', 'c1', { makeGH: r.makeGH });
  const n = r.calls.length;
  const same = await D.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, prev: first });
  assert.equal(same.carried, true);
  assert.equal(r.calls.length, n, 'no call for an unmoved tip');
  files['b.md'] = 'beta gamma delta';
  const next = await D.crawlRepo('o/r', 'c2', { makeGH: r.makeGH, prev: first });
  const reads = r.calls.slice(n).filter(c => c.startsWith('contents/'));
  assert.deepEqual(reads, ['contents/b.md?ref=c2'], 'only the changed blob is read');
  assert.equal(next.dirs['']['a.md'][0], 1);
  assert.equal(next.dirs['']['b.md'][0], 3);
});

test('the fetch cap leaves files pending, and the next run fills them without a tree read', async () => {
  const r = fakeRepo({ 'a.md': 'x', 'b.md': 'y y', 'c.md': 'z z z' });
  const capped = await D.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, fetchCap: 1 });
  assert.equal(capped.pending, 2);
  const before = r.calls.length;
  const filled = await D.crawlRepo('o/r', 'c1', { makeGH: r.makeGH, prev: capped });
  assert.equal(filled.pending, 0);
  assert.equal(filled.words, 6);
  assert.ok(!r.calls.slice(before).some(c => c.startsWith('git/trees/')), 'pending fill reuses the stored list');
  assert.deepEqual(D.changedRepos({ repos: { 'o/r': capped } }, { repos: { 'o/r': filled } }), ['o/r'],
    'a change in pending is a material change even at the same tip');
});

test('rows flattens an entry, however many documents a folder holds', () => {
  const docs = [{ path: 'a/1.md', blob: 'x', words: 1 }, { path: 'a/2.md', blob: 'y', words: 2 }, { path: 'b.md', blob: 'z', words: 3 }];
  assert.deepEqual(D.rows(D.encode(docs)).map(r => r.path), ['b.md', 'a/1.md', 'a/2.md']);
});

test('a document over a megabyte is counted from its blob', async () => {
  const text = 'one two three', r = fakeRepo({ 'big.md': text });
  r.gh.answers['contents/big.md'] = { content: '', encoding: 'none', size: 1159420, sha: 'blob1' };
  r.gh.answers['git/blobs/blob1'] = { sha: 'blob1', content: Buffer.from(text).toString('base64'), encoding: 'base64' };
  assert.equal((await D.crawlRepo('o/r', 'main', r)).dirs['']['big.md'][0], 3);
});

test('a document that did not read stays pending, the log says why, and a cut list stays cut', async () => {
  const r = fakeRepo({ 'a.md': 'x', 'b.md': 403 }), warned = [], was = console.warn;
  console.warn = (m) => warned.push(m);
  let first;
  try { first = await D.crawlRepo('o/r', 'main', r); } finally { console.warn = was; }
  assert.equal(first.pending, 1);
  assert.match(warned.join(), /o\/r: 1 not read, left for the next run\. .*403/);
  assert.doesNotMatch(warned.join(), /b\.md/, 'the crawl prints this in a public log, and the path can be private');
  r.files['b.md'] = 'y y';
  const next = await D.crawlRepo('o/r', 'main', { ...r, prev: { ...first, truncated: true } });
  assert.deepEqual([next.pending, next.words, next.truncated], [0, 3, true]);
});
