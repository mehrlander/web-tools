// alpineComponents/quick-find.js — logic tests for the sidebar finder's lane
// dispatcher: the #digits PR lane (open-repo hits first), the @ repo-then-file
// walk (repo choice, folder completion, dir filtering, whole-tree fuzzy),
// pasted addresses resolving exactly with no suggestions, the h: policy lane
// and the Policies, Agents, Skills, Inquiries, Tasks and User calls headings,
// the ? guide and its "How search works" row, the session-id and commit lanes, the plain lane
// (repos, views, cached file names with the estate-wide gate, PR titles), the
// +prefix and floor jot lanes, the Lists group and list: lane, the branch hit's open-branch-detail event, and
// the jot write's fresh-read append. Driven over a fake GH and a stubbed
// shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, makeWindow, startAlpine, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';

const REGISTRY = 'me/registry';

let FILES = {};    // "<path>" -> parsed JSON served from the registry
let SAVES = [];    // every save call: { repo, path, value, message }
let TREES = {};    // "<repo>" -> [blob paths] served from git/trees
let TEXTS = {};    // "<repo>:<path>" -> raw text served from any repo
let LISTINGS = {}; // "<repo>" -> [file names] served from contents/lists
let COMMITS = {};  // "<repo>" -> { name: { sha, commit: { message, author } } } served from commits/<sha>

class FakeGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  async get(name) {
    if (this.repo === REGISTRY && FILES[name] instanceof Error) throw FILES[name];
    if (this.repo === REGISTRY && FILES[name]) return { text: JSON.stringify(FILES[name]) };
    if (TEXTS[this.repo + ':' + name]) return { text: TEXTS[this.repo + ':' + name] };
    throw Object.assign(new Error('404'), { status: 404 });
  }
  async req(path) {
    if (path === 'contents/lists') {
      if (!LISTINGS[this.repo]) throw Object.assign(new Error('404'), { status: 404 });
      return LISTINGS[this.repo].map(name => ({ type: 'file', name }));
    }
    const cm = String(path).match(/^commits\/([0-9a-f]+)$/);
    if (cm) {
      const c = Object.values(COMMITS[this.repo] || {}).find(x => x.sha.startsWith(cm[1]));
      if (c) return c;
      throw Object.assign(new Error('404'), { status: 404 });
    }
    if (String(path).startsWith('git/trees/') && TREES[this.repo])
      return { tree: TREES[this.repo].map(p => ({ type: 'blob', path: p })), truncated: false };
    throw Object.assign(new Error('404'), { status: 404 });
  }
  async save(path, value, message) { SAVES.push({ repo: this.repo, path, value, message }); return {}; }
}

const ACTIVITY = {
  repos: {
    'me/tools': {
      defaultBranch: 'main',
      openPRs: [{ number: 12, title: 'Fix the header', draft: true, head: 'claude/header-fix' }],
      // The any-state index the crawl stores beside the open list: a merged PR
      // and a closed-unmerged one, neither of which the open read can see.
      branchPRs: [
        { head: 'claude/header-fix', number: 12, title: 'Fix the header', state: 'open', draft: true, count: 1 },
        { head: 'claude/shipped', number: 9, title: 'Ship the thing', state: 'merged', draft: false, count: 2 },
        { head: 'claude/dropped', number: 7, title: 'A road not taken', state: 'closed', draft: false, count: 1 },
      ],
    },
    'me/home': {
      defaultBranch: 'main',
      openPRs: [{ number: 120, title: 'Drain the pile', draft: false, head: 'claude/drain' }],
      branchPRs: [{ head: 'claude/drain', number: 120, title: 'Drain the pile', state: 'open', draft: false, count: 1 }],
    },
  },
};

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="qf" x-data="quickFind()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = FakeGH;
const shell = {
  REGISTRY_REPO: REGISTRY,
  hasToken: () => true,
  estateRepos: [{ repo: 'me/tools', icon: 'ph-wrench' }, { repo: 'me/home', icon: 'ph-house' }],
  estateNav: [{ view: 'map', label: 'Map', icon: 'ph-compass', go: () => shell._went.push('map') }],
  appNav: [],
  _went: [],
  _searched: [],
  goSearch(opts) { shell._searched.push(opts); },
  goPolicy(id) { shell._went.push('policy:' + id); },
  goMap(tab) { shell._went.push('map:' + tab); },
  goPages() { shell._went.push('pages'); },
  goSessions() { shell._went.push('sessions'); },
  goInquiries() { shell._went.push('inquiries'); },
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/repo-address.js',
  'lib/kits/closing-state.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/session-index.js',
  'lib/kits/file-index.js',
  ...STATE_FILES, 'lib/kits/estate-search.js',
  'lib/kits/lists.js',
  // The views' search prefixes the finder reads (its former VIEW_PREFIXES).
  'lib/kits/view-declarations.js',
  'lib/kits/app-views.js',
  'lib/alpineComponents/quick-find.js',
]);

const data = Alpine.$data(window.document.getElementById('qf'));
// The rows acted on here type into no box: its own case has the real one.
const { seedView } = data;
data.seedView = () => {};

// Alpine data lives in the jsdom realm, so its arrays fail deepEqual's
// prototype check against node-realm literals; round-trip before comparing.
const j = (x) => JSON.parse(JSON.stringify(x));

FILES = { 'state/activity.json': ACTIVITY };
TREES = {
  'me/tools': ['README.md', 'lib/gh-api.js', 'lib/kits/console.js', 'pages/index.html'],
  'me/home':  ['README.md', 'chron/index.md'],
};
await data.ensureActivity();

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('#digits finds PRs by number prefix; bare digits work; # alone lists all', () => {
  data.q = '#12';
  let hits = data.rows.filter(r => r.kind === 'branch');
  assert.deepEqual(j(hits.map(h => h.label.split(' ')[0])), ['#12', '#120']);
  // A PR hit opens as its head branch.
  assert.equal(hits[0].name, 'claude/header-fix');
  data.q = '120';
  hits = data.rows.filter(r => r.kind === 'branch');
  assert.deepEqual(j(hits.map(h => h.repo)), ['me/home']);
  data.q = '#';
  assert.equal(data.rows.filter(r => r.kind === 'branch').length, 2);
});

test('a number finds a MERGED PR, which the open-PR read could not', () => {
  // The gap this lane had: #9 merged last week, its branch is still there, and
  // typing its number used to come back with nothing at all.
  data.q = '#9';
  const [hit] = data.rows.filter(r => r.kind === 'branch');
  assert.equal(hit.label, '#9 Ship the thing');
  assert.equal(hit.sub, 'tools \u00b7 merged');
  assert.equal(hit.icon, 'ph-git-merge');
  // It opens the BRANCH, which is why finding a merged PR is worth anything.
  assert.equal(hit.name, 'claude/shipped');
});

test('a closed-unmerged PR is marked as itself, not as merged', () => {
  data.q = '#7';
  const [hit] = data.rows.filter(r => r.kind === 'branch');
  assert.equal(hit.sub, 'tools \u00b7 closed');
  assert.equal(hit.icon, 'ph-x-circle');
});

