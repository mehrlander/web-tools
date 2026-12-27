// alpineComponents/estate.js — the Sessions pane, and the Lists merge that made
// room for it.
//
// Two things are worth pinning here beyond the plain derivations. First, the
// scope and repo filters both LAPSE rather than stranding the pane on an empty
// list, which is the failure the Open view already learned.
//
// Driven over a fake GH and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, readerSees, runLib, startAlpine, tick as settle, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

// Alpine hands back reactive proxies, which are structurally equal to a plain
// object but never reference-equal. Compare the plain shape.
const plain = (v) => JSON.parse(JSON.stringify(v));

const REGISTRY = 'me/registry';

const gh = fakeGH({ answers: { '/user/repos': [], commits: [] } }), FILES = gh.files;
const hold = (files) => { for (const k of Object.keys(FILES)) delete FILES[k]; Object.assign(FILES, files); forgetFiles(window); };
const asked = (path) => gh.reads.filter((r) => r === REGISTRY + '@main:' + path).length;
// The deck, stubbed. openSession's job here is to fetch the right record and
// hand it over; what the deck DOES with it is session-render.js's own test.
// gh.load is stubbed to a no-op so the lazy renderer chain does not need the
// network: the component only ever calls it when window.sessionRender is
// absent, and here it never is.
let OPENED = [];

function rec(over = {}) {
  return {
    schema: 3, session_id: 'b8fae678-x', short: 'b8fae678',
    agent_session: 'https://claude.ai/code/session_01SX',
    day: '2026-08-05', started: '2026-08-05T13:00:00Z', ended: '2026-08-05T16:00:00Z',
    repos: [{ name: 'web-tools', branch: 'claude/a-1', lines: 10 }],
    opening_ask: 'do the thing', exchanges: 4, assistant_messages: 90,
    tools: { Bash: 40 }, tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 },
    files_total: 2, files: { 'web-tools/a.js': { read: 1, edit: 5 }, 'home/b.md': { read: 2 } },
    calls_total: 40, failures: 0, transcript_bytes: 100,
    ...over,
  };
}

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
let OPENED_AT = [];
window.sessionRender = {
  open: async (r, o) => { OPENED.push(r); OPENED_AT.push(o || {}); return { close(){} }; },
  // The deck's own dismissal, handed back so a test can fire it: the card
  // suppresses its outside-click while a deck is up and un-suppresses here.
  fireClose: () => OPENED_AT.at(-1)?.onClose?.(),
  // The two the estate calls to resolve a start slide. The real kit's rule is
  // "a slide begins at a user turn", which is all this has to reproduce for
  // the resolution under test; session-render.test.mjs owns the rule itself.
  turns: (rec) => [...(rec.prompts || []).map(x => ({ role: 'user', at: x.at })),
                   ...(rec.replies || []).map(x => ({ role: 'assistant', at: x.at }))]
    .sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)),
  groups: (list) => {
    const out = [];
    for (const t of list) { if (!out.length || t.role === 'user') out.push([]); out.at(-1).push(t); }
    return out;
  },
};
window.gh = { load: async () => {} };
const shell = {
  // Records what a caller asked for, the way the other estate tests stub it,
  // so an anchoring decision can be asserted without a layout engine.
  anchorMenu: (ev, rows, opts = {}) => ({ x: 10, y: 20, rows, ...opts }),
  REGISTRY_REPO: REGISTRY,
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
  view: 'branches',
  refreshConfigCache() {},
  refreshActivity() {},
  refreshSessions() { this.refreshSessionsCalled = true; },
  goBranches() { this.view = 'branches'; },
  goActivity() { this.view = 'branches'; },
  goSessions() { this.view = 'sessions'; },
  goLists() { this.view = 'lists'; },
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', ...STATE_FILES,
  'lib/kits/closing-state.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/surface.js',
  // The session row's lifespan runs through the BRANCH row's helpers, so this
  // fixture loads what app/index.html loads rather than a second copy of the
  // rule.
  'lib/kits/branch-status.js',
  'lib/kits/session-record.js',
  ...ESTATE_FILES,
]);

const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
// A pane mounts on its first visit. The shell here is a plain object, so setting
// its view wakes no watcher; the list panes are opened by hand.
Object.assign(data.openedPanes, { sessions: true, branches: true });
await settle(4);
// Both keepers of a record: the page's rows, and the reader's own minute.
function forgetRecords(){ data._records = {}; runLib(window, 'lib/kits/session-record.js'); }

const DAY = 864e5;
const ago = (d) => new Date(Date.now() - d * DAY).toISOString();

// ── The tab getter: two collapses, different shapes ─────────────────────────

test('lists is one pane; branches and sessions stay apart', () => {
  shell.view = 'lists';  assert.equal(data.tab, 'lists');
  shell.view = 'branches'; assert.equal(data.tab, 'branches');
  shell.view = 'branches'; assert.equal(data.tab, 'branches');
  shell.view = 'sessions'; assert.equal(data.tab, 'sessions');
  shell.view = 'repos';  assert.equal(data.tab, 'repos');
});

test('the Sessions pill routes through the shell, so the URL keeps stamping', () => {
  shell.view = 'branches';
  data.goSub('sessions');
  assert.equal(shell.view, 'sessions');
  data.goSub('branches');
  assert.equal(shell.view, 'branches');
});

// ── Loading ─────────────────────────────────────────────────────────────────

test('the sessions cache is read from state/sessions.json; a missing one says so and keeps the rows shown', async () => {
  hold({
    'state/sessions.json': {
      generatedAt: '2026-08-05T18:00:00Z',
      rows: [window.RepoSessionsCache.summarize(rec(), 'sha1')],
      attention: [{ path: 'web-tools/a.js', count: 6, sessions: 3, last: '2026-08-05T16:00:00Z' }],
    },
  });
  gh.reads.length = 0;
  await data.readCache('sessions');
  assert.ok(asked('state/sessions.json'));
  assert.equal(data.sessionRows_.length, 1);
  assert.equal(data.sessionAttention.length, 1);
  assert.equal(data.sessionsReadError, '');

  hold({});
  await data.readCache('sessions');
  assert.match(data.sessionsReadError, /no such file/);
  assert.equal(data.sessionRows_.length, 1);
  assert.equal(data.sessionAttention.length, 1);
  assert.equal(data.sessionsLoading, false);
});

// ── Scope and filters ───────────────────────────────────────────────────────

function seed(rows) {
  data.sessionRows_ = rows.map((r, i) => window.RepoSessionsCache.summarize(r, 's' + i));
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
}

test('scopes count off the full list, and every scope is a time window or All', () => {
  seed([
    rec({ short: 'aaa', started: ago(1), ended: ago(1), failures: 0 }),
    rec({ short: 'bbb', started: ago(10), ended: ago(10), failures: 2 }),
    rec({ short: 'ccc', started: ago(90), ended: ago(90), failures: 1 }),
  ]);
  const by = Object.fromEntries(data.sessionScopes.map(s => [s.key, s.count]));
  assert.equal(by.week, 1);
  assert.equal(by.all, 3);
  assert.equal(data.sessionScopes.map(s => s.key).join(','), 'day,three,week,all',
    'the Snagged and Month scopes are gone; the failure count stays on the row');
});

test('the repo filter lapses back to All when the scope no longer holds that repo', () => {
  seed([
    rec({ short: 'aaa', started: ago(1), ended: ago(1), repos: [{ name: 'web-tools', branch: 'claude/a-1', lines: 1 }] }),
    rec({ short: 'bbb', started: ago(40), ended: ago(40), repos: [{ name: 'budget-wa', branch: 'claude/b-1', lines: 1 }] }),
  ]);
  data.sessionRepoFilter = 'budget-wa';
  assert.equal(data.activeSessionRepo, 'budget-wa');
  assert.deepEqual(plain(data.sessionRows.map(r => r.id)), ['bbb']);

  // Narrow the scope so budget-wa has nothing in it. The pane must not sit
  // empty with a chip lit that explains nothing.
  data.sessionScope = 'week';
  assert.equal(data.activeSessionRepo, '');
  assert.deepEqual(plain(data.sessionRows.map(r => r.id)), ['aaa']);
});

test('repo chips come off the scoped list, busiest first, with no zero rows', () => {
  seed([
    rec({ short: 'aaa', repos: [{ name: 'web-tools', branch: 'claude/a', lines: 1 }] }),
    rec({ short: 'bbb', repos: [{ name: 'web-tools', branch: 'claude/b', lines: 1 }] }),
    rec({ short: 'ccc', repos: [{ name: 'home', branch: 'claude/c', lines: 1 }] }),
  ]);
  assert.deepEqual(plain(data.sessionRepos), [{ repo: 'web-tools', count: 2 }, { repo: 'home', count: 1 }]);
});

test('the files tooltip breaks lines and names what the count leaves out', () => {
  // Two failures this pins, and neither shows on the page: a title attribute
  // renders whatever it is given, so a literal backslash-n separator reads as
  // one run-on line with escapes in it, and an unqualified "files opened"
  // reads as "files read" when the count deliberately excludes a shell read.
  // The double escaping is right inside this component's template literal and
  // wrong in a plain method, which is how it got here.
  seed([rec()]);
  const label = data.filesLabel(data.sessionRows[0]);
  assert.doesNotMatch(label, /\\n/, 'a literal escape in a title renders as text');
  assert.ok(label.split('\n').length > 1, 'the busiest files each want their own line');
  assert.match(label, /Read, Edit, Write or NotebookEdit/);
  assert.match(label, /shell command is not counted/);
});

// ── The record, opened ──────────────────────────────────────────────────────

test('opening a row fetches its record by the store path and hands it to the deck', async () => {
  seed([rec()]);
  const row = data.sessionRows[0];
  hold({ 'sessions/2026/08/2026-08-05-b8fae678.json': rec() });
  gh.reads.length = 0;
  OPENED = [];

  await data.openSession(row);
  assert.equal(data.openSessionId, 'b8fae678');
  assert.ok(asked('sessions/2026/08/2026-08-05-b8fae678.json'),
            'the record is addressed by the path its own fields imply');
  assert.equal(data.sessionDetail.short, 'b8fae678');
  assert.equal(OPENED.length, 1, 'one tap must reach the conversation, not an intermediate pane');
  assert.equal(OPENED[0].short, 'b8fae678', 'the deck is handed the record that was just read');
});

test('re-opening a session does not re-fetch its record', async () => {
  seed([rec()]);
  hold({ 'sessions/2026/08/2026-08-05-b8fae678.json': rec() });
  await data.openSession(data.sessionRows[0]);
  gh.reads.length = 0; OPENED = [];
  await data.openSession(data.sessionRows[0]);
  assert.deepEqual(gh.reads, [], 'the record is cached per id; a second read is wasted');
  assert.equal(OPENED.length, 1, 'and it still opens');
});

test('a record that will not read reports it rather than opening an empty deck', async () => {
  seed([rec()]);
  hold({});
  OPENED = [];
  // The cache above is per-id and outlives a seed(), so this would otherwise
  // be served from the previous test's read and never reach the store at all.
  forgetRecords();
  await data.openSession(data.sessionRows[0]);
  assert.match(data.sessionDetailErr, /Could not open b8fae678/);
  assert.equal(data.sessionDetailLoading, false);
  assert.equal(OPENED.length, 0, 'a failed read must not open a deck on nothing');
});

// The row carries both facts the session-link cell branches on: the URL when
// the record names one, and the schema when it does not. The view shows a
// dimmed icon rather than nothing in the empty case, and the two causes get
// different tooltips, so an absent `agent` must stay distinguishable by schema
// rather than collapsing into one blank.
test('a record naming no harness session leaves agent empty, with schema still readable', () => {
  seed([
    rec({ short: 'named' }),
    rec({ short: 'nocommit', agent_session: '' }),
    rec({ short: 'old', schema: 1, agent_session: undefined }),
  ]);
  const by = Object.fromEntries(data.sessionRows.map(r => [r.id, r]));
  assert.equal(by.named.agent, 'https://claude.ai/code/session_01SX');
  assert.equal(by.nocommit.agent, '', 'a schema-3 record that named no session must not invent one');
  assert.equal(by.nocommit.schema, 3, 'schema must survive so the empty case can say WHY it is empty');
  assert.equal(by.old.agent, '');
  assert.equal(by.old.schema, 1, 'a pre-schema-3 record is the other reason the link is absent');
});


// ── The join to a branch ────────────────────────────────────────────────────

test('a branch addresses that branch at branch.html, not a filtered list', () => {
  // The whole point: the reader asked for a branch and gets that branch. The
  // behaviour this replaced switched panes and filtered by REPO, leaving the
  // branch still to find and the session they were reading lost.
  assert.equal(data.branchPageFor('mehrlander/web-tools', 'claude/a-1'),
               'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/a-1');
});

test('the branch address is absolute, because the app has moved once already', () => {
  // There were TWO builders for this until 2026-08-27, and the (row, branch)
  // one emitted '../branch.html'. That was a sibling path while the app lived
  // at pages/show-repo/show-repo.html and has resolved to
  // /web-tools/branch.html, a 404, since the 2026-08-16 move to app/. It had no
  // caller left, so nothing failed and nothing said so; the test that covered
  // it compared the broken string to itself. Deleted with its twin, and this is
  // the claim that outlives both.
  const url = data.branchPageFor('mehrlander/home', 'claude/x-9');
  assert.ok(url.startsWith('https://'), 'a relative page address cannot survive the app moving');
  assert.ok(!url.includes('..'), url);
});

// ── Labels ──────────────────────────────────────────────────────────────────

test('a session\'s length reads as time, not as a number of minutes', () => {
  const { fmtSpan } = window.Traffic;
  assert.equal(fmtSpan(0), '');
  assert.equal(fmtSpan(49), '49m');
  assert.equal(fmtSpan(120), '2h');
  assert.equal(fmtSpan(178), '2h 58m');
});

