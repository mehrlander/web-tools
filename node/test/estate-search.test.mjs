// lib/kits/estate-search.js — the shared search core: the per-(repo, ref) tree
// cache with its failure backoff (a failed fetch is remembered briefly, never
// cached as an empty tree), file-name search across repos with per-repo error
// reporting, the content index's search over its shards, the session grep
// over what a record quotes, and reset. Driven
// over a fake GitHub; no network, no pixels, no Alpine.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
// The chat archive is a SECOND store this kit reads, through kits/chat-archive.js
// rather than directly: that kit owns the shard memo, so the lane here adds no
// cache and the test can prove the memo by counting reads.
const ARCHIVE = 'me/chats';

// "<repo>@<ref>" -> blob entries, each a path or a { path, size }; absent ->
// the fetch throws. The two forms exist because the trees API reports a blob's
// size on the entry and most of these tests do not care what it is.
let TREES = {};
let TREE_CALLS = [];
const gh = fakeGH({ answers: { 'git/trees/*?recursive=1': (r) => {
  const key = r.repo + '@' + r.path.slice(10);
  TREE_CALLS.push(key);
  return TREES[key] ? { tree: TREES[key].map(e => ({ type: 'blob', ...(typeof e === 'string' ? { path: e } : e) })), truncated: false } : 404;
} } });
const FILES = gh.files;
// Put these files in the stores, in place of what stood there, and count reads anew.
const serve = (files) => {
  for (const k of Object.keys(FILES)) delete FILES[k];
  Object.assign(FILES, files);
  forgetFiles(window);
  gh.reads.length = 0;
};
// The paths read since, whichever store holds them.
const reads = () => gh.reads.map(k => k.slice(k.indexOf(':') + 1));

const { window } = makeWindow();
window.TOKEN = 'tkn';
// Whose token the request being answered carries.
let asToken = '';
window.GH = class extends gh.GH { _send(...a) { asToken = this.token; return super._send(...a); } };
await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/closing-state.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/chat-archive.js',
  'lib/kits/session-index.js',
  'lib/kits/file-index.js',
  'lib/kits/content-index.js',
  ...STATE_FILES, 'lib/kits/estate-search.js',
]);
const ES = window.EstateSearch;

test('tree: one fetch per (repo, ref), then the cache answers', async () => {
  TREES = { 'me/tools@HEAD': ['a.js', 'lib/b.js'] };
  TREE_CALLS = [];
  const t1 = await ES.tree('me/tools', '', 'tkn');
  const t2 = await ES.tree('me/tools', 'HEAD', 'tkn');
  assert.deepEqual([...t1.paths], ['a.js', 'lib/b.js']);
  assert.equal(t1, t2);                       // '' and 'HEAD' are one key
  assert.deepEqual(TREE_CALLS, ['me/tools@HEAD']);
});

test('tree: a failure is not cached as an empty tree, and backs off rather than hammering', async () => {
  TREE_CALLS = [];
  await assert.rejects(() => ES.tree('me/gone', '', 'tkn'), /GitHub Error 404/);
  // Within the backoff window the fetch is not retried; the error says so.
  await assert.rejects(() => ES.tree('me/gone', '', 'tkn'), /recently failed/);
  assert.equal(TREE_CALLS.length, 1);
});

test('names: matches across repos at their own refs; an unreadable tree is reported, not fatal', async () => {
  gh.requests.length = 0;
  TREES = {
    'me/tools@HEAD': ['lib/gh-api.js', 'README.md'],
    'me/tools@dev':  ['lib/gh-api.js', 'lib/only-on-dev.js'],
  };
  const res = await ES.names({ q: 'gh-api', repos: [{ repo: 'me/tools', ref: 'dev' }], token: 'tkn' });
  assert.deepEqual([...res.hits.map(h => h.path)], ['lib/gh-api.js']);
  assert.equal(res.hits[0].ref, 'dev');
  const mixed = await ES.names({
    q: 'js', repos: [{ repo: 'me/tools', ref: 'dev' }, { repo: 'me/gone', ref: '' }], token: 'tkn' });
  assert.equal(mixed.hits.length, 2);          // dev tree still answered
  assert.equal(mixed.errors.length, 1);
  assert.match(mixed.errors[0], /me\/gone/);
  assert.ok(gh.requests.every(r => r.path.startsWith('git/trees/')), 'nothing but trees is asked for');
});

test('names: a folder scope narrows before the cap, and an empty query under one is a listing', async () => {
  ES.reset();   // the tree cache is per-module, so an earlier test's tree would answer instead
  TREES = {
    'me/tools@HEAD': ['lib/kits/a.js', 'lib/kits/b.js', 'lib/gh-api.js', 'docs/kits.md', 'kits', 'lib/kitsch.js'],
  };
  const repos = [{ repo: 'me/tools', ref: '' }];
  // An empty query is the listing: every path under the scope, and nothing else.
  const listed = await ES.names({ q: '', repos, token: 'tkn', under: 'lib/kits' });
  assert.deepEqual([...listed.hits.map(h => h.path)], ['lib/kits/a.js', 'lib/kits/b.js']);
  // The scope is a path prefix, not a substring: 'docs/kits.md' names the same
  // segment and is out, and the bare file 'kits' is in only as itself.
  const bare = await ES.names({ q: '', repos, token: 'tkn', under: 'kits' });
  assert.deepEqual([...bare.hits.map(h => h.path)], ['kits']);
  // Slashes are forgiving, and the cap counts scoped hits rather than spending
  // itself outside the scope.
  const capped = await ES.names({ q: '', repos, token: 'tkn', under: '/lib/kits/', cap: 1 });
  assert.deepEqual([...capped.hits.map(h => h.path)], ['lib/kits/a.js']);
  assert.equal(capped.total, 2);
  // No scope is the whole tree, unchanged.
  assert.equal((await ES.names({ q: '', repos, token: 'tkn' })).total, 6);
});

