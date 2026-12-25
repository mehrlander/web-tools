// alpineComponents/estate.js — `&list=`, the Sessions pane's list.
//
// Every other narrowing on the pane is a QUERY: a time window, a repo, a
// closing state. None of them can express "these seven, because somebody read
// them and picked them", which is what a reply hands over once it has done the
// reading. The list carries them in the address as short ids.
//
// It is a SCOPE rather than a fourth filter, and that choice is what these
// tests hold. Being a scope means the deck swipes it for free, since the deck's
// sequence has always been the visible list; it means the Table tab narrows to
// it wherever the grain is built off scopedSessions; and it means the chip row
// already had somewhere to put it. What a scope does not normally do is carry
// an order or outrun the pane's own data, and both of those get a test below.
//
// Driven over a fake GitHub; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const gh = fakeGH({ answers: { '/user/repos': [], commits: [] } });

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
// The shell holds the spec, exactly as it holds `session` and `tab`; the
// component reads it and never writes it except through setSessionList.
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools',
                   quickLinks: [], hasToken: () => true, _authState: 'auth',
                   sessionListSpec: '',
                   setSessionList(spec){ this.sessionListSpec = spec || ''; } };

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/branch-status.js',
  'lib/kits/surface.js',
  ...ESTATE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);

// Four records on four different days, so the tree's own newest-first order is
// unambiguous and any list order that survives it is the list's doing.
const record = (id, day) =>
  ({ id, agent: '', day, started: day + 'T00:00:00Z', ended: day + 'T01:00:00Z',
     repos: [], branches: [], mins: 60, ask: 'do a thing', state: 'ready' });

const ROWS = [record('aaa11111', '2026-08-10'), record('bbb22222', '2026-08-12'),
              record('ccc33333', '2026-08-14'), record('ddd44444', '2026-08-16')];

const seed = (spec) => {
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [] } } };
  data.sessionRows_ = ROWS;
  data.sessionRepoFilter = '';
  data.sessionStateFilter = '';
  window.__app.sessionListSpec = spec;
  data.sessionScope = spec ? 'list' : 'all';
};

test('the spec parses to ids: trimmed, deduped, order kept', () => {
  seed(' ccc33333 , aaa11111,ccc33333 ,bbb22222 ');
  // Joined rather than deepEqual: every array off the component comes back as
  // an Alpine proxy, which assert/strict rejects for its prototype even when
  // the values match. The pane's other tests compare the same way.
  assert.equal(data.sessionListIds.join(), 'ccc33333,aaa11111,bbb22222');
  assert.equal(data.sessionListActive, true);
  seed('');
  assert.equal(data.sessionListIds.join(), '');
  assert.equal(data.sessionListActive, false);
});

test('a list narrows the pane, and KEEPS ITS OWN ORDER against the tree', () => {
  // The tree sorts newest-first, which would be ddd, ccc, bbb, aaa. The list
  // names three of them in a different order, and that order is the one thing a
  // list carries which a filter cannot, so it has to survive.
  seed('aaa11111,ddd44444,bbb22222');
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'aaa11111,ddd44444,bbb22222');
  // Any other scope goes back to the tree's order, so the list is not leaking a
  // sort into the rest of the pane.
  data.sessionScope = 'all';
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'ddd44444,ccc33333,bbb22222,aaa11111');
});

test("the deck's sequence IS the list, which is why no second mechanism exists", () => {
  seed('ccc33333,aaa11111');
  assert.equal(data.sessionDeckRows.map(r => r.id).join(), 'ccc33333,aaa11111');
});

test('the Listed chip leads the row and counts what the ADDRESS listed, not what matched', () => {
  seed('aaa11111,zzz99999');
  // An id the crawl never held is missing, not hidden by a filter.
  assert.equal(data.sessionListHidden.join(), '');
  const chips = data.sessionScopes;
  assert.equal(chips[0].key, 'list');
  // Two named, one resolvable. A chip reporting 1 would hide the gap in the one
  // place a reader would take for a total.
  assert.equal(chips[0].count, 2);
  assert.equal(data.sessionNodes.map(n => n.id).join(), 'aaa11111');
  assert.equal(data.sessionListMissing.join(), 'zzz99999');
  // With no list there is no chip for one, on the repo and state rows' contract.
  seed('');
  assert.ok(!data.sessionScopes.some(s => s.key === 'list'));
  assert.equal(data.sessionListMissing.join(), '');
});

test('a listed session the search or a chip leaves off screen is counted, not lost', () => {
  // The chips count within the list, but nothing on the row says a listed
  // session is missing from view; the line under it does.
  seed('aaa11111,bbb22222');
  data.sessionRows_ = ROWS.map(r => r.id === 'bbb22222' ? { ...r, state: 'merged' } : r);
  data.sessionStateFilter = 'ready';
  assert.equal(data.sessionListHidden.join(), 'bbb22222');
  data.sessionStateFilter = '';
  assert.equal(data.sessionListHidden.join(), '');
});