// The row shows the key the list is SORTED on. It showed a duration while
// ordering by last activity, so three rows could read 8h1m, 8h19m, 7h14m in
// that order and look wrong; the reader who reported it was reading the only
// number on the row and it was not the one deciding the order.
const HOURS = 36e5;
const spanRow = (startedH, endedH, mins) => ({
  started: new Date(Date.now() - startedH * HOURS).toISOString(),
  ended: new Date(Date.now() - endedH * HOURS).toISOString(), mins,
});

test('the row states how long ago it was last active, and it is the sort key', () => {
  const row = spanRow(9, 1, 481);
  assert.equal(window.GH.agoShort(data.sessionLastAt(row)), '1h', 'the tip is last activity');
  assert.equal(data.sessionStartAgo(row), '9h', 'and the start leads it');
  const S = window.RepoSessionsCache, at = (short, w) => S.summarize(rec({ ...w, short }), short);
  data.sessionRows_ = [at('aaaaaaa1', spanRow(2, 1.5, 30)), at('aaaaaaa2', row)];
  data.sessionScope = 'all';
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'aaaaaaa2,aaaaaaa1', 'the one that opened first was worked last');
});

// One rule for the pair, borrowed from the branch row rather than restated, so
// a session and its branch in one card cannot round differently. A session
// short enough that both ends read the same drops the start instead of drawing
// "1h → 1h", which reclaims the width for the rows with nothing to say with it.
test('the start is dropped when it rounds to the same label as the tip', () => {
  assert.equal(data.sessionStartAgo(spanRow(1.4, 1.1, 18)), '',
               'a short session draws one number, not a span of itself');
  assert.equal(data.sessionStartAgo(spanRow(30, 2, 1680)), '1d',
               'and a long one still leads with its start');
});

// The duration left the row and has to still be reachable: the span between two
// rounded labels is not the same fact as 8h1m, and the title is where a reader
// goes for the clock times anyway.
test('the title gives both ends on the reader-s own clock and the exact duration', () => {
  const t = data.sessionSpanTitle({ started: '2026-09-04T04:53:59Z', ended: '2026-09-04T12:54:39Z', mins: 481 });
  assert.doesNotMatch(t, /T\d\d:|Z/, 'no stored UTC string');
  assert.match(t, /^\D*\d.+ → .+ · 8h 1m/);
  assert.ok(t.includes(new Date('2026-09-04').toLocaleString([], { month: 'short' })), t);
  assert.deepEqual([1620, 13473].map(window.Traffic.fmtSpan), ['27h', '9d 8h'], 'hours up to two days, as the session\'s own page has it');
});

test('the token headline is output, not the cache reads that dwarf it', () => {
  const row = window.RepoSessionsCache.summarize(
    rec({ tokens: { input: 624, output: 337631, cache_read: 92466018, cache_write: 3979906 } }), 'x');
  assert.equal(data.tokenShort(row), '338k');
  assert.match(data.tokenLabel(row), /cache read 92466018/);
});

test('one of a thing is not called many', () => {
  assert.match(data.topToolsLabel({ calls: 1 }), /^1 tool call$/);
  assert.match(data.filesLabel({ filesTotal: 1 }), /^1 file opened/);
  assert.match(data.filesLabel({ filesTotal: 2 }), /^2 files opened/);
});

test('the note on rows still to be read counts those that draw no marker', () => {
  const was = data.sessionRows_, S = window.RepoSessionsCache, now = new Date().toISOString();
  const row = (id, state) => ({ id, day: now.slice(0, 10), started: now, ended: now, repos: [], state, v: S.ROW_V - 1 });
  data.sessionRows_ = [row('aaaa1111', 'merged'), row('bbbb2222', '')];
  data.sessionScope = 'all';
  assert.equal(data.sessionsBehindState, 1);
  assert.equal(data.countsClosingStates.behind.n, 1, 'as the Counts tab says it');
  data.sessionRows_ = was;
});

test('the finder\'s open-session event opens the shared brief with the submitted query', async () => {
  const shellStub = window.__app, { goSessions } = shellStub;
  shellStub.goSessions = () => { shellStub._wentSessions = true; };
  seed([rec()]);
  const mount = data.mountDeck;
  let mounts = 0;
  data.mountDeck = () => { mounts++; };
  try {
    window.document.dispatchEvent(new window.CustomEvent('web-tools:open-session',
      { detail: { id: 'b8fae678', day: '2026-08-05', find: 'cache invalidation' } }));
    assert.equal(shellStub._wentSessions, true);
    assert.equal(data.itemRow('sessions').id, 'b8fae678');
    assert.equal(data.items.sessions.find, 'cache invalidation');
    assert.equal(data._openCard.find, 'cache invalidation');
    assert.equal(mounts, 1);
  } finally {
    data.mountDeck = mount; data.items.sessions = null; data._openCard = null; shellStub.goSessions = goSessions;
  }
});

// ── The pointer, and the address it names ───────────────────────────────────
//
// A session had two routes out of this pane and neither survived being sent to
// anybody: tapping the id opens an in-app takeover with no address, and the
// record itself is a private path. So what is pinned here is the join: the
// address the row links and the address the copied block names must be the same
// record, and the store must be the one THIS estate reads rather than a
// constant compiled into the kit.
test('the row links the session page at the id the store knows it by', () => {
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  assert.equal(window.RepoAddress.session(row.id),
    'https://mehrlander.github.io/web-tools/pages/session.html#id=b8fae678');
  assert.equal(window.RepoAddress.session(undefined), '', 'no id, no address');
});

test('copySessionPointer writes the block, with this estate\'s store and the pane\'s duration', async () => {
  let copied = '';
  window.navigator.clipboard = { writeText: async (t) => { copied = t; } };
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  await data.copySessionPointer(row);
  assert.match(copied, /^Session b8fae678 · claude\/a-1 \(2026-08-05, 3h · web-tools\)$/m);
  assert.match(copied, /^Ask: do the thing$/m);
  // The shell's registry, not the kit's default: an estate reading another
  // store would otherwise hand out a path into a repo it does not use.
  assert.match(copied, /^Record: me\/registry:sessions\/2026\/08\/2026-08-05-b8fae678\.json$/m);
  assert.match(copied, /^Read: \S+#id=b8fae678$/m);
  assert.match(copied, /^Query: python3 registry\/sessions\/tools\/search\.py --show b8fae678$/m);
  assert.match(copied, /^In Claude: https:\/\/claude\.ai\/code\/session_01SX$/m);
  // The link the row draws and the link the block carries are one address.
  assert.ok(copied.includes(window.RepoAddress.session(row.id)));
});

test('the pointer draws on a record row, a stub gets none, and nothing links the page', async () => {
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  // One record, and one stub beside it: a branch whose commit trailer names a
  // session the store holds no record for. The stub is the case that matters,
  // since there is nothing to address and nothing to copy, and a link to a
  // record that does not exist is worse than no control at all.
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [
    { name: 'ghost-work', group: 'active', date: '2026-08-05',
      sessions: ['https://claude.ai/code/session_GHOST'] },
  ] } } };
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec(), 'sha1')];
  await Alpine.nextTick();
  const doc = window.document;
  assert.equal(data.sessionNodes.filter(n => n.kind === 'stub').length, 1, 'the stub is on screen');
  assert.equal(doc.querySelectorAll('i.ph-copy').length, 1,
    'one copy control, on the record row: a stub has nothing to point at');
  // The row's ⧉ to pages/session.html went on 2026-09-04. sessionBrief is one
  // component with two hosts, so the name already opened that view, and the
  // pointer this copy control writes carries the page address on its Read:
  // line, which is where a session address is wanted anyway.
  assert.equal(doc.querySelectorAll('a[href*="session.html#id="]').length, 0,
    'and no row links the hosted page directly any more');
  assert.equal(window.RepoAddress.session('b8fae678'),
    'https://mehrlander.github.io/web-tools/pages/session.html#id=b8fae678');
});

test("the rail's legend hangs on the day, not on the whole card", async () => {
  // It hung on the card, so a native tooltip fired over every line inside it.
  // The ask line opens a styled card on the same hover, and the two raced:
  // two tooltips for one gesture, saying different things. The day is one
  // token right of the coloured edge it explains, and already had a title.
  //
  // It is a data-title-tip since 2026-09-06, on the same element: this test was
  // written to keep the whole date reachable "for the phone truncation", and a
  // title reaches no phone at all, which is the defect the note tier exists to
  // fix (html-style mechanics.md, "Title-tips and panel-tips"). What is held here is
  // the attachment point, which did not move.
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.activity = {};
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec(), 'sha1')];
  await Alpine.nextTick();
  const doc = window.document;
  const card = [...doc.querySelectorAll('div.border-l-4')].find(d => d.querySelector('.tabular-nums'));
  assert.ok(card, 'the row drew');
  assert.equal(card.getAttribute('title'), null, 'no title on the card');
  assert.equal(card.getAttribute('data-title-tip'), null, 'and no note on it either');
  const day = card.querySelector('span.tabular-nums');
  const t = day.getAttribute('data-title-tip') || '';
  assert.ok(t.startsWith('2026-08-05'), 'the whole date is still there for the phone truncation: ' + t);
  assert.match(t, /branch/i, 'and the legend rides with it');
});

// ── The identity line: name, then address, then the state it closed in ──────
// The id led and carried the bold until 2026-08-28, which put the row's heaviest
// type on eight hex characters that tell two sessions apart and describe
// neither. What a list of sessions is scanned for is the one about the submittal
// labels, so the NAME leads. The id is the record's address and follows.

async function sessionRow(row) {
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.activity = {};
  data.sessionRows_ = [row];
  await Alpine.nextTick();
  return [...window.document.querySelectorAll('div.border-l-4')]
    .find(d => d.querySelector('.tabular-nums'));
}

test('the name leads and carries the weight; the id follows as the address', async () => {
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  const card = await sessionRow(row);
  const text = [...card.querySelectorAll('button')].map(b => b.textContent.trim());
  const name = data.sessionLabel(row);
  assert.ok(name, 'the fixture has a branch-derived name to lead with');
  assert.ok(text.indexOf(name) < text.indexOf('b8fae678'), 'name before id');
  const nameEl = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === name);
  const idEl = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === 'b8fae678');
  assert.match(nameEl.className, /font-semibold/, 'the name is the bold one');
  assert.ok(!/font-semibold/.test(idEl.className), 'and the id is not');
  // Both still open the session. Only order and weight moved, which is what
  // made the swap free: the pair is an identifier and a label.
  const { openSessionDetail } = data, opened = [];
  data.openSessionDetail = (r) => opened.push(r.id);
  try { nameEl.click(); idEl.click(); } finally { data.openSessionDetail = openSessionDetail; }
  assert.deepEqual(opened, ['b8fae678', 'b8fae678']);
  assert.match(idEl.getAttribute('data-title-tip') || '',
    /sessions\/2026\/08\/2026-08-05-b8fae678\.json/,
    'the id says the record filename, which the name now sits inside');
});

test('a row with no name keeps the bold on its id, rather than reading as nothing', async () => {
  // A session that never got a branch has nothing else to be called.
  // A distinct id, so x-for mints a fresh element rather than reusing the one
  // the test above left keyed on b8fae678: the row's inner `x-data="{ row }"`
  // initialises once, so a reused element keeps the scope it was born with.
  const row = window.RepoSessionsCache.summarize(
    rec({ repos: [], short: 'c1c1c1c1' }), 'sha1');
  assert.equal(data.sessionLabel(row), '', 'no label to lead with');
  const card = await sessionRow(row);
  const idEl = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === 'c1c1c1c1');
  assert.match(idEl.className, /font-semibold/, 'the id takes the weight back');
  assert.ok(!/hidden/.test(idEl.className), 'and stays at every width, phone included');
});

test('the closing state draws as its glyph, in a slot that holds even when empty', async () => {
  const withState = window.RepoSessionsCache.summarize(rec({
    replies: [{ at: '2026-08-05T15:00:00Z', text: 'Done.\n\n🟢 **Ready to continue:** the tab.' }],
  }), 'sha1');
  assert.equal(withState.state, 'ready');
  assert.equal(data.sessionStateMark(withState), '🟢');
  assert.match(data.sessionStateNote(withState), /Ready to continue/);

  // Empty is a claim too, and it DRAWS: the absence takes the Counts
  // histogram's own symbol so the slot stops being a live target with nothing
  // in it, and the note says which absence it is.
  const bare = window.RepoSessionsCache.summarize(rec(), 'sha1');
  assert.equal(data.sessionStateMark(bare), '–');
  assert.match(data.sessionStateNote(bare), /did not end a reply with one/);
  assert.match(data.sessionStateNote({ ...bare, v: 1 }), /summarised before the field existed/,
    'an unhealed row says it is behind, rather than claiming the session said nothing');

  // The slot is reserved either way: the name beside it would otherwise shift
  // by a glyph on every row without one, and a column that jitters is not one
  // the eye can run down.
  const card = await sessionRow(bare);
  assert.ok(card.querySelector('button.w-5'), 'the slot is drawn on a row with no state');
});

// ── The states card ────────────────────────────────────────────────────────
// The glyph is the last frame of a sequence, so it opens the sequence, in the
// same prose panel the ask line opens. What is pinned is the list handed to
// the renderer and the two absences, since the rendering is chat-render's test.

const statesRow = (states, over = {}) =>
  ({ ...window.RepoSessionsCache.summarize(rec(), 'sha1'),
     state: states.length ? states[states.length - 1][0] : '',
     states, statesCut: '', ...over });

test('the glyph opens the whole sequence, oldest first so the card reads back', () => {
  const row = statesRow([
    ['pending', '🟡 **Pending:** waiting.', '10:00:00'],
    ['ready', '🟢 **Ready to continue:** go.', '12:00:00'],
  ]);
  data.closeRowCard();
  data.openSessionCard(row, 'state', null);
  const c = data.rowCard;
  assert.equal(c.kind, 'prose', 'the same panel the reply card uses');
  assert.deepEqual(plain(c.turns.map(t => t.md)),
    ['🟡 **Pending:** waiting.', '🟢 **Ready to continue:** go.']);
  assert.ok(c.turns.every(t => t.role === 'assistant'));
  assert.deepEqual(plain(c.turns.map(t => t.ts)), ['10:00:00', '12:00:00']);
  // No caller label: the passage opens with its own glyph and bold lead, and a
  // label would name the state twice on every entry.
  assert.ok(c.turns.every(t => !t.label));
  assert.deepEqual(plain(c.unit), ['state', 'states'], 'the header does not say "2 turns"');
});