test('level: one level of the tree, folders and files, off the same cache', async () => {
  ES.reset();
  TREES = { 'me/tools@HEAD': [
    'README.md', 'lib/gh-api.js', 'lib/kits/a.js', 'lib/kits/demos/b.js', 'docs/x.md',
  ] };
  TREE_CALLS = [];
  const root = await ES.level({ repo: 'me/tools', ref: '', under: '', token: 'tkn' });
  assert.deepEqual([...root.dirs.map(d => d.name)], ['docs', 'lib']);
  assert.deepEqual([...root.files.map(f => f.path)], ['README.md']);
  // A folder's count is the blobs BELOW it, which is what one recursive read
  // knows and what says whether it is worth opening.
  assert.equal(root.dirs.find(d => d.name === 'lib').n, 3);

  const lib = await ES.level({ repo: 'me/tools', ref: '', under: 'lib', token: 'tkn' });
  assert.deepEqual([...lib.dirs.map(d => d.path)], ['lib/kits']);
  assert.deepEqual([...lib.files.map(f => f.path)], ['lib/gh-api.js']);

  const kits = await ES.level({ repo: 'me/tools', ref: '', under: '/lib/kits/', token: 'tkn' });
  assert.deepEqual([...kits.dirs.map(d => d.name)], ['demos']);
  assert.deepEqual([...kits.files.map(f => f.path)], ['lib/kits/a.js']);

  // Four levels, one fetch: descending is free after the repo is read once,
  // which is the whole reason browsing and searching share a cache.
  assert.deepEqual(TREE_CALLS, ['me/tools@HEAD']);
});

test('sizes ride the same tree read, so a listing and a match both carry them', async () => {
  ES.reset();
  TREES = { 'me/tools@HEAD': [
    { path: 'README.md', size: 512 },
    { path: 'lib/gh-api.js', size: 9001 },
    'lib/no-size.js',                       // an entry the API answered without one
  ] };
  TREE_CALLS = [];

  const t = await ES.tree('me/tools', '', 'tkn');
  assert.equal(t.sizes['lib/gh-api.js'], 9001);
  assert.equal(t.sizes['lib/no-size.js'], undefined);

  // The browse lane: a file row carries its own size, a folder row does not.
  const root = await ES.level({ repo: 'me/tools', ref: '', under: '', token: 'tkn' });
  assert.deepEqual([...root.files.map(f => [f.path, f.size])], [['README.md', 512]]);
  assert.equal('size' in root.dirs[0], false);
  const lib = await ES.level({ repo: 'me/tools', ref: '', under: 'lib', token: 'tkn' });
  assert.deepEqual([...lib.files.map(f => f.size)], [9001, undefined]);

  // The search lane: same number, same cache, no second fetch for any of it.
  const res = await ES.names({ q: 'gh-api', repos: [{ repo: 'me/tools', ref: '' }], token: 'tkn' });
  assert.equal(res.hits[0].size, 9001);
  assert.deepEqual(TREE_CALLS, ['me/tools@HEAD']);
});

test('sessions: what was SAID is answered from the index, newest first', async () => {
  // The store is not read at all any more. The shards are, one per month, and
  // they are built by the same kit the crawl builds them with, so this drives
  // the real encoder rather than a transcription of it.
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { rows: [
      { id: 'aaaa1111', day: '2026-08-02' },
      { id: 'bbbb2222', day: '2026-08-05' },
    ] },
    'state/sessions-index/2026-08.json': X.buildShard({
      aaaa1111: X.tokens('about the wayback urls'),
      bbbb2222: X.tokens('other · wayback again please'),
    }),
  });
  const res = await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...res.hits.map(h => h.id)], ['bbbb2222', 'aaaa1111']);
  assert.equal(res.indexed, 1, 'one shard answered');
  // Nothing to quote when the conversation is what matched: the index holds
  // terms, not text.
  assert.equal(res.hits[0].frag, 'said in the conversation');
  // The shard is cached: a changed registry answers the same until reset.
  FILES['state/sessions-index/2026-08.json'] = X.buildShard({ aaaa1111: X.tokens('edited away') });
  assert.equal((await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' })).hits.length, 2);
  ES.reset();
  assert.deepEqual([...(await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' })).hits.map(h => h.id)], []);
});

test('sessions: one that worked in a hidden repository is left out, and out of the total', async () => {
  ES.reset();
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { rows: [
      { id: 'aaaa1111', day: '2026-08-02', repos: [{ name: 'tools' }] },
      { id: 'bbbb2222', day: '2026-08-05', repos: [{ name: 'tools' }, { name: 'veiled' }] },
    ] },
    'state/sessions-index/2026-08.json': X.buildShard({ aaaa1111: X.tokens('the wayback urls'), bbbb2222: X.tokens('wayback again') }),
  });
  const ask = async (hidden) => { const r = await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn', hidden }); return [r.total, ...r.hits.map(h => h.id)]; };
  assert.deepEqual(await ask(undefined), [2, 'bbbb2222', 'aaaa1111']);
  assert.deepEqual(await ask(['me/veiled']), [1, 'aaaa1111']);
  assert.deepEqual(await ask(Promise.resolve(['me/veiled'])), [1, 'aaaa1111'], 'a list still being read is waited for');
  ES.reset();
});

test('sessions: a substring reaches inside a term, which whole words cannot', async () => {
  ES.reset();
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { rows: [{ id: 'aaaa1111', day: '2026-08-02' }] },
    'state/sessions-index/2026-08.json': X.buildShard({
      aaaa1111: X.tokens('touched lib/kits/estate-search.js today'),
    }),
  });
  // `search.js` is not a whole term here; it lives inside the path. The lane
  // scans the dictionary for it, which is the rule the index is exact under.
  for (const q of ['search.js', 'estate-search', 'lib/kits', 'ESTATE']) {
    ES.reset();
    assert.deepEqual([...(await ES.sessions({ q, registry: REGISTRY, token: 'tkn' })).hits.map(h => h.id)],
                     ['aaaa1111'], `should find: ${q}`);
  }
});

test('sessions: a month with no shard is reported, not counted as searched', async () => {
  ES.reset();
  serve({ 'state/sessions.json': { rows: [{ id: 'aaaa1111', day: '2026-08-02' }] } });
  const res = await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' });
  assert.equal(res.indexed, 0, 'no shard answered, and the caller has to be able to see that');
  assert.equal(res.months, 1);
  assert.equal(res.hits.length, 0);
  assert.deepEqual([...res.missing], ['2026-08']);
  FILES['state/sessions-index/2026-08.json'] = window.SessionIndex.buildShard({
    aaaa1111: window.SessionIndex.tokens('wayback is available now'),
  });
  const retried = await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' });
  assert.equal(retried.indexed, 1, 'the failed month retries without a reset');
  assert.deepEqual([...retried.missing], []);
  assert.deepEqual([...retried.hits.map(h => h.id)], ['aaaa1111']);
});

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};
// Answer the sessions cache and its two months' shards with fn(request, path).
const onSessions = (fn) => serve(Object.fromEntries(['state/sessions.json', 'state/sessions-index/2026-08.json', 'state/sessions-index/2026-09.json']
  .map(p => [p, (r) => fn(r, p)])));

