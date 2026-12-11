// alpineComponents/search-view.js — the central file surface's logic: seed
// consumption (the finder's gate, the explorer's hand-off, or a deep link
// auto-runs a carried query OR a carried scope), the modes' dispatch into the
// shared core (names takes the ref and the folder scope, contents asks the
// crawled Markdown index and quotes each hit's line, sessions greps), the browse
// gate (an empty query is a listing under a repo or a folder and a miss
// otherwise), full-error surfacing, reading a file IN PLACE rather than routing
// to a repo's Files view, stepping the file hits, clear, the cap, and the
// address restamp on each run and each file opened. EstateSearch and GH are
// stubbed so this tests the VIEW, not the core or the network; each has its own
// suite. No pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, loadKit } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="sv" x-data="searchView()"></div></body></html>`,
});
window.TOKEN = 'tkn';

let CALLS = [];
let ANSWER = {};
let LEVEL = { dirs: [], files: [], truncated: false };   // files are { path, size }
// The real kit, with its lanes stubbed: EstateSearch.files, which chooses the
// names reading and words what contents could not cover, is the kit's own
// code, reached by the view as in the app.
loadKit('estate-search', { window });
Object.assign(window.EstateSearch, {
  // No file index in these cases, so an estate-wide names run reads trees.
  async indexNames() { return null; },
  clip: (t) => String(t || ''),
  reset() { CALLS.push(['reset']); },
  async names(a) { CALLS.push(['names', a]); if (ANSWER.throw) throw new Error(ANSWER.throw); return ANSWER; },
  async level(a) { CALLS.push(['level', a]); if (ANSWER.throw) throw new Error(ANSWER.throw); return LEVEL; },
  // The content index's answer carries what it could not cover, which the
  // view turns into its notice; a stub omitting it would read as unbuilt.
  async contents(a) {
    CALLS.push(['contents', a]);
    if (ANSWER.throw) throw new Error(ANSWER.throw);
    return { indexed: true, missing: [], pending: 0, ...ANSWER };
  },
  async snippet(a) { CALLS.push(['snippet', a]); return 'line about ' + a.q; },
  // `indexed` rides every sessions answer, because the view reads it to say
  // whether the deep half ran at all; a stub omitting it would exercise the
  // warning path on every case by accident.
  async sessions(a) {
    CALLS.push(['sessions', a]);
    if (ANSWER.throw) throw new Error(ANSWER.throw);
    return { indexed: 1, months: 1, ...ANSWER };
  },
  async chats(a) {
    CALLS.push(['chats', a]);
    if (ANSWER.throw) throw new Error(ANSWER.throw);
    // The lane reports its own progress; the view is what turns that into a
    // line, so the stub fires it the way the real one does.
    a.onProgress?.({ done: 1, total: 2 });
    return { missing: [], ...ANSWER };
  },
});
// The chats lane loads its kit on first use rather than at boot, so the loader
// has to be here and has to be observable.
let LOADED = [];
window.gh = { load: async (p) => {
  LOADED.push(p);
  if (p.includes('chat-archive')) window.chatArchive = {};
  if (p.includes('session-index')) window.SessionIndex = {};
  if (p.includes('content-index')) window.ContentIndex = { SKIP: { 'me/skipped': 'a reason' } };
} };

// The contents fetch behind the reader. Records what it was pointed at, since
// the ref rule ('' means the repo's default branch) is the thing most easily
// broken by a well-meaning fallback.
let FETCHED = [];
let FETCH_FAIL = '';
window.GH = class {
  constructor(conf) { this.token = conf.token; this.repo = conf.repo; this.ref = conf.ref || 'main'; }
  async get(path) {
    FETCHED.push({ repo: this.repo, ref: this.ref, path });
    if (FETCH_FAIL) throw new Error(FETCH_FAIL);
    return { text: 'body of ' + path };
  }
};

const shell = {
  REGISTRY_REPO: 'me/registry',
  CHATS_REPO: 'me/chats',
  hasToken: () => true,
  estateRepos: [{ repo: 'me/tools' }, { repo: 'me/home' }],
  searchSeed: { q: 'seeded', mode: 'contents' },   // consumed by init, below
  _synced: 0,
  syncUrl() { shell._synced++; shell._lastReplaced = !!shell._restoring; },
  _browsed: [],
  async ensureBrowser(repo, ref) { shell._browsed.push([repo, ref]); },
  _opened: [],
  openFile(p) { shell._opened.push(p); },
};
window.__app = shell;

ANSWER = { hits: [], total: 0 };
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/repo-address.js',   // the real address grammar: ?sfile= round-trips through it
  'lib/kits/doc-growth.js',     // the real document kinds, which contents facets on
  'lib/alpineComponents/viewer.js',       // the reader this view embeds
  'lib/alpineComponents/ref-picker.js',   // and the two scope pickers it mounts
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/search-view.js',
]);
const data = Alpine.$data(window.document.getElementById('sv'));
const j = (x) => JSON.parse(JSON.stringify(x));
const tick = () => new Promise(r => setTimeout(r, 10));

test('a parked seed is consumed at mount and auto-runs', async () => {
  await tick();
  assert.equal(data.q, 'seeded');
  assert.equal(data.mode, 'contents');
  assert.equal(CALLS.filter(c => c[0] === 'contents').length, 1);
  assert.equal(data.ran, true);
});

test('names mode passes the ref and the folder scope to every scoped repo', async () => {
  CALLS = [];
  ANSWER = { hits: [{ repo: 'me/tools', ref: 'dev', path: 'lib/kits/x.js' }], total: 1, truncated: false, errors: [] };
  data.mode = 'names'; data.q = 'x'; data.repo = ''; data.ref = 'dev'; data.path = 'lib/kits';
  await data.run();
  const [, args] = CALLS.find(c => c[0] === 'names');
  assert.deepEqual(j(args.repos), [{ repo: 'me/tools', ref: 'dev' }, { repo: 'me/home', ref: 'dev' }]);
  assert.equal(args.under, 'lib/kits');
  assert.equal(args.cap, data.cap);
});