test('a session with one state opens a card that reads finished, not broken', () => {
  const row = statesRow([['merged', '🟣 **Merged.** It shipped.', '11:00:00']]);
  data.closeRowCard();
  data.openSessionCard(row, 'state', null);
  assert.equal(data.rowCard.turns.length, 1);
  assert.equal(data.rowCard.pending, false);
});

test('an empty sequence says WHICH absence it is, rather than sitting blank', () => {
  const V = window.RepoSessionsCache.ROW_V;
  const none = statesRow([]);
  data.closeRowCard();
  data.openSessionCard(none, 'state', null);
  assert.equal(data.rowCard.pending, true);
  assert.match(data.rowCard.pendingNote, /ended no reply with a closing state/);

  const behind = statesRow([], { v: V - 1 });
  data.closeRowCard();
  data.openSessionCard(behind, 'state', null);
  assert.match(data.rowCard.pendingNote, /summarised before the states were read/);
});

test('the two absences draw apart on the row, in the histogram\'s own symbols', () => {
  const V = window.RepoSessionsCache.ROW_V;
  assert.equal(data.sessionStateMark(statesRow([['ready', 'x', '1']])), '🟢');
  assert.equal(data.sessionStateMark(statesRow([])), '–', 'closed in no state');
  assert.equal(data.sessionStateMark(statesRow([], { v: V - 1 })), '◌', 'not read yet');
  // ◌ rather than ?, because every state in the vocabulary is a FILLED circle
  // and an empty one reads as unfilled in the same family. A question mark
  // reads as a spinner that never resolves, which is how it was read.
});

test('a spinner only while a crawl is actually running', () => {
  const V = window.RepoSessionsCache.ROW_V;
  const behind = statesRow([], { v: V - 1 });
  const current = statesRow([]);
  const shellObj = window.__app;
  shellObj.sessionsRefreshing = false;
  assert.equal(data.sessionStateSpinning(behind), false, 'nothing in flight, no spinner');
  shellObj.sessionsRefreshing = true;
  assert.equal(data.sessionStateSpinning(behind), true, 'a pass is reading the store');
  assert.equal(data.sessionStateSpinning(current), false,
    'a row that closed in no state is not waiting on anything');
  shellObj.sessionsRefreshing = false;
});

test('a cut sequence says so in its own words, not the reply card\'s', () => {
  const row = statesRow([['ready', 'x', '1']], { statesCut: 'cut' });
  data.closeRowCard();
  data.openSessionCard(row, 'state', null);
  assert.equal(data.rowCard.priorCut, true);
  assert.match(data.rowCard.priorNote, /earlier states not kept/);
  assert.match(data.rowCard.priorNote, new RegExp(String(window.RepoSessionsCache.STATES_KEPT)));
});

test('the glyph is a control on the row, and carries no native title beside it', async () => {
  // A title attribute and a styled card fire on one hover and say different
  // things: the failure the rail's legend already made and the day now carries.
  const row = statesRow([['ready', '🟢 **Ready to continue:** go.', '12:00:00']]);
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.activity = {};
  data.sessionRows_ = [row];
  await Alpine.nextTick();
  const card = [...window.document.querySelectorAll('div.border-l-4')]
    .find(d => d.querySelector('.tabular-nums'));
  const glyph = [...card.querySelectorAll('button')].find(b => b.textContent.trim() === '🟢');
  assert.ok(glyph, 'the glyph is a button');
  assert.equal(glyph.getAttribute('title'), null, 'and not also a tooltip');
});

// ── The ask, as a preview ──────────────────────────────────────────────────
// The row draws two clamped lines, and an ask pasted as markdown spent them on
// syntax. Strip markup, keep content: 2 of the 238 asks on file carry links and
// 14 carry any markdown, so this is a display transform and the record keeps
// what was typed.

test('a link becomes its label, and the URL goes', () => {
  assert.equal(
    data.sessionAsk({ ask: 'See [the instructions](https://ofm.wa.gov/budget) first.' }),
    'See the instructions first.');
});

test('a pasted list keeps its item boundaries as dots, not one unbroken run', () => {
  // Joining with plain spaces is how this first shipped, and it turned three
  // link labels into "Budget Instructions Budget Development Manual ABS User
  // Guide": the same information and none of the structure.
  const ask = [
    '* [2025-27 Biennial Budget Instructions](https://ofm.wa.gov/budget/budget-instructions)',
    '* [Budget Development Manual](https://ofm.wa.gov/budget/manual)',
    '',
    'Read these and tell me which ones the submittal needs to cite.',
  ].join('\n');
  assert.equal(data.sessionAsk({ ask }),
    '2025-27 Biennial Budget Instructions · Budget Development Manual · '
    + 'Read these and tell me which ones the submittal needs to cite.');
});

test('prose lines join with a space, since two sentences were already one thought', () => {
  assert.equal(data.sessionAsk({ ask: 'We have the stage.\nIt could have a log.' }),
    'We have the stage. It could have a log.');
});

test('markup goes and content stays: a bare URL is content', () => {
  assert.equal(data.sessionAsk({ ask: 'Look at **this** and the `build` step.' }),
    'Look at this and the build step.');
  assert.equal(data.sessionAsk({ ask: '## Heading\n> quoted line' }), 'Heading quoted line');
  // A URL typed on its own IS what was said, where [label](url) is markup
  // wrapping a label. That is the whole line the strip draws.
  assert.equal(data.sessionAsk({ ask: 'See https://example.com/x for the shape.' }),
    'See https://example.com/x for the shape.');
  assert.equal(data.sessionAsk({}), '');
});

// ── What happened between two states ───────────────────────────────────────

test('each state carries the prompts since the one above it', () => {
  const row = { states: [
    ['pending', 'a', '11:00:00', 0],
    ['clean', 'b', '11:10:00', 0],
    ['ready', 'c', '12:35:00', 2],
  ] };
  const t = data.stateTurns(row);
  assert.equal(t[0].gap, null, 'the first has nothing above it to be a gap from');
  assert.equal(t[1].gap, 0, 'closed twice in one turn');
  assert.equal(t[2].gap, 2);
});

test('every rule drawn carries its count, and zero draws none', () => {
  // Separation runs the same direction as the count. The first version had it
  // backwards: 0 was labelled "same turn" and 1 was a bare rule, so the
  // emptier-looking divider was the fuller one, which is the first thing a
  // reader asked about it. Now a rule means the user spoke.
  assert.equal(data._stateRule(0), null, 'one breath: the entries butt together');
  assert.equal(data._stateRule(1).textContent, '1 prompt', 'singular, and never bare');
  assert.equal(data._stateRule(3).textContent, '3 prompts');
  assert.match(data._stateRule(1).querySelector('span').getAttribute('data-title-tip'), /One user turn/);
  assert.match(data._stateRule(3).querySelector('span').getAttribute('data-title-tip'), /3 user turns/);
});

// ── Tap to close ───────────────────────────────────────────────────────────
// The card arrives on a tap and now leaves on one. It is a plain toggle only
// because the hover openers bail on a coarse pointer, so a tap is one event
// and cannot open then close itself in a single gesture.

test('tapping the same trigger again closes the card', () => {
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  data.closeRowCard();
  data.openSessionCard(row, 'tools', null);
  assert.equal(data.rowCard?.cls, 'tools', 'first tap opens');
  data.openSessionCard(row, 'tools', null);
  assert.equal(data.rowCard, null, 'second tap closes');
  data.openSessionCard(row, 'tools', null);
  assert.equal(data.rowCard?.cls, 'tools', 'and a third opens it again');
  data.closeRowCard();
});

test('a hover-open that fires late leaves the card the click opened alone', async () => {
  // The half jsdom cannot stage and a browser found on the first try: a click
  // on a fine pointer is preceded by a mouseenter, so the hover SCHEDULES an
  // open, the click opens, and the stale timer then fires into the toggle and
  // shuts it. Measured headless before the fix: tap 1 left the card closed and
  // tap 2 opened it; after it, taps alternate from the first. The click also
  // clears the timer, so the timer here is one it does not hold.
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  const key = 'session:' + row.id + ':tools';
  data.closeRowCard();
  Object.assign(shell, { finePointer: true, HOVER_OPEN_MS: 5 });
  try {
    data.hoverSessionCard(row, 'tools', null);
    await until(() => data.rowCard, 'a hover alone to open it');
    data.closeRowCard();
    data.hoverSessionCard(row, 'tools', null);
    data._fcOpenT = 0;
    data.openSessionCard(row, 'tools', null);            // the click lands first
    assert.equal(data.rowCard?.key, key, 'the click opened it');
    await new Promise((r) => setTimeout(r, 25));         // the stale hover fires
    assert.equal(data.rowCard?.key, key, 'and the stale hover did not shut it again');
  } finally { delete shell.finePointer; delete shell.HOVER_OPEN_MS; data.closeRowCard(); }
});

test('the toggle is per card, so moving between triggers opens rather than closes', () => {
  const row = window.RepoSessionsCache.summarize(rec(), 'sha1');
  data.closeRowCard();
  data.openSessionCard(row, 'tools', null);
  data.openSessionCard(row, 'files', null);
  assert.equal(data.rowCard?.cls, 'files', 'a different card in the same panel');
  // Same class, different row: still a different card.
  const other = window.RepoSessionsCache.summarize(rec({ short: 'ffffffff' }), 'sha2');
  data.openSessionCard(other, 'files', null);
  assert.equal(data.rowCard?.key, 'session:ffffffff:files');
  data.closeRowCard();
});

test('the prose cards toggle too, turns and states alike', () => {
  const row = { ...window.RepoSessionsCache.summarize(rec(), 'sha1'),
                states: [['ready', '🟢 **Ready:** go.', '12:00:00']], state: 'ready' };
  data.closeRowCard();
  data.openSessionCard(row, 'state', null);
  assert.equal(data.rowCard?.kind, 'prose');
  data.openSessionCard(row, 'state', null);
  assert.equal(data.rowCard, null);
  data.openSessionCard(row, 'turns', null);
  assert.equal(data.rowCard?.cls, 'turns');
  data.openSessionCard(row, 'turns', null);
  assert.equal(data.rowCard, null);
});

test('a branch card is keyed by repo, so one branch name in two repos is two cards', () => {
  // The hover guard compared the branch NAME and the class, which matches
  // across repos: two repos on one branch name, the ordinary shape here, had
  // one card that would not reopen when you moved between them.
  const a = { repo: 'mehrlander/web-tools', name: 'claude/x-1', def: 'main' };
  const b = { repo: 'mehrlander/home', name: 'claude/x-1', def: 'main' };
  assert.notEqual(data.branchCardKey(a, 'changed'), data.branchCardKey(b, 'changed'));
  data.closeRowCard();
  data.openRowCard(a, 'changed', null);
  const first = data.rowCard?.key;
  assert.equal(first, data.branchCardKey(a, 'changed'));
  data.openRowCard(b, 'changed', null);
  assert.equal(data.rowCard?.key, data.branchCardKey(b, 'changed'), 'the other repo opens');
  data.openRowCard(b, 'changed', null);
  assert.equal(data.rowCard, null, 'and toggles closed on its own trigger');
});

// ── The state axis ─────────────────────────────────────────────────────────
// A second narrowing axis beside the repo chips, on the same contract. What is
// pinned here is the contract rather than the chips: which set each count is
// taken off, and that the filter lapses instead of stranding the pane empty.

const stateRow = (over) => window.RepoSessionsCache.summarize(rec(over), 'sha1');
const withState = (short, state, repo = 'web-tools') => {
  const r = stateRow({ short, repos: [{ name: repo, branch: 'claude/' + short + '-1', lines: 1 }] });
  return { ...r, state };
};

test('chips cover only the states present, in the vocabulary\'s order not by count', () => {
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.sessionRows_ = [
    withState('a1', 'merged'), withState('a2', 'merged'), withState('a3', 'merged'),
    withState('b1', 'ready'),
    withState('c1', 'standby'),
    stateRow({ short: 'd1' }),
  ];
  assert.deepEqual(plain(data.sessionStates.map(s => [s.key, s.count])),
    [['ready', 1], ['standby', 1], ['merged', 3]],
    'ready before standby before merged, though merged is three times either');
  assert.equal(data.sessionStates[0].mark, '🟢', 'each chip carries its glyph');
  assert.ok(!data.sessionStates.some(s => !s.key),
    'the row with no state gets no chip: an absence is not a state');
});

test('the state filter narrows the list, and All says what tapping it restores', () => {
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.sessionRows_ = [withState('a1', 'merged'), withState('b1', 'ready'), stateRow({ short: 'c1' })];
  assert.equal(data.sessionRows.length, 3);
  data.sessionStateFilter = 'ready';
  assert.deepEqual(plain(data.sessionRows.map(r => r.id)), ['b1']);
  // The All chip is the count BEFORE this axis, not after it: it says what you
  // get back, which is the only reading that makes the chip a way out.
  assert.equal(data.repoScopedSessions.length, 3);
});

test('the state filter lapses when the scope no longer holds it', () => {
  // Same failure the repo filter already learned: a pane sitting empty with
  // nothing lit to explain why.
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionRows_ = [withState('a1', 'merged'), withState('b1', 'ready')];
  data.sessionStateFilter = 'ready';
  assert.equal(data.activeSessionState, 'ready');
  data.sessionRows_ = [withState('a1', 'merged')];
  assert.equal(data.activeSessionState, '', 'lapses rather than stranding the pane');
  assert.equal(data.sessionRows.length, 1, 'and the list is whole again');
});

