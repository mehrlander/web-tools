// alpineComponents/estate.js: the Sessions view's Gemini tab, read from the
// registry's background branch. A read that fails asks once and says so; the
// badge is green only when every list it is worked out from was read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const commit = (message, min, sha = 'a'.repeat(40)) => ({ sha, commit: { message, committer: { date: ago(min) } } });
const NAME = '2026-12-01-aaaaaaaa';
const at = 'me/registry@background:sessions/topics/2026/12/' + NAME + '.json';
const gh = fakeGH({
  files: { [at]: { title: 'The budget table', turns: [], topics: [] } },
  answers: { '/user/repos': [], 'commits/*': { files: [] }, 'commits': [] },
});
const { window } = makeWindow({ html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>' });
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
window.__app = { REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'inquiries',
                 sessionTab: 'gemini', refreshConfigCache() {}, HOVER_OPEN_MS: 0, HOVER_CLOSE_MS: 0 };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js',
  'lib/kits/watch-feed.js', 'lib/kits/panel-tip.js', 'lib/alpineComponents/estate.js']);
const doc = window.document, data = Alpine.$data(doc.getElementById('es'));
const lists = { topics: [commit('topics: ' + NAME + ' via Gemini daemon', 5)], daemon: [commit('topics: ' + NAME + ' via Gemini daemon', 5)], main: [] };
gh.answers.commits = (r) => { const v = r.ref === 'main' && r.query.sha === 'main' ? lists.main : r.query.path ? lists.topics : lists.daemon; return v; };
const asked = () => gh.requests.filter((r) => r.path === 'commits').length;
const badge = () => doc.querySelector('[data-at="gemini-health"] span').className;
await tick();

test('a tab whose read fails makes one round of requests and says why', async () => {
  lists.topics = 403;
  window.__app.view = 'sessions';
  await until(() => data.gemini.error, 'the reason');
  // own way: that no second round follows
  await tick(20);
  assert.equal(asked(), 2, 'the topic writes and the daemon\'s commits, once each');
  assert.match(doc.querySelector('[data-at="gemini-latest"]').textContent, /Could not read the topic summaries: GitHub refused the read \(403\)/);
});

test('a good read draws the summaries and a green badge', async () => {
  lists.topics = lists.daemon;
  await data.loadGemini(true);
  assert.deepEqual(Array.from(data.gemini.rows, (r) => r.title), ['The budget table']);
  assert.equal(data.gemini.error, '');
  await tick();
  assert.match(badge(), /bg-success/);
});

test('a list or a summary that did not read is not an empty one', async () => {
  lists.main = 500;
  gh.files[at] = 403;
  await data.loadGemini(true);
  await tick();
  assert.match(badge(), /bg-base-content/, 'grey: how many sessions wait is not known');
  assert.match(doc.querySelector('[data-at="gemini-latest"]').textContent, /1 topic file could not be read: 2026-12-01-aaaaaaaa/);
});

test('a click pins the badge\'s tip, which stays while the pointer is elsewhere', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  await data.openGeminiTip(doc.querySelector('[data-at="gemini-health"]'), true);
  doc.body.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
  t.mock.timers.tick(5000);
  assert.equal(data.geminiTip?.pinned, true);
  doc.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.equal(data.geminiTip, null, 'and a press outside closes it');
});