test('# alone still lists only what is OPEN', () => {
  // Bare # asks what is in flight. Answering it with every PR the estate ever
  // had would bury the two that are open under the history.
  data.q = '#';
  const hits = data.rows.filter(r => r.kind === 'branch');
  assert.deepEqual(j(hits.map(h => h.label.split(' ')[0]).sort()), ['#12', '#120']);
});

test('an open PR in both lists appears once, from the open row', () => {
  data.q = '#12';
  const hits = data.rows.filter(r => r.kind === 'branch' && r.label.startsWith('#12 '));
  assert.equal(hits.length, 1);
  assert.equal(hits[0].sub, 'tools \u00b7 draft');
});

test('the text lane keeps to open PRs, where three slots compete', () => {
  data.q = 'the';
  const labels = j(data.rows.filter(r => r.kind === 'branch').map(r => r.label));
  assert.ok(labels.includes('#12 Fix the header'));
  assert.ok(!labels.some(l => l.startsWith('#9 ')), 'a merged PR must not crowd the text lane');
});

test('@ lists repos; @frag filters them; picking completes to @repo/', () => {
  data.q = '@';
  let reps = data.rows.filter(r => r.kind === 'complete');
  assert.deepEqual(j(reps.map(r => r.to)), ['@tools/', '@home/']);
  data.q = '@ho';
  reps = data.rows.filter(r => r.kind === 'complete');
  assert.deepEqual(j(reps.map(r => r.to)), ['@home/']);
});

test('@repo/ walks the tree: folders first and completing, files opening, remainder filtering', async () => {
  await data.ensureTree('me/tools');
  data.q = '@tools/';
  let rows = data.rows.filter(r => r.kind === 'complete' || r.kind === 'file');
  // Folders lead (lib/, pages/), then root files.
  assert.deepEqual(j(rows.map(r => r.label)), ['lib/', 'pages/', 'README.md']);
  assert.equal(rows[0].to, '@tools/lib/');
  data.q = '@tools/lib/';
  rows = data.rows.filter(r => r.kind === 'complete' || r.kind === 'file');
  assert.deepEqual(j(rows.map(r => r.label)), ['kits/', 'gh-api.js']);
  assert.equal(rows[1].path, 'lib/gh-api.js');
  data.q = '@tools/lib/gh';
  rows = data.rows.filter(r => r.kind === 'file');
  assert.deepEqual(j(rows.map(r => r.path)), ['lib/gh-api.js']);
});

test('@repo/frag fuzzy-matches the whole tree without a walk', async () => {
  await data.ensureTree('me/tools');
  data.q = '@tools/console';
  const rows = data.rows.filter(r => r.kind === 'file');
  assert.deepEqual(j(rows.map(r => r.path)), ['lib/kits/console.js']);
});

test('a pasted address resolves exactly and suggests nothing', () => {
  data.q = 'me/tools@dev:lib/gh-api.js';
  let hit = data.rows.find(r => r.kind === 'addr');
  assert.deepEqual(j(hit.addr), { repo: 'me/tools', ref: 'dev', path: 'lib/gh-api.js' });
  // Short-repo expansion applies before the colon; the missing ref stays
  // unspecified (RepoAddress's rule: parse honestly, resolve late).
  data.q = 'tools:lib/gh-api.js';
  hit = data.rows.find(r => r.kind === 'addr');
  assert.deepEqual(j(hit.addr), { repo: 'me/tools', ref: '', path: 'lib/gh-api.js' });
  // repo@branch is one exact row, the takeover; no suggestion list rides it.
  data.q = 'home@claude/drain';
  const rows = data.rows.filter(r => r.kind === 'branch');
  assert.equal(rows.length, 1);
  assert.deepEqual(j([rows[0].repo, rows[0].name]), ['me/home', 'claude/drain']);
});

test('plain text matches repos, views, cached file names, and PR titles', async () => {
  data.q = 'home';
  const kinds = data.rows.map(r => r.kind);
  assert.ok(kinds.includes('repo'));
  assert.ok(kinds.includes('jot'));
  data.q = 'map';
  assert.equal(data.rows.find(r => r.kind === 'view').label, 'Map');
  await data.ensureTree('me/tools');
  data.q = 'gh-api';
  const files = data.rows.filter(r => r.kind === 'file');
  assert.deepEqual(j(files.map(f => f.path)), ['lib/gh-api.js']);
  data.q = 'drain the';
  assert.equal(data.rows.find(r => r.kind === 'branch').repo, 'me/home');
});

test('the estate-wide gate: offered while trees are missing, gone once loaded', async () => {
  data.q = 'index';
  assert.ok(data.rows.some(r => r.kind === 'deep'));
  await data.loadAllTrees();
  assert.ok(!data.rows.some(r => r.kind === 'deep'));
  // The pass now sees every repo's tree.
  const repos = data.rows.filter(r => r.kind === 'file').map(f => f.repo);
  assert.ok(repos.includes('me/home'));
});

test('+idea is the explicit jot lane: one row, nothing else', () => {
  data.q = '+try the thing';
  assert.deepEqual(j(data.rows.map(r => r.kind)), ['jot']);
  assert.equal(data.rows[0].text, 'try the thing');
  // The floor is token-gated: signed out, nothing offers to write.
  shell.hasToken = () => false;
  data.q = 'anything';
  assert.ok(!data.rows.some(r => r.kind === 'jot'));
  shell.hasToken = () => true;
});

test('acting on a branch hit dispatches web-tools:open-branch-detail and clears the box', () => {
  const seen = [];
  window.document.addEventListener('web-tools:open-branch-detail', e => seen.push(e.detail));
  data.q = '#12';
  data.act(data.rows[0]);
  assert.deepEqual(j(seen), [{ repo: 'me/tools', name: 'claude/header-fix' }]);
  assert.equal(data.q, '');
  assert.equal(data.open, false);
});

test('acting on a completion rewrites the input instead of acting', () => {
  data.q = '@';
  data.act(data.rows[0]);
  assert.equal(data.q, '@tools/');
});

test('jotThis appends to a fresh read of lists/jot.json with the estate\'s commit-message shape', async () => {
  SAVES = [];
  FILES['lists/jot.json'] = { items: [{ id: 'j1', text: 'earlier', created_at: '2026-01-01T00:00:00Z' }] };
  await data.jotThis('quick idea');
  assert.equal(SAVES.length, 1);
  assert.equal(SAVES[0].path, 'lists/jot.json');
  assert.equal(SAVES[0].value.items.length, 2);
  assert.equal(SAVES[0].value.items[0].text, 'earlier');
  assert.equal(SAVES[0].value.items[1].text, 'quick idea');
  assert.match(SAVES[0].message, /^Jot "quick idea" via Web Tools$/);
});

test('jotThis saves nothing when the pile cannot be read, rather than a pile of one', async () => {
  SAVES = [];
  FILES['lists/jot.json'] = { items: [{ id: 'j1', text: 'earlier', created_at: '2026-01-01T00:00:00Z' }] };
  const real = FakeGH.prototype.get;
  FakeGH.prototype.get = async () => { throw Object.assign(new Error('Load failed'), { status: 0 }); };
  data.q = '';
  try {
    await data.jotThis('lost in transit');
    assert.equal(data.q, '+lost in transit', 'the idea is back in the box');
    data.q = 'typed since'; await data.jotThis('a second one');
    assert.equal(data.q, 'typed since', 'over nothing typed since');
  } finally { FakeGH.prototype.get = real; }
  assert.equal(SAVES.length, 0);
});