test('the state counts sit inside the repo filter, so a chip never overcounts', () => {
  data.sessionScope = 'all';
  data.sessionStateFilter = '';
  data.sessionRows_ = [
    withState('a1', 'ready', 'web-tools'),
    withState('b1', 'ready', 'home'),
    withState('c1', 'merged', 'home'),
  ];
  assert.deepEqual(plain(data.sessionStates.map(s => [s.key, s.count])), [['ready', 2], ['merged', 1]]);
  data.sessionRepoFilter = 'home';
  assert.deepEqual(plain(data.sessionStates.map(s => [s.key, s.count])), [['ready', 1], ['merged', 1]],
    'the chips narrow what is on screen, not what exists somewhere else');
  assert.equal(data.repoScopedSessions.length, 2, 'and All agrees with them');
  data.sessionRepoFilter = '';
});

test('a stub drops out under a state filter rather than riding along', async () => {
  // A stub has no record, so it cannot answer the question the filter asks.
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [
    { name: 'ghost-work', group: 'active', date: '2026-08-05',
      sessions: ['https://claude.ai/code/session_GHOST'] },
  ] } } };
  data.sessionRows_ = [{ ...window.RepoSessionsCache.summarize(rec(), 'sha1'), state: 'merged' }];
  await Alpine.nextTick();
  assert.equal(data.sessionNodes.filter(n => n.kind === 'stub').length, 1);
  data.sessionStateFilter = 'merged';
  assert.equal(data.sessionNodes.filter(n => n.kind === 'stub').length, 0);
  assert.equal(data.sessionNodes.length, 1, 'the record that matches is all that is left');
  data.sessionStateFilter = '';
  data.activity = {};
});

test('the backfill count is only the rows a refresh would fix', () => {
  const V = window.RepoSessionsCache.ROW_V;
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.sessionRows_ = [
    withState('a1', 'merged'),                       // current, has one
    stateRow({ short: 'b1' }),                       // current, closed in none
    { ...stateRow({ short: 'c1' }), v: V - 1 },      // behind: this is the one
  ];
  assert.equal(data.sessionsBehindState, 1,
    'a current row with no state is a session that said nothing, not a gap');
});

// ── How sessions ended: the Counts histogram ───────────────────────────────

test('the histogram keeps the two absences out of the ordering and apart', () => {
  const V = window.RepoSessionsCache.ROW_V;
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.sessionRows_ = [
    withState('a1', 'merged'), withState('a2', 'merged'),
    withState('b1', 'choice'),
    stateRow({ short: 'c1' }),
    { ...stateRow({ short: 'd1' }), v: V - 1 },
  ];
  const h = data.countsClosingStates;
  assert.deepEqual(plain(h.bars.map(b => [b.key, b.n])), [['choice', 1], ['merged', 2]],
    'bars are states only, in vocabulary order');
  assert.equal(h.none.n, 1, 'closed in no state');
  assert.equal(h.behind.n, 1, 'not read yet: the one a refresh closes');
  assert.equal(h.read, 3);
  assert.equal(h.total, 5);
  // Every bar shares one scale, absences included, or the lengths lie.
  assert.equal(h.bars.find(b => b.key === 'merged').pct, 100);
  assert.equal(h.none.pct, 50);
});

test('the histogram reads the whole store, not the scoped list', () => {
  // The list's chips narrow; this tab is the distribution, so a scope that
  // hides half the records must not silently reshape it.
  data.sessionRows_ = [withState('a1', 'merged'), withState('b1', 'ready')];
  data.sessionScope = 'day';
  assert.equal(data.countsClosingStates.total, 2);
  data.sessionScope = 'all';
});

test('a rebuilt row reaches the screen, rather than freezing at first paint', async () => {
  // The row's scope was `{ row: n.row }`, which x-data evaluates ONCE. x-for
  // reuses a keyed element, so a node rebuilt under the same session id updated
  // the node and never the scope reading it: a crawl repainted nothing. Two
  // ways it bit. The live session's own record is rewritten on every Stop, so
  // its sha moves constantly and its row was the one guaranteed to be stale.
  // And a summarizer bump heals rows in place, so a new field landed in the
  // cache and not on screen, which is exactly what ROW_V 10 does.
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.activity = {};
  const ask = () => [...window.document.querySelectorAll('[data-part="summary"]')]
    .map(p => p.textContent.trim()).find(t => /ASK/.test(t));

  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec({ opening_ask: 'FIRST ASK' }), 'sha1')];
  await Alpine.nextTick();
  assert.equal(ask(), 'FIRST ASK');

  // Same id, new row object: what every crawl produces.
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec({ opening_ask: 'SECOND ASK' }), 'sha2')];
  await Alpine.nextTick();
  await Alpine.nextTick();
  assert.equal(ask(), 'SECOND ASK', 'the scope follows the node, rather than the paint it was born in');
});

test('the state is the session\'s own claim, not the rail\'s rollup of its branches', async () => {
  // The two axes disagree usefully and that is why both are on the row: this
  // session's branch merged, and it still closed naming work for the next go.
  const row = window.RepoSessionsCache.summarize(rec({
    replies: [{ at: '2026-08-05T15:00:00Z', text: '🟢 **Ready to continue:** the Docs tab.' }],
  }), 'sha1');
  // branchState reads the branch row's own PR record, which is what the estate
  // builds from the activity cache; the rollup is over those.
  const node = { kind: 'record', row, children: [
    { repo: 'acme/w', name: 'claude/a-1', prLast: { number: 9, state: 'merged' } },
  ] };
  assert.equal(data.sessionOutcome(node), 'merged', 'the rail reads GitHub');
  assert.equal(data.sessionStateMark(node.row), '🟢', 'the glyph reads the session');
});


// ── The ask line's card: the session as a transcript ────────────────────────
// The line is the opening ask, so opening it is the rest of the session. It was
// a native `title` first, then a hand-built body that approximated the swipe
// deck and got it awkwardly wrong. It now renders through chatRender.message,
// the deck's own turn renderer, so the two cannot drift in appearance: what is
// pinned here is the LIST handed to it, since the rendering is that kit's test.

// Closes first: the trigger TOGGLES now, so a helper that opens the same card
// twice in a row would close it the second time. Each test is its own
// scenario and wants a fresh open, not a second tap.
const transcriptCard = (row) => {
  data.closeRowCard();
  data.openSessionCard(row, 'turns', null);
  return data.rowCard;
};
const roles = (c) => c.turns.map(t => t.role[0]).join('');

test('the ask card holds the opening ask alone, whole once the record is read', () => {
  // The row truncates the ask to one line and caps it at ASK_CHARS; this card
  // is where the reader sees all of it, without the rest of the transcript.
  const long = 'Combine the four Funding tabs into one. '.repeat(10).trim();
  const body = rec({ schema: 4, opening_ask: long,
                     prompts: [{ at: '2026-08-05T13:00:00Z', text: long },
                               { at: '2026-08-05T15:00:00Z', text: 'and now this' }],
                     replies: [{ at: '2026-08-05T14:00:00Z', text: 'partway' }] });
  const row = window.RepoSessionsCache.summarize(body, 'x');
  assert.equal(row.ask.length, window.RepoSessionsCache.ASK_CHARS, 'the row carries the cut ask');
  data.closeRowCard();
  data.openSessionCard(row, 'ask', null);
  assert.equal(data.rowCard?.kind, 'prose');
  assert.equal(roles(data.rowCard), 'u', 'one turn: the ask, and nothing after it');
  assert.equal(data.rowCard.turns[0].md, row.ask.trim(), 'the row\'s ask until the record is read');
  data.openSessionCard(row, 'ask', null);
  assert.equal(data.rowCard, null, 'it toggles on its own trigger');
  data._records[row.id] = body;
  data.openSessionCard(row, 'ask', null);
  assert.equal(data.rowCard.turns[0].md, long, 'the record\'s whole ask');
  data._records[row.id] = undefined;
  data.closeRowCard();
});

test('the card is the ask, the scroll back, and the reply, in that order', () => {
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, opening_ask: 'do the thing',
          prompts: [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' },
                    { at: '2026-08-05T15:00:00Z', text: 'and now this' }],
          replies: [{ at: '2026-08-05T14:00:00Z', text: 'partway' },
                    { at: '2026-08-05T16:00:00Z', text: 'and here is what came of it' }] }), 'x');
  const c = transcriptCard(row);
  assert.equal(c.kind, 'prose', 'prose, not a list: it has no count to show');
  assert.equal(roles(c), 'uaua', 'ask, answer, ask, closing reply');
  assert.equal(c.turns[0].md, 'do the thing', 'the WHOLE ask; the row truncates it');
  assert.equal(c.turns.at(-1).md, 'and here is what came of it',
    'the CLOSING reply, not the first or the longest');
});

test('every turn carries the clock the deck prints beside it', () => {
  // Carried per entry rather than inferred from the row's started/ended, which
  // agree with the first prompt on 194 of 225 records and the last reply on 168
  // of 172: inferring would print a wrong time on one row in seven.
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, opening_ask: 'ask',
          prompts: [{ at: '2026-08-05T13:51:08Z', text: 'ask' }],
          replies: [{ at: '2026-08-05T16:49:16Z', text: 'answer' }] }), 'x');
  const c = transcriptCard(row);
  assert.equal(c.turns[0].ts, '13:51:08');
  assert.equal(c.turns.at(-1).ts, '16:49:16');
});

test('a record with no replies says its text is a tail, rather than passing it off', () => {
  // 52 of the 224 records on file are schema 1 to 3, which never held the
  // assistant's prose: last_message is the recorder's 500-character tail of the
  // final turn. Same field, lower fidelity, and the LABEL is what says so,
  // since the prose itself cannot. It names the FIDELITY only: dense mode keeps
  // the role's icon beside the label and the indent under it, so a label
  // carrying "Assistant · " too would say the role twice on one turn.
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 2, last_message: 'the tail of the last turn' }), 'x');
  assert.equal(row.replyCut, 'tail');
  const c = transcriptCard(row);
  assert.equal(c.turns.at(-1).md, 'the tail of the last turn');
  assert.equal(c.turns.at(-1).label, 'final turn, tail only');
  assert.equal(c.turns.at(-1).ts, '', 'and no clock, because a schema-3 record kept none');
});

test('the closing reply reaches the card whole, and claims no trim', () => {
  // It was capped at 600 and the cap was wrong for the one turn the card is
  // opened for. The scroll back above it is still openings; this is not.
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, replies: [{ at: 'z', text: 'x'.repeat(2000) }] }), 'x');
  assert.equal(row.reply.length, 2000, 'byte for byte');
  const c = transcriptCard(row);
  assert.equal(c.label, 'closing reply', 'no "trimmed": nothing was');
  assert.equal(c.turns.at(-1).label, 'closing reply');
  assert.ok(!c.turns.at(-1).dropped, 'and no chip on its last line; the renderer draws one off this');
});

test('a row built by an older pass says so, rather than reading as current', () => {
  // The gap three separate reports walked into. A stale row carries older
  // text (shorter turns, a reply the old cap cut at 600) and on screen looks
  // exactly like a current one, so the cut reads as the whole answer. The
  // crawl heals 120 records a pass, so a store of 233 spends real time half
  // healed: measured on the live cache 2026-08-28, 120 rows at the current
  // version and 113 behind it.
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, replies: [{ at: 'z', text: 'the answer' }] }), 'x');
  assert.equal(transcriptCard(row).staleV, 0, 'a fresh row claims nothing');
  const old = { ...row, v: S.ROW_V - 2 };
  assert.equal(transcriptCard(old).staleV, S.ROW_V - 2, 'and a stale one names the version it is on');
});

test('a version-behind LEAN row claims nothing, because its prose was made here', () => {
  // The warning above is about the TEXT, and reading `row.v` alone made it a
  // claim about the ROW. Since leanRow started stripping the prose (2026-09-02)
  // every row in the store is lean and version-behind at once: the card reads
  // the record and re-summarises it with the code running now, and only `v`
  // stays back, because ensureProse copies PROSE_KEYS and nothing else. So the
  // warning fired on all 345 rows on file and told each reader their turns were
  // cut shorter than they are now, over turns cut by this build.
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, replies: [{ at: 'z', text: 'the answer' }] }), 'x');
  const lean = { ...S.leanRow(row), v: S.ROW_V - 2 };
  assert.ok(data.needsProse(lean), 'the fixture has to be lean for this to mean anything');
  assert.equal(data.staleProse(lean), 0, 'nothing to warn about: the prose has not been read yet');
  // And after the read, when the keys are there but this build wrote them.
  const filled = { ...lean, ...S.summarize(rec({ schema: 4,
    replies: [{ at: 'z', text: 'the answer' }] }), 'x'), v: S.ROW_V - 2, _prose: 'ready' };
  assert.equal(data.staleProse(filled), 0, 'still nothing: the turns on screen are current');
});

test('a row with no reply yet still opens, on the ask, and says why', () => {
  // How this first shipped: gated on `row.reply`, so a hover on an unhealed row
  // did NOTHING and a reader could not tell a missing feature from a missing
  // field. Every ask opens now; the absence is stated rather than performed.
  const row = window.RepoSessionsCache.summarize(rec({ schema: 3 }), 'x');
  assert.equal(row.reply, '', 'no reply on the row');
  const c = transcriptCard(row);
  assert.equal(c.label, 'opening ask', 'the header names what it actually has');
  assert.equal(roles(c), 'u', 'the ask alone');
  assert.equal(c.pending, true, 'and the body draws the why off this');
});

test('a long session reaches the card whole, with nothing to report as dropped', () => {
  // The card held the last 60 turns until 2026-09-08 and said so at its head.
  // The cap was paid for by the committed cache, which stopped carrying turns
  // on 2026-09-02; what is on screen is now built per card from a record the
  // page has already read, so the whole conversation is affordable.
  const prompts = [], replies = [];
  for (let i = 0; i < 70; i++) {
    prompts.push({ at: '2026-08-05T13:' + String(i).padStart(2, '0') + ':00Z', text: 'ask ' + i });
    replies.push({ at: '2026-08-05T13:' + String(i).padStart(2, '0') + ':30Z', text: 'answer ' + i });
  }
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, opening_ask: 'ask 0', prompts, replies }), 'x');
  const c = transcriptCard(row);
  assert.ok(!c.priorCut, 'nothing was dropped, so the card must not say it was');
  // 70 asks and 70 answers, less the opening ask and the closing reply that
  // the scroll back leaves to the row, plus those two back as their own turns.
  assert.equal(c.turns.length, 140, 'every turn, plus the two ends the row carries itself');
  assert.equal(c.turns[1].md, 'answer 0', 'including the first answer, 138 turns from the end');
});