test('a row is stated relative to the scope, and offers to scope only where that goes somewhere', async () => {
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: '', path: 'lib/kits/x.js' },
           { repo: 'me/tools', ref: '', path: 'lib/kits/demos/y.js' }],
    total: 2, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'y'; data.repo = 'me/tools'; data.ref = ''; data.path = 'lib/kits';
  await data.run();
  // The scope is not repeated on every line, which is what was truncating the
  // only part of each path that differed.
  assert.deepEqual([...data.hits.map(h => h.label)], ['x.js', 'demos/y.js']);
  assert.equal(data.hits[0].path, 'lib/kits/x.js', 'the full path stays on the hit, for opening it');
  // A row sitting directly in the scope has nowhere to scope to; one below does.
  assert.equal(data.hits[0].dir, '');
  assert.equal(data.hits[1].dir, 'lib/kits/demos');
  // One repo scoped means the repo badge says nothing the controls do not.
  assert.equal(data.hits[0].sub, '');
  data.repo = '';
  await data.run();
  assert.equal(data.hits[0].sub, 'tools');
});

test('a scope is normalized once, and its crumbs walk back out', async () => {
  data.mode = 'names'; data.q = 'y'; data.repo = 'me/tools';
  data.path = '/lib/kits/';
  assert.equal(data.scope, 'lib/kits');
  assert.deepEqual(j(data.scopeCrumbs), [{ name: 'lib', path: 'lib' }, { name: 'kits', path: 'lib/kits' }]);
  CALLS = [];
  data.ran = true;
  data.scopeTo('lib');
  await tick();
  assert.equal(CALLS.find(c => c[0] === 'names')[1].under, 'lib');
  data.scopeTo('');
  await tick();
  assert.equal(data.scope, '');
});

test('an empty query lists under a repo or a folder, and is a miss otherwise', async () => {
  data.mode = 'names'; data.q = ''; data.repo = ''; data.path = '';
  assert.equal(data.canRun, false, 'every file of every repo is not a listing anyone asked for');
  data.repo = 'me/tools';
  assert.equal(data.canRun, true);
  data.repo = ''; data.path = 'docs';
  assert.equal(data.canRun, true);
  // Contents and sessions still need something to search for.
  data.mode = 'contents';
  assert.equal(data.canRun, false);
  data.mode = 'names';

  CALLS = [];
  ANSWER = { hits: [], total: 0, truncated: false, errors: [] };
  // No repo but a folder: no LEVEL to read (a level of "every repo" is not a
  // place), so it stays the recursive listing across every repo.
  await data.run();
  assert.equal(CALLS.find(c => c[0] === 'names')[1].q, '');
  assert.equal(data.browsing, false);
});

test('no query is a WALK: folders, then files, and a way back up', async () => {
  CALLS = [];
  LEVEL = {
    dirs: [{ name: 'kits', path: 'lib/kits', n: 9 }, { name: 'demos', path: 'lib/demos', n: 2 }],
    files: [{ path: 'lib/gh-api.js', size: 9001 }, { path: 'lib/build.js', size: 400 }],
    truncated: false,
  };
  data.mode = 'names'; data.q = ''; data.repo = 'me/tools'; data.ref = ''; data.path = 'lib';
  assert.equal(data.browsing, true);
  await data.run();
  assert.equal(CALLS.filter(c => c[0] === 'level').length, 1, 'a walk reads a level, not a recursive match');
  assert.equal(CALLS.find(c => c[0] === 'level')[1].under, 'lib');

  // The way out sits at the top of the list, then folders, then files: the
  // order a file browser has always used.
  assert.deepEqual([...data.hits.map(h => h.kind)], ['dir', 'dir', 'dir', 'file', 'file']);
  assert.equal(data.hits[0].label, '..');
  assert.equal(data.hits[0].path, '', 'the parent of lib is the repo root');
  assert.deepEqual([...data.hits.slice(1, 3).map(h => h.label)], ['kits', 'demos']);
  assert.equal(data.hits[1].sub, '9 files');

  // The estate's row palette, which a generic row builder had quietly dropped:
  // the manila folder is what says at a glance which rows you can walk into.
  // The way up keeps the muted treatment, being a way out and not a folder.
  assert.equal(data.hits[1].tint, 'text-warning');
  assert.equal(data.hits[3].tint, 'text-info');
  assert.equal(data.hits[0].tint, undefined);

  // A file's weight rides the same tree read, rounded the way the rest of the
  // estate rounds bytes. A folder row carries a count instead, and the way out
  // carries neither.
  assert.deepEqual([...data.hits.slice(3).map(h => h.size)], ['8.8 KB', '400 B']);
  assert.equal(data.hits[1].size, undefined);
  assert.equal(data.hits[0].size, undefined);

  // A folder row descends rather than opening anything.
  const before = FETCHED.length;
  data.openHit(data.hits[1]);
  await tick();
  assert.equal(data.scope, 'lib/kits');
  assert.equal(FETCHED.length, before, 'a folder is not a file: nothing is fetched to read');

  // The tally counts what is there rather than reporting hits, since nothing
  // was searched for.
  data.path = 'lib';
  await data.run();
  assert.match(data.tally, /2 folders · 2 files/);

  // And only the file rows are readable, so the reader's position ignores the
  // folders and the way up.
  assert.equal(data.fileHits.length, 2);
});

test('typing turns the walk back into a recursive search of the same scope', async () => {
  CALLS = [];
  ANSWER = { hits: [{ repo: 'me/tools', ref: '', path: 'lib/kits/deep/x.js', size: 1536 }],
             total: 1, truncated: false, errors: [] };
  data.mode = 'names'; data.repo = 'me/tools'; data.path = 'lib'; data.q = 'x';
  assert.equal(data.browsing, false);
  await data.run();
  assert.equal(CALLS.filter(c => c[0] === 'level').length, 0);
  assert.equal(CALLS.find(c => c[0] === 'names')[1].under, 'lib', 'the scope holds across the switch');
  assert.equal(data.hits[0].label, 'kits/deep/x.js', 'flat and relative: a match below the level is still one row');
  assert.equal(data.hits[0].size, '1.5 KB', 'the size survives the switch: both lanes read the same tree');
  data.q = '';
});