test('with every read failing no lane goes on spinning: each says what it could not read', async () => {
  const { get, req, rawText } = FakeGH.prototype, noted = [];
  forgetFiles(window);
  const down = async () => { throw Object.assign(new Error('GitHub Error 502'), { status: 502 }); };
  window.EstateSearch.reset();
  Object.assign(data, { trees_: {}, treeLeft_: {}, act_: {}, _actNext: 0, idx_: null, _idxAsked: false, lists_: null, listsLeft_: null, _listsNext: 0 });
  Object.assign(FakeGH.prototype, { get: down, req: down, rawText: down });
  window.__note = (e, about) => noted.push(about.why);
  const says = (q) => { data.q = q; data.rev_++; return data.sections.flatMap((s) => s.rows).map((r) => (r.spin ? 'SPIN ' : '') + r.label).join('\n'); };
  try {
    assert.match(says('@tools/'), /SPIN Loading/, 'before the read there is nothing else to say');
    await Promise.all([data.ensureActivity(), data.ensureIndex(), data.ensureLists(), data.ensureTree('me/tools')]);
    await data.ensureTree('me/tools');
    for (const [q, said] of [['@tools/', /files of tools could not be read/], ['skill:', /index of file names could not be read/],
      ['list:', /could not be read/i], ['#12', /Pull requests could not be read/], ['header', /Pull requests could not be read/]]) {
      assert.match(says(q), said, q); assert.doesNotMatch(says(q), /SPIN/, q);
    }
    assert.equal(noted.filter((w) => /no file of me\/tools/.test(w)).length, 1, 'a second key is not a second failure');
    shell.hasToken = () => false;
    data.trees_ = {}; data.treeLeft_ = {}; data.idxLeft_ = ''; data.lists_ = data.listsLeft_ = data.idx_ = null;
    for (const q of ['@tools/', 'skill:', 'list:']) { assert.match(says(q), /needs a GitHub token/, q); assert.doesNotMatch(says(q), /SPIN/, q); }
  } finally {
    Object.assign(FakeGH.prototype, { get, req }); if (rawText) FakeGH.prototype.rawText = rawText; else delete FakeGH.prototype.rawText;
    shell.hasToken = () => true; delete window.__note;
    window.EstateSearch.reset();
    Object.assign(data, { _actNext: 0, _idxAsked: false, _listsNext: 0 });
    await Promise.all([data.ensureActivity(), data.ensureLists(), data.ensureTree('me/tools')]);
    data.rev_++;
  }
});

test('the last words asked for are the ones answered, however late an earlier search ends', async () => {
  const { sessions } = window.EstateSearch, go = {};
  window.EstateSearch.sessions = ({ q }) => new Promise((r) => { go[q] = () => r({ hits: Array.from({ length: 40 }, (_, i) => ({ id: q + i, day: '2026-08-02', ask: q })) }); });
  try {
    const first = data.searchSessions('one'), second = data.searchSessions('two');
    await until(() => go.one && go.two, 'both searches');
    go.two(); await second; go.one(); await first;
    assert.equal(data.sess_.q, 'two');
    data.q = 'session:two';
    const sec = data.sections.find((s) => s.id.startsWith('view-'));
    assert.equal(sec.total, 40, 'the heading counts every session');
    const n = shell._searched.length;
    data.act(sec.rows.find((r) => r.label === '10 more in the floor panel'));
    assert.deepEqual(j(shell._searched.splice(n)), [{ q: 'two', group: 'sessions' }]);
  } finally { window.EstateSearch.sessions = sessions; data.sess_ = null; }
});

test('a folder of many files says how many, with a row to the rest', () => {
  const was = data.trees_;
  data.trees_ = { 'me/tools': { paths: Array.from({ length: 50 }, (_, i) => 'lib/f' + String(i).padStart(2, '0') + '.js') } };
  data.q = '@tools/lib/';
  const [sec] = data.sections, n = shell._searched.length;
  assert.deepEqual([sec.total, sec.rows.length], [50, 9]);
  data.act(sec.rows.at(-1));
  assert.deepEqual(j(shell._searched.splice(n)), [{ q: '', group: 'files', repo: 'me/tools', path: 'lib' }]);
  data.trees_ = was;
});

test('the content and session gates appear on plain queries of three characters or more', () => {
  data.q = 'gz';
  assert.ok(!data.rows.some(r => r.kind === 'code-gate'));
  data.q = 'gzip';
  assert.ok(data.rows.some(r => r.kind === 'code-gate'));
  assert.ok(data.rows.some(r => r.kind === 'sess-gate'));
});

test('a plain query that merely ends in digits stays in the plain lane, not the PR lane', () => {
  data.q = 'abc12';
  assert.equal(data.sections.some(s => s.id === 'prs'), false);
  assert.ok(data.rows.some(r => r.kind === 'code-gate'));
  data.q = 'release 120';
  assert.equal(data.rows.some(r => r.kind === 'branch' && r.label.startsWith('#120')), false);
});

test('the words gate opens the floor panel\'s Files group with the query carried over', () => {
  data.q = 'gzip';
  const gate = data.rows.find(r => r.kind === 'code-gate');
  assert.equal(gate.label, 'Words in files');
  data.act(gate);
  assert.deepEqual(j(shell._searched), [{ q: 'gzip', group: 'files' }]);
  assert.equal(data.q, '');
});

test('Enter on a plain query lists it in the floor panel: the row heading the answer', () => {
  data.q = 'gzip';
  assert.equal(data.rows[0].kind, 'floor');
  assert.equal(data.rows[0].label, 'List results in the floor panel');
  shell._searched.length = 0;
  data.go();
  assert.deepEqual(j(shell._searched), [{ q: 'gzip', group: '' }], 'no group keeps the one the panel shows');
  assert.equal(data.q, '');
  assert.equal(data.open, false);
});

test('the empty box drops down the search groups, and a pick opens the floor on it', async () => {
  window.SearchGroups ??= { GROUPS: [{ key: 'files', label: 'Files', icon: 'ph-file', covers: 'c1' }, { key: 'chats', label: 'Chats', icon: 'ph-chats', covers: 'c2' }] };
  data.q = '';
  data.onFocus();
  assert.equal(data.open, true);
  assert.deepEqual(j(data.sections.map(s => s.id)), ['groups']);
  assert.deepEqual(j(data.rows.map(r => r.group)), j(window.SearchGroups.GROUPS.map(g => g.key)));
  await Alpine.nextTick();
  assert.equal(Alpine.store('finder').open, true, 'the sidebar list steps aside for the dropdown');
  shell._searched.length = 0;
  data.act(data.rows.find(r => r.group === 'chats'));
  assert.deepEqual(j(shell._searched), [{ group: 'chats' }]);
  assert.equal(data.open, false);
  assert.deepEqual(j(data.sections), []);
});