test('the card mounts through the deck\'s own renderer, once per card', async () => {
  // Not a lookalike: chatRender.message is the function every deck slide draws
  // a turn with. What this pins is that the card calls it, and calls it once —
  // the mount is driven by x-effect, and rebuilding on every reactive read
  // would throw away the reader's scroll position mid-scroll.
  const calls = [];
  window.chatRender = {
    ready: async () => {},
    message: (m) => { calls.push(m); return window.document.createElement('div'); },
  };
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, replies: [{ at: 'z', text: 'the answer' }] }), 'x');
  const c = transcriptCard(row);
  await data.mountReplyCard(c);
  assert.equal(calls.length, c.turns.length, 'one message() per turn');
  assert.equal(calls.at(-1).md, 'the answer');
  const n = calls.length;
  await data.mountReplyCard(c);
  assert.equal(calls.length, n, 'the same card does not rebuild');
});

test('the panel and the anchor read one height, never two', async () => {
  // The defect this pane shipped, and the reason the number has one home.
  // anchorMenu decides whether a panel fits below its trigger by estimating
  // height as rows × MENU_ROW. Every other panel here IS a list of rows; this
  // one is a transcript, so nine rows estimated 296px against an actual 480,
  // the fit test passed on the underestimate, and 210px of the card fell below
  // an 800px phone's fold. What you would touch to scroll it was not on screen,
  // which reads as a card that does not scroll rather than one misplaced.
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, replies: [{ at: 'z', text: 'the answer' }] }), 'x');
  transcriptCard(row);
  await Alpine.nextTick();
  const want = data.rowCardMaxH();
  assert.equal(data.rowCardAt.height, want, 'the anchor is told the real height');
  assert.match(data.rowCardStyle, new RegExp('max-height:' + want + 'px'),
    'and the panel is given the same one, off the same call');
  assert.equal(data.rowCardAt.width, data.REPLY_CARD_W, 'with its own width, which is not the other cards\'');
});

test('the height is half the viewport, and never a wall on a tall screen', () => {
  // Two bounds doing different jobs. The fraction keeps it a card on a phone;
  // the pixel ceiling is what stops a tall monitor turning it into a page.
  const real = window.innerHeight;
  try {
    window.innerHeight = 700;
    assert.equal(data.rowCardMaxH(), 350, 'half the viewport');
    window.innerHeight = 1400;
    assert.equal(data.rowCardMaxH(), data.CARD_MAX_PX, 'the ceiling, not 700');
  } finally { window.innerHeight = real; }
});

test('a list card still anchors off its rows, because it is a list of rows', () => {
  const row = window.RepoSessionsCache.summarize(rec(), 'x');
  data.openSessionCard(row, 'tools', null);
  assert.equal(data.rowCardAt.height, undefined,
    'no override: rows × MENU_ROW is the right estimate for a list of rows');
  assert.equal(data.rowCardAt.width, data.ROW_CARD_W, 'and the narrower width');
});

test('the tools card accounts for the agents figure the top-six cut hid', () => {
  // The agents figure opens THIS card, so a card that never names Agent is a
  // dead tap, and that is 7 of the 30 records in the store that dispatch at
  // all: every one of them a single dispatch, well under the busiest six.
  // Above the cut the list already names it and a note would be the page prose
  // rule 2 forbids, so the note is the hidden case only.
  const S = window.RepoSessionsCache;
  const busy = Object.fromEntries(
    'abcdefgh'.split('').map((k, i) => ['tool' + k, 90 - i]));

  data.closeRowCard();
  data.openSessionCard(S.summarize(rec({ tools: { ...busy, Agent: 1 } }), 'x'), 'tools', null);
  assert.ok(!data.rowCard.rows.some(r => r.label === 'Agent'),
    'one dispatch loses to six busier tools, which is the case under test');
  assert.match(data.rowCard.note, /1 of these calls dispatched an agent\./);

  data.closeRowCard();
  data.openSessionCard(S.summarize(rec({ tools: { Bash: 40, Agent: 9 } }), 'x'), 'tools', null);
  assert.ok(data.rowCard.rows.some(r => r.label === 'Agent'), 'above the cut');
  assert.doesNotMatch(data.rowCard.note, /dispatched an agent/,
    'and the list naming it once is the whole account');

  // The note counts CALLS, so it takes the tally even where the row's own
  // figure prefers schema 8's count of what ran. Here 3 were attempted, 1 was
  // refused at the concurrency cap and 2 ran: the card is describing the call
  // list, and the call list has three entries.
  data.closeRowCard();
  const split = S.summarize(rec({
    tools: { ...busy, Agent: 3 }, agents_total: 2, agents_refused: 1,
  }), 'x');
  assert.equal(split.agents, 2, 'the row figure');
  data.openSessionCard(split, 'tools', null);
  assert.match(data.rowCard.note, /3 of these calls dispatched an agent\./);
  data.closeRowCard();
});

test('topToolsLabel and the tools card header reflect failures when present', () => {
  const S = window.RepoSessionsCache;
  const cleanRow = S.summarize(rec({ calls_total: 10, failures: 0, tools: { Bash: 8, Read: 2 } }), 'x');
  assert.equal(data.topToolsLabel(cleanRow), '10 tool calls · Bash 8, Read 2');

  const failedRow = S.summarize(rec({ calls_total: 15, failures: 3, tools: { Bash: 10, Read: 5 } }), 'x');
  assert.equal(data.topToolsLabel(failedRow), '15 tool calls (3 failed) · Bash 10, Read 5');

  data.closeRowCard();
  data.openSessionCard(failedRow, 'tools', null);
  assert.equal(data.rowCard.aside, '3 failed');
  assert.equal(data.rowCard.asideCls, 'text-warning');
  assert.equal(data.rowCard.asideTitle, '3 tool calls failed in this session');
  assert.match(data.rowCard.note, /3 of these calls failed\./);

  data.closeRowCard();
  data.openSessionCard(cleanRow, 'tools', null);
  assert.equal(data.rowCard.aside, '');
  assert.equal(data.rowCard.asideCls, '');
  assert.doesNotMatch(data.rowCard.note, /failed/);
  data.closeRowCard();
});

test('no renderer means an empty host, not a thrown card', async () => {
  delete window.chatRender;
  const row = window.RepoSessionsCache.summarize(
    rec({ schema: 4, replies: [{ at: 'z', text: 'unrendered' }] }), 'x');
  const c = transcriptCard(row);
  await data.mountReplyCard(c);          // must not throw
  assert.equal(c.turns.at(-1).md, 'unrendered', 'and the card still holds the text');
});


test('the row version moved, so one pass re-reads the store and heals it', () => {
  // A row built by an older summarizer is stale against a NEW FIELD and its
  // record's sha will never move again to say so, which is what stalePaths
  // reads the version for.
  const S = window.RepoSessionsCache;
  const listing = [{ path: 'sessions/2026/08/2026-08-05-b8fae678.json', sha: 'same' }];
  const prev = { rows: [{ id: 'b8fae678', day: '2026-08-05', sha: 'same', v: 3 }] };
  assert.deepEqual(S.stalePaths(prev, listing), listing.map(e => e.path),
    'an unchanged blob still has to be re-read when the summarizer gained a field');
});


// ── The stamp of a pass that changes nothing ────────────────────────────────

test('a crawl that finds nothing new stamps its document and does not commit it', () => {
  // buildCache stamps generatedAt on every build. The stored file keeps the
  // older stamp on purpose, and the State view is where last-BUILT is answered.
  const quiet = window.RepoSessionsCache.buildCache(
    { generatedAt: '2026-08-05T10:00:00Z', rows: [], byPath: {} },
    {}, [], '2026-08-05T18:30:00Z', null);
  assert.equal(quiet.generatedAt, '2026-08-05T18:30:00Z');
  assert.equal(window.RepoSessionsCache.cacheChanged(
    { generatedAt: '2026-08-05T10:00:00Z', rows: [] }, quiet), false);
});

// ── Linking a captured file ─────────────────────────────────────────────────
// A record stores "<checkout>/<path>" and names that checkout's branch, and
// nothing in the store knows the OWNER. The estate is the only place that does,
// which is why the session brief takes its file link as a host-supplied
// function rather than deriving one.

test('a captured path resolves to the owner and the branch the session was on', () => {
  data.entries = [{ repo: 'mehrlander/web-tools' }, { repo: 'mehrlander/home' }];
  const row = window.RepoSessionsCache.summarize(rec(), 'x');
  // At the BRANCH, not at main: a file opened during a session is the version
  // that session saw.
  assert.equal(data.sessionFileUrl(row, 'web-tools/lib/a.js'),
    'https://github.com/mehrlander/web-tools/blob/claude/a-1/lib/a.js');
});

test('a checkout the session did not name falls back to the default branch', () => {
  // The merged case: the row lists one checkout and the path names another the
  // estate still knows. Reading it at the default beats not linking it.
  data.entries = [{ repo: 'mehrlander/web-tools' }, { repo: 'example/home' }];
  data.activity = { 'example/home': { defaultBranch: 'main' } };
  const row = window.RepoSessionsCache.summarize(rec(), 'x');
  assert.equal(data.sessionFileUrl(row, 'home/b.md'),
    'https://github.com/example/home/blob/main/b.md');
});

test('an unresolvable checkout yields no link rather than a guessed one', () => {
  // The Files pane renders a plain row for an empty href. A guessed owner would
  // render a link that 404s, which is worse than saying nothing.
  data.entries = [{ repo: 'mehrlander/web-tools' }];
  const row = window.RepoSessionsCache.summarize(rec(), 'x');
  assert.equal(data.sessionFileUrl(row, 'somebody-elses-repo/x.js'), '');
  assert.equal(data.sessionFileUrl(row, 'no-slash-at-all'), '');
});

// ── A lean row reads its record on open (2026-09-02) ───────────────────────
// The writer strips the prose from stored rows (repo-sessions-cache.js,
// PROSE_KEYS). A card opened on one draws the ask at once, reads the record
// through the same memo the detail uses, and rebuilds its fields in place.
test('a lean row opens on the ask, reads the record once, and fills the card', async () => {
  const S = window.RepoSessionsCache;
  // Its own id: the record memo is per page, and the default fixture's id has
  // been read by earlier tests here without a reply.
  const ident = { short: 'leanrow1', session_id: 'leanrow1-0000-0000-0000-000000000000' };
  const full = S.summarize(rec({ ...ident, schema: 4,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' }],
    replies: [{ at: '2026-08-05T16:00:00Z', text: 'and here is what came of it' }] }), 'lean1');
  const row = S.leanRow(full);
  assert.ok(data.needsProse(row), 'no prose keys at all is the lean shape');
  assert.ok(!data.needsProse(full), 'a summarised row is complete as it stands');
  FILES[S.pathOf(row)] = rec({ ...ident, schema: 4,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' }],
    replies: [{ at: '2026-08-05T16:00:00Z', text: 'and here is what came of it' }] });
  gh.reads.length = 0;
  const first = transcriptCard(row);
  assert.equal(first.label, 'opening ask', 'the first frame has the ask alone');
  assert.equal(first.pending, true);
  assert.equal(first.pendingNote, 'Reading the session record…');
  await until(() => !data.rowCard.pending, 'the record');
  const c = data.rowCard;
  assert.equal(c.key, first.key, 'the same card, rebuilt in place');
  assert.equal(c.pending, false);
  assert.equal(c.label, 'closing reply');
  assert.equal(c.turns.at(-1).md, 'and here is what came of it');
  assert.equal(asked(S.pathOf(row)), 1, 'one record read');
  // A second open costs nothing: the row now carries what the card needs.
  data.closeRowCard();
  data.openSessionCard(row, 'state', null);
  await settle(4);
  assert.equal(asked(S.pathOf(row)), 1, 'still one read');
});

test('a row whose record left main opens the archived one', async () => {
  const S = window.RepoSessionsCache;
  const old = rec({ short: '0a0b0c0d', session_id: '0a0b0c0d-0000-0000-0000-000000000000' });
  const row = S.leanRow(S.summarize(old, 'gone1'));
  const source = 'claude-code/' + S.pathOf(row).replace(/^sessions\//, '');
  // The archive is this one store's, which the file's stand-in registry is not.
  const store = 'mehrlander/web-tools-private', archive = 'mehrlander/session-histories';
  hold({ [archive + ':' + source]: old });
  gh.requests.length = 0;
  window.__app.REGISTRY_REPO = store;
  try {
    const got = await data.readRecord(row);
    assert.equal(got.short, '0a0b0c0d');
    assert.equal(got._archive.source, source);
    assert.deepEqual(gh.requests.filter(r => r.path.startsWith('git/')).map(r => r.repo + ' ' + r.path.split('/')[1]),
      [store + ' trees', archive + ' trees', archive + ' blobs']);
  } finally { window.__app.REGISTRY_REPO = REGISTRY; }
});

// ── Where the reader is, and one turn opened ───────────────────────────────
// Two questions a scrolling transcript could not answer: which exchange am I
// in, and what does the rest of this turn say. The first is arithmetic on the
// card's own list and is tested here; the geometry that picks the turn under
// the header is a layout read, so it belongs in a browser and not in jsdom.

test('every turn carries the exchange it belongs to, counted from the end', () => {
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, exchanges: 3, opening_ask: 'one',
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'one' },
              { at: '2026-08-05T14:00:00Z', text: 'two' },
              { at: '2026-08-05T15:00:00Z', text: 'three' }],
    replies: [{ at: '2026-08-05T13:30:00Z', text: 'answering one' },
              { at: '2026-08-05T14:30:00Z', text: 'answering two' },
              { at: '2026-08-05T15:30:00Z', text: 'answering three' }] }), 'x');
  const c = transcriptCard(row);
  assert.deepEqual(plain(c.turns.map(t => [t.role[0], t.n])),
    [['u', 1], ['a', 1], ['u', 2], ['a', 2], ['u', 3], ['a', 3]],
    'an assistant turn takes the number of the ask above it, not one of its own');
  assert.ok(c.turns.every(t => t.nTotal === 3), 'and every turn knows the total');
});

