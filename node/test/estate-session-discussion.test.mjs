import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, loadKit, repoRoot } from './bootstrap.mjs';

const source = readFileSync(path.join(repoRoot, 'lib/alpineComponents/estate.js'), 'utf8');
const DAY = 864e5;
const iso = age => new Date(Date.now() - age * DAY).toISOString();
const row = (id, age, title, extra = {}) => ({ id, title, day: iso(age).slice(0, 10),
  started: iso(age), ended: iso(age), repos: [{ name: 'tools', branch: 'main' }],
  branches: [], state: 'ready', beats: [0], ...extra });
const ids = rows => rows.map(r => r.id);
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const result = (ids, extra = {}) => ({ hits: ids.map(id => ({ id })), indexed: true, missing: [], note: '', ...extra });

function estate(search = async () => result(['aaaa1111', 'cccc3333', 'dddd4444'])) {
  const { window } = makeWindow();
  let factory;
  const searches = [], stamps = [];
  const Alpine = { data(_name, fn) { factory = fn; }, raw: x => x, initTree() {} };
  window.Alpine = Alpine;
  window.TOKEN = 'fixture-token';
  window.gh = { load: async () => {} };
  window.__app = { REGISTRY_REPO: 'me/store', sessionTopicSpec: '', sessionListSpec: '',
    goSearch: seed => searches.push(seed), setSessionSearch: seed => stamps.push(seed) };
  window.EstateSearch = { sessions: search };
  window.SessionIndex = {};
  for (const kit of ['closing-state', 'repo-sessions-cache', 'branch-status']) loadKit(kit, { window });
  new Function('window', 'document', 'Alpine', 'gh', 'location', source)(
    window, window.document, Alpine, window.gh, window.location);
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const data = factory();
  data.sessionRows_ = [row('aaaa1111', .1, 'One'), row('bbbb2222', .2, 'Cobalt metadata'),
    row('eeee5555', .3, 'Cobalt unreadable'), row('cccc3333', 3, 'Three'),
    row('dddd4444', 9, 'Nine'), row('ffff6666', .4, 'Unrelated')];
  data.activity = {};
  data.discussionReach = true;
  data.activityQuery = 'cobalt';
  return { data, window, searches, stamps };
}

test('Discussion unions indexed and row matches within the explicit time window', async () => {
  const { data } = estate();
  assert.equal(data.sessionSearchPending, true);
  assert.equal(data.sessionQueryCount, 'Searching…');
  await data.refreshSessionDiscussion();
  assert.equal(data.sessionSearchPending, false);
  assert.deepEqual(ids(data.sessionDeckRows), ['aaaa1111', 'bbbb2222', 'eeee5555']);
  data.sessionScope = 'week';
  assert.deepEqual(ids(data.sessionDeckRows), ['aaaa1111', 'bbbb2222', 'eeee5555', 'cccc3333']);
  data.sessionScope = 'all';
  assert.equal(data.sessionDeckRows.length, 5);
  assert.equal(data.sessionQueryCount, '5 of 6');
  data.discussionReach = false;
  assert.deepEqual(ids(data.sessionDeckRows), ['bbbb2222', 'eeee5555']);
});

test('signed out, the filter quietly matches row text alone', async () => {
  const calls = [];
  const { data, window } = estate(async () => { calls.push(1); return result(['aaaa1111']); });
  window.TOKEN = '';
  await data.refreshSessionDiscussion(true);
  assert.equal(calls.length, 0);
  assert.equal(data.discussionError, '');
  assert.equal(data.sessionSearchPending, false);
  assert.deepEqual(ids(data.sessionDeckRows), ['bbbb2222', 'eeee5555']);
  assert.equal(data.sessionQueryCount, '2 of 6');
});

test('Discussion reach never excludes the pane metadata when the index reports an empty collection', async () => {
  const { data } = estate(async () => result([], { searched: 0 }));
  await data.refreshSessionDiscussion();
  assert.deepEqual(ids(data.sessionDeckRows), ['bbbb2222', 'eeee5555']);
  assert.equal(data.sessionQueryCount, '2 of 6');
});