test('sessions: concurrent questions share cold row and shard reads', async () => {
  ES.reset();
  const rows = deferred(), shard = deferred(), startedShard = deferred();
  const calls = [];
  onSessions(async (r, name) => {
    calls.push(name);
    if (name === 'state/sessions.json') {
      await rows.promise;
      return ({ rows: [{ id: 'aaaa1111', day: '2026-08-02' }] });
    }
    startedShard.resolve();
    await shard.promise;
    return (window.SessionIndex.buildShard({ aaaa1111: window.SessionIndex.tokens('cobalt orchard') }));
  });
  try {
    const a = ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    const b = ES.sessions({ q: 'orchard', registry: REGISTRY, token: 'tkn' });
    await until(() => calls.length, 'the rows to be asked for');
    await tick(2);
    assert.deepEqual(calls, ['state/sessions.json']);
    rows.resolve();
    await startedShard.promise;
    assert.equal(calls.filter(p => p.startsWith('state/sessions-index/')).length, 1);
    shard.resolve();
    const answers = await Promise.all([a, b]);
    for (const answer of answers) {
      assert.deepEqual([...answer.hits.map(h => h.id)], ['aaaa1111']);
      assert.equal(answer.hits[0].onRow, false);
      assert.equal(answer.hits[0].onDiscussion, true);
    }
    assert.equal(calls.length, 2, 'neither caller fetches full session records');
  } finally { rows.resolve(); shard.resolve(); serve({}); }
});

test('sessions: a failed month leaves successful matches usable and retries only the gap', async () => {
  ES.reset();
  const calls = [];
  let available = false;
  onSessions(async (r, name) => {
    calls.push(name);
    if (name === 'state/sessions.json') return ({ rows: [
      { id: 'aaaa1111', day: '2026-08-02' }, { id: 'bbbb2222', day: '2026-09-02' },
    ] });
    if (name.endsWith('2026-08.json') && !available) return 500;
    const id = name.endsWith('2026-08.json') ? 'aaaa1111' : 'bbbb2222';
    return (window.SessionIndex.buildShard({ [id]: window.SessionIndex.tokens('cobalt') }));
  });
  try {
    const first = await ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    assert.deepEqual([...first.hits.map(h => h.id)], ['bbbb2222']);
    assert.deepEqual([...first.missing], ['2026-08']);
    assert.equal(first.indexed, 1); assert.equal(first.months, 2);
    available = true;
    const second = await ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    assert.deepEqual([...second.hits.map(h => h.id)], ['bbbb2222', 'aaaa1111']);
    assert.deepEqual([...second.missing], []);
    assert.equal(calls.filter(p => p.endsWith('2026-08.json')).length, 3, 'asked for twice while it failed, raw and then as JSON, and once after');
    assert.equal(calls.filter(p => p.endsWith('2026-09.json')).length, 1);
  } finally { serve({}); }
});

test('sessions: changing registry or credential cannot reuse another identity\'s rows', async () => {
  ES.reset();
  const calls = [];
  onSessions(async (r, name) => {
    const token = asToken;
    calls.push([r.repo, token, name]);
    const id = r.repo === 'other/registry' ? 'bbbb2222' : token === 'credential-two' ? 'cccc3333' : 'aaaa1111';
    return (name === 'state/sessions.json'
      ? { rows: [{ id, day: '2026-08-02', title: 'Shared lookup' }] }
      : window.SessionIndex.buildShard({ [id]: window.SessionIndex.tokens('shared lookup') }));
  });
  try {
    for (const [registry, token, expected] of [
      [REGISTRY, 'credential-one', 'aaaa1111'],
      ['other/registry', 'credential-one', 'bbbb2222'],
      [REGISTRY, 'credential-two', 'cccc3333'],
    ]) {
      const res = await ES.sessions({ q: 'shared', registry, token });
      assert.deepEqual([...res.hits.map(h => h.id)], [expected]);
    }
    await ES.sessions({ q: 'lookup', registry: REGISTRY, token: 'credential-two' });
    assert.equal(calls.length, 6, 'the unchanged current identity still uses its cache');
    assert.doesNotMatch(JSON.stringify(ES.stats()), /credential|other\/registry/);
  } finally { serve({}); }
});

test('sessions: reset detaches rows and shards still loading in the previous cache', async () => {
  ES.reset();
  const oldRows = deferred(), oldShard = deferred(), oldShardStarted = deferred();
  let generation = 0;
  onSessions(async (r, name) => {
    const old = generation === 0;
    if (name === 'state/sessions.json') {
      if (old) await oldRows.promise;
      return ({ rows: old
        ? [{ id: 'aaaa1111', day: '2026-08-02' }]
        : [{ id: 'bbbb2222', day: '2026-08-02' }, { id: 'cccc3333', day: '2026-08-03' }] });
    }
    if (old) { oldShardStarted.resolve(); await oldShard.promise; }
    return (window.SessionIndex.buildShard(old
      ? { aaaa1111: window.SessionIndex.tokens('cobalt old') }
      : { bbbb2222: window.SessionIndex.tokens('cobalt new'), cccc3333: window.SessionIndex.tokens('cobalt new') }));
  });
  try {
    const old = ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    oldRows.resolve();
    await oldShardStarted.promise;
    ES.reset(); generation = 1;
    const fresh = await ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    assert.deepEqual([...fresh.hits.map(h => h.id)], ['cccc3333', 'bbbb2222']);
    oldShard.resolve(); await old;
    const again = await ES.sessions({ q: 'cobalt', registry: REGISTRY, token: 'tkn' });
    assert.deepEqual([...again.hits.map(h => h.id)], ['cccc3333', 'bbbb2222']);
    assert.equal(ES.stats().rows, 2);
    assert.equal(ES.stats().shards, 1);
    assert.equal(reads().filter(p => p === 'state/sessions.json').length, 2, 'the stale completion neither replaces nor invalidates the fresh cache');
  } finally { oldRows.resolve(); oldShard.resolve(); serve({}); }
});