test('the numbering counts backwards, so a short row count lands on the ask', () => {
  // The case forward numbering gets wrong. `exchanges` comes off the RECORD
  // and the card's user turns are derived, so the two can disagree; here the
  // row claims 42 and the card holds 40. Counted from the end the last user
  // turn is the total by construction and the slack falls on the opening ask,
  // which is pinned to 1. Forward it would fall on the CLOSING exchange, the
  // one the card opens on and the one a reader checks.
  const S = window.RepoSessionsCache;
  const prompts = [], replies = [];
  for (let i = 0; i < 40; i++) {
    prompts.push({ at: '2026-08-05T13:00:' + String(i).padStart(2, '0') + 'Z', text: 'ask ' + i });
    replies.push({ at: '2026-08-05T13:30:' + String(i).padStart(2, '0') + 'Z', text: 'answer ' + i });
  }
  const row = S.summarize(rec({ schema: 4, exchanges: 42, opening_ask: 'ask 0', prompts, replies }), 'x');
  const c = transcriptCard(row);
  assert.equal(c.turns[0].n, 1, 'the ask is the first exchange whatever the row counted');
  assert.equal(c.turns.at(-1).n, 42, 'and the last turn is the last exchange');
  const asks = c.turns.filter(t => t.role === 'user');
  assert.equal(asks.at(-1).n, 42);
  assert.equal(asks.at(-2).n, 41, 'consecutive back from the end, with no off-by-one');
});

test('a row that never counted its asks numbers off what the card holds', () => {
  // exchanges is 0 on a row summarised before the field existed. A total below
  // the turns on screen is the one arithmetic error a reader spots instantly.
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, exchanges: 0, opening_ask: 'one',
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'one' },
              { at: '2026-08-05T14:00:00Z', text: 'two' }],
    replies: [{ at: '2026-08-05T15:00:00Z', text: 'the answer' }] }), 'x');
  const c = transcriptCard(row);
  assert.equal(c.turns.at(-1).nTotal, 2, 'the floor is the user turns the card is holding');
  assert.ok(c.turns.every(t => t.n >= 1 && t.n <= t.nTotal));
});

test('each turn carries the ask it answers, so the header names it', () => {
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, opening_ask: 'the opening question',
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'the opening question' },
              { at: '2026-08-05T14:00:00Z', text: 'the second question' }],
    replies: [{ at: '2026-08-05T14:30:00Z', text: 'the closing answer' }] }), 'x');
  const c = transcriptCard(row);
  assert.equal(c.turns.at(-1).asked, 'the second question',
    'a reply is titled by its own ask, not by the session opener');
  assert.equal(c.turns[0].asked, 'the opening question');
});

test('a slower first mount cannot overwrite the transcript a later one drew', async () => {
  // The race a lean row loses. The card opens holding the ask, the record
  // lands, and fillProse republishes the same key with the whole
  // conversation: two mounts in flight under one name, finishing in the
  // wrong order because the first is the one that waited for the renderer.
  // Reproduced by releasing them in reverse, which is what a cold page does.
  const S = window.RepoSessionsCache;
  const releases = [];
  const drawn = [];
  window.chatRender = {
    ready: () => new Promise(r => releases.push(r)),
    message: (m) => { drawn.push(m.md); return window.document.createElement('div'); },
  };
  const ident = { short: 'raceabc1', session_id: 'raceabc1-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4, exchanges: 2,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'do the thing' },
              { at: '2026-08-05T15:00:00Z', text: 'and now this' }],
    replies: [{ at: '2026-08-05T16:00:00Z', text: 'and here is what came of it' }] });
  const row = S.leanRow(S.summarize(body, 'race1'));
  FILES[S.pathOf(row)] = body;

  transcriptCard(row);                       // mount one: the ask, waiting on ready()
  await until(() => releases.length === 2, 'the record to land, and mount two to start under the same key');
  releases.pop()();                          // the LATER one finishes first
  await until(() => drawn.length > 1, 'it to draw the whole conversation');
  await settle(4);
  const full = drawn.length;
  releases.pop()();                          // then the stale one resumes
  await settle(4);
  assert.equal(drawn.length, full, 'which draws nothing, rather than the ask over the top of it');
});

// ── The header's own timeline ──────────────────────────────────────────────
// The position moved into the big number, the clock became the reader's own,
// and the rail places each exchange by WHEN it happened. All three need the
// instant, which the row does not carry: its `ts` is a UTC clock with no date.
// The record does, and the card always has it, so these hold the join.

test('a turn is placed by its instant, taken from the record', () => {
  const S = window.RepoSessionsCache;
  const ident = { short: 'railabc1', session_id: 'railabc1-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4, exchanges: 3,
    started: '2026-08-05T12:00:00Z', ended: '2026-08-05T16:00:00Z',
    prompts: [{ at: '2026-08-05T12:00:00Z', text: 'the opening ask' },
              { at: '2026-08-05T14:00:00Z', text: 'halfway through' },
              { at: '2026-08-05T15:00:00Z', text: 'and the last one' }],
    replies: [{ at: '2026-08-05T13:00:00Z', text: 'an answer' },
              { at: '2026-08-05T16:00:00Z', text: 'the closing answer' }] });
  const row = S.summarize(body, 'rail1');
  data._records[row.id] = body;
  const c = transcriptCard(row);
  const pcts = c.turns.map(t => Math.round(t.pct));
  assert.deepEqual(plain(pcts), [0, 25, 50, 75, 100],
    'four hours of session, and each turn lands where its own clock puts it');
  assert.equal(c.span.ms, 4 * 3600e3, 'the span is the session, not the card');
  assert.equal(c.ticks.length, 3, 'one tick an exchange, which is what the number counts');
  assert.deepEqual(plain(c.ticks.map(t => t.n)), [1, 2, 3]);
  data._records[row.id] = undefined;
});

test('with no record the rail spaces its ticks and claims nothing about time', () => {
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ schema: 4, exchanges: 2,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'one' },
              { at: '2026-08-05T15:00:00Z', text: 'two' }],
    replies: [{ at: '2026-08-05T16:00:00Z', text: 'the answer' }] }), 'x');
  const c = transcriptCard(row);          // no _records entry for this id
  assert.deepEqual(plain(c.turns.map(t => t.pct)), [0, 50, 100], 'every turn still has a place');
  assert.deepEqual(plain(c.ticks.map(t => t.pct)), [0, 50]);
});

test('the clock is the reader\'s, and names the date only across one', () => {
  const S = window.RepoSessionsCache;
  const ident = { short: 'clockab1', session_id: 'clockab1-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4, exchanges: 2,
    started: '2026-08-05T12:00:00Z', ended: '2026-08-06T12:00:00Z',
    prompts: [{ at: '2026-08-05T12:00:00Z', text: 'the opening ask' },
              { at: '2026-08-06T11:00:00Z', text: 'a day later' }],
    replies: [{ at: '2026-08-06T12:00:00Z', text: 'the closing answer' }] });
  const row = S.summarize(body, 'clock1');
  data._records[row.id] = body;
  const c = transcriptCard(row);
  const first = data.localClock(c.turns[0].atMs, c.turns[0].ts);
  const last = data.localClock(c.turns.at(-1).atMs, c.turns.at(-1).ts);
  // By the machine's own locale, which may be a 24-hour one.
  const month = new Date(c.turns.at(-1).atMs).toLocaleString([], { month: 'short' });
  assert.match(first, /^\d{1,2}[:.]\d\d(\s?[AP]M)?$/i, 'a time a person reads, and not the row\'s UTC clock');
  assert.ok(last.includes(month), 'the day is named once the session has crossed one');
  assert.ok(!first.includes(month), 'and not before');
  data._records[row.id] = undefined;
});

test('a turn with no instant still prints something rather than nothing', () => {
  assert.equal(data.localClock(0, '13:51:08'), '13:51:08 UTC', 'the row\'s own string is the floor, and says its zone');
  assert.equal(data.localClock(0, ''), '');
});

test('the time in a turn\'s tip is the reader\'s clock, not a UTC one with nothing to say so', () => {
  const tz = process.env.TZ, had = window.chatRender, drawn = [];
  process.env.TZ = 'America/Phoenix';   // seven hours behind UTC all year
  window.chatRender = { message: (m) => { drawn.push(m.ts); return window.document.createElement('div'); } };
  try {
    data.drawCardTurn({ role: 'user', md: 'hello', ts: '15:02:11', atMs: Date.parse('2026-08-05T15:02:11Z'), at: ['turn', 0] });
    data.drawCardTurn({ role: 'user', md: 'hello', ts: '15:02:11', atMs: 0, at: ['turn', 0] });
    data.drawCardTurn({ role: 'user', md: 'hello', ts: '', atMs: 0, at: ['turn', 0] });
  } finally { window.chatRender = had; if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz; }
  assert.match(drawn[0], /^0?8[:.]02(\sAM)?$/);
  assert.deepEqual(drawn.slice(1), ['15:02:11 UTC', '']);
});

// ── A tap opens the session's deck, at the exchange that was tapped ────────
// The card is a scan; reading one turn whole is a different act, and the deck
// is already the surface for it. What has to hold is the handover: the deck
// must open on the exchange the reader touched rather than at the top.

test('deckSlideAt picks the exchange the instant falls inside', () => {
  const g = [
    [{ role: 'user', at: '2026-08-05T13:00:00Z' }, { role: 'assistant', at: '2026-08-05T13:10:00Z' }],
    [{ role: 'user', at: '2026-08-05T14:00:00Z' }, { role: 'assistant', at: '2026-08-05T14:20:00Z' }],
    [{ role: 'user', at: '2026-08-05T15:00:00Z' }],
  ];
  const at = (v) => Date.parse(v);
  assert.equal(data.deckSlideAt(g, at('2026-08-05T13:00:00Z')), 0, 'the ask that starts a slide');
  assert.equal(data.deckSlideAt(g, at('2026-08-05T14:20:00Z')), 1,
    'a reply lands on the exchange it belongs to, not the one after it');
  assert.equal(data.deckSlideAt(g, at('2026-08-05T15:00:00Z')), 2);
  assert.equal(data.deckSlideAt(g, at('2026-08-05T12:00:00Z')), 0, 'before the first, the first');
  assert.equal(data.deckSlideAt(g, 0), undefined, 'no instant, no claim about a slide');
  assert.equal(data.deckSlideAt([], at('2026-08-05T13:00:00Z')), undefined);
});

test('tapping a turn opens the record at that exchange', async () => {
  const S = window.RepoSessionsCache;
  const ident = { short: 'deckabc1', session_id: 'deckabc1-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4, exchanges: 3,
    started: '2026-08-05T13:00:00Z', ended: '2026-08-05T15:30:00Z',
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'the opening ask' },
              { at: '2026-08-05T14:00:00Z', text: 'the second ask' },
              { at: '2026-08-05T15:00:00Z', text: 'the third ask' }],
    replies: [{ at: '2026-08-05T13:30:00Z', text: 'answering the first' },
              { at: '2026-08-05T14:30:00Z', text: 'answering the second' },
              { at: '2026-08-05T15:30:00Z', text: 'the closing answer' }] });
  const row = S.summarize(body, 'deck1');
  FILES[S.pathOf(row)] = body;
  data._records[row.id] = body;
  const c = transcriptCard(row);
  OPENED = []; OPENED_AT = [];
  const second = c.turns.find(t => t.n === 2 && t.role === 'user');
  assert.ok(second, 'the fixture has to hold a second exchange');
  await data.openTurnDeck(second);
  assert.equal(OPENED.length, 1, 'one tap reaches the deck');
  assert.equal(OPENED[0].short, 'deckabc1', 'with this session\'s record');
  assert.equal(OPENED_AT[0].start, 1, 'opened on the exchange that was tapped');
  data._records[row.id] = undefined;
});

test('a scroll-back turn with no record behind it opens the deck all the same', async () => {
  // The instants come from the record, so a card drawn before it lands has
  // none for its middle turns; the ask and the reply keep theirs, since the
  // row carries `started` and `ended`. The tap must still work, and must not
  // invent a slide.
  const S = window.RepoSessionsCache;
  const ident = { short: 'deckdef2', session_id: 'deckdef2-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'the opening ask' },
              { at: '2026-08-05T14:00:00Z', text: 'the second ask' }],
    replies: [{ at: '2026-08-05T13:30:00Z', text: 'answering the first' },
              { at: '2026-08-05T15:00:00Z', text: 'the closing answer' }] });
  const row = S.summarize(body, 'deck2');
  FILES[S.pathOf(row)] = body;
  const c = transcriptCard(row);          // no record cached, so no instants
  const middle = c.turns.find(t => (t.at || [])[0] === 'turn');
  assert.ok(middle, 'the fixture has to hold a scroll-back turn');
  assert.equal(middle.atMs, 0, 'and it has no instant without the record');
  OPENED = []; OPENED_AT = [];
  await data.openTurnDeck(middle);
  assert.equal(OPENED.length, 1, 'the deck still opens');
  assert.equal(OPENED_AT[0].start, undefined, 'at its own default slide, claiming nothing');
});

test('the card survives the deck, and dismisses normally once it is gone', async () => {
  // A takeover is appended to the body, so every click inside it is outside
  // the card. Unguarded, the click that closes the deck took the card with
  // it and the reader came back to the session list rather than to the
  // sentence they left.
  const S = window.RepoSessionsCache;
  const ident = { short: 'guarded1', session_id: 'guarded1-0000-0000-0000-000000000000' };
  const body = rec({ ...ident, schema: 4,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'the opening ask' }],
    replies: [{ at: '2026-08-05T14:00:00Z', text: 'the closing answer' }] });
  const row = S.summarize(body, 'guard1');
  FILES[S.pathOf(row)] = body;
  const c = transcriptCard(row);
  OPENED = []; OPENED_AT = [];
  await data.openTurnDeck(c.turns[0]);
  assert.equal(OPENED.length, 1, 'the deck opened');

  data.rowCardOutside();
  assert.ok(data.rowCard, 'a click outside while the deck is up leaves the card alone');

  window.sessionRender.fireClose();
  data.rowCardOutside();
  assert.ok(data.rowCard, 'and the click that closed the deck does not fall through either');

  await settle(4);      // the guard clears a tick later
  data.rowCardOutside();
  assert.equal(data.rowCard, null, 'once the deck is gone the card dismisses as it always did');
});

