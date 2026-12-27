// alpineComponents/estate.js — the standing sessions at the head of the
// Sessions list, and the groups under them.
//
// A standing session is the one whose claude.ai id a program declaration names
// as its `session`, the test skills/hooks/session-detail-caption.py's
// standing() applies, or one web-tools-private declares under `standing`. The
// pane reads the declarations off the shell's sidebarPrograms and
// sidebarStanding, leaves those sessions out of the cards, draws them one row
// each above the cards (and as rows like any other in the Table), and groups the
// other cards under the standing session that started them. Driven over a
// stub GH; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

// The registry's files, by path.
const gh = fakeGH({ answers: { '/user/repos': [], commits: [] } }), FILES = gh.files;

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
const PROGRAMS = [
  { key: 'me/tools:sessions', repo: 'me/tools', name: 'sessions', label: 'Sessions', scope: 'replies', icon: 'ph-gauge',
    session: 'session_01StandingAAA' },
  { key: 'me/tools:content', repo: 'me/tools', name: 'content', label: 'Content', scope: 'docs', icon: 'ph-gauge',
    session: 'session_01StandingBBB' },
  { key: 'me/tools:draft', repo: 'me/tools', name: 'draft', label: 'Draft', scope: '', icon: 'ph-gauge', session: '' },
];
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools',
                   quickLinks: [], hasToken: () => true, _authState: 'auth',
                   sessionListSpec: '', setSessionList(spec){ this.sessionListSpec = spec || ''; },
                   sidebarPrograms: PROGRAMS, sidebarStanding: [] };

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/branch-status.js',
  'lib/kits/closing-state.js',
  'lib/kits/surface.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/watch-feed.js',
  ...ESTATE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);

const record = (id, day, agent, extra = {}) =>
  ({ id, agent, day, started: day + 'T00:00:00Z', ended: day + 'T01:00:00Z',
     repos: [], branches: [], mins: 60, ask: 'do a thing', state: 'ready', ...extra });

const ROWS = [
  record('01Standi', '2026-11-29', 'https://claude.ai/code/session_01StandingAAA', {
    topicStatus: [
      { topic: 'Programs tab', status: 'open', waits_on: 'owner', waiting: 'the wording' },
      { topic: 'Research paths', status: 'open', waits_on: 'session' },
      { topic: 'Old work', status: 'done' },
    ] }),
  record('ordinary', '2026-11-28', 'https://claude.ai/code/session_01OrdinaryCCC'),
];

const seed = () => {
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [] } } };
  data.sessionRows_ = ROWS;
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  window.__app.sessionListSpec = '';
  window.__app.sidebarStanding = [];
  data.sessionScope = 'all';
  data.sessionTab = 'list';
};

test('the standing test is the declared session id, as the hook reads it', () => {
  seed();
  assert.equal(data.standingPrograms.map(p => p.name).join(), 'sessions,content');
  assert.equal([...data.standingKeys].sort().join(), 'session_01StandingAAA,session_01StandingBBB');
});

test('Cards leaves the standing sessions to their own rows, and the Table draws them', () => {
  seed();
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'ordinary');
  data.sessionTab = 'table';
  data.sessionGrain = 'session';
  assert.equal(data.grainRows.map(r => r.id).join(), '01Standi,ordinary');
});

test('each pill counts the rows it would leave, in Cards and in Table', () => {
  seedGroups();
  for (const tab of ['list', 'table']) {
    data.sessionTab = tab;
    data.sessionStateFilter = '';
    data.sessionLaunched = '';
    assert.equal(data.sessionLaunchedCounts.all, data.sessionNodes.length);
    assert.equal(data.sessionScopes.find(s => s.key === 'all').count, data.sessionNodes.length);
    assert.equal(data.repoScopedSessions.length, data.sessionNodes.length);
    for (const s of data.sessionStates) {
      data.sessionStateFilter = s.key;
      assert.equal(data.sessionNodes.length, s.count, tab + ' ' + s.key);
    }
  }
  data.sessionStateFilter = '';
  data.sessionTab = 'list';
  assert.equal(data.sessionStates.some(s => s.key === 'choice'), false);
});

test('an address list still draws a standing session it names', () => {
  seed();
  window.__app.sessionListSpec = '01Standi';
  data.sessionScope = 'list';
  assert.equal(data.sessionNodes.map(n => n.id).join(), '01Standi');
  data.sessionGrain = 'session';
  assert.equal(data.grainRows.map(r => r.id).join(), '01Standi');
});