test('sessions: the row is searched beside the index, and the hit says which answered', async () => {
  ES.reset();
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { titlesAt: '2026-08-04', rows: [
      { id: 'aaaa1111', day: '2026-08-02', branches: ['claude/fab-naming-todqvq'],
        title: 'FAB naming convention' },
    ] },
    'state/sessions-index/2026-08.json': X.buildShard({ aaaa1111: X.tokens('about the app button') }),
  });
  // The title as it was read in the sidebar, which the slug cannot reach:
  // "convention" is the word the branch name truncated away.
  const byTitle = await ES.sessions({ q: 'naming convention', registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...byTitle.hits.map(h => h.id)], ['aaaa1111']);
  assert.match(byTitle.hits[0].frag, /^title:/);
  assert.equal(byTitle.hits[0].onRow, true);
  assert.equal(byTitle.hits[0].onDiscussion, false);
  assert.equal(byTitle.hits[0].title, 'FAB naming convention');
  assert.match(byTitle.hits[0].matchNote, /^title:/);
  // Both spellings of the name still answer, which is the promise the retired
  // nameSegs carried and RepoSessionsCache.searchSegs carries now. Which
  // segment gets QUOTED follows searchSegs' own order, title before name, so
  // the spaced query quotes the title that holds both words and the slug
  // quotes the name, which is the only segment that holds a hyphen.
  const spaced = await ES.sessions({ q: 'fab naming', registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...spaced.hits.map(h => h.id)], ['aaaa1111']);
  assert.match(spaced.hits[0].frag, /^title:/);
  const slug = await ES.sessions({ q: 'fab-naming', registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...slug.hits.map(h => h.id)], ['aaaa1111']);
  assert.match(slug.hits[0].frag, /^name:/);
  // And the conversation still answers on its own, through the index.
  const said = await ES.sessions({ q: 'app button', registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...said.hits.map(h => h.id)], ['aaaa1111']);
  assert.equal(said.hits[0].onRow, false);
  assert.equal(said.hits[0].onDiscussion, true);
  assert.equal(said.hits[0].matchNote, '');
  assert.equal(said.hits[0].frag, 'said in the conversation');
});

test('sessions: where the name and what was said both match, the note line quotes the name', async () => {
  ES.reset();
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { rows: [
      { id: 'aaaa1111', day: '2026-08-02', branches: ['claude/wayback-urls-todqvq'] },
    ] },
    'state/sessions-index/2026-08.json': X.buildShard({ aaaa1111: X.tokens('about the wayback urls') }),
  });
  const res = await ES.sessions({ q: 'wayback', registry: REGISTRY, token: 'tkn' });
  assert.equal(res.hits.length, 1);
  assert.equal(res.hits[0].frag, 'name: wayback-urls', 'the field that matched is quoted');
  assert.deepEqual([res.hits[0].onRow, res.hits[0].onDiscussion], [true, true]);
});

test('sessions: terms in separate metadata fields do not pretend to be a quoted passage', async () => {
  ES.reset();
  serve({ 'state/sessions.json': { rows: [
    { id: 'aaaa1111', day: '2026-08-02', title: 'Cobalt project', files: [['orchard.txt', 1]] },
  ] } });
  const res = await ES.sessions({ q: 'cobalt orchard', registry: REGISTRY, token: 'tkn' });
  assert.equal(res.hits.length, 1);
  assert.equal(res.hits[0].onRow, true);
  assert.equal(res.hits[0].onDiscussion, false);
  assert.deepEqual([res.hits[0].matchNote, res.hits[0].frag], ['Session details match', 'Session details match'], 'nothing was said');
});

test('sessions: joined Activity matches apply only to the requested call and known rows', async () => {
  ES.reset();
  serve({
    'state/sessions.json': { rows: [{ id: 'aaaa1111', day: '2026-08-02', title: 'A plain session' }] },
    'state/sessions-index/2026-08.json': window.SessionIndex.buildShard({
      aaaa1111: window.SessionIndex.tokens('ordinary recorded prose'),
    }),
  });
  const args = { q: 'joined-branch', registry: REGISTRY, token: 'tkn' };
  assert.equal((await ES.sessions(args)).hits.length, 0);
  const included = await ES.sessions({ ...args, includeIds: ['aaaa1111', 'not-a-known-row'] });
  assert.deepEqual([...included.hits.map(h => h.id)], ['aaaa1111']);
  assert.equal(included.hits[0].onActivity, true);
  assert.equal(included.hits[0].onRow, false);
  assert.equal(included.hits[0].onDiscussion, false);
  assert.equal(included.hits[0].matchNote, 'Activity details match');
  assert.equal((await ES.sessions(args)).hits.length, 0, 'the included match never enters the ordinary cache');
  // The client asks for a file that is not there twice, raw and then as JSON.
  assert.deepEqual(reads().sort(), ['state/search-reach.json', 'state/search-reach.json', 'state/session-topics.json', 'state/session-topics.json', 'state/sessions-index/2026-08.json', 'state/sessions.json'],
    'all three calls share the row, rollup, reach and shard reads, with no full-record fetch');
});

test('sessions: the rollup joins summaries, reaches sessions the cache dropped, and says where each matched', async () => {
  ES.reset();
  const X = window.SessionIndex;
  serve({
    'state/sessions.json': { rows: [
      { id: 'aaaa1111', day: '2026-08-02', ask: 'Tidy the orchard notes', files: [['lib/viridian.js', 1]] },
      { id: 'bbbb2222', day: '2026-08-03', ask: 'Something else', repos: [{ name: 'home' }] },
    ] },
    'state/session-topics.json': { sessions: {
      bbbb2222: { day: '2026-08-03', title: 'Palette work', summary: 'Chose viridian for the header.' },
      cccc3333: { day: '2026-06-11', title: 'An older viridian session', summary: 'Before the cache.' },
      dddd4444: { day: '2026-06-12', title: 'Unrelated', summary: 'Nothing to find.' },
    } },
    'state/sessions-index/2026-08.json': X.buildShard({ aaaa1111: X.tokens('plain prose'), bbbb2222: X.tokens('plain prose') }),
    'state/sessions-index/2026-06.json': X.buildShard({ dddd4444: X.tokens('viridian was said here') }),
  });
  const args = { q: 'viridian', registry: REGISTRY, token: 'tkn' };
  // The kit runs in another realm, so its arrays are compared as plain data.
  const same = (got, want, note) => assert.deepEqual(JSON.parse(JSON.stringify(got)), want, note);
  const res = await ES.sessions(args);
  same(res.hits.map(h => h.id), ['bbbb2222', 'aaaa1111', 'cccc3333'], 'newest first, the light row included');
  const by = Object.fromEntries(res.hits.map(h => [h.id, h]));
  same(by.aaaa1111.where.map(w => w.in), ['files']);
  same(by.bbbb2222.where.map(w => [w.in, w.text]), [['summary', 'Chose viridian for the header.']]);
  same(by.bbbb2222.repos, ['home']);
  assert.equal(by.cccc3333.title, 'An older viridian session', 'a light row is named by its rollup title');
  same(by.cccc3333.where.map(w => w.in), ['title']);
  same([res.searched, res.from, res.fromAll, res.older], [4, '2026-08', '2026-06', false]);
  assert.ok(!reads().includes('state/sessions-index/2026-06.json'), 'an older month is not read by default');

  const all = await ES.sessions({ ...args, older: true });
  same(all.hits.map(h => h.id), ['bbbb2222', 'aaaa1111', 'dddd4444', 'cccc3333']);
  same(all.hits.find(h => h.id === 'dddd4444').where.map(w => w.in), ['said']);
  same([all.from, all.older], ['2026-06', true]);

  // `recent: n` reads only the newest n of the cached rows' months.
  ES.reset(); gh.reads.length = 0;
  FILES['state/sessions.json'].rows.push({ id: 'eeee5555', day: '2026-07-20', ask: 'July work' });
  FILES['state/sessions-index/2026-07.json'] = X.buildShard({ eeee5555: X.tokens('viridian in july') });
  const narrow = await ES.sessions({ ...args, recent: 1 });
  assert.ok(!reads().includes('state/sessions-index/2026-07.json'), 'the second-newest month is not read');
  same([narrow.from, narrow.months], ['2026-08', 1]);
  const wide = await ES.sessions(args);
  same(wide.hits.map(h => h.id).includes('eeee5555'), true, 'without `recent`, every cached month is read');
  FILES['state/sessions.json'].rows.pop(); delete FILES['state/sessions-index/2026-07.json'];

  ES.reset(); gh.reads.length = 0;
  const plain = await ES.sessions({ ...args, summaries: false });
  same(plain.hits.map(h => h.id), ['aaaa1111'], 'without the rollup, only the cached rows answer');
  assert.ok(!reads().includes('state/session-topics.json'), 'a consumer with joined rows of its own declines the read');
});