test('contents mode asks the index over the chosen repo, or every repo, and a folder', async () => {
  CALLS = [];
  ANSWER = { hits: [{ repo: 'me/home', ref: '', path: 'docs/x.md' }], total: 1 };
  data.mode = 'contents'; data.q = 'needle'; data.repo = 'me/home'; data.path = '';
  await data.run();
  const asked = CALLS.find(c => c[0] === 'contents')[1];
  assert.deepEqual(j(asked.repos), ['me/home']);
  assert.equal(asked.registry, 'me/registry');
  data.repo = ''; data.path = 'docs';
  await data.run();
  const all = CALLS.filter(c => c[0] === 'contents')[1][1];
  assert.deepEqual(j(all.repos), ['me/tools', 'me/home'], 'all repos is the estate');
  assert.equal(all.under, 'docs');
  data.path = '';
});

test('each contents hit quotes its line from its own file, after the list is drawn', async () => {
  CALLS = [];
  ANSWER = { hits: [{ repo: 'me/home', ref: '', path: 'a.md' }, { repo: 'me/home', ref: '', path: 'b.md' }], total: 2 };
  data.mode = 'contents'; data.q = 'needle'; data.repo = '';
  await data.run();
  await tick();
  assert.deepEqual(CALLS.filter(c => c[0] === 'snippet').map(c => c[1].path), ['a.md', 'b.md']);
  assert.deepEqual(data.hits.map(h => h.note), ['line about needle', 'line about needle']);
  // Each quote reads its whole file, so only the first QUOTE_ROWS are quoted.
  CALLS = [];
  ANSWER = { hits: Array.from({ length: 30 }, (_, i) => ({ repo: 'me/home', ref: '', path: 'f' + i + '.md' })), total: 30 };
  await data.run();
  await tick();
  assert.equal(CALLS.filter(c => c[0] === 'snippet').length, data.QUOTE_ROWS);
  assert.equal(data.QUOTE_ROWS, 10);
});

test('contents pills count every kind in the answer, and a kind narrows the list to it', async () => {
  ANSWER = { hits: [
    { repo: 'me/home', ref: '', path: 'docs/a.md' }, { repo: 'me/home', ref: '', path: 'skills/x/SKILL.md' },
    { repo: 'me/tools', ref: '', path: 'tracker/tasks/t.md' }, { repo: 'me/tools', ref: '', path: 'docs/b.md' },
  ], total: 4 };
  data.mode = 'contents'; data.q = 'needle'; data.repo = ''; data.path = ''; data.kind = '';
  await data.run();
  assert.deepEqual(j(data.kindCounts), [
    { k: 'task', n: 'Tracker task', count: 1 }, { k: 'skill', n: 'Skill', count: 1 }, { k: 'doc', n: 'Doc', count: 2 },
  ], 'in the classifier\'s order, only the kinds present');
  assert.deepEqual(data.hits.map(h => h.sub), ['home', 'Skill · home', 'Tracker task · tools', 'tools'],
    'a row names its kind, except a plain Doc');
  data.pickKind('skill');
  await tick();
  assert.deepEqual(data.hits.map(h => h.path), ['skills/x/SKILL.md']);
  assert.equal(data.total, 1);
  assert.equal(data.kindCounts.length, 3, 'the pills still count the whole answer');
  assert.equal(shell.searchSeed.kind, 'skill', 'the kind rides the address');
  data.pickKind('skill');
  await tick();
  assert.equal(data.kind, ''); assert.equal(data.hits.length, 4, 'a second tap clears it');
  data.pickKind('task'); await tick();
  data.setMode('names');
  assert.equal(data.kind, '', 'another mode does not carry a contents facet');
  data.mode = 'contents';
  ANSWER = { hits: [], total: 0 };
});

test('contents says what the index could not cover, rather than an empty list implying it', async () => {
  data.mode = 'contents'; data.q = 'needle'; data.repo = '';
  ANSWER = { hits: [], total: 0, indexed: false, missing: ['me/tools', 'me/home'] };
  await data.run();
  assert.match(data.error, /No contents index yet/);
  ANSWER = { hits: [], total: 0, missing: ['me/home'] };
  await data.run();
  assert.equal(data.error, 'Not indexed yet: home.');
  ANSWER = { hits: [], total: 0, pending: 1200 };
  await data.run();
  assert.match(data.error, /Index still filling: 1,200 files/);
  data.repo = 'me/skipped';
  ANSWER = { hits: [], total: 0, missing: ['me/skipped'] };
  await data.run();
  assert.equal(data.error, 'skipped is left out of the contents index.');
  data.repo = '';
  ANSWER = { hits: [], total: 0 };
});

test('a search failure surfaces the whole error and still counts as ran', async () => {
  ANSWER = { throw: 'GitHub Error 403 (Rate Rem: 0)' };
  data.mode = 'names'; data.q = 'boom'; data.repo = 'me/tools'; data.ref = '';
  await data.run();
  assert.equal(data.error, 'GitHub Error 403 (Rate Rem: 0)');
  assert.equal(data.ran, true);
  ANSWER = { hits: [], total: 0 };
});

test('a file hit is read in place, at the ref it was found on', async () => {
  FETCHED = [];
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: 'dev', path: 'lib/a.js' },
           { repo: 'me/tools', ref: 'dev', path: 'lib/b.js' }],
    total: 2, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'lib'; data.repo = 'me/tools'; data.ref = 'dev';
  await data.run();
  const before = shell._browsed.length;
  await data.openHit(data.hits[0]);
  await tick();
  assert.deepEqual(j(data.open), { repo: 'me/tools', ref: 'dev', path: 'lib/a.js' });
  assert.deepEqual(FETCHED.at(-1), { repo: 'me/tools', ref: 'dev', path: 'lib/a.js' });
  assert.equal(shell._browsed.length, before, 'reading a hit must not switch the browsed repo');
  const v = window.document.getElementById('search-file-viewer').__viewer;
  assert.equal(v.file, 'lib/a.js');
  assert.equal(v.content, 'body of lib/a.js');
  assert.deepEqual(j(v.origin), { repo: 'me/tools', ref: 'dev' },
    'the viewer must link the file at its true home, not the browsed repo');
  assert.equal(data.isOpen(data.hits[0]), true);
  assert.equal(data.isOpen(data.hits[1]), false);
});

test('the position steps through the file hits, and stops at the ends', async () => {
  assert.equal(data.openIndex, 0);
  assert.equal(data.fileHits.length, 2);
  await data.step(-1);
  assert.equal(data.open.path, 'lib/a.js', 'stepping before the first stays put');
  await data.step(1);
  await tick();
  assert.equal(data.open.path, 'lib/b.js');
  assert.equal(data.openIndex, 1);
  await data.step(1);
  assert.equal(data.open.path, 'lib/b.js', 'stepping past the last stays put');
});

