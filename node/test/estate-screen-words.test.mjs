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
import { makeWindow, startAlpine, tick, until, repoRoot } from './bootstrap.mjs';

class StubGH {
  static ago() { return 'just now'; }
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'just now'; }
  async repos() { return []; }
  async ls() { return []; }
  async commits() { return []; }
  async req() { return {}; }
  async get(name) {
    if (name === 'state/sessions.json') return { text: '{"rows":[]}', sha: 's' };
    if (name === 'state/activity.json') return { text: '{"repos":{}}', sha: 'a' };
    throw Object.assign(new Error('404'), { status: 404 });
  }
}
const { window } = makeWindow({ html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>' });
window.TOKEN = 'tkn';
window.GH = StubGH;
window.gh = { load: async () => {} };
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'sessions',
                 refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {} };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/closing-state.js', 'lib/kits/repo-sessions-cache.js',
  'lib/kits/branch-status.js', 'lib/kits/write-kinds.js', 'lib/kits/surface.js', 'lib/alpineComponents/estate.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
const text = () => window.document.getElementById('es').textContent.replace(/\s+/g, ' ');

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
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/estate.js'), 'utf8');
  const code = src.replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
  assert.deepEqual(code.match(/.*(?:Press Refresh|Refresh to |Refresh this pane|a Refresh|cache is cold|h throttle).*/g) || [], []);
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