test('the count line shows how many listed sessions a chip hides', async () => {
  // The suite's shell is a plain object, so no template follows it. A reactive
  // one is what lets the line under the chips redraw.
  const shell = Alpine.reactive({ ...window.__app, view: 'sessions', sessionListSpec: 'aaa11111,bbb22222' });
  window.__app = shell;
  const host = window.document.createElement('div');
  host.setAttribute('x-data', 'estate()');
  window.document.body.appendChild(host);
  // Wait on conditions, not tick counts: the component mounts, and then the
  // line's x-text and x-show redraw, each after a chain of effects whose
  // length grows when the suite shares the machine (snag
  // tick-count-guesses-a-chain).
  const d = await until(() => { const x = Alpine.$data(host); return x && 'sessionScope' in x && x; }, 'the estate component to mount');
  d.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [] } } };
  d.sessionRows_ = ROWS.map(r => r.id === 'bbb22222' ? { ...r, state: 'merged' } : r);
  d.sessionStateFilter = 'ready';
  d.sessionScope = 'list';
  const find = () => [...host.querySelectorAll('span')].find(e => (e.getAttribute('x-text') || '').endsWith("'hidden by the search or a chip'") || (e.getAttribute('x-text') || '').endsWith("' hidden by the search or a chip'"));
  await until(() => { const l = find(); return l && l.style.display !== 'none' && l.textContent === '1 hidden by the search or a chip'; });
  const line = find();
  assert.ok(line, 'the hidden count is drawn');
  assert.notEqual(line.style.display, 'none');
  assert.equal(line.textContent, '1 hidden by the search or a chip');
  host.remove();
  window.__app = { ...shell };
});

test('the scope LAPSES when the list goes, so the pane never sits empty under a lit chip', () => {
  seed('aaa11111');
  assert.equal(data.activeSessionScope, 'list');
  window.__app.sessionListSpec = '';        // the list goes, the scope has not moved
  assert.equal(data.sessionScope, 'list');
  assert.equal(data.activeSessionScope, data.SESSION_SCOPES[0].key);
  assert.equal(data.sessionScopeMeta.key, data.SESSION_SCOPES[0].key);
});

test('clearing drops the list AND the scope together', () => {
  seed('aaa11111,bbb22222');
  data.clearSessionList();
  assert.equal(window.__app.sessionListSpec, '');
  assert.equal(data.sessionScope, data.SESSION_SCOPES[0].key);
  assert.equal(data.sessionListActive, false);
});

test('a list is handed on as a list: the address keeps `list` and drops one open record', () => {
  seed('bbb22222,aaa11111');
  window.history.replaceState({}, '', '/app/?view=sessions&list=bbb22222,aaa11111&session=aaa11111&card=3&find=needle');
  const p = new URL(data.sessionListLink()).searchParams;
  assert.equal(p.get('view'), 'sessions');
  assert.equal(p.get('list'), 'bbb22222,aaa11111');
  assert.equal(p.get('session'), null);
  assert.equal(p.get('card'), null);
  assert.equal(p.get('find'), null);
});

test('the list becomes the scope BEFORE a &session= opens, or the deck swipes the wrong list', () => {
  seed('ccc33333,aaa11111');
  data.sessionScope = 'day';                 // as a cold load would have it
  data._listFromUrl = data._sessionFromUrl = false;
  window.history.replaceState({}, '', '/app/?view=sessions&list=ccc33333,aaa11111&session=aaa11111');
  const mountDeck = data.mountSessionDeck;
  data.mountSessionDeck = () => {};
  try { data.openSessionFromUrl(); } finally { data.mountSessionDeck = mountDeck; }
  assert.equal(data.sessionDeck.rows.map(r => r.id).join(), 'ccc33333,aaa11111');
  assert.equal(data.sessionDeck.i, 1);
  data.sessionDeck = null;
  assert.equal(data.sessionScope, 'list');
  // Once only: a reader who steps to another scope is not dragged back by the
  // next stamp of the address.
  data.sessionScope = 'week';
  data.takeSessionListFromUrl();
  assert.equal(data.sessionScope, 'week');
});

test('the branch table does not read the session list, since a branch cannot be in one', () => {
  seed('aaa11111');
  data.activity = { 'acme/widget': { defaultBranch: 'main', scan: { branches: [
    { name: 'claude/a', group: 'active', date: new Date().toISOString(), subject: 'a', sha: 'a1' }] } } };
  assert.equal(data.openBranches.map(r => r.name).join(), 'claude/a', 'a session list scopes the Sessions grains only');
  assert.equal(data.inBranchTableScope, undefined);
});