test('Discussion keeps repo, state and ordered list filters strict in list, table and deck, and the topic in the table', async () => {
  const { data, window } = estate();
  data.sessionRows_ = data.sessionRows_.map(r => ({ ...r,
    topics: r.id === 'aaaa1111' ? ['routing'] : [],
    state: r.id === 'aaaa1111' ? 'ready' : 'merged' }));
  await data.refreshSessionDiscussion();
  data.sessionRepoFilter = 'absent';
  assert.equal(data.activeSessionRepo, 'absent');
  assert.equal(data.sessionRepos.find(r => r.repo === 'absent').count, 0);
  assert.equal(data.sessionNodes.length, 0);
  assert.equal(data.grainRows.length, 0);
  data.sessionRepoFilter = 'tools';
  data.sessionStateFilter = 'ready';
  assert.deepEqual(ids(data.sessionDeckRows), ['aaaa1111']);
  assert.deepEqual(ids(data.grainRows), ['aaaa1111']);
  data.sessionStateFilter = 'closed';
  assert.equal(data.activeSessionState, 'closed');
  assert.equal(data.sessionStates.find(r => r.key === 'closed').count, 0);
  assert.equal(data.grainRows.length, 0);
  data.sessionStateFilter = '';
  // A topic narrows the Table only; the Cards list ignores it (2026-12-18).
  window.__app.sessionTopicSpec = 'routing';
  data.sessionTab = 'table';
  assert.deepEqual(ids(data.sessionDeckRows), ['aaaa1111']);
  data.sessionTab = 'list';
  assert.deepEqual(ids(data.sessionDeckRows), ['aaaa1111', 'bbbb2222', 'eeee5555']);
  window.__app.sessionTopicSpec = '';
  window.__app.sessionListSpec = 'eeee5555,aaaa1111,ffff6666';
  data.sessionScope = 'list';
  assert.deepEqual(ids(data.sessionDeckRows), ['eeee5555', 'aaaa1111']);
  assert.deepEqual(ids(data.grainRows), ['eeee5555', 'aaaa1111']);
  assert.deepEqual(data.sessionScopeIds(), ['eeee5555', 'aaaa1111', 'ffff6666']);
});

test('branch joins and recordless stubs remain findable when discussion is included', async () => {
  const { data, searches } = estate(async () => result([]));
  data.activity = { 'me/other': { defaultBranch: 'main', scan: { branches: [
    { name: 'claude/cobalt-work', group: 'active', date: iso(.1),
      sessions: ['https://claude.ai/code/session_ZZZZZZZZZZZZ'] },
  ] } } };
  await data.refreshSessionDiscussion();
  assert.equal(data.sessionNodes.some(n => n.kind === 'stub'), true);
  data.sessionRepoFilter = 'other';
  assert.equal(data.sessionNodes.length, 1);
  assert.equal(data.sessionNodes[0].kind, 'stub');
  assert.equal(data.sessionDeckRows.length, 0);
  data.openSessionResults();
  assert.deepEqual(searches[0].sessionIds, [], 'a stub has no record for the search page to list');
  assert.equal(searches[0].sessionScope.repo, 'other');
});

test('late results cannot restore an old query, disabled mode or old credential', async () => {
  const calls = [];
  const { data, window } = estate(() => { const d = deferred(); calls.push(d); return d.promise; });
  const first = data.refreshSessionDiscussion();
  data.activityQuery = 'new word';
  const second = data.refreshSessionDiscussion();
  calls[0].resolve(result(['aaaa1111']));
  await first;
  assert.equal(data.discussionBusy, true);
  assert.deepEqual(data.discussionHits, []);
  calls[1].resolve(result(['cccc3333']));
  await second;
  assert.equal(data.discussionQuery, 'new word');
  assert.deepEqual(data.discussionHits, ['cccc3333']);
  const third = data.refreshSessionDiscussion(true);
  data.discussionReach = false;
  await data.refreshSessionDiscussion();
  calls[2].resolve(result(['aaaa1111']));
  await third;
  assert.deepEqual(data.discussionHits, []);
  data.discussionReach = true;
  const fourth = data.refreshSessionDiscussion();
  window.TOKEN = 'replacement-token';
  const fifth = data.refreshSessionDiscussion();
  calls[3].resolve(result(['aaaa1111']));
  await fourth;
  assert.equal(data.discussionBusy, true);
  calls[4].resolve(result(['eeee5555']));
  await fifth;
  assert.deepEqual(data.discussionHits, ['eeee5555']);
});

test('missing shards and failures leave metadata available with a concise incomplete status', async () => {
  const { data, window } = estate(async () => result(['aaaa1111'], { missing: ['2026/09'], note: '1 month is not indexed.' }));
  await data.refreshSessionDiscussion();
  assert.equal(data.discussionError, '1 month is not indexed.');
  assert.equal(data.sessionDeckRows.length, 3);
  window.EstateSearch.sessions = async () => { throw new Error('Unavailable'); };
  await data.refreshSessionDiscussion(true);
  assert.equal(data.sessionSearchPending, false);
  assert.match(data.discussionError, /Session details only/);
  assert.deepEqual(ids(data.sessionDeckRows), ['bbbb2222', 'eeee5555']);
});