test('a hit with no ref resolves late to the default branch', async () => {
  FETCHED = [];
  ANSWER = { hits: [{ repo: 'me/home', path: 'docs/x.md' }], total: 1, truncated: false, errors: [] };
  data.mode = 'names'; data.q = 'x'; data.repo = 'me/home'; data.ref = '';
  await data.run();
  await data.openHit(data.hits[0]);
  await tick();
  assert.equal(FETCHED.at(-1).ref, '', "'' rides through to the repo's default branch");
});

test('a failed read reports itself in place of the file', async () => {
  FETCH_FAIL = 'HTTP 404';
  await data.showFile({ repo: 'me/home', ref: '', path: 'gone.md' });
  await tick();
  assert.match(data.openNote, /Could not load it: HTTP 404/);
  assert.equal(data.openBusy, false);
  FETCH_FAIL = '';
});

test('the open file rides the address, and the route out to the Files view still exists', async () => {
  await data.showFile({ repo: 'me/tools', ref: 'dev', path: 'lib/a.js' });
  await tick();
  assert.equal(shell.searchSeed.file, 'me/tools@dev:lib/a.js');
  assert.deepEqual(j(window.RepoAddress.parse(shell.searchSeed.file)),
    { repo: 'me/tools', ref: 'dev', path: 'lib/a.js' });
  data.openInFiles();
  await tick();
  assert.deepEqual(j(shell._browsed.at(-1)), ['me/tools', 'dev']);
  assert.equal(shell._opened.at(-1), 'lib/a.js');
  data.closeFile();
  assert.equal(data.open, null);
  assert.equal(shell.searchSeed.file, '');
});

test('a session hit selects the local reader and retains the submitted query', async () => {
  ANSWER = { hits: [{ id: 'aaaa1111', day: '2026-08-02', ask: 'the ask', frag: 'the frag' }], total: 1 };
  data.mode = 'sessions'; data.q = 'ask';
  await data.run();
  const seen = [];
  window.document.addEventListener('web-tools:open-session', e => seen.push(e.detail));
  data.q = 'a different, unsubmitted query';
  data.openHit(data.hits[0]);
  assert.deepEqual(j(seen), [], 'inspection stays in Search');
  assert.equal(data.sessionId, 'aaaa1111');
  assert.equal(shell.searchSeed.q, 'ask');
  assert.equal(shell.searchSeed.sessionId, 'aaaa1111');
});

// What a run reads before anyone asks. The reader reads the chosen session's
// record, often megabytes, so a run chooses nothing and mounts no reader; the
// first choice does. The index is the newest month unless the reach chip is
// lit (measured 2026-12-11: 25.9 MB for a first query over three months).
test('a sessions run selects nothing and reads the newest month; choosing a row mounts the reader', async () => {
  const deckKit = window.swipeDeck;   // the deck cases below stub their own
  await sessionAnswer();
  assert.equal(data.sessionId, '');
  assert.equal(INLINE, undefined, 'no reader until a row is chosen');
  const args = CALLS.filter(c => c[0] === 'sessions').at(-1)[1];
  assert.equal(args.recent, data.SESSION_RECENT);
  assert.equal(data.SESSION_RECENT, 1);
  assert.equal(data.SESSION_PAGE, 25);
  await data.selectSession('cccc3333');
  assert.equal(INLINE.options.start, 2, 'the reader opens at the chosen row');
  assert.equal(shell.searchSeed.sessionId, 'cccc3333');
  data.clear();
  INLINE = undefined; window.swipeDeck = deckKit;
});

// ── The chats lane ──────────────────────────────────────────────────────────
// The sessions lane's opposite number, and the two differ in what a hit IS: a
// session hit opens a reader inside this app, a chat hit leaves for the
// provider's own site, and a Gemini row has nowhere to go at all.

test('sessions mode loads the index kit, and says so when no shard answered', async () => {
  CALLS = []; LOADED = []; delete window.SessionIndex;
  ANSWER = { hits: [], total: 0 };
  data.mode = 'sessions'; data.q = 'wayback';
  await data.run();
  assert.deepEqual(j(LOADED), ['kits/session-index.js']);
  assert.equal(data.error, '', 'a shard answered, so nothing to warn about');
  // A registry the crawl has not indexed yet can only answer on rows. Reporting
  // that as a complete result would claim a search that did not happen.
  ANSWER = { hits: [], total: 0, indexed: 0, months: 3 };
  await data.run();
  assert.match(data.error, /No search index/);
  assert.match(data.error, /Session rows only/);
});

test('chats mode loads its kit once, searches the archive, and reports progress', async () => {
  CALLS = []; LOADED = []; delete window.chatArchive;
  ANSWER = { hits: [], total: 0 };
  data.mode = 'chats'; data.q = 'gzip';
  const run = data.run();
  await run;
  assert.deepEqual(j(LOADED), ['kits/chat-archive.js']);
  const [, args] = CALLS.find(c => c[0] === 'chats');
  assert.equal(args.repo, 'me/chats');
  assert.equal(args.q, 'gzip');
  // The line is cleared once the run ends, so it never sits under a finished
  // answer claiming the read is still going.
  assert.equal(data.progress, null);
  assert.equal(data.progressLine, '');
  // A second run does not reload the kit.
  await data.run();
  assert.deepEqual(j(LOADED), ['kits/chat-archive.js']);
});

test('chats reads the newest months, says so, and widens on the reach chip; the list is capped', async () => {
  const many = Array.from({ length: 70 }, (_, i) => ({ url: 'https://claude.ai/chat/' + i, title: 'T' + i, date: '2026-07-02',
    provider: 'claude', open: '', frag: '' }));
  ANSWER = { hits: many, total: 70, months: 3, of: 41, missing: [] };
  CALLS = [];
  data.mode = 'chats'; data.q = 'reach';
  await data.run();
  assert.equal(CALLS.find(c => c[0] === 'chats')[1].months, 3);
  assert.deepEqual(j(data.chatReach), { months: 3, of: 41 });
  assert.equal(data.hits.length, data.CAP_STEP, 'the list holds the cap');
  assert.equal(data.total, 70);
  assert.equal(data.canShowMore, true);
  ANSWER = { ...ANSWER, months: 41 };
  await data.toggleChatOlder();
  assert.equal(CALLS.filter(c => c[0] === 'chats').at(-1)[1].months, 0, 'the chip reads every month');
  // A new term starts at the newest months again.
  data.q = 'another';
  await data.run();
  assert.equal(data.chatOlder, false);
  assert.equal(CALLS.filter(c => c[0] === 'chats').at(-1)[1].months, 3);
});