test('the standing rows draw one row per program, with its open topics by who they wait on', () => {
  seed();
  const rows = data.standingRows;
  assert.equal(rows.map(r => r.p.name).join(), 'sessions,content');
  const [s, c] = rows;
  assert.equal(s.row.id, '01Standi');
  assert.equal(s.open.map(t => t.topic).join(), 'Programs tab,Research paths');
  assert.equal(s.waits.map(w => w.w + ':' + w.n).join(), 'owner:1,session:1');
  assert.equal(s.url, 'https://claude.ai/code/session_01StandingAAA');
  // A program whose session has no record yet still gets its row.
  assert.equal(c.row, null);
  assert.equal(c.open.length, 0);
});

test('a standing row carries the context now and the last compaction, from the usage extract', async () => {
  seed();
  FILES['me/registry:sessions/usage/2026/11/2026-11-29-01Standi.json'] = {
    context_now: 212751, last_step_at: '2026-12-03T03:02:06.949Z',
    compactions: [
      { at: '2026-12-02T08:52:13.100Z', context_before: 225000 },
      { at: '2026-12-03T00:44:35.739Z', context_before: 220522 },
    ] };
  await data.loadStanding();
  const [s, c] = data.standingRows;
  const u = data.standingUse(s);
  assert.equal(u.context, 212751);
  assert.equal(u.count, 2);
  // The id the Compactions view opens: the record name and the UTC time.
  assert.equal(u.last.id, '2026-11-29-01Standi-20261203T004435Z');
  assert.equal(u.last.before, 220522);
  // A program whose session has no record reads nothing and shows nothing.
  assert.equal(data.standingUse(c), null);
  // A second call inside five minutes does not read again.
  FILES['me/registry:sessions/usage/2026/11/2026-11-29-01Standi.json'] = { context_now: 1, compactions: [] };
  await data.loadStanding();
  assert.equal(data.standingUse(s).count, 2);
});

const STANDING = [{ key: 'me/registry:standing:search', repo: 'me/registry', name: 'search', label: 'Search', emoji: '🔍',
                    session: 'session_01StandingSSS', scope: '' }];

const GROUP_ROWS = [
  record('01Standi', '2026-11-29', 'https://claude.ai/code/session_01StandingAAA', {
    state: 'choice',
    spawned: [['session_01WorkerDDD', 'Worker one', [], '2026-11-29T02:00:00Z']] }),
  record('01Search', '2026-11-29', 'https://claude.ai/code/session_01StandingSSS', { state: 'merged', title: '🔍 Search, live' }),
  record('worker01', '2026-11-29', 'https://claude.ai/code/session_01WorkerDDD', {
    spawned: [['session_01GrandEEE', 'Its own worker', [], '2026-11-29T03:00:00Z']] }),
  record('grand001', '2026-11-29', 'https://claude.ai/code/session_01GrandEEE'),
  record('ordinary', '2026-11-28', 'https://claude.ai/code/session_01OrdinaryCCC'),
];

const seedGroups = () => {
  seed();
  data.standingKits = true;
  window.__app.sidebarStanding = STANDING;
  data.sessionRows_ = GROUP_ROWS;
  data.sessionGroupsOpen = {};
  data.activityQuery = '';
};

test('a standing session declared outside the programs leaves the cards and gets a row', () => {
  seedGroups();
  assert.equal(data.standingRows.map(r => r.p.name).join(), 'sessions,content,search');
  assert.equal(data.standingGroups.map(g => g.key + ':' + g.rows.length).join(), 'programs:2,standing:1');
  assert.equal(data.sessionNodes.some(n => n.id === '01Search'), false);
});

test('a standing row is named by the index title, else the declared label, and carries its status', () => {
  seedGroups();
  const by = Object.fromEntries(data.standingRows.map(r => [r.p.name, r]));
  assert.equal(by.search.name, 'Search, live');
  assert.equal(by.sessions.name, 'Sessions');
  assert.equal(by.content.name, 'Content');
  assert.equal(by.sessions.status.owner, true);
  assert.equal(by.sessions.status.label, 'Choice needed');
  assert.equal(by.search.status.label, 'Merged');
  assert.equal(by.sessions.onOwner, 0);
  // How many of its open topics wait on the owner, whatever its state.
  data.sessionRows_ = GROUP_ROWS.map(r => r.id === '01Standi'
    ? { ...r, topicStatus: [{ topic: 'Wording', status: 'open', waits_on: 'owner', waiting: 'the wording' }] } : r);
  assert.equal(data.standingRows[0].onOwner, 1);
});