test('freshness confirmation refreshes discussion only when the session cache changes', async () => {
  let searches = 0, resets = 0;
  const { data, window } = estate(async () => result([++searches === 1 ? 'aaaa1111' : 'cccc3333']));
  window.GH = { FRESH: { cache: 'no-store' } };
  window.EstateSearch.reset = () => resets++;
  data.hasToken = () => true;
  data.$nextTick = () => {};
  data._loaded.sessions = true;
  data.cacheSha_.sessions = 's1';
  const rows = data.sessionRows_;
  let servedSha = 's2';
  const reads = [];
  data.regGH = () => ({ async get(path, opts) {
    reads.push({ path, opts });
    if (path !== 'state/sessions.json') throw new Error('404');
    return { text: JSON.stringify({ rows }), sha: servedSha };
  } });
  await data.refreshSessionDiscussion();
  await data.refreshCache('sessions', null, 's1');
  assert.equal(reads.length, 0);
  assert.equal(resets, 0);
  assert.equal(searches, 1);
  await data.refreshCache('sessions', null, 's2');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reads[0].opts, window.GH.FRESH);
  assert.equal(data.cacheSha_.sessions, 's2');
  assert.equal(resets, 1);
  assert.equal(searches, 2);
  assert.deepEqual(data.discussionHits, ['cccc3333']);
  const retainedRows = data.sessionRows_;
  await data.refreshCache('sessions', { rows }, 's2');
  assert.equal(data.sessionRows_, retainedRows);
  assert.equal(resets, 1, 'an unchanged handed document keeps the shared index');
  await data.refreshCache('sessions', null, 's3');
  assert.equal(resets, 1, 'a lagging read that still yields the shown copy does not discard its index');
  await data.refreshCache('sessions', { rows }, 's4');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(resets, 2, 'a changed handed document refreshes discussion too');
  assert.equal(searches, 3);
});

test('Enter holds the pane scope as a clearable set, including an empty one', async () => {
  const { data, searches } = estate();
  await data.refreshSessionDiscussion();
  data.openSessionResults();
  assert.deepEqual(searches[0].sessionIds, ['aaaa1111', 'bbbb2222', 'eeee5555', 'ffff6666']);
  assert.deepEqual(searches[0].sessionScope, { scope: 'day', repo: '', state: '', topic: '', list: '' });
  data.sessionRepoFilter = 'absent';
  data.openSessionResults();
  assert.deepEqual(searches[1].sessionIds, []);
  assert.equal(searches[1].sessionScope.repo, 'absent');
  // A pane narrowed by nothing hands over no scope, so the page shows no chip.
  data.sessionRepoFilter = '';
  data.sessionScope = 'all';
  data.openSessionResults();
  assert.equal(searches[2].sessionIds, null);
  assert.equal(searches[2].sessionScope, null);
  assert.equal(searches[2].q, 'cobalt');
});

test('route seed restores filters and stamps their normalized state', () => {
  const { data, stamps } = estate();
  data.applySessionSearchSeed({ q: '  cobalt  ', scope: 'week', repo: 'tools', state: 'all', launched: 'hide' });
  data.stampSessionSearch();
  assert.deepEqual(stamps[0], { q: 'cobalt', scope: 'week', repo: 'tools', state: '', launched: 'hide' });
  data.applySessionSearchSeed({ q: '', discussion: false, scope: 'invalid' });
  assert.equal(data.sessionScope, 'day');
  assert.equal(data.discussionReach, true, 'a retired discussion=0 seed cannot turn the discussion search off');
});

test('the aggregate rail follows asynchronous membership and the row-text fallback', async () => {
  const d = deferred();
  const { data } = estate(() => d.promise);
  data.railNow = Date.now();
  const run = data.refreshSessionDiscussion();
  const before = data.sessionRailAll.reduce((n, bin) => n + bin.n, 0);
  assert.equal(before, 2);
  d.resolve(result(['aaaa1111']));
  await run;
  assert.equal(data.sessionRailAll.reduce((n, bin) => n + bin.n, 0), 3);
  data.discussionReach = false;
  assert.equal(data.sessionRailAll.reduce((n, bin) => n + bin.n, 0), 2);
});

test('Activity seeds the discussion query into every reader card without changing direct links', async () => {
  const { data } = estate();
  await data.refreshSessionDiscussion();
  data.mountSessionDeck = () => {};
  const rows = data.sessionDeckRows;
  data.openSessionDetail(rows[0]);
  assert.equal(data.sessionDeck.compact, true);
  assert.deepEqual(data.sessionDeck.finds, Object.fromEntries(rows.map(r => [r.id, 'cobalt'])));
  data._openCard = { find: 'specific phrase' };
  data.openSessionDetail(rows[0]);
  assert.equal(data.sessionDeck.compact, true, 'a cold/Forward find restores the compact reading');
  assert.equal(data.sessionDeck.finds[rows[0].id], 'specific phrase');
  assert.equal(data.sessionDeck.finds[rows[1].id], 'cobalt', 'other cards retain the Activity question');
  data._openCard = { find: 'specific phrase', start: 0 };
  data.openSessionDetail(rows[0]);
  assert.equal(data.sessionDeck.compact, false);
  assert.deepEqual(data.sessionDeck.finds, { [rows[0].id]: 'specific phrase' });
});
