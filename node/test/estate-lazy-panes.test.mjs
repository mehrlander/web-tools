// alpineComponents/estate.js: Sessions, Branches and Writes are each drawn from
// their first visit on, and not before. The three lists held 6,900 elements
// behind the Repos view, and each open pane drew the other two.
//
// Held with it: what reaches into those panes before they are open still
// works. The pills count a query's matches from the rows, a finder's branch or
// session opens its pane, and a pane once opened is kept.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, tick, until, deckGeometry } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>' });
const doc = window.document;
window.TOKEN = 'tkn';
window.GH = fakeGH({ answers: { '/user/repos': [], 'commits': [] } }).GH;
window.gh = { load: async () => {} };
window.open = () => null;
deckGeometry(window);
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'repos',
                 refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {}, anchorMenu: () => ({ x: 1, y: 1 }), menuStyle: () => '', loadRouteJoin: async () => {},
                 goActivity() { this.view = 'branches'; }, goBranches() { this.view = 'branches'; }, goSessions() { this.view = 'sessions'; }, goWrites() { this.view = 'writes'; } };
doc.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js',
  'lib/kits/write-kinds.js', 'lib/kits/swipe-deck.js', 'lib/kits/surface.js', ...ESTATE_FILES,
]);
const data = Alpine.$data(doc.getElementById('es'));
const shell = window.__app;

const now = Date.now(), at = (h) => new Date(now - h * 3600e3).toISOString();
// The caches as already read, so opening a pane does not read them again.
const seed = () => {
  data._loaded = { activity: true, sessions: true, notes: true };
  data.sessionRows_ = [{ id: 'aaa11111', started: at(3), ended: at(2), ask: 'Fix the budget table', repos: [{ name: 'tools', branch: 'claude/budget' }] }];
  data.activity = { 'me/tools': { defaultBranch: 'main', scan: { branches: [{ name: 'claude/budget', date: at(2), subject: 'budget table', group: 'active', sha: 'a1' }] },
    recentCommits: [{ sha: 'c'.repeat(40), msg: 'budget: fix the table', date: at(2) }] } };
};
const drawn = () => ({ sessions: doc.querySelectorAll('[data-session-node]').length,
                       branches: doc.querySelectorAll('[x-ref="branchCards"] [data-part="item"]').length,
                       writes: doc.querySelectorAll('[data-pane="writes"] [data-part="item"]').length });
const open = async (view) => { shell.view = view; await tick(6); };

test('the Repos view draws none of the three lists, whatever it has loaded', async () => {
  await until(() => data.authed, 'the estate to load');
  seed();
  // A pill counts a query's rows from the same caches, so once it has, a list would have drawn.
  data.activityQuery = 'budget';
  await until(() => /1/.test(doc.querySelector('[role="tab"][aria-label="Writes"]').textContent), 'the pill to count the write');
  data.activityQuery = '';
  await tick(3);
  assert.deepEqual(drawn(), { sessions: 0, branches: 0, writes: 0 });
  assert.equal(data.sessionNodes.length + data.openRows.length + data.writeRows.length, 3, 'though each has its row');
});

test('the pills count a query before their panes are open', async () => {
  data.activityQuery = 'budget';
  await tick(6);
  const counts = Object.fromEntries(['Sessions', 'Branches', 'Writes'].map((l) =>
    [l, doc.querySelector(`[role="tab"][aria-label="${l}"]`).textContent.trim().replace(/\D+/g, '')]));
  assert.deepEqual(counts, { Sessions: '1', Branches: '1', Writes: '1' });
  data.activityQuery = '';
  await tick(4);
});

test('a finder\'s branch opens the Branches pane it lands on', async () => {
  let opened = null;
  const was = data.openBranchDetail;
  data.openBranchDetail = (row) => { opened = row; };
  try {
    doc.dispatchEvent(new window.CustomEvent('web-tools:open-branch-detail', { detail: { repo: 'me/tools', name: 'claude/budget' } }));
    await until(() => drawn().branches === 1, 'the Branches list to draw');
    assert.equal(opened?.sha, 'a1', 'with the row the cache holds');
    assert.deepEqual(drawn(), { sessions: 0, branches: 1, writes: 0 }, 'and no other list');
  } finally { data.openBranchDetail = was; }
});