test('sessions: with a reach summary, "recent" means the newest month of talk, not of starts', async () => {
  // A standing session began in July and talked in August; no row began in
  // August. Filed by turn month, August holds that talk, and the summary
  // names August, so the newest-month default reads it.
  ES.reset();
  const X = window.SessionIndex;
  const july = X.buildShard({ aaaa1111: X.tokens('opening words') }, { aaaa1111: [1, 0, 2] });
  const aug = X.buildShard({ aaaa1111: X.tokens('a tangerine decision') }, { aaaa1111: [1, 1, 3] });
  serve({
    'state/sessions.json': { rows: [{ id: 'aaaa1111', day: '2026-07-30', title: 'Standing work' }] },
    'state/sessions-index/2026-07.json': july,
    'state/sessions-index/2026-08.json': aug,
    'state/search-reach.json': X.buildReach(null, { sessions: { months: {
      '2026-07': X.reachMonth(july, 1000), '2026-08': X.reachMonth(aug, 2000) } } }, '2026-08-05T00:00:00Z'),
  });
  const same = (got, want, note) => assert.deepEqual(JSON.parse(JSON.stringify(got)), want, note);
  const res = await ES.sessions({ q: 'tangerine', registry: REGISTRY, token: 'tkn', recent: 1 });
  same(res.hits.map(h => h.id), ['aaaa1111'], 'the August talk is found');
  same([res.from, res.fromAll, res.read], ['2026-08', '2026-07', ['2026-08']]);
  same(res.bytes, { '2026-08': 2000, '2026-07': 1000 }, 'the cost of every month is stated');
  assert.ok(!reads().includes('state/sessions-index/2026-07.json'), 'July is not read');
  const all = await ES.sessions({ q: 'tangerine', registry: REGISTRY, token: 'tkn' });
  same(all.read, ['2026-08', '2026-07'], 'the default spans the cached rows from their oldest start on');
});

test('clip: one line of context around the first case-insensitive hit', () => {
  const long = 'x'.repeat(100) + ' the NEEDLE appears ' + 'y'.repeat(100);
  const c = ES.clip(long, 'needle');
  assert.match(c, /^…/);
  assert.match(c, /NEEDLE appears/);
  assert.ok(c.length < 130);
});

test('sessions: indexed capped hits need no topic row, record fetch, or invented metadata', async () => {
  ES.reset();
  const S = window.RepoSessionsCache, X = window.SessionIndex;
  const recent = 'a'.repeat(16), older = 'b'.repeat(16);
  const rows = Array.from({ length: S.ROW_CAP }, (_, i) => ({
    id: i.toString(16).padStart(8, '0'), day: '2026-11-28', started: '2026-11-28T00:00:00Z',
  }));
  const capped = {
    [S.pathOf({ id: recent, day: '2026-11-01' })]: 'c'.repeat(40),
    [S.pathOf({ id: older, day: '2026-10-01' })]: 'd'.repeat(40),
    'sessions/2026/13/2026-13-01-eeeeeeeeeeeeeeee.json': 'e'.repeat(40),
    'sessions/2026/11/2026-10-01-ffffffffffffffff.json': 'f'.repeat(40),
    'sessions/evidence/aaaaaaaa.json': 'a'.repeat(40),
  };
  serve({
    'state/sessions.json': { rows, capped, cappedV: S.ROW_V },
    'state/sessions-index/2026-11.json': X.buildShard({ [recent]: X.tokens('overflowneedle') }),
    'state/sessions-index/2026-10.json': X.buildShard({ [older]: X.tokens('overflowneedle') }),
  });
  const options = { q: 'overflowneedle', registry: REGISTRY, token: 'tkn', summaries: false };
  const current = await ES.sessions(options);
  assert.deepEqual([...current.hits.map(h => h.id)], [recent]);
  assert.equal(current.searched, S.ROW_CAP + 1);
  assert.equal(current.fromAll, '2026-10');
  assert.ok(!reads().includes('state/sessions-index/2026-10.json'));
  const all = await ES.sessions({ ...options, older: true });
  assert.deepEqual([...all.hits.map(h => h.id)], [recent, older]);
  assert.equal(all.searched, S.ROW_CAP + 2);
  assert.deepEqual(Object.keys(all.lightRows[0]).sort(), ['day', 'id', 'light', 'path', 'sha']);
  assert.ok(all.hits.every(h => h.onDiscussion && !h.onRow && h.light));
  assert.equal(all.lightRows[0].assistant, undefined);
  assert.equal(all.lightRows[0].kind, undefined);
  assert.equal(all.lightRows[0].started, undefined);
  assert.ok(reads().every(name => name.startsWith('state/')));
});