test('a stopped session is never called working, and its companion supplies the closing sentence', async () => {
  seedGroups();
  data.sessionRows_ = GROUP_ROWS.map(r => r.id === '01Standi' ? { ...r, id: 'aaaa1111', state: 'ready' } : r);
  assert.equal(data.standingRows[0].status.label, 'Ready to continue');
  FILES['me/registry:sessions/topics/2026/11/2026-11-29-aaaa1111.json'] = {
    agenda: [{ state: { glyph: '🟢', name: 'Ready to merge', line: '🟢 **Ready to merge:** [`#12`](https://x.y) has passed.', at: '2026-11-29T00:59:00Z' } }] };
  await data.loadStanding();
  const s = data.standingRows[0].status;
  assert.equal(s.label, 'Ready to merge');
  assert.equal(s.line, '#12 has passed.');
  assert.equal(s.owner, true);
});

test('in each group the rows asking something of the owner come first', () => {
  seedGroups();
  data.sessionRows_ = [...GROUP_ROWS.map(r => r.id === '01Standi' ? { ...r, state: 'pending' } : r),
    record('01Conten', '2026-11-20', 'https://claude.ai/code/session_01StandingBBB', { state: 'needs' })];
  assert.equal(data.standingGroups[0].rows.map(r => r.p.name).join(), 'content,sessions');
});

test('the other cards group under the standing session that started them, a worker\'s worker too, shut by default', () => {
  seedGroups();
  const groups = data.sessionGroups;
  assert.equal(groups.map(g => g.key + '=' + g.nodes.map(n => n.id).join('+')).join(' '),
    'g:session_01StandingAAA=grand001+worker01 g:other=ordinary');
  assert.equal(data.standingRows[0].workers, 2);
  // Shut: the loop draws only the heads.
  assert.equal(data.sessionListItems.map(i => i.key).join(), 'g:session_01StandingAAA,g:other');
  data.toggleSessionGroup(groups[1]);
  assert.equal(data.sessionListItems.filter(i => !i.head).map(i => i.id).join(), 'ordinary');
  // A narrowing the reader sets opens every group.
  data.sessionGroupsOpen = {};
  data.sessionStateFilter = 'ready';
  assert.equal(data.sessionListItems.filter(i => !i.head).length, 3);
});

test('a jump to a card opens its group first', () => {
  seedGroups();
  const key = data.sessionNodes.find(n => n.id === 'grand001').key;
  assert.equal(data.revealSessionNode(key), true);
  assert.equal(data.sessionGroupIsOpen(data.sessionGroups[0]), true);
  assert.equal(data.revealSessionNode(key), false);
});

test('with no standing session declared, and under an address list, the cards stay flat', () => {
  seedGroups();
  Object.assign(window.__app, { sidebarPrograms: [], sidebarStanding: [] });
  assert.equal(data.sessionGroups, null);
  window.__app.sidebarPrograms = PROGRAMS;
  seedGroups();
  assert.ok(data.sessionGroups);
  window.__app.sessionListSpec = 'ordinary,worker01';
  data.sessionScope = 'list';
  assert.equal(data.sessionGroups, null);
  assert.equal(data.sessionListItems.map(n => n.id).join(), 'ordinary,worker01');
});

test('a read that fails keeps what the rows had, and is asked for again after a minute', async () => {
  seed();
  const get = window.GH.prototype.get, now = window.Date.now;
  data.standingThreads = [{ id: 'wt1', title: 'kept', sessions: [], state: 'open' }];
  let reads = 0, broken = true;
  window.InquiryRecords ||= { WORKTHREADS: 'state/workthreads.json', workthreads: (d) => d.workthreads };
  window.GH.prototype.get = async function(p) { reads++; if (broken) throw Object.assign(new Error('GitHub Error 403'), { status: 403 }); return get.call(this, p); };
  try {
    window.Date.now = () => now() + 6 * 60000;
    assert.match((await data.loadStanding()).error, /reads failed/);
    assert.equal(data.standingUse(data.standingRows[0])?.count, 2, 'the usage read before');
    assert.equal(data.standingThreads[0].title, 'kept');
    const n = reads;
    await data.loadStanding();
    assert.equal(reads, n, 'not at once');
    broken = false;
    window.Date.now = () => now() + 7 * 60000 + 1000;
    await data.loadStanding();
    assert.ok(reads > n);
    assert.equal(data.standingThreads, null, 'a registry with no workthreads file puts the rows on topics');
  } finally { window.GH.prototype.get = get; window.Date.now = now; }
});