test('a deck that never opens does not leave the card undismissable', async () => {
  const S = window.RepoSessionsCache;
  const row = S.summarize(rec({ short: 'noopen1', session_id: 'noopen1-0000-0000-0000-000000000000' }), 'noopen');
  const c = transcriptCard(row);
  const real = window.sessionRender.open;
  window.sessionRender.open = async () => { throw new Error('no deck'); };
  try {
    await data.openTurnDeck(c.turns[0]);
    data.rowCardOutside();
    assert.equal(data.rowCard, null, 'the guard is released when there is nothing to guard');
  } finally { window.sessionRender.open = real; }
});

test('topicBadge relays turn count as a clean string', () => {
  assert.equal(data.topicBadge(null), '');
  assert.equal(data.topicBadge({ turns: 0 }), '');
  assert.equal(data.topicBadge({ turns: 1, spans: [[0, 0]] }), '1');
  assert.equal(data.topicBadge({ turns: 4, spans: [[0, 0], [3, 5]] }), '4');
});

test('sessionTopicHopPaths traces return arcs from emoji edge into margin', () => {
  const rowNoAgenda = { topics: ['A', 'B'] };
  assert.equal(data.sessionTopicHopPaths(rowNoAgenda), '');

  const agenda = [
    { topic: 'A', turns: [0, 0] },
    { topic: 'B', turns: [1, 2] },
    { topic: 'A', turns: [3, 5] },
    { topic: 'C', turns: [6, 6] },
  ];
  const S = window.RepoSessionsCache;
  const row = { id: 'hop1', topicAgenda: S.topicStretches(agenda) };
  const hops = data.sessionTopicHopPaths(row);
  assert.ok(hops.includes('C'), 'upward return to earlier topic generates a curved arc');
  assert.ok(hops.startsWith('M 0 '), 'arc starts at the outer edge of the emoji');
});

test('a topic card lists Gemini headlines for its turns and toggles off on re-tap', async () => {
  const S = window.RepoSessionsCache;
  const agenda = [
    { topic: 'First Work', kind: 'new', area: 'App shell', turns: [0, 1] },
    { topic: 'Second Work', turns: [2, 2] },
    // The state is the LAST stretch's (RepoSessionsCache.topicList).
    { topic: 'First Work', turns: [3, 3],
      state: { glyph: '🟢', name: 'Ready', line: '🟢 **Ready to continue:** next' } },
  ];
  const path = 'sessions/topics/2026/08/2026-08-05-topcard1.json';
  FILES[path] = { turns: [
    { turn: 0, headline: 'Opened the work', summary: 'long 0' },
    { turn: 1, headline: null, summary: null },
    { turn: 2, headline: 'Elsewhere', summary: 'long 2' },
    { turn: 3, headline: '', summary: 'Came back to it' },
  ] };
  data.sessionTopicsDoc = { sessions: { topcard1: { path, analyzed_at: '2026-08-05T15:00:00Z' } } };
  const row = { id: 'topcard1', topicAgenda: S.topicStretches(agenda) };

  const ev = { currentTarget: {} };
  const filled = data.openSessionAtTopic(row, 'First Work', ev);
  assert.equal(data.rowCard.kind, 'headlines', 'a short list, not the transcript');
  assert.equal(data.rowCard.count, 3, 'three turns across two visits');
  assert.equal(data.rowCard.topicGlyph, '🟢');
  assert.equal(data.rowCard.meta, 'New work · App shell');
  assert.equal(data.rowCard.state, '🟢 Ready to continue: next', 'bold markers dropped');
  assert.ok(data.rowCard.loading, 'opens before the companion lands');
  await filled;
  assert.deepEqual(plain(data.rowCard.rows), [
    { n: 1, text: 'Opened the work', gap: false },
    { n: 2, text: '', gap: false },
    { n: 4, text: 'Came back to it', gap: true },
  ], 'numbered from 1, a skipped turn left empty, a return opens with a rule');
  assert.equal(data.rowCard.loading, false);

  data.openSessionAtTopic(row, 'First Work', ev);
  assert.equal(data.rowCard, null, 'tapping again toggles off the topic card');

  // The card's route onward opens the session at the topic.
  const origDetail = data.openSessionDetail;
  let calledDetail = null;
  data.openSessionDetail = (r) => { calledDetail = r; };
  try {
    await data.openSessionAtTopic(row, 'First Work', ev);
    data.openCardTopic();
    assert.equal(data.rowCard, null, 'the card closes on the way out');
    assert.equal(data._openCard?.topic, 'First Work');
    assert.equal(calledDetail, row);
  } finally {
    data.openSessionDetail = origDetail;
    data._openCard = null;
  }
});

test('a topic card over a companion with no per-turn headlines says so', async () => {
  const S = window.RepoSessionsCache;
  const path = 'sessions/topics/2026/08/2026-08-05-topcard2.json';
  FILES[path] = { title: 'old', summary: 'format 4', agenda: [] };
  data.sessionTopicsDoc = { sessions: { topcard2: { path, analyzed_at: '' } } };
  const row = { id: 'topcard2', topicAgenda: S.topicStretches([{ topic: 'Only', turns: [0, 2] }]) };
  await data.openSessionAtTopic(row, 'Only', { currentTarget: {} });
  assert.deepEqual(plain(data.rowCard.rows), []);
  assert.match(data.rowCard.note, /before it wrote a headline/);
  data.closeRowCard();
});

test('sessionTopicItems consolidates minor asides into Other and abuts zero-gap', () => {
  const S = window.RepoSessionsCache;
  const agenda = [
    { topic: 'Topic 1', turns: [0, 4], minor: false },
    { topic: 'Topic 2', turns: [5, 7], minor: false },
    { topic: 'Aside 1', turns: [8, 8], minor: true },
    { topic: 'Topic 3', turns: [9, 14], minor: false },
    { topic: 'Topic 4', turns: [15, 16], minor: false },
  ];
  const row = { id: 'zero1', turn_count: 17, topicAgenda: S.topicStretches(agenda) };
  const items = data.sessionTopicItems(row);
  assert.equal(items.length, 5, 'five items including Other');
  assert.equal(items[0].topic, 'Topic 1');
  assert.equal(items[1].topic, 'Topic 2');
  assert.equal(items[2].topic, 'Other');
  assert.equal(items[2].minor, true);
  assert.equal(items[2].turns, 1);
  assert.deepEqual(plain(items[2].spans), [[8, 8]]);
  assert.equal(items[3].topic, 'Topic 3');
  assert.equal(items[4].topic, 'Topic 4');

  // Verify label
  assert.equal(data.sessionTopicLabel(items[2]), 'Other · 1 turn aside');

  // Verify exact zero-gap abutting
  const p1 = data.sessionTopicChronoPath(row, items[0]);
  const p2 = data.sessionTopicChronoPath(row, items[1]);
  const pOther = data.sessionTopicChronoPath(row, items[2]);
  const p3 = data.sessionTopicChronoPath(row, items[3]);
  const p4 = data.sessionTopicChronoPath(row, items[4]);

  // Topic 1 ends at 5/17*100 = 29.41176%
  // Topic 2 starts at 5/17*100 = 29.41176%
  assert.ok(p1.includes('M 2 2 h 25.41176'), 'Topic 1 starts at 0 and spans width 29.41176');
  assert.ok(p2.includes('M 31.41176'), 'Topic 2 starts at 29.41176 (x + r = 29.41176 + 2)');
  assert.ok(pOther.includes('M 49.05882'), 'Other starts at 47.05882 (8/17*100)');
  assert.ok(p3.includes('M 54.94117'), 'Topic 3 starts at 52.94117 (9/17*100)');
  assert.ok(p4.includes('M 90.23529'), 'Topic 4 starts at 88.23529 (15/17*100)');
});

// ── A deep link that opened the swiper before the rollup was joined ─────────
// Reported 2026-10-22: the header read "HEAD", the branch the session's
// checkout was detached at, where Gemini's title was due. The deck froze its
// rows when it opened, and the rollup landed after. The join now re-seats the
// open deck's rows, in place, and re-titles the slide in view.
test('the topics join re-seats an open deck\'s rows in place and re-titles the slide', async () => {
  seed([rec({ repos: [{ name: 'web-tools', branch: 'HEAD', lines: 1 }] })]);
  const rows = [data.sessionRows_[0]];
  assert.equal(rows[0].topicTitle, undefined);
  const titles = [];
  data.items.sessions = { rows, i: 0, find: '', finds: {} };
  const held = data.items.sessions.rows;
  data.decks.sessions = { setTitle: (t) => titles.push(t) };
  hold({ 'state/session-topics.json': { sessions: { b8fae678: {
    title: 'Gemini names it', summary: 'What it was about.', topics: ['The thing'], agenda: [] } } } });
  try {
    await data.loadSessionTopics();
    assert.equal(data.items.sessions.rows, held, 'the same array, which the deck tells live from replaced by');
    assert.equal(data.items.sessions.rows[0].topicTitle, 'Gemini names it');
    assert.deepEqual(titles, ['Gemini names it'], 'the header takes the title the slide was owed');
  } finally {
    data.items.sessions = null; data.decks.sessions = null; hold({});
  }
});

// ── Launched sessions: labelled, and filtered only on request ──────────────
// A session another Claude session started (create_session) carries
// `launched` on its row. The owner asked for them labelled and filterable, not
// left out: on 2026-11-08 and 09 sixty-nine reader and test sessions inflated
// home's count on the Repos tab, and four others like them did real work. So
// the default shows every session and every count stays what it was, and the
// filter narrows the rows every tab is drawn from, the Repos tab's included.

const LAUNCH = 'claude_code_mcp_seed';
const startedBy = (short, client, repo) => window.RepoSessionsCache.summarize(rec({
  short, session_id: short + '-x', agent_session: 'https://claude.ai/code/session_' + short,
  repos: [{ name: repo, branch: 'claude/' + short + '-1', lines: 1 }],
  prompts: [{ at: '2026-08-05T13:00:00Z', text: 'an ask', line: { clientPlatform: client } }],
}), 'sha-' + short);
function seedLaunched() {
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionGrain = 'session';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  data.sessionLaunched = '';
  data.activityQuery = '';
  data.activity = {};
  data.sessionRows_ = [
    startedBy('own00001', 'ios', 'web-tools'), startedBy('own00002', 'web_claude_ai', 'web-tools'),
    startedBy('bot00001', LAUNCH, 'home'), startedBy('bot00002', LAUNCH, 'home'), startedBy('bot00003', LAUNCH, 'home'),
  ];
}
const shownMarks = () => [...window.document.querySelectorAll('[data-session-launched-mark]')]
  .filter(el => el.style.display !== 'none');

test('a launched session is labelled in the Cards layout, and every session shows by default', async () => {
  seedLaunched();
  await Alpine.nextTick();
  assert.equal(data.sessionNodes.length, 5, 'none is left out by default');
  assert.equal(data.shownSessionRows, data.allSessionRows, 'the default is no filter at all, so no count moves');
  assert.equal(shownMarks().length, 3, 'the List marks the three launched rows and no other');
  for (const el of shownMarks()) {
    assert.ok(el.querySelector('i.ph-robot'), 'the mark is the robot');
    assert.match(el.getAttribute('data-title-tip') || '', /^Started by another session$/);
  }
  data.sessionRows_ = [];
});

test('the launched filter shows only them or leaves them out, on every tab', async () => {
  seedLaunched();
  // A stub too: a session named only by a branch's commit trailer, which has
  // no record to say who started it.
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [
    { name: 'ghost-work', group: 'active', date: '2026-08-05', sessions: ['https://claude.ai/code/session_GHOST'] },
  ] } } };
  const ids = () => plain(data.sessionNodes.map(n => n.kind === 'stub' ? 'stub' : n.id).sort());
  const reposRows = () => plain(data.sessionReposCfg.rows().map(r => r.id).sort());
  try {
    assert.deepEqual(plain(data.sessionLaunchedCounts), { all: 6, launched: 3, rest: 3 }, 'the stub is a row, so it counts');
    assert.equal(data.showLaunchedChips, true);
    const allKey = data.sessionReposCfg.key();
    assert.equal(reposRows().length, 5);

    data.sessionLaunched = 'only';
    assert.deepEqual(ids(), ['bot00001', 'bot00002', 'bot00003'], 'a stub cannot say, so it goes');
    assert.deepEqual(plain(data.sessionRepos), [{ repo: 'home', count: 3 }], 'the repo chips recount under it');
    assert.deepEqual(reposRows(), ['bot00001', 'bot00002', 'bot00003'], 'the Repos tab folds only these');
    assert.notEqual(data.sessionReposCfg.key(), allKey, 'and refolds when the filter moves');
    assert.equal(data.countsClosingStates.total, 3, 'Counts follows');
    assert.equal(data.countsBranchesPerSession.reduce((n, b) => n + b.n, 0), 3);
    assert.deepEqual(plain(data.sessionLaunchedCounts), { all: 6, launched: 3, rest: 3 },
      'its own chips count what each would leave, so they do not move under it');

    data.sessionLaunched = 'hide';
    assert.deepEqual(ids(), ['own00001', 'own00002', 'stub'], 'a stub stays when launched sessions are left out');
    assert.deepEqual(plain(data.sessionRepos), [{ repo: 'web-tools', count: 2 }, { repo: 'widget', count: 1 }]);
    assert.deepEqual(reposRows(), ['own00001', 'own00002'], 'home no longer counts the batches');
    assert.equal(data.countsClosingStates.total, 2);

    // The Table at the session grain is built off the same nodes, the stub
    // as a marked row of its own.
    data.sessionTab = 'table';
    assert.deepEqual(plain(data.grainRows.map(r => r.id)), plain(data.sessionNodes.map(n => n.id)));
    assert.equal(data.grainRows.filter(r => r.stub).length, 1, 'the stub rides along, marked');
    // And at the pair grain, whose rows are sessions too, the chips stay.
    data.sessionGrain = 'edge';
    assert.equal(data.showLaunchedChips, true);
    data.sessionGrain = 'session';

    data.sessionLaunched = '';
    assert.equal(ids().length, 6, 'and All brings every one back');
  } finally {
    data.sessionLaunched = '';
    data.sessionTab = 'list';
    data.activity = {};
    data.sessionRows_ = [];
  }
});