test('sessions: rich rows win over the capped frontier and missing older shards remain explicit', async () => {
  ES.reset();
  const S = window.RepoSessionsCache, X = window.SessionIndex;
  const id = 'a'.repeat(16), older = 'b'.repeat(16);
  serve({
    'state/sessions.json': { rows: [{ id, day: '2026-11-01', title: 'Known title' }], capped: {
      [S.pathOf({ id, day: '2026-11-01' })]: 'c'.repeat(40),
      [S.pathOf({ id: older, day: '2026-10-01' })]: 'd'.repeat(40),
    } },
    'state/sessions-index/2026-11.json': X.buildShard({ [id]: X.tokens('overflowneedle') }),
  });
  const result = await ES.sessions({ q: 'overflowneedle', registry: REGISTRY, token: 'tkn', older: true });
  assert.deepEqual([...result.hits.map(h => h.id)], [id]);
  assert.equal(result.hits[0].title, 'Known title');
  assert.equal(result.hits[0].light, undefined);
  assert.equal(result.lightRows.length, 0);
  assert.deepEqual([...result.missing], ['2026-10']);
  assert.equal(result.searched, 1, 'a missing overflow shard is not counted as searched prose');
});

test('sessions: the capped source path supplies the date while topics only enrich its light row', async () => {
  ES.reset();
  const S = window.RepoSessionsCache, X = window.SessionIndex, id = 'a'.repeat(16);
  serve({
    'state/sessions.json': { rows: [], capped: { [S.pathOf({ id, day: '2026-10-01' })]: 'b'.repeat(40) } },
    'state/session-topics.json': { sessions: { [id]: { day: '2026-11-01', title: 'Known topic name' } } },
    'state/sessions-index/2026-10.json': X.buildShard({ [id]: X.tokens('overflowneedle') }),
  });
  const result = await ES.sessions({ q: 'overflowneedle', registry: REGISTRY, token: 'tkn', older: true });
  assert.equal(result.hits[0].day, '2026-10-01');
  assert.equal(result.hits[0].path, S.pathOf({ id, day: '2026-10-01' }));
  assert.equal(result.hits[0].title, 'Known topic name');
});

test('sessions: an archived hit is placed from the archive tree, read once and only when needed', async () => {
  const S = window.RepoSessionsCache, X = window.SessionIndex;
  const live = 'a'.repeat(8), gone = 'b'.repeat(16), twin = 'cccccccc';
  const files = (registry) => { serve({
    'state/sessions.json': { rows: [{ id: live, day: '2026-10-02' }], capped: {} },
    'state/sessions-index/2026-10.json': X.buildShard({ [live]: X.tokens('livingword'), [gone]: X.tokens('archivedword'),
      [twin]: X.tokens('archivedword') }),
  }); ES.reset(); return { registry, token: 'tkn', summaries: false }; };
  const place = (path, sha) => [path, { sha: sha.repeat(40) }];
  let fail = true, reads = 0;
  window.SessionRecord = { STORE: REGISTRY, archived: async () => {
    reads++;
    if (fail) throw new Error('404');
    // Two records share the third id, so it names neither.
    return new Map([place(S.pathOf({ id: gone, day: '2026-10-01' }), 'd'),
                    place(S.pathOf({ id: twin, day: '2026-10-03' }), 'e'), place(S.pathOf({ id: twin, day: '2026-10-05' }), 'f')]);
  } };
  try {
    let o = files(REGISTRY);
    assert.equal((await ES.sessions({ ...o, q: 'livingword' })).total, 1);
    assert.equal(reads, 0, 'a hit the cache places costs no archive read');
    assert.equal((await ES.sessions({ ...o, q: 'archivedword' })).total, 0, 'an unreadable archive fails no search');
    fail = false; o = files(REGISTRY);
    const res = await ES.sessions({ ...o, q: 'archivedword' });
    assert.deepEqual(JSON.parse(JSON.stringify(res.lightRows)),
      [{ id: gone, day: '2026-10-01', path: S.pathOf({ id: gone, day: '2026-10-01' }), sha: 'd'.repeat(40), light: true }]);
    assert.deepEqual([...res.hits.map(h => h.id)], [gone]);
    assert.equal(res.searched, 3, 'every indexed session was searched');
    await ES.sessions({ ...o, q: 'archivedword' });
    assert.equal(reads, 2, 'the tree is read once');
  } finally { delete window.SessionRecord; }
});

// ── The chats lane ──────────────────────────────────────────────────────────
// The sessions lane's opposite number: it matches what a SUMMARY says about a
// chat rather than what a record quotes, so it reads about 10 MB of monthly
// catalog shards instead of the whole record store. What is worth holding is
// the economy (the frontier is the spine, shards are read once, a month with no
// shard is reported rather than thrown) and the labelling that lets a hit say
// which field answered.

const A_FRONTIER = {
  archived_through: '2026-07-06',
  providers: {
    Claude:  { frontier: '2026-07-06', chats: 3, months: ['2026-06', '2026-07'], snapshots: ['2026-06-01'] },
    ChatGPT: { frontier: '2026-05-30', chats: 1, months: ['2026-05'], snapshots: ['2026-07-06'] },
  },
};
const CLAUDE_URL = 'https://claude.ai/chat/aaaaaaaa-0000-0000-0000-000000000001';
const GEMINI_URL = 'gemini-session/341';

function seedArchive() {
  window.chatArchive.forget();
  serve({
    'annotations/catalog/frontier.json': A_FRONTIER,
    // July has only the hand layer, June only the machine layer: most months
    // carry exactly one, which is why a 404 on either is normal.
    'annotations/catalog/by-month/2026-07.json': [
      { url: CLAUDE_URL, date: '2026-07-02', title: 'Packing a bookmarklet with gzip',
        summary: 'A base64url envelope so the payload rides in the fragment.',
        tags: ['bookmarklets', 'compression'] },
    ],
    'annotations/summaries/by-month/2026-06.json': [
      { url: GEMINI_URL, date: '2026-06-11', title: 'Allotment schedule walkthrough',
        summary: 'Worked through the allotment packet by fund.', tags: ['wa-budget'] },
    ],
    // 2026-05 is named by the frontier and has NEITHER layer: a hole in the
    // archive, which the lane reports beside the hits.
  });
}

test('chats: the frontier is the spine, and every month it names is read', async () => {
  seedArchive();
  const res = await ES.chats({ q: 'gzip', repo: ARCHIVE, token: 'tkn' });
  assert.equal(res.months, 3, 'three months on the spine, deduped across providers');
  // Spread into this realm's Array: startAlpine evaluates the kit in a vm
  // context, so its arrays are structurally equal and not reference-equal.
  assert.deepEqual([...res.missing], ['2026-05']);
  assert.equal(res.total, 1);
  assert.equal(res.hits[0].title, 'Packing a bookmarklet with gzip');
  assert.equal(res.hits[0].provider, 'claude');
  assert.equal(res.hits[0].open, CLAUDE_URL);
  // The frontier plus two shards per month; the missing month costs two 404s.
  assert.ok(reads().includes('annotations/catalog/frontier.json'));
});

