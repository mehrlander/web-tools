// alpineComponents/estate.js: what the Activity panes say on screen is true.
//
// Two families. An empty or stale list tells the reader what to press, and the
// panes have no Refresh button: the age reading ("checked 3m") is the control,
// so every such line names it. And the Counts tab's account of how branches
// nest is counted off the histogram beside it, so the two cannot disagree.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, readerSees, startAlpine, tick, until, repoRoot, STATE_FILES } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const gh = fakeGH({
  files: { 'state/sessions.json': { rows: [] }, 'state/activity.json': { repos: {} } },
  answers: { '/user/repos': [], commits: [] },
});
const { window } = makeWindow({ html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>' });
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'sessions',
                 refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {} };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
  'lib/kits/branch-status.js', 'lib/kits/write-kinds.js', 'lib/kits/surface.js', ...ESTATE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
const text = () => readerSees(window.document.getElementById('es')).replace(/\s+/g, ' ');

test('an empty list names a control the pane has', async () => {
  for (const [view, line] of [['sessions', /The sessions cache is empty\. Tap “checked” above/],
                              ['branches', /The branch cache is empty\. “checked” above opens its State row, which has Refresh/],
                              ['writes', /No commits cached yet\. On Branches, “checked” opens the cache's State row/]]) {
    window.__app.view = view;
    await until(() => line.test(text()), view + ' says what to press');
  }
  const pills = [...window.document.querySelectorAll('#es button')].filter((b) => (b.getAttribute('data-title-tip') || '').includes('State row')
    || /tap to check both now/.test(b.getAttribute('data-title-tip') || ''));
  assert.ok(pills.length >= 2, 'the readings the lines name are drawn');
  assert.equal([...window.document.querySelectorAll('#es button')].some((b) => /^Refresh$/.test(b.textContent.trim())), false, 'and no Refresh button is');
  data.sessionScope = 'day';
});

test('no line in the component tells the reader to press Refresh on a pane', () => {
  const src = ESTATE_FILES.map((f) => readFileSync(path.join(repoRoot, f), 'utf8')).join('\n');
  const code = src.replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.deepEqual(code.match(/.*(?:(?:[Pp]ress|[Tt]ap|[Cc]lick|[Hh]it|[Uu]se) Refresh|Refresh to |Refresh this pane|a Refresh|cache is cold|h throttle).*/g) || [], []);
});

test('the search box says what the open pane is searched by', async () => {
  const box = () => window.document.querySelector('[aria-label="Search activity"]').getAttribute('placeholder');
  for (const [view, hint] of [['sessions', 'Sessions by ask, branch or file'], ['branches', 'Branches by name, commit or PR'], ['writes', 'Commits by message, repo or SHA']]) {
    window.__app.view = view;
    await until(() => box() === hint, view);
  }
});

test('the time scope\'s button counts the sessions in it', async () => {
  const at = (hours) => new Date(Date.now() - hours * 3600000).toISOString();
  const session = (id, hours) => ({ id, agent: '', day: at(hours).slice(0, 10), started: at(hours), ended: at(hours), repos: [], branches: [], mins: 1, ask: 'do a thing', state: 'ready' });
  window.__app.view = 'sessions';
  data.sessionRows_ = [session('aaa11111', 1), session('bbb22222', 2), session('ccc33333', 90)];
  const count = (scope) => window.document.querySelector(`[data-scope="${scope}"] span:last-child`)?.textContent;
  data.sessionScope = 'day';
  await until(() => count('day') === '2', 'the day');
  data.sessionScope = 'all';
  await until(() => count('all') === '3', 'every one');
  data.sessionRows_ = []; data.sessionScope = 'day';
});

test('the nesting note counts what the histogram shows', async () => {
  const at = new Date().toISOString();
  const branch = (name, sessions) => ({ name, date: at, subject: name, group: 'active', sha: name, sessions });
  const S = (n) => 'https://claude.ai/code/session_' + n;
  const set = async (branches) => { data.activity = { 'me/tools': { defaultBranch: 'main', scan: { branches } } }; await tick(4); };
  await set([branch('a', [S(1)]), branch('b', [S(1), S(2)]), branch('c', [S(3), S(4), S(5)]), branch('d', [])]);
  assert.match(data.countsNestNote, /2 branches were worked by more than one session; each is listed once, under one of them\./);
  const under = data.sessionTree.nodes.filter((n) => n.children.some((b) => b.name === 'c'));
  assert.equal(under.length, 1, 'which is what the tree does');
  await set([branch('b', [S(1), S(2)])]);
  assert.match(data.countsNestNote, /1 branch was worked by more than one session; it is listed once/);
  await set([branch('a', [S(1)])]);
  assert.match(data.countsNestNote, /No branch here was worked by more than one\./);
});
