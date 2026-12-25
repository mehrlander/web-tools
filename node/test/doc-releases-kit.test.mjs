// kits/doc-releases.js: releases read from the trees of doc-holds/ and
// doc-releases/ alone, sha caching, and the href and decisionsPath helpers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow();
window.GH = function GH(opts) { this.opts = opts; };
window.GH.FRESH = {};
window.TOKEN = 'tkn';
runLib(window, 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/doc-releases.js');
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

test('href and decisionsPath name a release in the Docs view and beside its record', () => {
  const rel = { schema: 'doc-release/1', id: 's1-guide', _path: 'doc-releases/s1-guide.json', _source: 'doc-release' };
  assert.equal(R.href(rel), 'https://mehrlander.github.io/web-tools/app/?view=props&item=s1-guide');
  assert.equal(R.decisionsPath(rel), 'doc-releases/s1-guide.decisions.jsonl');
  assert.equal(R.href({}), '');
});

test('the kit reads releases alone: no legacy documentation calls, and no listAll', async () => {
  R.clear();
  window.GH = function GH() {
    this.req = async () => ({ tree: [{ type: 'blob', path: 's2-new.json', sha: 'new1' }] });
    this._blobBytes = async () => new TextEncoder().encode(JSON.stringify({
      id: 's2-new', status: 'held', created: '2026-12-12T12:00:00Z',
      summary: 'New release', file: 'me/repo:docs/a.md',
    }));
  };
  window.GH.FRESH = {};
  let asked = 0;
  window.UserCalls = { list: async () => { asked++; return [{ id: 'c1-doc', kind: 'documentation' }]; } };
  const all = await R.list({ fresh: true });
  assert.deepEqual(Array.from(all, (x) => x.id), ['s2-new']);
  assert.equal(asked, 0, 'the user-call store is not read');
  assert.equal(R.listAll, undefined);
});

test('list reads doc-holds/ and doc-releases/, doc-holds/ winning on a shared id, and about() reads the record', async () => {
  R.clear();
  const rec = (id, extra) => JSON.stringify({ id, status: 'held', created: '2026-12-14T00:00:00Z', file: 'me/repo:docs/a.md', ...extra });
  const blobs = {
    h1: rec('s3-moved', { schema: 'doc-hold/1', summary: 'Moved', about: '  The doc-hold rename ' }),
    h1d: JSON.stringify({ answer: 'keep' }) + '\n',
    r1: rec('s3-moved', { summary: 'Stale copy' }),
    r3: rec('s6-new', { created: '2026-12-15T00:00:00Z', summary: 'Newest, old folder' }),
    r2: rec('s4-old', { created: '2026-12-13T00:00:00Z', summary: 'Old folder' }),
  };
  const asked = [];
  window.GH = function GH() {
    this.req = async (p) => {
      asked.push(p);
      if (p.endsWith(':doc-holds')) return { tree: [{ type: 'blob', path: 's3-moved.json', sha: 'h1' },
                                                    { type: 'blob', path: 's3-moved.decisions.jsonl', sha: 'h1d' }] };
      return { tree: [{ type: 'blob', path: 's3-moved.json', sha: 'r1' }, { type: 'blob', path: 's4-old.json', sha: 'r2' },
        { type: 'blob', path: 's6-new.json', sha: 'r3' }] };
    };
    this._blobBytes = async (sha) => new TextEncoder().encode(blobs[sha]);
  };
  window.GH.FRESH = {};
  const all = await R.list({ fresh: true });
  assert.deepEqual(asked.sort(), ['git/trees/main:doc-holds', 'git/trees/main:doc-releases']);
  assert.deepEqual(Array.from(all, (x) => [x.id, x._path, x.summary]), [
    ['s6-new', 'doc-releases/s6-new.json', 'Newest, old folder'],
    ['s3-moved', 'doc-holds/s3-moved.json', 'Moved'],
    ['s4-old', 'doc-releases/s4-old.json', 'Old folder'],
  ], 'newest first, across the two folders');
  const moved = all[1];
  assert.equal(moved.decisions.length, 1, 'the decision log beside the doc-holds/ record');
  assert.equal(R.decisionsPath(moved), 'doc-holds/s3-moved.decisions.jsonl');
  assert.equal(R.about(moved), 'The doc-hold rename');
  assert.equal(R.about('s3-moved'), 'The doc-hold rename', 'an id resolves against the last list');
  assert.equal(R.about('s4-old'), '');
  assert.equal(R.isHold({ _path: 'doc-holds/x.json' }), true);
  assert.equal(R.isHold({ schema: 'doc-hold/1' }), true);
  assert.equal(R.isHold({ _path: 'user-calls/x.json' }), false);
  assert.equal(window.DocHolds, R);
});

test('list reads one folder when the other is not on main yet', async () => {
  R.clear();
  window.GH = function GH() {
    this.req = async (p) => {
      if (p.endsWith(':doc-holds')) throw Object.assign(new Error('nf'), { status: 404 });
      return { tree: [{ type: 'blob', path: 's5-a.json', sha: 'x' }] };
    };
    this._blobBytes = async () => new TextEncoder().encode(JSON.stringify({ id: 's5-a', status: 'held', file: 'me/repo:docs/a.md' }));
  };
  window.GH.FRESH = {};
  assert.deepEqual(Array.from(await R.list({ fresh: true }), (x) => x.id), ['s5-a']);
});