test('chats: a shard is read once, so a second query costs nothing', async () => {
  seedArchive();
  await ES.chats({ q: 'gzip', repo: ARCHIVE, token: 'tkn' });
  const before = reads().length;
  const res = await ES.chats({ q: 'allotment', repo: ARCHIVE, token: 'tkn' });
  assert.equal(res.total, 1);
  assert.equal(res.hits[0].title, 'Allotment schedule walkthrough');
  // chat-archive memoizes the merged month, so nothing new was fetched. Only
  // the month with no shard at all is re-attempted, since a failed read is
  // never memoized as an empty month.
  const fresh = reads().slice(before);
  assert.ok(before > 0 && fresh.every(p => p.includes('2026-05')), `unexpected refetch: ${fresh.join(', ')}`);
});

test('chats: a Gemini row is a hit with no address, not a dead link', async () => {
  seedArchive();
  const res = await ES.chats({ q: 'allotment', repo: ARCHIVE, token: 'tkn' });
  assert.equal(res.hits[0].url, GEMINI_URL);
  assert.equal(res.hits[0].open, '', 'Takeout keeps no per-conversation URL');
});

test('chats: the quoted fragment says which field answered', async () => {
  seedArchive();
  const byTag = await ES.chats({ q: 'wa-budget', repo: ARCHIVE, token: 'tkn' });
  assert.match(byTag.hits[0].frag, /^tags:/);
  const byTitle = await ES.chats({ q: 'bookmarklet', repo: ARCHIVE, token: 'tkn' });
  assert.match(byTitle.hits[0].frag, /^title:/);
  const bySummary = await ES.chats({ q: 'base64url', repo: ARCHIVE, token: 'tkn' });
  assert.match(bySummary.hits[0].frag, /^summary:/);
});

test('chats: progress counts shards, so a long read can say how far along it is', async () => {
  seedArchive();
  const seen = [];
  await ES.chats({ q: 'gzip', repo: ARCHIVE, token: 'tkn', onProgress: (p) => seen.push(p) });
  assert.equal(seen.length, 3);
  assert.deepEqual([...seen.map(p => p.done)], [1, 2, 3]);
  assert.ok(seen.every(p => p.total === 3));
});

test('chats: months caps the walk from the newest end', async () => {
  seedArchive();
  const res = await ES.chats({ q: 'allotment', repo: ARCHIVE, token: 'tkn', months: 1 });
  assert.equal(res.months, 1);
  assert.equal(res.total, 0, 'June holds the hit and only July was read');
});

test('chats: without the archive kit the lane says so rather than answering empty', async () => {
  const kit = window.chatArchive;
  delete window.chatArchive;
  try {
    await assert.rejects(() => ES.chats({ q: 'x', repo: ARCHIVE, token: 'tkn' }),
      /chat archive kit has not loaded/);
  } finally { window.chatArchive = kit; }
});

// ── The file-name index (state/files.json) ─────────────────────────────────

test('indexNames: one read of the registry index answers every repo, scoped to the members asked for', async () => {
  ES.reset();
  FILES['state/files.json'] = { generatedAt: '2026-10-01T00:00:00Z', repos: {
    'me/wt': { sha: '1', dirs: { 'data/design': ['content.csv'] } },
    'me/priv': { sha: '2', dirs: { '': ['DESIGN.md', 'README.md'] } },
    'me/hidden': { sha: '3', dirs: { '': ['design.txt'] } },
  } };
  TREE_CALLS = [];
  const res = await ES.indexNames({ q: 'design', registry: REGISTRY, token: 'tkn', repos: ['me/wt', 'me/priv'] });
  // Joined: the hits come back from the jsdom realm, whose arrays fail a
  // strict deepEqual on the prototype alone.
  assert.equal(res.hits.map(h => h.repo + ':' + h.path).join(' '), 'me/priv:DESIGN.md me/wt:data/design/content.csv');
  assert.equal(res.total, 2);
  assert.equal(res.at, '2026-10-01T00:00:00Z');
  assert.equal(TREE_CALLS.length, 0, 'no tree read: the index is the answer');
  assert.equal(ES.stats().fileIndex, true);
  delete FILES['state/files.json'];
});

test('indexNames: a registry with no index answers null, so the caller falls back to tree reads', async () => {
  ES.reset();
  assert.equal(await ES.indexNames({ q: 'design', registry: REGISTRY, token: 'tkn' }), null);
  assert.equal(await ES.fileIndex({ registry: REGISTRY, token: 'tkn' }), null);
});

test('setFileIndex: what the crawl wrote is what the next search reads', async () => {
  ES.reset();
  ES.setFileIndex({ repos: { 'me/a': { sha: '9', dirs: { '': ['fresh.md'] } } } });
  const res = await ES.indexNames({ q: 'fresh', registry: REGISTRY, token: 'tkn' });
  assert.equal(res.hits.map(h => h.path).join(' '), 'fresh.md');
});

test('contents: the manifest names each repo\'s shards, hits carry their repo, and a folder narrows them', async () => {
  const CI = window.ContentIndex, X = window.SessionIndex;
  const shard = (docs) => CI.buildShard(Object.fromEntries(Object.entries(docs).map(([p, t]) => [p, { blob: 'b', terms: X.tokens(t) }])));
  ES.reset();
  serve({
    [CI.MANIFEST]: { repos: {
      'me/tools': { sha: 's1', docs: 2, pending: 0, shards: ['state/content-index/me.tools.0.json'] },
      'me/home':  { sha: 's2', docs: 1, pending: 3, shards: ['state/content-index/me.home.0.json'] },
    } },
    'state/content-index/me.tools.0.json': shard({ 'docs/a.md': 'allotment packets', 'README.md': 'allotment intro' }),
    'state/content-index/me.home.0.json': shard({ 'notes.md': 'an allotment note' }),
  });
  gh.reads.length = 0;
  const res = await ES.contents({ q: 'allotment', repos: ['me/home', 'me/tools', 'me/absent'], registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...res.hits.map(h => h.repo + ':' + h.path)], ['me/home:notes.md', 'me/tools:docs/a.md', 'me/tools:README.md'],
    'in the order the repos were asked for, then by path as the names lane sorts');
  assert.equal(res.indexed, true); assert.equal(res.pending, 3); assert.deepEqual([...res.missing], ['me/absent']);
  const under = await ES.contents({ q: 'allotment', repos: ['me/tools'], registry: REGISTRY, token: 'tkn', under: 'docs/' });
  assert.deepEqual([...under.hits.map(h => h.path)], ['docs/a.md']);
  assert.equal(reads().filter(p => p === CI.MANIFEST).length, 1, 'the manifest and shards are read once');
  assert.equal(ES.stats().contentShards, 2);
});