test('searchSessions answers from the index and hits open via web-tools:open-session', async () => {
  // The lane reads monthly index shards now, not the records. The fixture is
  // built with the shipping kit so this drives the real encoder.
  const X = window.SessionIndex;
  FILES['state/sessions.json'] = { rows: [
    { id: 'aaaa1111', day: '2026-08-02', ask: 'wayback urls' },
    { id: 'bbbb2222', day: '2026-08-05', ask: 'other work' },
  ] };
  FILES['state/sessions-index/2026-08.json'] = X.buildShard({
    aaaa1111: X.tokens('Can you use this api for the wayback urls? the archive prefix query'),
    bbbb2222: X.tokens('other work · nothing here'),
  });
  data.q = 'archive prefix';
  await data.searchSessions('archive prefix');
  const hits = data.rows.filter(r => r.kind === 'session');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'aaaa1111');
  // The index holds terms, not text, so a match on the conversation has no
  // fragment to quote and the note says which side answered instead.
  assert.equal(hits[0].note, 'said in the conversation');
  // The clear row heads the results and dismisses them without touching q,
  // so retyping the query cannot resurrect stale hits unasked.
  const head = data.rows.find(r => r.kind === 'clear');
  assert.match(head.label, /1 session hit/);
  const seen = [];
  window.document.addEventListener('web-tools:open-session', e => seen.push(e.detail));
  data.act(hits[0]);
  assert.deepEqual(j(seen), [{ id: 'aaaa1111', day: '2026-08-02', find: 'archive prefix' }]);
  assert.equal(data.q, '');
  data.q = 'archive prefix';
  data.act(data.rows.find(r => r.kind === 'clear'));
  assert.equal(data.sess_, null);
  assert.ok(data.rows.some(r => r.kind === 'sess-gate'));
});

// ── The file index and the grouped answer ──────────────────────────────────
// The registry's state/files.json (lib/kits/file-index.js) feeds the file lane
// for every estate repo at once. Each test arms it and the last one disarms it,
// so the tree-fallback tests above keep the world they were written for.

async function armIndex(repos) {
  FILES['state/files.json'] = { generatedAt: '2026-10-01T00:00:00Z', repos };
  window.EstateSearch.reset();
  data._idxAsked = false;
  await data.ensureIndex();
}

test('with an index, file names come from every estate repo, under a Files heading, with no gate', async () => {
  await armIndex({
    'me/tools': { sha: '1', dirs: { 'data/design': ['content.csv'] } },
    'me/home': { sha: '2', dirs: { 'app/lifecycle': ['DESIGN.md'], '': ['design-notes.md'] } },
    // Not an estate member here (hidden, say): the index holds it, the finder
    // does not show it.
    'me/secret': { sha: '3', dirs: { '': ['design.txt'] } },
  });
  data.q = 'design';
  const files = data.sections.find(s => s.id === 'files');
  assert.equal(files.title, 'Files');
  assert.deepEqual(j(files.rows.map(r => r.repo + ':' + r.path)),
    ['me/home:app/lifecycle/DESIGN.md', 'me/home:design-notes.md', 'me/tools:data/design/content.csv']);
  assert.equal(files.total, 3);
  assert.equal(data.rows.some(r => r.kind === 'deep'), false, 'the index replaces the every-repo tap');
});

test('the headings come in reading order, and only where a lane found something', async () => {
  data.q = 'design';
  assert.deepEqual(j(data.sections.map(s => s.id)), ['floor', 'files', 'further', 'jot', 'about']);
  data.q = 'home';
  assert.deepEqual(j(data.sections.map(s => s.id)).slice(0, 2), ['floor', 'repos']);
  assert.equal(data.sections[1].title, 'Repos');
  data.q = 'map';
  assert.equal(data.sections[1].title, 'Views');
});

test('a long answer shows six, then "+N more" opens thirty, then the floor panel takes the rest', async () => {
  const many = Array.from({ length: 40 }, (_, i) => 'note-' + String(i).padStart(2, '0') + '.md');
  await armIndex({ 'me/tools': { sha: '1', dirs: { notes: many } } });
  data.q = 'note';
  let files = data.sections.find(s => s.id === 'files');
  assert.equal(files.total, 40);
  assert.equal(files.rows.filter(r => r.kind === 'file').length, 6);
  const more = files.rows.find(r => r.kind === 'more');
  assert.equal(more.label, '34 more');
  data.act(more);
  files = data.sections.find(s => s.id === 'files');
  assert.equal(files.rows.filter(r => r.kind === 'file').length, 30);
  const all = files.rows.find(r => r.kind === 'search-names');
  assert.equal(all.label, 'All 40 in the floor panel');
  shell._searched.length = 0;
  data.act(all);
  assert.deepEqual(j(shell._searched), [{ q: 'note', group: 'files' }]);
});

test('a folder the index holds as a count answers as the folder, and lists in the floor panel', async () => {
  await armIndex({ 'me/tools': { sha: '1', dirs: { 'bills/texts': 2997 } } });
  data.q = 'texts';
  const row = data.rows.find(r => r.kind === 'folder');
  assert.equal(row.sub, 'tools · 2,997 files');
  shell._searched.length = 0;
  data.act(row);
  assert.deepEqual(j(shell._searched), [{ q: '', group: 'files', repo: 'me/tools', path: 'bills/texts' }]);
});

test('the finder store says when results show, so the sidebar list can step aside', async () => {
  data.q = 'texts';
  await Alpine.nextTick();
  assert.equal(Alpine.store('finder').open, true);
  data.q = '';
  await Alpine.nextTick();
  assert.equal(Alpine.store('finder').open, false);
});

// ── Recognized kinds: policies, skills, inquiries ──────────────────────────────
// The hub is the finder's default, mehrlander/web-tools, made an estate member
// for these tests so the index scope admits it.

const HUB = 'mehrlander/web-tools';
const POLICY_DOC = [
  '# House policies', '', '## Writing', '',
  '### No em dashes · `h:dash`', '', 'Join ideas with a colon.', '',
  '### Take it with salt · `h:salt` · `h:grain`', '', 'Hedge.', '',
  '## Showing', '', '### Showing · `h:show`', '',
].join('\n');

const OWN = shell.estateRepos;
async function armPolicies() {
  shell.estateRepos = OWN.concat({ repo: HUB, icon: 'ph-wrench' }, { repo: REGISTRY, icon: 'ph-shield' });
  TEXTS[HUB + ':docs/house-policies.md'] = POLICY_DOC;
  await armIndex({
    [HUB]: { sha: '1', dirs: {
      'plugins/h/skills/salt': ['SKILL.md'], 'plugins/h/skills/dash': ['SKILL.md'],
      'skills/salt-water': ['SKILL.md', 'notes.md'],
      'tracker/tasks': ['salt-the-roads-ab12cd.md'], docs: ['salted.md'],
      'skills/agents': ['salt-critic.md'] } },
    [REGISTRY]: { sha: '4', dirs: { 'user-calls': ['ab12cd34-salt-wording.json'],
      'tracker/inquiries': ['salt-or-sand-x1y2z3.md'],
      'tracker/inquiries/materials': ['salt-notes.md'] } },
  });
  data._polAsked = false; data.pol_ = null;
  await data.ensurePolicies();
}

test('h: lists every policy, h:frag narrows by name, and a row opens the policy', async () => {
  await armPolicies();
  data.q = 'h:';
  assert.deepEqual(j(data.sections.map(s => s.id)), ['policies']);
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => r.label)), ['h:dash', 'h:salt', 'h:show']);
  data.q = 'h:sa';
  const rows = data.rows.filter(r => r.kind === 'policy');
  assert.deepEqual(j(rows.map(r => [r.label, r.sub])), [['h:salt', 'Take it with salt']]);
  // A second name finds the entry under its first, and the slash form reads the same.
  data.q = '/h:grain';
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => r.id)), ['salt']);
  shell._went.length = 0;
  data.act(data.rows[0]);
  assert.deepEqual(j(shell._went), ['policy:salt']);
  assert.equal(data.q, '');
});

