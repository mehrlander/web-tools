import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

function fixture() {
  const { window } = makeWindow();
  let factory;
  const Alpine = { data(_name, fn) { factory = fn; }, raw: value => value };
  window.Alpine = Alpine;
  window.TOKEN = 'synthetic';
  for (const file of ['closing-state.js', 'repo-sessions-cache.js'])
    new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', file), 'utf8'))(window);
  new Function('window', 'document', 'Alpine', 'gh', 'location',
    readFileSync(path.join(repoRoot, 'lib/alpineComponents/estate.js'), 'utf8'))(
    window, window.document, Alpine, { load: async () => {} }, window.location);
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const data = factory();
  for (const [key, value] of Object.entries({ sessionTab: 'list', sessionGrain: 'session',
    activeSessionScope: 'all', allBranchRows: [] }))
    Object.defineProperty(data, key, { value, writable: true });
  data.registry = () => 'synthetic/store';
  data.hiddenSessionRepos = () => new Set(['hidden']);
  data.sessionRepoName = repo => repo.name;
  data.sessionRows_ = [{ id: 'aaaaaaaa', day: '2026-11-28', started: '2026-11-28T00:00:00Z' }];
  data.discussionReach = true;
  data.activityQuery = 'overflowneedle';
  window.SessionIndex = {};
  const light = { id: 'bbbbbbbbbbbbbbbb', day: '2026-10-01',
    path: 'sessions/2026/10/2026-10-01-bbbbbbbbbbbbbbbb.json', sha: 'c'.repeat(40), light: true };
  const result = { hits: [{ id: light.id }], lightRows: [light], searched: 402, indexed: 2, missing: [] };
  window.EstateSearch = { sessions: async () => result };
  return { window, data, light, result };
}

test('Activity: query-only identities reach the visible tree and preserve rich-only source rows', async () => {
  const { data, light } = fixture();
  await data.refreshSessionDiscussion();
  assert.equal(data.allSessionRows.length, 1);
  assert.equal(data.discussionSessionRows.length, 2);
  assert.deepEqual(data.sessionNodes.map(n => n.id), [light.id]);
  assert.deepEqual(data.textQueriedSessions.map(r => r.id), [light.id]);
  assert.match(data.discussionMetadataNote, /only an ID and record date/);
  assert.match(data.sessionLabelNote(light), /unavailable/);
  const found = data.discussionSessionRows.find(r => r.id === light.id);
  for (const k of ['assistant', 'kind', 'tokens']) assert.equal(found[k], undefined, k + ' is not made up');
  for (const tab of ['counts', 'topics', 'repos']) {
    data.sessionTab = tab;
    assert.equal(data.discussionSessionRows, data.allSessionRows, tab + ' retains its rich source rows');
  }
  data.sessionTab = 'list';
  data.sessionRows_ = [...data.sessionRows_, { ...light, light: undefined, title: 'Now known', calls: 5 }];
  assert.equal(data.discussionSessionRows.length, 2);
  assert.equal(data.discussionSessionRows.find(r => r.id === light.id).title, 'Now known');
  assert.equal(data.discussionMetadataNote, '', 'the notice clears when richer metadata replaces every light row');
});

test('Activity: unavailable facts cannot satisfy positive filters or imply zero tool usage', async () => {
  const { data, light } = fixture();
  await data.refreshSessionDiscussion();
  const node = data.sessionTree.nodes.find(n => n.id === light.id);
  assert.equal(data.nodeInSessionScope(node, 'all'), true);
  assert.equal(data.nodeInSessionScope(node, 'day'), false);
  assert.equal(data.nodeInRepo(node, 'known-repo'), false);
  assert.equal(data.filterSessionNodes(data.sessionTree, '', 'ready', 'all').length, 0);
  data.sessionLaunched = 'only';
  assert.equal(data.sessionNodes.length, 0);
  data.sessionLaunched = '';
  assert.equal(data.sessionNodes.length, 1, 'unknown repo membership preserves the existing hidden-list policy');
  Object.defineProperty(data, 'sessionDeckRows', { value: [light] });
  data.sessionTab = 'table';
  const flat = data.grainRows[0];
  for (const key of ['calls', 'failures', 'files', 'out', 'mins', 'agents']) assert.equal(flat[key], null, key);
  assert.equal(flat.first, '');
  assert.equal(flat.at, '');
  const calls = data.tableColumns.find(c => c.field === 'calls');
  assert.match(calls.formatter({ getValue: () => null, getRow: () => ({ getData: () => flat }) }), /unavailable/);
  const ran = data.tableColumns.find(c => c.field === 'mins');
  assert.match(ran.formatter({ getValue: () => null, getRow: () => ({ getData: () => flat }) }), /unavailable/);
  assert.equal(calls.headerFilterFunc('0', null), false, 'unknown usage cannot satisfy a numeric filter');
  assert.equal(calls.headerFilterFunc('0', 0), true, 'a measured zero remains filterable');
});

test('Activity: clearing, leaving discussion, and stale generations remove projected identities', async () => {
  const { data, window, light, result } = fixture();
  const pending = [];
  window.EstateSearch.sessions = options => new Promise(resolve => pending.push({ options, resolve }));
  const first = data.refreshSessionDiscussion();
  assert.equal(pending[0].options.older, true);
  data.activityQuery = 'nextneedle';
  const second = data.refreshSessionDiscussion();
  pending[0].resolve(result);await first;
  assert.equal(data.discussionRows_.length, 0);
  pending[1].resolve(result);await second;
  assert.equal(data.discussionSessionRows.length, 2);
  data.activityQuery = '';
  await data.refreshSessionDiscussion();
  assert.equal(data.discussionRows_.length, 0);
  assert.equal(data.discussionSessionRows, data.allSessionRows);
  data.activityQuery = 'overflowneedle';
  const third = data.refreshSessionDiscussion();
  data.discussionReach = false;
  await data.refreshSessionDiscussion();
  pending[2].resolve(result);await third;
  assert.equal(data.discussionRows_.length, 0);
  assert.ok(!data.sessionTree.nodes.some(n => n.id === light.id));
});

test('Activity: widening to All starts an older-month query and supersedes a narrow search', async () => {
  const { data, window, result } = fixture();
  const pending = [];
  window.EstateSearch.sessions = options => new Promise(resolve => pending.push({ options, resolve }));
  data.activeSessionScope = 'day';
  const narrow = data.refreshSessionDiscussion();
  assert.equal(pending[0].options.older, false);
  data.activeSessionScope = 'all';
  const wide = data.refreshSessionDiscussion();
  assert.equal(pending[1].options.older, true);
  pending[0].resolve(result);await narrow;
  assert.equal(data.discussionRows_.length, 0);
  pending[1].resolve(result);await wide;
  assert.equal(data.discussionRows_.length, 1);
});