test('a standing row opens on what the session carries, and its count opens the sessions it started', async () => {
  seedGroups();
  window.TextEncoder ||= TextEncoder;
  Object.assign(window.__app, { view: 'sessions', sessionTab: 'list' });
  data.openedPanes.sessions = true;
  data.standingThreads = [{ id: 'wt1', title: 'Settle the replies', state: 'open', waitsOn: 'owner', waiting: 'a word', next: 'Draft the rule', href: 'pages/inquiry.html#id=replies-1', sessions: ['01Standi'] }];
  data.activity = { 'acme/widget': { defaultBranch: 'main', openPRs: [{ number: 5, head: 'claude/x', title: 'The rule', draft: true, createdAt: '2026-11-29T00:00:00Z' }],
    scan: { branches: [{ name: 'claude/x', sha: 'a1', group: 'active', date: '2026-11-29T00:00:00Z', sessions: ['https://claude.ai/code/session_01StandingAAA'] }] } } };
  const doc = window.document;
  const row = await until(() => doc.querySelector('[data-standing-program="sessions"]'), 'the row');
  row.querySelector('[data-standing-disclosure]').click();
  const links = await until(() => row.querySelector('[data-part="links"]'), 'what it carries');
  assert.match(readerSees(links), /Settle the replies[\s\S]*Draft the rule/);
  assert.deepEqual([...links.querySelectorAll('a[href]')].filter((a) => /pull|inquiry/.test(a.href)).map((a) => [a.textContent.trim().replace(/\s+/g, ' '), a.href]),
    [['widget #5 The rule draft', 'https://github.com/acme/widget/pull/5'], ['Settle the replies', 'https://mehrlander.github.io/web-tools/pages/inquiry.html#id=replies-1']]);

  const heads = () => [...doc.querySelectorAll('[data-session-group]')].map((h) => readerSees(h).split('\n').map((t) => t.trim()).filter((t) => t && !t.startsWith('[')).slice(0, 2).join(' '));
  assert.deepEqual(heads(), ['Sessions 2', 'Other sessions 1']);
  const cards = () => [...doc.querySelectorAll('[data-session-item="card"]')].length;
  assert.equal(cards(), 0);
  const seen = [];
  doc.querySelector('[data-session-group="sessions"]').scrollIntoView = () => seen.push('Sessions');
  row.querySelector('[data-standing-workers]').click();
  await until(() => cards() === 2, 'the two it started');
  await until(() => seen.length, 'the group brought into view');
});

test('a long group draws a page of its sessions, and more on a tap', async () => {
  const many = Array.from({ length: 70 }, (_, i) => record('many' + String(1000 + i), '2026-11-20', 'https://claude.ai/code/session_01Many' + i));
  data.sessionRows_ = [...GROUP_ROWS, ...many];
  data.sessionGroupsOpen = { 'g:other': true };
  const doc = window.document, cards = () => doc.querySelectorAll('[data-session-item="card"]').length;
  await until(() => cards() === data.LIST_PAGE, 'one page');
  doc.querySelector('[data-session-item="more"] button').click();
  await until(() => cards() === 71, 'the rest');
  assert.ok(!doc.querySelector('[data-session-item="more"]'), 'no button once all are drawn');
  data.sessionRows_ = ROWS;
  await until(() => cards() < 71, 'the first rows back');
});

test('a standing row counts its open workthreads and those waiting on the owner, and leaves out the stale and the landed', async () => {
  seedGroups();
  runLib(window, 'lib/kits/inquiry-records.js');
  const doc = window.document, now = window.Date.now, thread = (id, state, waits_on) => ({ id, title: 'Thread ' + id, state, waits_on, sessions: ['01Standi'] });
  const path = 'me/registry:' + window.InquiryRecords.WORKTHREADS;
  FILES[path] = { workthreads: [thread('a', 'active', 'owner'), thread('b', 'active', 'session'), thread('c', 'stale', 'owner'), thread('d', 'landed', 'none')] };
  window.Date.now = () => now() + 60 * 60000;   // past the last read's five minutes
  try { await data.loadStanding(); } finally { window.Date.now = now; }
  const count = () => { const b = doc.querySelector('[data-standing-program="sessions"] [data-standing-disclosure]'); return b && readerSees(b).split('\n').filter((l) => !l.startsWith('[')).join(' '); };
  await until(() => count() === '1 of 2 threads', 'the count');
  data.standingThreads = null;
  delete FILES[path];
});

test('standing sessions that ask the same are listed newest first', async () => {
  seedGroups();
  const at = (id, day, key) => record(id, day, 'https://claude.ai/code/session_01Standing' + key, { state: 'ready' });
  const names = () => [...window.document.querySelectorAll('[data-standing-group="programs"] [data-part="title"]')].map((b) => b.textContent.trim()).join();
  data.sessionRows_ = [at('01Standi', '2026-11-20', 'AAA'), at('01Conten', '2026-11-25', 'BBB')];
  await until(() => names() === 'Content,Sessions', 'Content, the newer, first');
  data.sessionRows_ = [at('01Standi', '2026-11-28', 'AAA'), at('01Conten', '2026-11-25', 'BBB')];
  await until(() => names() === 'Sessions,Content', 'and Sessions once it is the newer');
  data.sessionRows_ = ROWS;
});