test('a bare h lists every policy, under the repos it matches', () => {
  data.q = 'h';
  assert.deepEqual(j(data.sections.map(s => s.id)).slice(0, 3), ['floor', 'repos', 'policies']);
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => r.label)), ['h:dash', 'h:salt', 'h:show']);
  // No other single letter does.
  data.q = 's';
  assert.equal(data.rows.some(r => r.kind === 'policy'), false);
});

test('h: with a name that matches nothing still offers the Policy tab', () => {
  data.q = 'h:zzz';
  assert.deepEqual(j(data.rows.map(r => r.kind)), ['policies-tab']);
  shell._went.length = 0;
  data.act(data.rows[0]);
  assert.deepEqual(j(shell._went), ['map:policy']);
});

test('a plain name answers under Policies, Skills and Files, each hit under one heading', () => {
  data.q = 'salt';
  const by = Object.fromEntries(data.sections.map(s => [s.id, s]));
  assert.deepEqual(j(data.sections.map(s => s.id)),
    ['floor', 'policies', 'agents', 'skills', 'inquiries', 'calls', 'files', 'further', 'jot', 'about']);
  assert.deepEqual(j(by.policies.rows.map(r => r.label)), ['h:salt']);
  // The policy's generated skill file is the policy, so no other heading lists it.
  assert.deepEqual(j(by.skills.rows.map(r => [r.label, r.path])), [['salt-water', 'skills/salt-water/SKILL.md']]);
  // A leftover task file has no heading of its own: it is a file like any other.
  assert.equal(by.tasks, undefined);
  assert.deepEqual(j(by.files.rows.map(r => r.path)).sort(),
    ['docs/salted.md', 'skills/salt-water/notes.md', 'tracker/inquiries/materials/salt-notes.md', 'tracker/tasks/salt-the-roads-ab12cd.md']);
  assert.equal(by.files.total, 4);
  // A hub skill opens its card on the Map's Skills tab, not the file.
  assert.equal(by.skills.rows[0].kind, 'go');
});

test('a policy answers to a word of its title', () => {
  data.q = 'em dash';
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => r.label)), ['h:dash']);
});

test('before the policy doc is read, the file index names the policies', () => {
  const held = data.pol_;
  data.pol_ = null; data.rev_++;
  data.q = 'h:sa';
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => [r.label, r.sub])), [['h:salt', '']]);
  data.pol_ = held; data.rev_++;
});

test('an address-shaped query that names nothing is read as plain text', () => {
  data.q = 'nosuch:thing';
  assert.equal(data.rows.some(r => r.kind === 'addr'), false);
  assert.ok(data.rows.some(r => r.kind === 'code-gate'));
  assert.ok(data.rows.some(r => r.kind === 'jot'));
});

test('with no index the lane falls back to cached trees and the tap gate', async () => {
  delete FILES['state/files.json'];
  window.EstateSearch.reset();
  data._idxAsked = false;
  await data.ensureIndex();
  assert.equal(data.idx_, false);
  data.trees_ = {};
  await data.ensureTree('me/tools');
  data.q = 'gh-api';
  assert.ok(data.rows.some(r => r.kind === 'file' && r.path === 'lib/gh-api.js'));
  assert.ok(data.rows.some(r => r.kind === 'deep'));
});

test('agents, inquiries and user calls get their own headings; an inquiry opens its view', async () => {
  await armPolicies();
  data.q = 'salt';
  const by = Object.fromEntries(data.sections.map(s => [s.id, s]));
  assert.deepEqual(j(by.agents.rows.map(r => r.label)), ['salt-critic']);
  assert.deepEqual(j(by.inquiries.rows.map(r => r.label)), ['salt-or-sand-x1y2z3']);
  assert.deepEqual(j(by.calls.rows.map(r => r.label)), ['ab12cd34-salt-wording']);
  // An inquiry's materials are files, not inquiries.
  assert.ok(by.files.rows.some(r => r.path === 'tracker/inquiries/materials/salt-notes.md'));
  const went = [];
  shell.goInquiries = (o) => went.push(o);
  data.act(by.inquiries.rows[0]);
  assert.deepEqual(j(went), [{ item: 'salt-or-sand-x1y2z3' }]);
});

test('each kind opens where it is kept: a hub agent or skill on its Map tab, a call in Calls', async () => {
  await armPolicies();
  const went = [];
  shell.goMapItem = (tab, id) => went.push(['map', tab, id]);
  shell.goWaiting = (id) => went.push(['calls', id]);
  data.q = 'salt';
  const by = Object.fromEntries(data.sections.map(s => [s.id, s]));
  for (const id of ['agents', 'skills', 'calls']) {
    assert.equal(by[id].rows[0].kind, 'go', id);
    data.act(by[id].rows[0]);
  }
  assert.deepEqual(j(went), [['map', 'agents', 'salt-critic'], ['map', 'skills', 'salt-water'],
                             ['calls', 'ab12cd34-salt-wording']]);
});

test('a skill or agent another repo commits, which no Map roster may hold, opens as its file', async () => {
  await armPolicies();
  const held = data.idx_;
  await armIndex({ ...held.repos, 'me/tools': { sha: '9', dirs: {
    '.claude/skills/salt-lick': ['SKILL.md'], '.claude/agents': ['salt-reader.md'],
    'archive/skills/salt-old': ['SKILL.md'] } } });
  data.q = 'salt';
  const by = Object.fromEntries(data.sections.map(s => [s.id, s]));
  const kindOf = (sec, label) => by[sec].rows.find(r => r.label === label)?.kind;
  assert.equal(kindOf('skills', 'salt-lick'), 'file');
  assert.equal(kindOf('agents', 'salt-reader'), 'file');
  // An archived skill outside the hub is not a retired card either.
  assert.equal(kindOf('skills', 'salt-old'), 'file');
  assert.equal(kindOf('skills', 'salt-water'), 'go');
  await armIndex(held.repos);
});