test('each pane is drawn on its first visit and kept', async () => {
  await open('sessions');
  assert.deepEqual(drawn(), { sessions: 1, branches: 1, writes: 0 });
  const card = doc.querySelector('[data-session-node]');
  await open('writes');
  assert.deepEqual(drawn(), { sessions: 1, branches: 1, writes: 1 });
  await open('repos');
  assert.deepEqual(drawn(), { sessions: 1, branches: 1, writes: 1 }, 'all three, with none of them open');
  await open('sessions');
  assert.equal(doc.querySelector('[data-session-node]'), card, 'the same card, not a second drawing');
  // One pane shows at a time.
  const showing = [...doc.querySelectorAll('[x-show="isActivityTab"].flex-col > div')].filter((n) => !n.classList.contains('hidden'));
  assert.equal(showing.length, 1);
  assert.ok(showing[0].contains(card));
});

test('and a row that arrives later still reaches a kept pane', async () => {
  data.sessionRows_ = [...data.sessionRows_, { id: 'bbb22222', started: at(2), ended: at(1), ask: 'A second', repos: [] }];
  await tick(6);
  assert.equal(drawn().sessions, 2);
  assert.deepEqual(problems, []);
});

test('a chip above the Sessions Table replaces its rows and does not build it again', async () => {
  let built = 0;
  await openEstateParts(data, 'table');
  data.mountTable = () => { built++; };
  await open('sessions');
  data.sessionTab = 'table';
  await until(() => built, 'the table');
  built = 0;
  data.sessionScope = 'week';
  // own way: that nothing is built
  await tick(6);
  assert.equal(built, 0, 'a scope change keeps the reader\'s column filters and sort');
  data.sessionGrain = 'edge';
  await until(() => built, 'the other grain');
  assert.equal(built, 1, 'another grain has other columns');
});

test('Branches and Writes draw a screenful, then the rest of their first page, and only then offer more', async () => {
  const many = (make) => Array.from({ length: 100 }, (_, i) => make(i));
  const rows = { branches: '[x-ref="branchCards"] [data-part="item"]', writes: '[data-pane="writes"] [data-part="item"]' };
  const { el, data: list, done } = await mount(window, 'estate()');
  const count = (view) => el.querySelectorAll(rows[view]).length;
  const more = (view) => [...el.querySelectorAll('button')].some((b) => b.style.display !== 'none' && b.textContent.trim() === 'Show 40 more · 60 of 100' && b.parentElement.querySelector('[data-part="item"]') === el.querySelector(rows[view]));
  try {
    await until(() => list.authed, 'the estate to load');
    list._loaded = { activity: true, sessions: true, notes: true };
    list.activity = { 'me/tools': { defaultBranch: 'main',
      scan: { branches: many((i) => ({ name: 'claude/b' + i, date: at(2), subject: 'work ' + i, group: 'active', sha: 'a' + i, aheadBy: 1 })) },
      recentCommits: many((i) => ({ sha: String(i).padStart(40, 'c'), msg: 'budget: write ' + i, date: at(2) })) } };
    for (const view of ['branches', 'writes']) {
      const seen = new Set(), watch = new window.MutationObserver(() => { seen.add(count(view)); });
      watch.observe(el, { childList: true, subtree: true });
      shell.view = view;
      await until(() => count(view) === 60 && more(view), 'the first page of ' + view);
      watch.disconnect();
      const steps = [...seen].filter(Boolean);
      assert.equal(steps[0], 12, view + ' opens on a screenful: ' + steps);
      assert.ok(steps.length > 2, 'the rest follows it: ' + steps);
    }
  } finally { done(); shell.view = 'repos'; }
});