test('a month with no shard in either layer is reported, not thrown over the hits', async () => {
  ANSWER = { hits: [{ url: 'https://claude.ai/chat/1', title: 'One', date: '2026-07-02',
                      provider: 'claude', open: 'https://claude.ai/chat/1', frag: 'title: One' }],
             total: 1, missing: ['2026-05', '2026-04'] };
  data.mode = 'chats'; data.q = 'one';
  await data.run();
  assert.equal(data.hits.length, 1, 'the hits still render');
  assert.match(data.error, /2026-05/);
  assert.match(data.error, /not searched/);
});

test('a chat hit opens the provider; a Gemini row says why it cannot', async () => {
  const opened = [];
  window.open = (url) => opened.push(url);
  ANSWER = { hits: [
    { url: 'https://claude.ai/chat/1', title: 'One', date: '2026-07-02', provider: 'claude',
      open: 'https://claude.ai/chat/1', frag: 'title: One' },
    { url: 'gemini-session/341', title: 'Two', date: '2026-07-01', provider: 'gemini',
      open: '', frag: 'title: Two' },
  ], total: 2, missing: [] };
  data.mode = 'chats'; data.q = 'o';
  await data.run();
  data.openHit(data.hits[0]);
  assert.deepEqual(j(opened), ['https://claude.ai/chat/1']);
  data.openHit(data.hits[1]);
  assert.equal(opened.length, 1, 'nothing is opened for a row with no address');
  assert.match(data.error, /no per-chat address/);
});

test('the corpus lanes take no repo, ref or folder', () => {
  data.mode = 'names';    assert.equal(data.overCorpus, false);
  data.mode = 'contents'; assert.equal(data.overCorpus, false);
  data.mode = 'sessions'; assert.equal(data.overCorpus, true);
  data.mode = 'chats';    assert.equal(data.overCorpus, true);
});

test('the cap raises on demand, and only offers to where more can come from', async () => {
  ANSWER = { hits: [{ repo: 'me/tools', ref: '', path: 'a.js' }], total: 90, truncated: false, errors: [] };
  data.mode = 'names'; data.q = 'a'; data.repo = 'me/tools'; data.ref = '';
  await data.run();
  assert.equal(data.canShowMore, true);
  const cap = data.cap;
  await data.more();
  assert.equal(data.cap, cap + data.CAP_STEP);
  assert.equal(CALLS.filter(c => c[0] === 'names').at(-1)[1].cap, data.cap);
  // A new question resets it: a raised cap carried into a narrower scope shows
  // a fuller list than the one that was asked for.
  data.scopeTo('lib');
  assert.equal(data.cap, data.CAP_STEP);
  data.scopeTo('');
});

test('each run restamps the address; clear empties results, the reader and the seed', async () => {
  const before = shell._synced;
  ANSWER = { hits: [], total: 0 };
  data.mode = 'sessions'; data.q = 'anything';
  await data.run();
  assert.ok(shell._synced > before);
  assert.equal(shell.searchSeed.q, 'anything');
  data.clear();
  assert.equal(data.ran, false);
  assert.equal(data.hits.length, 0);
  assert.equal(data.open, null);
  assert.equal(shell.searchSeed, null);
});

test('a later routing re-seeds the mounted view by event, scope and file included', async () => {
  CALLS = []; FETCHED = [];
  LEVEL = { dirs: [], files: [{ path: 'docs/x.md', size: 120 }], truncated: false };
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { q: '', mode: 'names', repo: 'me/tools', path: 'docs', file: 'me/tools:docs/x.md' } }));
  await tick();
  assert.equal(data.mode, 'names');
  assert.equal(data.scope, 'docs');
  assert.equal(CALLS.filter(c => c[0] === 'level').length, 1, 'a seeded scope runs without a query');
  assert.deepEqual(j(data.open), { repo: 'me/tools', ref: '', path: 'docs/x.md' });
  assert.deepEqual(FETCHED.at(-1), { repo: 'me/tools', ref: '', path: 'docs/x.md' });
});

// A bare arrival is the cold open: the header nav's Search, or ?view=search
// with nothing beside it. Mounted as a SECOND instance, since the default is an
// init-time decision and the instance above was seeded at its own mount.
test('the reader opens a file in the mode its type deserves, and falls back on size', () => {
  const m = (ext, len = 10) => data.READ_MODE({ ext, content: 'x'.repeat(len) });
  assert.equal(m('md'), 'preview');
  assert.equal(m('json'), 'tree');
  assert.equal(m('csv'), 'table');
  assert.equal(m('tsv'), 'table');
  assert.equal(m('js'), 'code');
  assert.equal(m('txt'), 'code');
  // Prism highlights synchronously and this estate holds megabyte files, so
  // past the cut a file opens raw rather than hanging the tab on arrival.
  assert.equal(m('js', 400000), 'raw');
  assert.equal(m('md', 400000), 'raw');
});