test('a file opens in the reader deck over the current view; the deck offers the Files view', async () => {
  const opened = [], browsed = [];
  const handle = { closed: 0, close() { this.closed++; } };
  window.swipeDeck = { top: () => null, open: (o) => { opened.push(o); return handle; }, drill: () => { throw new Error('no parent'); } };
  shell.ensureBrowser = async (repo, ref) => browsed.push(['browse', repo, ref]);
  shell.openFile = (path) => browsed.push(['open', path]);
  await data.openAddr({ repo: 'me/tools', ref: '', path: 'docs/notes.md' });
  assert.equal(opened.length, 1);
  assert.deepEqual(j([opened[0].title, opened[0].subtitle, opened[0].count]), ['notes.md', 'tools · docs', 1]);
  assert.match(opened[0].link.href, /me\/tools\/blob\/HEAD\/docs\/notes\.md$/);
  assert.deepEqual(browsed, []);
  // The header action closes the deck and opens the Files view on the file.
  opened[0].actions[0].onClick();
  await new Promise(r => setTimeout(r, 0));
  assert.equal(handle.closed, 1);
  assert.deepEqual(j(browsed), [['browse', 'me/tools', null], ['open', 'docs/notes.md']]);
  // An address that names no ref is read where GitHub's own default branch is.
  const { get } = FakeGH.prototype, asked = [];
  window.Alpine.data('viewer', () => ({}));
  // own way: the one read of this case, stopped so that only its ref is seen
  FakeGH.prototype.get = async function (p) { asked.push(this.ref + ':' + p); throw new Error('stop'); };
  opened[0].render(0, window.document.body.appendChild(window.document.createElement('div')));
  await until(() => asked.length, 'the read');
  FakeGH.prototype.get = get;
  assert.deepEqual(asked, ['HEAD:docs/notes.md']);
  // A file the reader has no mode for goes straight to the Files view.
  browsed.length = 0;
  await data.openAddr({ repo: 'me/tools', ref: 'dev', path: 'fonts/Inter.woff2' });
  assert.equal(opened.length, 1);
  assert.deepEqual(j(browsed), [['browse', 'me/tools', 'dev'], ['open', 'fonts/Inter.woff2']]);
  // With no deck kit the Files view is the fallback for every file.
  browsed.length = 0;
  delete window.swipeDeck;
  await data.openAddr({ repo: 'me/tools', ref: '', path: 'docs/notes.md' });
  assert.deepEqual(j(browsed), [['browse', 'me/tools', null], ['open', 'docs/notes.md']]);
});

test('? lists the lanes and the search groups from the tables that drive the box', () => {
  data.q = 'salt';
  const about = data.rows.find(r => r.key === 'about');
  assert.equal(about.label, 'How search works');
  // The footer is no group's row: it rides apart, pinned under them all.
  assert.deepEqual(j(data.footRows.map(r => r.key)), ['about']);
  assert.ok(!data.sections.some(s => s.title === 'Keep'));
  data.act(about);
  assert.equal(data.q, '?');
  assert.deepEqual(j(data.sections.map(s => s.id)), ['guide-lanes', 'guide-views', 'guide-kinds', 'guide-keys', 'guide-further']);
  assert.equal(data.sections.find(s => s.id === 'guide-kinds').title, 'Search groups');
  const kinds = data.sections.find(s => s.id === 'guide-kinds').rows.map(r => r.label);
  assert.deepEqual(j(kinds), ['Repos', 'Views', 'Lists', 'Policies', 'Agents', 'Skills', 'Inquiries', 'User calls', 'Files', 'Pull requests']);
  assert.ok(data.sections.find(s => s.id === 'guide-lanes').rows.some(r => r.label === 'list:'));
  // A short lane row types its prefix, so the guide is also a launcher.
  data.act(data.rows.find(r => r.label === 'h:'));
  assert.equal(data.q, 'h:');
});

test('an id-shaped query names its session: short id, Codex thread prefix, claude.ai link', async () => {
  window.EstateSearch.reset();
  FILES['state/sessions.json'] = {
    rows: [
      { id: '3485aecb', day: '2026-11-30', title: 'Docs tab worker', agent: 'https://claude.ai/code/session_01AbCdEf' },
      { id: '85faa92e37d6379a', day: '2026-10-20', title: 'Explore a home laptop hub',
        capture: { sources: { history: { projection: { thread_id: '01a15a0d-7768-72f0-9be4-c2d7bf26bbb8' } } } } },
    ],
    capped: { 'sessions/2026/09/2026-09-04-cafe1234.json': 'a'.repeat(40) },
  };
  for (const [q, want] of [['3485aecb', '3485aecb'], ['01a15a0d', '85faa92e37d6379a'],
                           ['https://claude.ai/code/session_01AbCdEf', '3485aecb'], ['cafe1234', 'cafe1234']]) {
    data.q = q;
    await data.lookupSession(q);
    const sec = data.sections[0];
    assert.equal(sec.id, 'session-ids', q);
    assert.deepEqual(j(sec.rows.map(r => r.id)), [want], q);
  }
  const went = [];
  const on = (e) => went.push(e.detail);
  window.document.addEventListener('web-tools:open-session', on);
  data.q = '3485aecb'; await data.lookupSession('3485aecb');
  data.act(data.sections[0].rows[0]);
  window.document.removeEventListener('web-tools:open-session', on);
  assert.deepEqual(j(went.map(d => [d.id, d.day])), [['3485aecb', '2026-11-30']]);
  // Bare digits stay the PR lane's.
  data.q = '20261130'; data.onInput();
  assert.notEqual(data.sid_?.q, '20261130', 'and look up no session');
  assert.notEqual(data.sections[0]?.id, 'session-ids');
});

test('a sha offers a commit tap that finds the commit in every repo and its session', async () => {
  window.EstateSearch.reset();
  FILES['state/sessions.json'] = { rows: [
    { id: '3485aecb', day: '2026-11-30', title: 'Docs tab worker', agent: 'https://claude.ai/code/session_01AbCdEf' },
  ] };
  COMMITS = {
    'me/tools': { a: { sha: '1b65a1985' + '0'.repeat(31), commit: { author: { name: 'Claude', date: '2026-12-01T18:22:00Z' },
      message: 'Calls: Release for held docs\n\nCo-Authored-By: Claude Opus 5.5 <x>\nClaude-Session: https://claude.ai/code/session_01AbCdEf' } } },
    'me/home': { b: { sha: '729ffa234' + '0'.repeat(31), commit: { author: { name: 'mehrlander', date: '2026-12-01T06:10:00Z' },
      message: 'Apply approved Home workspace lookup\n\nCo-Authored-By: Codex <codex@openai.com>' } } },
  };
  data.q = '1b65a198';
  const gate = data.rows.find(r => r.kind === 'commit-gate');
  assert.equal(gate.label, 'Commit 1b65a198');
  await data.lookupCommit('1b65a198');
  const hit = data.sections.find(s => s.id === 'commits').rows[0];
  assert.deepEqual(j([hit.label, hit.kind, hit.id, hit.note]),
    ['tools@1b65a1985', 'session', '3485aecb', 'Calls: Release for held docs']);
  // A Codex commit names no session, and says why.
  data.q = '729ffa234';
  await data.lookupCommit('729ffa234');
  const cx = data.sections.find(s => s.id === 'commits').rows[0];
  assert.deepEqual(j([cx.label, cx.sub, cx.kind]), ['home@729ffa234', 'no session trailer', 'url']);
  assert.match(cx.note, /Codex/);
  // A Codex commit that carries its thread id opens the session it names.
  FILES['state/sessions.json'].rows.push({ id: '9d365e288838c653', day: '2026-11-30', title: 'Apply home wording',
    capture: { sources: { history: { projection: { thread_id: '01a22e7d-9ed7-7701-9faf-d230ae76daa9' } } } } });
  window.EstateSearch.reset();
  COMMITS['me/home'].c = { sha: 'c0de1234' + '0'.repeat(32), commit: { author: { name: 'mehrlander', date: '2026-12-02T01:00:00Z' },
    message: 'Apply wording\n\nCo-Authored-By: Codex <codex@openai.com>\nCodex-Session: 01a22e7d-9ed7-7701-9faf-d230ae76daa9' } };
  data.q = 'c0de1234';
  await data.lookupCommit('c0de1234');
  const cs = data.sections.find(s => s.id === 'commits').rows[0];
  assert.deepEqual(j([cs.kind, cs.id]), ['session', '9d365e288838c653']);
  // A sha no repo has says so.
  data.q = 'abcdef1';
  await data.lookupCommit('abcdef1');
  assert.equal(data.sections.find(s => s.id === 'commits').rows[0].label, 'No repo has this commit');
  COMMITS = {};
});