test('the launched chips hide with one option, and stay while lit', () => {
  seedLaunched();
  data.sessionRows_ = data.sessionRows_.slice(0, 2);
  assert.equal(data.showLaunchedChips, false, 'no launched session in view, so a filter would be furniture');
  data.sessionLaunched = 'only';
  assert.equal(data.showLaunchedChips, true, 'lit, it stays in reach of the reader who wants it off');
  assert.equal(data.sessionNodes.length, 0);
  data.sessionLaunched = '';
  data.sessionRows_ = [];
});

test('the launched filter rides the address as a session search field', async () => {
  seedLaunched();
  const seeds = [];
  shell.setSessionSearch = (seed) => seeds.push(seed);
  try {
    data.sessionLaunched = 'hide';
    await Alpine.nextTick();
    assert.equal(seeds.at(-1)?.launched, 'hide', 'the stamp carries it');
    data.applySessionSearchSeed({ q: '', scope: 'all', launched: 'only' });
    assert.equal(data.sessionLaunched, 'only', 'and a cold link restores it');
    data.applySessionSearchSeed({ q: '', scope: 'all', launched: 'everything' });
    assert.equal(data.sessionLaunched, '', 'a value it does not know shows every session');
  } finally {
    delete shell.setSessionSearch;
    data.sessionLaunched = '';
    data.sessionScope = 'all';
    data.sessionRows_ = [];
  }
});

// A lean row holds no prose, so a card on it reads the record.
const leanCard = (short) => {
  const S = window.RepoSessionsCache, body = rec({ short, session_id: short + '-0000-0000-0000-000000000000', schema: 4,
    prompts: [{ at: '2026-08-05T13:00:00Z', text: 'the opening ask' }], replies: [{ at: '2026-08-06T14:00:00Z', text: 'the closing answer' }] });
  const row = S.leanRow(S.summarize(body, short));
  return { row, path: S.pathOf(row), body };
};
const cardOn = (row, cls) => { data.closeRowCard(); data.openSessionCard(row, cls, { currentTarget: {} }); };

test('a record that could not be read is asked for again when the card is opened again', async () => {
  const { row, path, body } = leanCard('leanfail');
  delete FILES[path];
  cardOn(row, 'turns');
  await settle(4);
  assert.match(data.rowCard.pendingNote, /^The session record could not be read: /);
  FILES[path] = body;
  cardOn(row, 'turns');
  await settle(4);
  assert.equal(data.rowCard.turns.at(-1).md, 'the closing answer');
  data.closeRowCard();
});

test('two cards opened during one read both get it', async () => {
  const { row, path, body } = leanCard('leantwo1');
  FILES[path] = body;
  gh.reads.length = 0;
  cardOn(row, 'turns');
  cardOn(row, 'state');
  await settle(4);
  assert.equal(data.rowCard.cls, 'state');
  assert.doesNotMatch(data.rowCard.pendingNote, /Reading/, 'the card on screen is not left reading');
  assert.equal(asked(path), 1);
  data.closeRowCard();
});

test('a card names the day at both ends of a session that ran past one', () => {
  const span = (hours) => { data.rowCard = { span: { a: Date.parse('2026-08-05T13:00:00Z'), b: Date.parse('2026-08-05T13:00:00Z') + hours * 3600e3, ms: 1 } }; return [data.spanLabel('a'), data.spanLabel('b')]; };
  assert.doesNotMatch(span(1).join(), /Aug/);
  assert.match(span(27)[0], /Aug/);
  assert.match(span(27)[1], /Aug/);
  data.rowCard = null;
});

test('rows replaced by as many again redraw the panes that name sessions', () => {
  const was = data.sessionRows_, key = () => [data.compactionsCfg.labels(), data.sessionReposCfg.key()];
  data.sessionRows_ = [{ id: 'aaaa1111', repos: [] }];
  const before = key();
  data.sessionRows_ = [{ id: 'aaaa1111', repos: [], title: 'Named since' }];
  key().forEach((k, i) => assert.notEqual(k, before[i]));
  data.sessionRows_ = was;
});

// ── What the pane and the card say, read off the page ───────────────────────

const cardHead = () => window.document.querySelector('[data-card-head]');
const cardText = () => (cardHead() ? readerSees(cardHead().parentElement) : '');
// A renderer whose turn is its words, in place of whatever an earlier test left.
const drawTurns = () => {
  const was = window.chatRender;
  window.chatRender = { ready: async () => {}, message: (m) => {
    const el = window.document.createElement('div');
    el.textContent = m.md;
    return el;
  } };
  return () => { window.chatRender = was; data.closeRowCard(); };
};

test('an ask left cut because its record could not be read says so under the ask', async () => {
  const S = window.RepoSessionsCache, back = drawTurns();
  const row = S.summarize(rec({ short: 'cutask01', session_id: 'cutask01-x', opening_ask: 'Combine the four tabs. '.repeat(40) }), 'x');
  try {
    cardOn(row, 'ask');
    await until(() => /The ask is cut here\. The session record could not be read: /.test(cardText()), 'the reason the ask stops short');
    assert.match(cardText(), /Combine the four tabs/, 'under the part that is held');
  } finally { back(); }
});

test('a press on the card\'s timeline goes to the nearest turn, and the count names it', async () => {
  const back = drawTurns(), at = (h) => '2026-08-05T' + h + ':00:00Z';
  const row = window.RepoSessionsCache.summarize(rec({ short: 'railjump', session_id: 'railjump-x', schema: 4, exchanges: 3, opening_ask: 'first ask',
    prompts: [{ at: at(13), text: 'first ask' }, { at: at(14), text: 'second ask' }, { at: at(16), text: 'third ask' }],
    replies: [{ at: at(16), text: 'the answer' }] }), 'x');
  try {
    cardOn(row, 'turns');
    const turns = await until(() => { const l = [...cardHead().parentElement.querySelectorAll('div')].filter((d) => /^(first|second|third) ask$|^the answer$/.test(d.textContent) && !d.children.length); return l.length > 3 && l; }, 'the turns drawn');
    // jsdom has no layout: each turn 100px under the last, and a 100px rail.
    turns.forEach((el, i) => Object.defineProperties(el, { offsetTop: { value: i * 100 }, offsetHeight: { value: 90 } }));
    const rail = cardHead().querySelector('[data-title-tip^="the session, start to end"]');
    rail.getBoundingClientRect = () => ({ left: 0, width: 100 });
    const pressed = (x) => {
      for (const type of ['pointerdown', 'pointerup']) rail.dispatchEvent(new window.MouseEvent(type, { bubbles: true, clientX: x }));
      return until(() => new RegExp('^' + { 2: 1, 30: 2, 97: 3 }[x] + '\\n/3$', 'm').test(readerSees(cardHead())), 'the count after a press at ' + x);
    };
    for (const x of [97, 30, 2]) await pressed(x);
  } finally { back(); }
});

test('unattributed branches outside the window are counted for the picked repo alone', async () => {
  const orphan = (name, date) => ({ name, group: 'active', date });
  Object.assign(data, { sessionTab: 'list', sessionStateFilter: '', activityQuery: '', sessionScope: 'day', sessionRepoFilter: '',
    activity: {
      'me/web-tools': { defaultBranch: 'main', scan: { branches: [orphan('now', ago(0)), orphan('past', ago(40))] } },
      'me/home': { defaultBranch: 'main', scan: { branches: [orphan('older', ago(41)), orphan('oldest', ago(42))] } },
    } });
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec({ started: ago(0), ended: ago(0) }), 'x')];
  const line = () => { const b = [...window.document.querySelectorAll('button')].find((x) => /nattributed branches/.test(x.textContent)); return b && readerSees(b).replace(/\n/g, ' '); };
  await until(() => line() === 'Unattributed branches (1) +3 outside it', 'every repo\'s, with none picked');
  data.sessionRepoFilter = 'web-tools';
  await until(() => line() === 'Unattributed branches (1) +1 outside it', 'the picked repo\'s alone');
  Object.assign(data, { sessionRepoFilter: '', activity: {} });
});

test('Files opened gives each file the sessions that opened it, and its accesses in the tip', async () => {
  const was = data.sessionAttention, rows = data.sessionRows_, tab = data.sessionTab, scope = data.sessionScope;
  const at = ago(0), opened = (short) => window.RepoSessionsCache.summarize(rec({ short, session_id: short + '-x', started: at, ended: at }), short);
  data.sessionAttention = [{ path: 'web-tools/a.js', count: 41, sessions: 3, last: '2026-08-05T13:00:00Z' }];
  data.sessionRows_ = [opened('files001'), opened('files002')];
  Object.assign(data, { sessionTab: 'list', sessionScope: 'all' });
  const open = await until(() => [...window.document.querySelectorAll('button')].find((b) => /^Files opened/.test(b.textContent.trim())), 'the line');
  open.click();
  const says = (want, what) => until(() => {
    const row = [...window.document.querySelectorAll('div')].find((d) => !d.querySelector('div') && /^\s*web-tools\/a\.js/.test(d.textContent));
    return row && readerSees(row) === want;
  }, what);
  await says('web-tools/a.js\n[12 accesses, last ' + at.slice(0, 10) + ']\n2 ×', 'the sessions Cards shows');
  data.sessionTab = 'counts';
  await says('web-tools/a.js\n[41 accesses, last 2026-08-05]\n3 ×', 'the whole cache on Counts');
  open.click();
  Object.assign(data, { sessionAttention: was, sessionRows_: rows, sessionTab: tab, sessionScope: scope });
});

test('a query nothing in the window matches says whether it matches outside the window', async () => {
  const S = window.RepoSessionsCache;
  Object.assign(data, { sessionTab: 'list', sessionScope: 'day', sessionRepoFilter: '', sessionStateFilter: '', activity: {} });
  data.sessionRows_ = [S.summarize(rec({ started: ago(40), ended: ago(40) }), 'x')];
  const { EstateSearch } = window, unread = data.sessionsReadError;
  window.EstateSearch = { ...EstateSearch, sessions: async () => ({ hits: [], searched: 1, note: '' }) };
  data.sessionsReadError = '';
  const said = (query, want) => {
    data.activityQuery = query;
    const box = () => [...window.document.querySelectorAll('div')].find((d) => /^\s*Nothing in/.test(d.textContent) && !d.querySelector('div'));
    return until(() => box() && readerSees(box()) === want, 'the empty list to say: ' + want);
  };
  try {
    await said('do the thing', 'Nothing in Day.\n1 session matches outside this view.\nShow all');
    await said('zebra', 'Nothing in Day.\nNo session matches "zebra".');
  } finally {
    window.EstateSearch = EstateSearch;
    Object.assign(data, { activityQuery: '', sessionScope: 'all', sessionsReadError: unread });
  }
});

test('a name says where it came from: the sidebar, Gemini, or the branch', async () => {
  const named = async (over) => {
    const row = { ...window.RepoSessionsCache.summarize(rec(), 'sha1'), ...over };
    const card = await sessionRow(row), name = data.sessionLabel(row);
    return until(() => [...card.querySelectorAll('button')].find((b) => b.textContent.trim() === name)?.getAttribute('data-title-tip'), 'the tip of ' + name);
  };
  assert.match(await named({ title: 'Combine the tabs' }), /sidebar/);
  assert.match(await named({ topicTitle: 'One tab from four' }), /^A title Gemini wrote/);
  assert.match(await named({}), /branch name/);
});

test('picking a time window puts its menu away', async () => {
  const button = window.document.querySelector('button[aria-label^="Time scope"]');
  const items = () => [...window.document.querySelectorAll('[role="menuitemradio"]')];
  data.sessionScope = 'day';
  button.click();
  const week = await until(() => items().find((b) => /7 days/.test(readerSees(b))), 'the menu');
  week.click();
  await until(() => !items().length, 'the menu to go');
  assert.equal(button.getAttribute('aria-label'), 'Time scope: Week');
  data.sessionScope = 'all';
});

test('Counts takes a branch off main for work, and counts the branches two sessions shared', async () => {
  const S = window.RepoSessionsCache, at = (n) => 'https://claude.ai/code/session_0' + n;
  const row = (short, repos) => S.summarize(rec({ short, session_id: short + '-x', repos }), 'x');
  Object.assign(data, { sessionTab: 'counts', activityQuery: '', sessionRepoFilter: '', sessionLaunched: '' });
  data.sessionRows_ = [row('count001', [{ name: 'web-tools', branch: 'main', lines: 1 }]),
    row('count002', [{ name: 'web-tools', branch: 'claude/x', lines: 1 }, { name: 'home', branch: 'main', lines: 1 }])];
  const branch = (name, sessions) => ({ name, group: 'active', date: ago(1), sessions });
  data.activity = { 'me/web-tools': { defaultBranch: 'main', scan: { branches: [branch('a', [at(1), at(2)]), branch('b', [at(1), at(2)]), branch('c', [at(1)])] } } };
  const pane = await until(() => window.document.querySelector('[data-diagram="sessions-counts-bars"]'), 'the pane');
  const bars = () => readerSees([...pane.querySelectorAll('h3')].find((h) => h.textContent === 'Branches per session').parentElement).split('\n').slice(-4).join(' ');
  await until(() => bars() === '0 1 1 1', 'one session with no branch, one with one');
  await until(() => /2 branches were worked by more than one session; each is listed once/.test(readerSees(pane)), 'the note');
  Object.assign(data, { sessionTab: 'list', activity: {} });
});
