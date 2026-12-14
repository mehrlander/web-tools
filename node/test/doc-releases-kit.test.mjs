// kits/doc-releases.js: tree parsing, sha caching, legacy fallback, and href/decisionsPath helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { makeWindow } from './bootstrap.mjs';

const { window } = makeWindow();
window.GH = function GH(opts) { this.opts = opts; };
window.GH.FRESH = {};
window.TOKEN = 'tkn';
window.eval(readFileSync(new URL('../../lib/kits/user-calls.js', import.meta.url), 'utf8'));
window.eval(readFileSync(new URL('../../lib/kits/doc-releases.js', import.meta.url), 'utf8'));
const R = window.DocReleases;
const memStore = window.UserCalls.memStore;

test('fromTree pairs releases with .decisions.jsonl, computes open state, and reuses sha cache', async () => {
  const store = memStore();
  const blobs = new Map([
    ['sha-r1', JSON.stringify({
      schema: 'doc-release/1', id: 's1-guide', status: 'held',
      created: '2026-12-12T08:00:00Z', summary: 'Tighten guide',
      file: 'me/repo:docs/guide.md', edits: [{ from: 'a', to: 'b' }],
    })],
    ['sha-d1', JSON.stringify({ at: '2026-12-12T09:00:00Z', answer: 'keep' }) + '\n'],
    ['sha-r2', JSON.stringify({
      schema: 'doc-release/1', id: 's2-intro', status: 'held',
      created: '2026-12-12T10:00:00Z', brief: 'Shorten intro',
      file: 'me/repo:docs/intro.md', new: true, content: '# Intro\n',
    })],
  ]);
  let reads = 0;
  const text = async (sha) => { reads += 1; return blobs.get(sha); };
  const entries = [
    { type: 'blob', path: 's1-guide.json', sha: 'sha-r1' },
    { type: 'blob', path: 's1-guide.decisions.jsonl', sha: 'sha-d1' },
    { type: 'blob', path: 's2-intro.json', sha: 'sha-r2' },
    { type: 'blob', path: 'ignore.txt', sha: 'sha-ignored' },
  ];

  const first = await R.fromTree(entries, { text, store });
  assert.equal(reads, 3);
  assert.deepEqual(Array.from(first, (x) => x.id), ['s2-intro', 's1-guide']);
  assert.equal(first[0].open, true);
  assert.equal(first[0].kind, 'documentation');
  assert.equal(first[0].question, 'Shorten intro');
  assert.equal(first[0]._source, 'doc-release');
  assert.equal(first[0]._path, 'doc-releases/s2-intro.json');
  assert.equal(first[1].open, false, 'a logged decision clears open');
  assert.equal(first[1].decisions.length, 1);
  assert.equal(first[1].answers[0].answer, 'keep');

  // Second parse hits memStore for unchanged shas and evicts dropped shas.
  await R.fromTree(entries.slice(2, 3), { text, store });
  assert.equal(reads, 3);
  assert.equal(store.map.has('sha-r1'), false);
  assert.equal(store.map.has('sha-r2'), true);
});

test('href and decisionsPath route doc-release/1 records separately from legacy user calls', () => {
  const rel = { schema: 'doc-release/1', id: 's1-guide', _path: 'doc-releases/s1-guide.json', _source: 'doc-release' };
  const leg = { schema: 'user-call/1', id: 's1-old', _path: 'user-calls/s1-old.json', kind: 'documentation' };
  window.UserCalls = { href: (c) => 'LEGACY:' + c.id };
  assert.equal(R.href(rel), 'https://mehrlander.github.io/web-tools/app/?view=docs&item=s1-guide');
  assert.equal(R.href(leg), 'LEGACY:s1-old');
  assert.equal(R.decisionsPath(rel), 'doc-releases/s1-guide.decisions.jsonl');
  assert.equal(R.decisionsPath(leg), 'user-calls/s1-old.answers.jsonl');
});

test('listAll merges doc-releases with legacy documentation calls and ignores non-doc calls', async () => {
  R.clear();
  window.GH = function GH() {
    this.req = async () => ({ tree: [{ type: 'blob', path: 's2-new.json', sha: 'new1' }] });
    this._blobBytes = async () => new TextEncoder().encode(JSON.stringify({
      id: 's2-new', status: 'held', created: '2026-12-12T12:00:00Z',
      summary: 'New release', file: 'me/repo:docs/a.md',
    }));
  };
  window.GH.FRESH = {};
  window.UserCalls = {
    list: async () => [
      { id: 'c1-doc', kind: 'documentation', created: '2026-12-11T12:00:00Z', file: 'me/repo@docs/docs:docs/b.md' },
      { id: 'c2-dec', kind: 'decision', created: '2026-12-12T15:00:00Z' },
    ],
  };
  const all = await R.listAll({ fresh: true });
  assert.deepEqual(Array.from(all, (x) => x.id), ['s2-new', 'c1-doc']);
});