test('kind: lists every file of that kind, narrows by name, and offers the kind\'s own view', async () => {
  await armPolicies();
  const went = [];
  shell.goMap = (tab) => went.push('map:' + tab);
  data.q = 'skill:';
  const skills = data.sections.find(s => s.id === 'skills');
  // The policy's generated skill file is the policy's, not a skill's.
  assert.deepEqual(j(skills.rows.filter(r => !r.dim).map(r => r.label)), ['salt-water']);
  assert.equal(data.sections.length, 1, 'the kind lane answers alone');
  data.act(skills.rows.find(r => r.label === 'All skills'));
  assert.deepEqual(went, ['map:skills']);
  data.q = 'agents:salt';
  assert.deepEqual(j(data.sections[0].rows.filter(r => !r.dim).map(r => [r.label, r.kind])), [['salt-critic', 'go']]);
  data.q = 'agent:nomatch';
  assert.deepEqual(j(data.sections[0].rows.map(r => r.label)), ['All agents']);
  data.q = 'call:';
  assert.deepEqual(j(data.sections[0].rows.map(r => r.label)), ['ab12cd34-salt-wording', 'All user calls']);
  data.q = 'inquiry:';
  assert.equal(data.sections[0].rows[0].kind, 'go', 'an inquiry opens its view');
  data.q = 'policy:sa';
  assert.deepEqual(j(data.rows.filter(r => r.kind === 'policy').map(r => r.label)), ['h:salt']);
});

// ── The Lists group ────────────────────────────────────────────────────────
async function armLists() {
  const HUB = 'mehrlander/web-tools';
  FILES['lists/to-do.json'] = { items: [{ id: 't1', text: 'renew the peeves page' }] };
  FILES['lists/jot.json'] = { items: [{ id: 'j1', text: 'a jot about nothing' }] };
  FILES['lists/aphorisms.json'] = { title: 'Aphorisms', icon: 'quotes', items: [{ id: 'a1', text: 'Peeves are cheap; fixes are dear' }] };
  // Finds sits in the folder but the floor panel's Finds page draws it; autocorrect has no title.
  FILES['lists/finds.json'] = { title: 'Finds', items: [{ id: 'f1', text: 'peeves finds' }] };
  FILES['lists/autocorrect.json'] = { items: [{ id: 'x', text: 'peeves' }] };
  LISTINGS[REGISTRY] = ['to-do.json', 'jot.json', 'aphorisms.json', 'finds.json', 'autocorrect.json'];
  LISTINGS[HUB] = ['peeves.json'];
  TEXTS[HUB + ':lists/peeves.json'] = JSON.stringify({ title: 'Peeves', icon: 'prohibit',
    items: [{ id: 'P01', text: 'Documentation bloat' }, { id: 'P02', text: 'Hedging' }] });
  data._listsNext = 0;
  await data.ensureLists();
}

test('a list answers by title above the items that hold the query, and opens its tab', async () => {
  await armLists();
  data.q = 'peeves';
  const lists = data.sections.find(s => s.id === 'lists');
  assert.equal(lists.title, 'Lists');
  assert.deepEqual(j(lists.rows.map(r => r.label)),
    ['Peeves', 'Peeves are cheap; fixes are dear', 'renew the peeves page']);
  assert.deepEqual(j(lists.rows.map(r => r.sub)), ['2 items', 'Aphorisms', 'To-do']);
  assert.equal(lists.rows[0].icon, 'ph-prohibit');
  // Finds is the floor panel's, and a file with no title is not a list.
  assert.ok(!lists.rows.some(r => /finds/.test(r.label) || r.label === 'peeves'));
  // Lists come right after Repos and Views, before the file groups, under
  // the floor row Enter takes.
  assert.equal(data.sections[1].id, 'lists');
  const went = [];
  shell.goLists = (tab) => went.push(tab);
  data.act(lists.rows[0]);
  data.q = 'peeves';
  data.act(data.sections.find(s => s.id === 'lists').rows[2]);
  assert.deepEqual(went, ['peeves', 'to-do']);
});

test('the owner\'s own prompts and questions answer by their words, and open at the turn or in the floor panel', async () => {
  FILES['lists/prompts.json'] = { title: 'Prompts', icon: 'chat-text', items: [
    { session: 'd2c10576', created_at: '2026-12-26T23:57:12.221Z', text: 'Go ahead with the workbook' },
    { session: '8873f981', created_at: '2026-12-26T23:54:27.723Z', text: 'Go ahead with the workbook' }] };
  FILES['lists/questions.json'] = { title: 'Questions', icon: 'seal-question', items: [
    { id: 'q-1', session: 'd2c10576', created_at: '2026-12-26T23:52:55.134Z', text: 'Is the workbook in?' }] };
  await armLists();
  LISTINGS[REGISTRY].push('prompts.json', 'questions.json');
  data._listsNext = 0;
  await data.ensureLists();
  const went = [], rows = () => data.sections.find(s => s.id === 'lists').rows;
  Object.assign(shell, { openLinkRoute: (r) => went.push(r.href), _fabData: () => ({ openFloor: (tab) => went.push(tab) }) });
  try {
    data.q = 'the workbook';
    assert.deepEqual(j(rows().map(r => r.sub)), ['Prompts', 'Prompts', 'Questions']);
    assert.equal(new Set(rows().map(r => r.key)).size, 3, 'the same words sent twice are two rows');
    data.act(rows()[1]);
    data.q = 'list:questions';
    data.act(rows()[0]);
    assert.deepEqual(went, ['?view=sessions&item=8873f981&itemtab=turns&at=2026-12-26T23%3A54%3A27.723Z', 'questions']);
  } finally { delete shell.openLinkRoute; delete shell._fabData; data.q = ''; delete FILES['lists/prompts.json']; delete FILES['lists/questions.json']; }
});

test('list: names every list, list:frag narrows by title then items, and offers the Lists view', async () => {
  await armLists();
  data.q = 'list:';
  const all = data.sections.find(s => s.id === 'lists').rows.map(r => r.label);
  // The built-in lists first, as the Lists view's tabs are, a missing file
  // reading as empty; then the rest by title.
  assert.deepEqual(j(all), ['To-do', 'Jot', 'Pin', 'Snag', 'Aphorisms', 'Peeves', 'All lists']);
  data.q = 'list:aph';
  assert.deepEqual(j(data.sections.find(s => s.id === 'lists').rows.map(r => r.label)), ['Aphorisms', 'All lists']);
  data.q = 'list:hedg';
  assert.deepEqual(j(data.rows.map(r => r.label)), ['Hedging', 'All lists']);
});