test('a bare arrival opens Finds, and the first look at Search lists the browsed repo rather than nothing', async () => {
  CALLS = [];
  LEVEL = { dirs: [], files: [{ path: 'a.js', size: 12 }], truncated: false };
  shell.searchSeed = null;
  const store = Alpine.store('browser');
  store.repo = 'me/browsed'; store.ref = 'topic'; store.defaultRef = 'main';

  const el = window.document.createElement('div');
  el.setAttribute('x-data', 'searchView()');
  window.document.body.appendChild(el);
  Alpine.initTree(el);
  await tick();

  const cold = Alpine.$data(el);
  assert.equal(cold.tab, 'finds', 'a bare arrival opens on Finds');
  assert.equal(CALLS.filter(c => c[0] === 'level').length, 0, 'and lists nothing until Search is opened');
  cold.setTab('search');
  await tick();
  assert.equal(cold.repo, 'me/browsed');
  assert.equal(cold.ref, 'topic', 'a browsed ref off the default is carried; the default itself is left as ""');
  assert.equal(CALLS.filter(c => c[0] === 'level').length, 1);
  assert.equal(cold.hits.length, 1);
  // The scoped repo is selectable even when it is not on the estate, so the
  // control cannot read as unscoped while the list under it is scoped.
  assert.ok(cold.repoOptions.some(r => r.repo === 'me/browsed'));

  // And the one state that still cannot run says why, rather than only greying
  // out its own button. Every other Files state says nothing: the controls
  // above already say what the mode is, and only a LIMIT needs prose.
  cold.repo = ''; cold.path = ''; cold.q = '';
  assert.equal(cold.canRun, false);
  assert.match(cold.caveat, /Pick a repo/);
  cold.repo = 'me/browsed';
  assert.equal(cold.caveat, '', 'a Files listing that can run explains nothing');
  cold.mode = 'contents';
  assert.equal(cold.caveat, '', 'contents names its corpus in the placeholder, not a line under the controls');
  assert.equal(cold.queryPlaceholder, 'Search Markdown contents…');

  el.remove();
  store.repo = ''; store.ref = ''; store.defaultRef = '';
});

// ── The deck ─────────────────────────────────────────────────────────────────
//
// The pane and the deck are ONE position, which is the whole claim worth
// testing here: the deck opens on the file the pane has open, every slide
// writes that file back to `open`, and `open` is what the list highlights and
// what the address carries. swipeDeck is stubbed, so this tests the wiring and
// not the kit, which has its own suite.
let DECK = null;
window.swipeDeck = {
  top: () => null,
  drill: (_p, o) => { DECK = { o, calls: [] }; return handleFor(o); },
  open: (o) => { DECK = { o, calls: [] }; return handleFor(o); },
};
const handleFor = (o) => ({
  deck: { active: () => o.start || 0 },
  close() { o.onClose?.(); },
  setTitle(t) { DECK.calls.push(['title', t]); },
  setSubtitle(t) { DECK.calls.push(['subtitle', t]); },
  setIcon(t) { DECK.calls.push(['icon', t]); },
  setLink(l) { DECK.calls.push(['link', l]); },
});

test('the deck opens over the file hits, at the file the pane has open', async () => {
  DECK = null;
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: 'dev', path: 'lib/a.js' },
           { repo: 'me/tools', ref: 'dev', path: 'lib/kits/b.js' },
           { repo: 'me/tools', ref: 'dev', path: 'lib/c.js' }],
    total: 3, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'lib'; data.repo = 'me/tools'; data.ref = 'dev';
  await data.run();
  await data.openHit(data.hits[1]);
  await tick();

  await data.openDeck();
  assert.equal(DECK.o.count, 3);
  assert.equal(DECK.o.start, 1, 'the deck opens where the reader was standing');
  assert.equal(data.deckOpening, false);

  // The header: the filename is the title, the location the subtitle, and the
  // one door out is GitHub at the ref the hit was found on.
  assert.equal(DECK.o.title, 'b.js');
  assert.equal(DECK.o.subtitle, 'tools@dev · lib/kits');
  assert.equal(DECK.o.link.href, 'https://github.com/me/tools/blob/dev/lib/kits/b.js');
  // And a contents list, since three (or fifty) hits outrun the footer's dots.
  // These three span two folders, so each row states which.
  assert.deepEqual(j(DECK.o.index(0)), { title: 'a.js', subtitle: 'tools@dev · lib', icon: 'ph-file' });
  assert.equal(DECK.o.index(1).subtitle, 'tools@dev · lib/kits');
});

test('a slide moves the pane, the list and the address with it', async () => {
  const synced = shell._synced;
  DECK.o.onSlide(2);
  assert.deepEqual(j(data.open), { repo: 'me/tools', ref: 'dev', path: 'lib/c.js' });
  assert.equal(data.isOpen(data.hits[2]), true, 'the list highlights what the deck is on');
  assert.ok(shell._synced > synced, 'and the address follows');
  assert.deepEqual(DECK.calls.filter(c => c[0] === 'title').at(-1), ['title', 'c.js']);

  DECK.o.onClose();
  assert.equal(data._deck, null);
  assert.deepEqual(j(data.open), { repo: 'me/tools', ref: 'dev', path: 'lib/c.js' },
    'dismissing leaves the reader on the file the deck stopped at');
});

test('a hit with no ref decks at HEAD, and folders are not in the deck', async () => {
  DECK = null;
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: '', path: 'README.md' }],
    total: 1, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'thing'; data.repo = 'me/tools'; data.ref = '';
  await data.run();
  data.closeFile();
  // A folder row rides the list and not the deck: fileHits is the readable set.
  data.hits = [{ key: 'd:lib', kind: 'dir', path: 'lib' }, ...data.hits];
  await data.openDeck();
  assert.equal(DECK.o.count, 1);
  // Unspecified means the repo's default branch, which GitHub resolves as HEAD;
  // guessing 'main' would 404 on a repo that calls it something else.
  assert.equal(DECK.o.link.href, 'https://github.com/me/tools/blob/HEAD/README.md');
  assert.equal(DECK.o.subtitle, 'tools', 'no ref and no directory leaves only the repo');
  DECK.o.onClose();
});

test('the deck snapshots its list, so a re-run underneath cannot desync count from render', async () => {
  DECK = null;
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: 'dev', path: 'x.js' }, { repo: 'me/tools', ref: 'dev', path: 'y.js' }],
    total: 2, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'js'; data.repo = 'me/tools'; data.ref = 'dev';
  await data.run();
  await data.openDeck();
  assert.equal(DECK.o.count, 2);

  ANSWER = { hits: [{ repo: 'me/tools', ref: 'dev', path: 'z.js' }], total: 1, truncated: false, errors: [] };
  await data.run();
  assert.equal(data.fileHits.length, 1, 'the list moved');
  assert.equal(data._deckFiles.length, 2, 'the deck did not');
  DECK.o.onSlide(1);
  assert.deepEqual(j(data.open), { repo: 'me/tools', ref: 'dev', path: 'y.js' });
  DECK.o.onClose();
});
test('a deck of one folder lists bare filenames', async () => {
  DECK = null;
  ANSWER = {
    hits: [{ repo: 'me/tools', ref: 'dev', path: 'lib/a.js' },
           { repo: 'me/tools', ref: 'dev', path: 'lib/b.js' }],
    total: 2, truncated: false, errors: [],
  };
  data.mode = 'names'; data.q = 'lib'; data.repo = 'me/tools'; data.ref = 'dev';
  await data.run();
  data.closeFile();
  await data.openDeck();
  // The location is what the header says while reading; on the list it would be
  // the same string on every row, spending the width the filename wanted.
  assert.equal(DECK.o.index(0).subtitle, '');
  assert.equal(DECK.o.title, 'a.js');
  assert.equal(DECK.o.subtitle, 'tools@dev · lib', 'the header still says where');
  DECK.o.onClose();
});

