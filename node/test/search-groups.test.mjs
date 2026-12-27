// kits/search-groups.js: the search groups the floor panel and the sidebar
// finder both list, and where every address of the retired Search view lands
// (fromSearchView), so links minted while it existed (finds.json rows, pull
// request bodies, docs) still open what they named.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';

const G = loadKit('search-groups').SearchGroups;
const to = (q) => { const p = new URLSearchParams(q); const did = G.fromSearchView(p); return { did, out: Object.fromEntries(p) }; };

test('every group has a key, a label, an icon and a coverage line', () => {
  for (const g of G.GROUPS) for (const k of ['key', 'label', 'icon', 'covers', 'placeholder']) assert.ok(g[k], g.key + ' ' + k);
  assert.equal(new Set(G.GROUPS.map(g => g.key)).size, G.GROUPS.length);
});

test('a retired lane reads as its group', () => {
  assert.equal(G.groupOf('names'), 'files');
  assert.equal(G.groupOf('contents'), 'files');
  assert.equal(G.groupOf('sessions'), 'sessions');
  assert.equal(G.groupOf('chats'), 'chats');
  assert.equal(G.groupOf('policies'), 'policies');
  assert.equal(G.groupOf('nonsense'), 'files');
});

test('an address naming no Search view is left alone', () => {
  assert.deepEqual(to('view=files&path=docs'), { did: false, out: { view: 'files', path: 'docs' } });
});

test('Finds, by tab or a bare address, is the floor Finds page, keeping the find', () => {
  assert.deepEqual(to('view=search'), { did: true, out: { floor: 'finds' } });
  assert.deepEqual(to('view=search&tab=finds'), { did: true, out: { floor: 'finds' } });
  assert.deepEqual(to('view=search&tab=finds&find=f1x&hit=2&use=dev'), { did: true, out: { use: 'dev', floor: 'finds', 'floor.find': 'f1x' } });
});

test('a search is the floor Search page on its group, query and scope', () => {
  assert.deepEqual(to('view=search&tab=search'), { did: true, out: { floor: 'search' } });
  assert.deepEqual(to('view=search&sq=plan'), { did: true, out: { floor: 'search', 'floor.q': 'plan' } });
  assert.deepEqual(to('view=search&sq=floor&smode=contents&srepo=me/a&spath=docs&skind=skill'),
    { did: true, out: { floor: 'search', 'floor.q': 'floor', 'floor.repo': 'me/a', 'floor.path': 'docs' } });
  assert.deepEqual(to('view=search&smode=names&srepo=me/a&sref=dev'),
    { did: true, out: { floor: 'search', 'floor.repo': 'me/a', 'floor.ref': 'dev' } });
  assert.deepEqual(to('view=search&sq=wayback&smode=chats'), { did: true, out: { floor: 'search', 'floor.q': 'wayback', 'floor.group': 'chats' } });
});

test('an open file opens above, at its ref', () => {
  assert.deepEqual(to('view=search&sq=plan&sfile=me/a@dev:docs/plan.md'),
    { did: true, out: { floor: 'search', 'floor.q': 'plan', repo: 'me/a', ref: 'dev', file: 'docs/plan.md' } });
  assert.deepEqual(to('view=search&sfile=me/a:README.md').out, { floor: 'search', repo: 'me/a', file: 'README.md' });
});

test('a session open in the Sessions lane opens in the Sessions view, a set as its list', () => {
  assert.deepEqual(to('view=search&sq=x&smode=sessions&sitem=abc123'),
    { did: true, out: { floor: 'search', 'floor.q': 'x', 'floor.group': 'sessions', view: 'sessions', item: 'abc123' } });
  assert.deepEqual(to('view=search&sq=x&smode=sessions&sset=a1,b2&sscope=week&sextra=c3').out,
    { floor: 'search', 'floor.q': 'x', 'floor.group': 'sessions', view: 'sessions', list: 'a1,b2' });
});

test('the floor keys read back, and a group other than Files drops the scope', () => {
  const p = G.floorParams(new URLSearchParams('floor=search&floor.repo=old'), { q: 'a b', group: 'sessions', repo: 'me/a', ref: 'x', path: 'p' });
  assert.equal(p.toString(), 'floor=search&floor.q=a+b&floor.group=sessions');
  assert.deepEqual(G.floorSpecOf(p), { q: 'a b', group: 'sessions', repo: '', ref: '', path: '', file: '' });
  const f = G.floorParams(new URLSearchParams('floor=search'), { q: '', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: 'docs/x.md' });
  assert.equal(f.toString(), 'floor=search&floor.repo=me%2Fa&floor.path=docs&floor.file=docs%2Fx.md');
  assert.deepEqual(G.floorSpecOf(f), { q: '', group: 'files', repo: 'me/a', ref: '', path: 'docs', file: 'docs/x.md' });
  assert.deepEqual(G.floorSpecOf(new URLSearchParams('floor.group=bogus')).group, 'files');
});

test('the Sessions group\'s scope rides the floor keys, an empty set included, and only for Sessions', () => {
  const spec = { q: 'x', group: 'sessions', repo: '', ref: '', path: '', file: '', sessionIds: ['a1', 'b2'], sessionScope: 'Week', sessionExtraIds: ['c3'] };
  const p = G.floorParams(new URLSearchParams('floor=search&floor.sset=old'), spec);
  assert.equal(p.toString(), 'floor=search&floor.q=x&floor.group=sessions&floor.sset=a1%2Cb2&floor.sscope=Week&floor.sextra=c3');
  assert.deepEqual(G.floorSpecOf(p), spec);
  const none = G.floorParams(new URLSearchParams(), { ...spec, sessionIds: [], sessionExtraIds: [] });
  assert.equal(none.toString(), 'floor.q=x&floor.group=sessions&floor.sset=&floor.sscope=Week', 'a scope that showed no session is still a scope');
  assert.deepEqual(G.floorSpecOf(none).sessionIds, []);
  const every = G.floorParams(new URLSearchParams(), { q: 'x', group: 'sessions' });
  assert.equal(every.toString(), 'floor.q=x&floor.group=sessions');
  assert.equal('sessionIds' in G.floorSpecOf(every), false, 'no scope is every session');
  const files = G.floorParams(new URLSearchParams(), { ...spec, group: 'files' });
  assert.equal(files.toString(), 'floor.q=x', 'Files drops a session scope');
  assert.equal('sessionIds' in G.floorSpecOf(new URLSearchParams('floor.sset=a1')), false);
});

test('the Sessions pane\'s scope in words: time (not All), repo, state, topic', () => {
  assert.equal(G.sessionScopeLabel({ scope: 'day', repo: '', state: '', topic: '' }), 'Day');
  assert.equal(G.sessionScopeLabel({ scope: 'three', repo: 'mehrlander/home', state: 'merged', topic: 'floor' }), '3 days · home · merged · floor');
  assert.equal(G.sessionScopeLabel({ scope: 'all', repo: 'mehrlander/web-tools' }), 'web-tools');
  assert.equal(G.sessionScopeLabel({ scope: 'list' }), 'Listed');
  assert.equal(G.sessionScopeLabel(null), '');
});