test('a list that does not read is named among the results, and read again a minute on', async () => {
  const { now } = window.Date;
  const get = FakeGH.prototype.get, req = FakeGH.prototype.req, limit = () => Object.assign(new Error('403: API rate limit exceeded'), { status: 403 });
  const rows = () => j(data.sections.find(s => s.id === 'lists').rows.map(r => [r.label, r.tip || '']));
  try {
    FakeGH.prototype.get = async function (p) { if (p === 'lists/aphorisms.json' || p === 'lists/to-do.json') throw limit(); return get.call(this, p); };
    await armLists();
    data.q = 'peeves';
    assert.deepEqual(rows(), [['Peeves', ''], ['Could not be read: to-do.json, aphorisms.json', 'lists/to-do.json: GitHub refused the read (403)\nlists/aphorisms.json: GitHub refused the read (403)']]);
    data.q = 'list:';
    assert.deepEqual(rows().map(r => r[0]), ['Jot', 'Pin', 'Snag', 'Peeves', 'Could not be read: to-do.json, aphorisms.json', 'All lists']);
    FakeGH.prototype.get = get;
    await data.ensureLists();
    assert.match(rows()[4][0], /could not be read/i, 'not asked again at the next key');
    window.Date.now = () => now() + 60001;
    await data.ensureLists();
    assert.doesNotMatch(JSON.stringify(rows()), /could not be read/i);
    // A dropped connection has no status; the folder read goes with it.
    FakeGH.prototype.req = async function (p) { if (p === 'contents/lists' && this.repo !== REGISTRY) throw new TypeError('Load failed'); return req.call(this, p); };
    await armLists();
    data.q = 'peeves';
    assert.deepEqual(rows(), [['Peeves are cheap; fixes are dear', ''], ['renew the peeves page', ''], ['Could not be read: lists in web-tools', 'lists in web-tools: the answer was cut short']]);
  } finally { FakeGH.prototype.get = get; FakeGH.prototype.req = req; window.Date.now = now; }
  await armLists();
  data.q = 'peeves';
  assert.equal(rows().length, 3);
  assert.doesNotMatch(JSON.stringify(rows()), /could not be read/i);
});

test('the jot row says what it does, under no Keep heading', async () => {
  data.q = 'peeves';
  const jot = data.sections.find(s => s.id === 'jot');
  assert.equal(jot.title, '');
  assert.equal(jot.rows[0].label, 'Add "peeves" to Jot');
  assert.equal(jot.rows[0].text, 'peeves');
});

// ── Views by prefix (inquiry view-search-9l12tr, question 4) ────────────────

// Replace seedView for one case, recording what it was asked to type. An
// earlier case replaced goMap with its own recorder, so the shared one is put
// back too.
function spySeed() {
  shell.goMap = (tab) => shell._went.push('map:' + tab);
  const seeded = [];
  const was = data.seedView;
  data.seedView = (q) => seeded.push(q);
  return { seeded, restore: () => { data.seedView = was; } };
}

test('a view prefix opens that view and types the rest into its filter', () => {
  const spy = spySeed();
  try {
    data.q = 'pages:hero';
    assert.deepEqual(j(data.sections.map(s => s.id)), ['view-pages']);
    const row = data.rows[0];
    assert.equal(row.kind, 'view-seed');
    assert.equal(row.label, 'Filter Pages for "hero"');
    shell._went = [];
    data.act(row);
    assert.deepEqual(j(shell._went), ['pages']);
    assert.deepEqual(j(spy.seeded), ['hero']);
    // A Map tab by its own prefix, and a bare prefix only opens the view.
    data.q = 'glossary:';
    assert.equal(data.rows[0].label, 'Open Glossary');
    shell._went = []; spy.seeded.length = 0;
    data.act(data.rows[0]);
    assert.deepEqual(j(shell._went), ['map:glossary']);
    assert.deepEqual(j(spy.seeded), []);
  } finally { spy.restore(); }
});

test('search: is no view prefix: Search is the floor panel\'s, and the row heading a plain query opens it', () => {
  for (const q of ['search wayback', 'search:wayback']) {
    data.q = q;
    assert.equal(data.rows[0].kind, 'floor', q);
    assert.ok(!data.rows.some(r => r.kind === 'view-seed'), q);
  }
});

test('a prefix that is also an estate repo short name stays an address', () => {
  // me/tools is an estate repo, so tools: is its address head, not the Map's
  // Tools tab.
  data.q = 'tools:lib/gh-api.js';
  assert.equal(data.sections[0].id, 'address');
});

test('session: lists matching sessions in place, above the row that opens Sessions', async () => {
  const X = window.SessionIndex;
  window.EstateSearch.reset();
  FILES['state/sessions.json'] = { rows: [{ id: 'aaaa1111', day: '2026-08-02', ask: 'wayback urls' }] };
  FILES['state/sessions-index/2026-08.json'] = X.buildShard({
    aaaa1111: X.tokens('Can you use this api for the wayback urls? the archive prefix query'),
  });
  data.q = 'session:archive prefix';
  await data.searchSessions('archive prefix');
  const hits = data.rows.filter(r => r.kind === 'session');
  assert.equal(hits.length, 1);
  assert.equal(hits[0].id, 'aaaa1111');
  const last = data.rows[data.rows.length - 1];
  assert.equal(last.kind, 'view-seed');
  assert.equal(last.label, 'Filter Sessions for "archive prefix"');
  data.q = 'session:nothing at all here';
  await data.searchSessions('nothing at all here');
  assert.ok(data.rows.some(r => r.label === 'No session holds it'));
});

test('a session search that cannot read its index says it failed, not that no session holds the words', async () => {
  const index = 'state/sessions.json', held = FILES[index];
  window.EstateSearch.reset(); forgetFiles(window);
  FILES[index] = Object.assign(new Error('GitHub refused the read'), { status: 403 });
  try {
    await until(() => !data.sess_?.loading, 'the last search to end');
    for (const q of ['archive prefix', 'session:archive prefix']) {
      data.q = q;
      await data.searchSessions('archive prefix');
      const row = data.rows.find(r => r.label === 'Session search failed');
      assert.match(row?.note || '', /refused/, q);
    }
  } finally { FILES[index] = held; window.EstateSearch.reset(); }
});

test('an "All" row of a kind lane seeds its tab with the words typed', () => {
  const spy = spySeed();
  try {
    data.q = 'skill:sa';
    shell._went = [];
    data.act(data.rows.find(r => r.key === 'skills-all'));
    assert.deepEqual(j(shell._went), ['map:skills']);
    assert.deepEqual(j(spy.seeded), ['sa']);
    data.q = 'h:salt';
    data.act(data.rows.find(r => r.key === 'h-all'));
    assert.deepEqual(j(spy.seeded), ['sa', 'salt']);
  } finally { spy.restore(); }
});

test('seedView types into the view box on screen and dispatches input', async (t) => {
  const doc = window.document;
  const [hidden, box] = [[], [{}]].map((rects) => {
    const el = doc.createElement('input');
    el.setAttribute('data-find-input', '');
    el.getClientRects = () => rects;
    return el;
  });
  let inputs = 0;
  box.addEventListener('input', () => inputs++);
  const time = fakeClock(t, window);
  doc.body.append(hidden, box);
  try {
    seedView.call(data, 'hero');
    await time.advance(100);
    assert.deepEqual([hidden.value, box.value], ['', 'hero'], 'not into another view\'s, which is hidden');
    assert.equal(inputs, 1);
  } finally { hidden.remove(); box.remove(); }
});