// Session reader lifecycle, independently of swipeDeck's geometry. Its two
// tracks share a selected record while history owns dismissal, so the mock
// distinguishes a neutral drop from close() navigating Back.
const SESSION_ROWS = [
  { id: 'aaaa1111', day: '2026-10-01', title: 'First discussion', onDiscussion: true },
  { id: 'bbbb2222', day: '2026-10-02', title: 'Second discussion', onDiscussion: true },
  { id: 'cccc3333', day: '2026-10-03', title: 'Title only', onRow: true },
];
let INLINE, EXPANDED;
function readerDecks() {
  shell.view = 'search';
  const core = (count, render, options) => ({
    count, render, options, track: window.document.createElement('div'), moves: [], drops: [], listeners: [],
    go(i) { this.moves.push(i); },
    drop(i) { this.drops.push(i); },
    onSlide(fn) { this.listeners.push(fn); },
    slide(i) { this.listeners.forEach(fn => fn(i)); },
  });
  window.swipeDeck = {
    core: (...args) => INLINE = core(...args),
    open: options => EXPANDED = {
      options, deck: core(options.count, options.render, options), closed: 0, dropped: 0,
      close() { this.closed++; },
      drop() { this.dropped++; options.onClose?.(); },
      setTitle(title) { this.title = title; },
    },
  };
}
async function sessionAnswer(extra = {}) {
  data.clear(); readerDecks();
  ANSWER = { hits: SESSION_ROWS, total: 3, ...extra };
  data.mode = 'sessions'; data.q = 'captured'; data.sessionIds = null; data.sessionScope = null;
  await data.run();
}

test('an immediately cached first search waits for reader refs to mount', async () => {
  readerDecks();
  ANSWER = { hits: SESSION_ROWS, total: 3 };
  shell.searchSeed = { q: 'captured', mode: 'sessions', sessionId: 'bbbb2222' };
  const el = window.document.createElement('div');
  el.setAttribute('x-data', 'searchView()');
  window.document.body.append(el);
  Alpine.initTree(el);
  await tick(); await tick();
  const fresh = Alpine.$data(el);
  assert.equal(fresh.sessionId, 'bbbb2222');
  assert.equal(fresh.hits.length, 3);
  assert.equal(shell._lastReplaced, true, 'automatic first selection completes the existing routed entry');
  assert.ok(el.querySelector('[x-ref="sessionTrack"]')?.firstElementChild,
    'a warm Activity index must not leave the new Search reader empty');
  Alpine.destroyTree(el); el.remove();
});

test('session list, inline reader and expanded reader keep one selection and executed query', async () => {
  await sessionAnswer();
  await data.selectSession('bbbb2222');
  assert.equal(INLINE.moves.at(-1), 1);
  await data.expandSessions();
  assert.equal(EXPANDED.options.start, 1);
  data.q = 'draft not submitted';
  EXPANDED.deck.slide(2);
  assert.equal(data.sessionId, 'cccc3333');
  assert.equal(INLINE.moves.at(-1), 2);
  assert.equal(shell.searchSeed.q, 'captured');
  assert.equal(shell.searchSeed.sessionId, 'cccc3333');
  INLINE.slide(0);
  assert.equal(EXPANDED.deck.moves.at(-1), 0);
  assert.equal(EXPANDED.title, 'First discussion');
  assert.equal(data.sessionId, 'aaaa1111');
});

test('restoring the same Search address leaves an expanded parent reader intact', async () => {
  await sessionAnswer();
  await data.selectSession('bbbb2222'); await data.expandSessions();
  const track = INLINE, expanded = EXPANDED;
  const calls = CALLS.filter(c => c[0] === 'sessions').length;
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: j(shell.searchSeed) }));
  await tick();
  assert.equal(CALLS.filter(c => c[0] === 'sessions').length, calls,
    'Back out of a source deck replays the same URL, not a new search');
  assert.equal(INLINE, track);
  assert.equal(expanded.closed, 0, 'restoration must not issue another history Back');
  assert.equal(expanded.dropped, 0);
  assert.equal(data.sessionId, 'bbbb2222');
});

test('closing expanded results retains the swiped selection through the older parent address', async () => {
  await sessionAnswer();
  const parent = j(shell.searchSeed);
  await data.expandSessions();
  EXPANDED.deck.slide(2);
  EXPANDED.options.onClose();
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: parent }));
  await tick();
  assert.equal(data.sessionId, 'cccc3333');
  assert.equal(shell.searchSeed.sessionId, 'cccc3333');
  assert.equal(INLINE.moves.at(-1), 2);
});

test('restoring a different executed query still performs a new search', async () => {
  await sessionAnswer();
  const before = CALLS.filter(c => c[0] === 'sessions').length;
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: {
    q: 'earlier query', mode: 'sessions', sessionId: 'bbbb2222',
  } }));
  await tick();
  assert.equal(CALLS.filter(c => c[0] === 'sessions').length, before + 1);
  assert.equal(data.executedQuery, 'earlier query');
  assert.equal(shell.searchSeed.q, 'earlier query');
  assert.equal(data.sessionId, 'bbbb2222');
});

test('a scoped result set retains membership, curated order and the selected id', async () => {
  await sessionAnswer();
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: {
    q: 'captured', mode: 'sessions', sessionId: 'cccc3333',
    sessionIds: ['cccc3333', 'bbbb2222'], sessionScope: { scope: 'week' },
  } }));
  await tick();
  assert.deepEqual(j(data.sessionHits.map(h => h.id)), ['cccc3333', 'bbbb2222']);
  assert.equal(data.sessionId, 'cccc3333');
  assert.equal(INLINE.options.start, 0);
  assert.deepEqual(j(shell.searchSeed.sessionIds), ['cccc3333', 'bbbb2222']);
  await data.clearSessionScope();
  assert.equal(data.sessionHits.length, 3);
  assert.equal(data.sessionId, 'cccc3333');
  assert.equal(shell.searchSeed.sessionIds, null);
});