test('contents: each hit says its kind, a kind filter reads only its group\'s shards, and the coverage comes back', async () => {
  const CI = window.ContentIndex, X = window.SessionIndex;
  const shard = (docs) => CI.buildShard(Object.fromEntries(Object.entries(docs).map(([p, t]) => [p, { blob: 'b', terms: X.tokens(t) }])));
  ES.reset();
  serve({
    [CI.MANIFEST]: { coverage: { statement: 'Searches the words in Markdown and CSV files.' }, repos: {
      'me/tools': { sha: 's1', rules: CI.RULES, docs: 3, pending: 0, kinds: { md: 1, html: 1, csv: 1 }, shards: [
        'state/content-index/me.tools.prose.0.json', 'state/content-index/me.tools.code.0.json', 'state/content-index/me.tools.data.0.json'] },
    } },
    'state/content-index/me.tools.prose.0.json': shard({ 'notes.md': 'allotment note' }),
    'state/content-index/me.tools.code.0.json': shard({ 'pages/fund.html': 'allotment page' }),
    'state/content-index/me.tools.data.0.json': shard({ 'data/a.csv': 'allotment,600' }),
  });
  gh.reads.length = 0;
  const md = await ES.contents({ q: 'allotment', repos: ['me/tools'], registry: REGISTRY, token: 'tkn', kinds: ['md'] });
  assert.deepEqual([...md.hits.map(h => h.path + ':' + h.kind)], ['notes.md:md']);
  assert.deepEqual(reads().filter(p => p.includes('content-index/')), ['state/content-index/me.tools.prose.0.json'],
    'a Markdown question reads the prose shards alone');
  assert.equal(md.coverage.statement, 'Searches the words in Markdown and CSV files.');
  const all = await ES.files({ mode: 'contents', q: 'allotment', repos: ['me/tools'], registry: REGISTRY, token: 'tkn' });
  assert.deepEqual([...all.hits.map(h => h.path + ':' + h.kind)], ['data/a.csv:csv', 'notes.md:md', 'pages/fund.html:html']);
  const data = await ES.files({ mode: 'contents', q: 'allotment', repos: ['me/tools'], registry: REGISTRY, token: 'tkn', kinds: ['csv'] });
  assert.deepEqual([...data.hits.map(h => h.path)], ['data/a.csv'], 'files() passes the filter through');
  serve({});
});

test('contents: no manifest yet is "not indexed", not an empty answer', async () => {
  ES.reset();
  serve({});
  const res = await ES.contents({ q: 'x', repos: ['me/tools'], registry: REGISTRY, token: 'tkn' });
  assert.equal(res.indexed, false); assert.deepEqual([...res.missing], ['me/tools']); assert.equal(res.hits.length, 0);
});

// files(): the lane of the floor panel's Search, Files group.
test('files: every repo at its default branch reads the index; a single repo reads its tree', async () => {
  ES.reset();
  FILES['state/files.json'] = { repos: {
    'me/wt': { sha: '1', dirs: { 'docs': ['plan.md'] } },
    'me/other': { sha: '2', dirs: { '': ['plan.txt'] } },
  } };
  TREES = { 'me/wt@HEAD': ['docs/plan.md', 'docs/live-plan.md'] };
  TREE_CALLS = [];
  const wide = await ES.files({ q: 'plan', repos: ['me/wt', 'me/other'], registry: REGISTRY, token: 'tkn' });
  assert.equal(wide.hits.map(h => h.repo + ':' + h.path).join(' '), 'me/other:plan.txt me/wt:docs/plan.md');
  assert.equal(TREE_CALLS.length, 0, 'the index answers the estate-wide question');
  assert.equal(wide.note, '');
  const all = await ES.files({ q: 'plan', repos: null, registry: REGISTRY, token: 'tkn' });
  assert.equal(all.total, 2, 'repos: null asks over every repo the index holds');
  const one = await ES.files({ q: 'plan', repo: 'me/wt', repos: ['me/wt', 'me/other'], registry: REGISTRY, token: 'tkn' });
  assert.equal(one.hits.map(h => h.path).join(' '), 'docs/live-plan.md docs/plan.md');
  assert.ok(TREE_CALLS.length > 0, 'a chosen repo is a live tree read');
  delete FILES['state/files.json'];
});

test('files: contents says what the index could not cover, and repos: null reads the manifest\'s list', async () => {
  const CI = window.ContentIndex, X = window.SessionIndex;
  const shard = (docs) => CI.buildShard(Object.fromEntries(Object.entries(docs).map(([p, t]) => [p, { blob: 'b', terms: X.tokens(t) }])));
  ES.reset();
  serve({
    [CI.MANIFEST]: { repos: { 'me/tools': { sha: 's1', docs: 1, pending: 0, shards: ['state/content-index/me.tools.0.json'] } } },
    'state/content-index/me.tools.0.json': shard({ 'notes.md': 'allotment note' }),
  });
  const all = await ES.files({ mode: 'contents', q: 'allotment', repos: null, registry: REGISTRY, token: 'tkn' });
  assert.equal(all.hits.map(h => h.repo + ':' + h.path).join(' '), 'me/tools:notes.md');
  assert.equal(all.note, '');
  const gap = await ES.files({ mode: 'contents', q: 'allotment', repos: ['me/tools', 'me/absent'], registry: REGISTRY, token: 'tkn' });
  assert.equal(gap.note, 'Not indexed yet: absent.');
  serve({});
});

test('contents: a words index that failed is said, and read again by the next search', async () => {
  const CI = window.ContentIndex, X = window.SessionIndex, AT = 'state/content-index/me.tools.0.json';
  ES.reset();
  serve({ [CI.MANIFEST]: { repos: { 'me/tools': { sha: 's1', docs: 1, pending: 0, shards: [AT] } } }, [AT]: 500 });
  const ask = () => ES.files({ mode: 'contents', q: 'allotment', repos: ['me/tools'], registry: REGISTRY, token: 'tkn' });
  const first = await ask();
  assert.equal(first.hits.length, 0);
  assert.match(first.note, /could not be read/);
  FILES[AT] = CI.buildShard({ 'notes.md': { blob: 'b', terms: X.tokens('allotment note') } });
  const second = await ask();
  assert.deepEqual([[...second.hits.map(h => h.path)], second.note], [['notes.md'], '']);
  serve({});
});