// Enter on the Activity Sessions pane holds the pane's scope here as a chip.
// The chip names the scope, and clearing it widens to every session while the
// pane's own branch-name matches (gathered across every scope) stay included.
test('the scope chip names the held scope and clearing it keeps the pane matches', async () => {
  await sessionAnswer();
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: {
    q: 'captured', mode: 'sessions', sessionIds: ['cccc3333', 'aaaa1111'], sessionExtraIds: ['dddd4444'],
    sessionScope: { scope: 'week', repo: '', state: '', topic: '', list: '' },
  } }));
  // The chip's x-show is checked as its binding, sessionIds !== null: jsdom
  // runs x-show's show and hide on timers whose order a loaded CI runner
  // shuffles, so the rendered display failed there while the state was right.
  // The real-browser check (activity-session-search-browser.mjs) sees it shown.
  const chip = window.document.querySelector('[data-session-scope-chip]');
  const settle = async (ok) => { for (let i = 0; i < 100 && !ok(); i++) await tick(); };
  await settle(() => data.sessionHits.length === 2);
  assert.notEqual(data.sessionIds, null, 'a held scope shows its chip');
  assert.equal(chip.textContent.trim(), 'Activity · Week');
  assert.deepEqual(j(data.sessionHits.map(h => h.id)), ['cccc3333', 'aaaa1111']);
  assert.deepEqual(j(CALLS.filter(c => c[0] === 'sessions').at(-1)[1].includeIds), ['dddd4444']);
  chip.click();
  await settle(() => data.sessionHits.length === 3);
  assert.equal(data.sessionIds, null, 'a cleared scope drops its chip');
  assert.equal(data.sessionHits.length, 3);
  assert.deepEqual(j(CALLS.filter(c => c[0] === 'sessions').at(-1)[1].includeIds), ['dddd4444']);
  assert.equal(shell.searchSeed.sessionScope, null);
  assert.deepEqual(j(shell.searchSeed.sessionExtraIds), ['dddd4444']);
});

test('a non-runnable restored seed removes old results and invalidates pending work', async () => {
  await sessionAnswer();
  const original = window.EstateSearch.sessions;
  let finish;
  window.EstateSearch.sessions = () => new Promise(resolve => { finish = resolve; });
  try {
    data.q = 'pending query';
    const pending = data.run();
    await tick();
    window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed', { detail: {
      q: '', mode: 'sessions', sessionIds: null,
    } }));
    await tick();
    finish({ indexed: 1, hits: SESSION_ROWS, total: 3 });
    await pending;
    assert.equal(data.busy, false);
    assert.equal(data.hits.length, 0);
    assert.equal(data.sessionId, '');
    assert.equal(data.ran, false);
  } finally { window.EstateSearch.sessions = original; }
});

test('an empty-query mode change cannot reuse the previous session results', async () => {
  await sessionAnswer();
  data.q = '';
  data.setMode('chats');
  await tick();
  assert.equal(data.hits.length, 0);
  assert.equal(data.sessionId, '');
  assert.equal(data.ran, false);
});

test('clearing an expanded result reader tears down without asynchronous Back navigation', async () => {
  await sessionAnswer();
  await data.expandSessions();
  const expanded = EXPANDED;
  data.clear();
  assert.equal(expanded.closed, 0, 'close() traverses history and could overwrite the cleared route');
  assert.equal(expanded.dropped, 1);
  assert.equal(data.hits.length, 0);
});

test('invalidating results drops their owned source descendants, not an unrelated parent', async () => {
  await sessionAnswer();
  const config = [];
  Alpine.data('sessionBrief', options => { config.push(options); return {}; });
  await data.selectSession('aaaa1111');
  const slide = window.document.createElement('div');
  window.document.body.append(slide);
  INLINE.render(0, slide);
  const dropped = [];
  const unrelated = { drop: () => dropped.push('unrelated') };
  const source = { drop: () => dropped.push('source'), el: window.document.createElement('div') };
  const child = { drop: () => dropped.push('child') };
  window.swipeDeck.stack = [unrelated, source, child];
  config[0].onOpen(source);
  data.clear();
  assert.deepEqual(dropped, ['child', 'source']);
  const delayed = { drop: () => dropped.push('delayed') };
  config[0].onOpen(delayed);
  assert.deepEqual(dropped, ['child', 'source', 'delayed'], 'a late source open cannot revive stale results');
  Alpine.destroyTree(slide); slide.remove();
});

test('Activity-only metadata matches belong to their original query and never widen its scope', async () => {
  data.mode = 'sessions'; data.q = 'joined branch title';
  data.sessionExtraQuery = data.q;
  data.sessionExtraIds = ['aaaa1111', 'bbbb2222'];
  data.sessionIds = ['aaaa1111'];
  ANSWER = { hits: [
    { id: 'aaaa1111', day: '2026-10-04', onActivity: true, matchNote: 'Activity details match' },
    { id: 'bbbb2222', day: '2026-10-04', onActivity: true },
  ], total: 2 };
  CALLS = [];
  await data.run();
  assert.deepEqual(j(CALLS.find(c => c[0] === 'sessions')[1].includeIds), ['aaaa1111', 'bbbb2222']);
  assert.deepEqual(j(data.hits.map(h => h.id)), ['aaaa1111']);
  assert.match(data.sessionRowNote(data.hits[0]), /Activity details match/);
  data.sessionCounts = { aaaa1111: { occurrences: 0, exchanges: 0 } };
  assert.match(data.sessionRowNote(data.hits[0]), /Activity details match/);
  assert.deepEqual(j(shell.searchSeed.sessionExtraIds), ['aaaa1111', 'bbbb2222']);
  data.q = 'another query';
  CALLS = [];
  await data.run();
  assert.deepEqual(j(CALLS.find(c => c[0] === 'sessions')[1].includeIds), []);
  assert.deepEqual(j(data.sessionIds), ['aaaa1111'], 'editing text retains the independent Activity scope');
});
