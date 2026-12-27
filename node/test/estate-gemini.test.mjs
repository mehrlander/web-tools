// alpineComponents/estate.js: the Sessions view's Gemini tab, read from the
// registry's background branch. A read that fails asks once and says so; the
// badge is green only when every list it is worked out from was read.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, readerSees, startAlpine, tick, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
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
  'lib/kits/watch-feed.js', 'lib/kits/closing-state.js', 'lib/kits/surface.js', 'lib/kits/panel-tip.js', ...ESTATE_FILES]);
const doc = window.document, data = Alpine.$data(doc.getElementById('es'));
await openEstateParts(data);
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
  assert.match(doc.querySelector('[data-at="gemini-latest"]').textContent, /Topic summaries not read \(403\)/);
  assert.match(doc.querySelector('[data-at="gemini-latest"] .text-error span').dataset.titleTip, /GitHub refused the read \(403\)/, 'the reason in its tip');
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
  await data.openGeminiTip(doc.querySelector('[data-at="gemini-health"]'), true);
  await until(() => /^Could not read the commits/.test(doc.querySelector('[data-gemini-tip]')?.querySelector('p')?.textContent.trim()), 'the badge\'s tip says so');
  doc.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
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

test('By topic lays the topics out by area and month, and a pick narrows every list beside it', async () => {
  const day = (n) => '2026-1' + n + '-05', seg = (topic, area, kind, prs = []) => ({ topic, area, kind, prs, turns: 2, start: 1 });
  data.sessionRows_ = [
    { id: 'aaaaaaaa', day: day(2), started: day(2) + 'T08:00:00Z', repos: [], branches: [], topicTitle: 'The map', topicInquiries: ['maps-1'],
      topicAgenda: [seg('Map tiles', 'Maps', 'new', ['web-tools#7']), seg('Page speed', 'Speed', 'fix')] },
    { id: 'bbbbbbbb', day: day(1), started: day(1) + 'T08:00:00Z', repos: [], branches: [], topicTitle: 'More map',
      topicAgenda: [seg('Tile cache', 'Maps', 'fix', ['web-tools#7']), seg('page speed', 'Speed', 'explore')] },
  ];
  data.sessionScope = 'all';
  const pane = doc.querySelector('[data-at="topic-map"]');
  const show = (at) => readerSees(pane.querySelector(at)).replace(/\[[^\]]*\]/g, '').split(/\n+/).map((t) => t.trim()).filter(Boolean).join(' ');
  const sees = (at, words) => until(() => words.test(show(at)), at + ' ' + words);
  const tap = async (within, words) => { [...within.querySelectorAll('button, tr')].find((b) => b.textContent.includes(words)).click(); };
  await tap(doc.querySelector('[data-at="session-switch-row"]'), 'By topic');
  await until(() => /Maps/.test(pane.textContent), 'the grid');
  await sees('[data-at="topic-grid"]', /^Area Nov Dec All Maps 1 1 2 Speed 1 1 2$/);
  await sees('[data-at="topic-kinds"]', /All 4 New 1 Improved 0 Fixed 2 Explored 1/);

  await tap(pane.querySelector('[data-at="topic-grid"]'), 'Maps');
  await sees('[data-at="topic-lists"]', /Topics 2 Threads 1 Recurring 0 Inquiries 1 Maps Map tiles .*Tile cache/);
  await sees('[data-at="topic-kinds"]', /All 2 New 1 Improved 0 Fixed 1 Explored 0/);   // counted within the area
  await tap(pane.querySelector('[data-at="topic-kinds"]'), 'Fixed');
  await sees('[data-at="topic-lists"]', /^(?!.*Map tiles)/);
  await tap(pane.querySelector('[data-at="topic-lists"]'), 'Threads');
  await sees('[data-at="topic-lists"]', /2 sessions 2026-11-05 → 2026-12-05 web-tools#7 Tile cache .*Map tiles/);   // a thread keeps the topics outside the pick
  assert.equal(pane.querySelector('[data-at="topic-lists"] a[href*="/pull/7"]').getAttribute('href'), 'https://github.com/mehrlander/web-tools/pull/7');
  pane.querySelector('[aria-label="Clear the area"]').click();
  await tap(pane.querySelector('[data-at="topic-kinds"]'), 'All');
  await tap(pane.querySelector('[data-at="topic-lists"]'), 'Inquiries');
  assert.match(pane.querySelector('[data-at="topic-lists"] a[href*="inquiry.html"]').href, /#id=maps-1$/);
  await tap(pane.querySelector('[data-at="topic-lists"]'), 'Recurring');
  assert.match(show('[data-at="topic-lists"]'), /2 sessions .*Page speed .*page speed/i);

  const opened = [];
  data.openSessionDetail = (row) => opened.push([row.id, data._openCard.topic]);
  await tap(pane.querySelector('[data-at="topic-lists"]'), 'page speed');
  await until(() => opened.length === 1, 'the session');
  assert.match(opened[0].join(), /^bbbbbbbb,page speed$/);
});

test('By area lists each area with its topics by kind, and a tap opens the Table narrowed to it', async () => {
  window.__app.setSessionTopic = (t) => { window.__app.sessionTopicSpec = t; };
  doc.querySelector('[data-at="gemini-order-area"]').click();
  const row = await until(() => [...doc.querySelectorAll('button')].find((b) => /2 topics: 1 new, 1 fixed/.test(b.textContent)), 'the area');
  assert.match(readerSees(row), /Maps[\s\S]*2 sessions/);
  row.click();
  await until(() => data.sessionTab === 'table' && data.grainRows.length === 2, 'the Table, narrowed');
  assert.deepEqual([data.sessionTab, window.__app.sessionTopicSpec], ['table', 'Maps']);
  assert.deepEqual(Array.from(data.grainRows, (r) => r.id).sort(), ['aaaaaaaa', 'bbbbbbbb']);
  // Its lit chip takes it off again.
  const chip = [...doc.querySelectorAll('button')].find((b) => b.querySelector('.ph-tag') && /Maps/.test(b.textContent) && b.querySelector('.ph-x'));
  chip.click();
  assert.equal(window.__app.sessionTopicSpec, '');
});

test('on a phone every tab of a group shows the same thing, the open one included', () => {
  for (const [what, at] of [['the Sessions tabs', 'session-tab-'], ['the Gemini order', 'gemini-order-']]) {
    const words = Array.from(doc.querySelectorAll(`button[data-at^="${at}"] span[x-text]`), (s) => s.className);
    assert.ok(words.length > 2, what);
    assert.equal(new Set(words).size, 1, what);
    assert.match(words[0], /\bhidden\b/, what);
  }
});

test('the topic status chip on the Table names the status and who it waits on', async () => {
  const chip = () => [...doc.querySelectorAll('[data-title-tip^="Showing only sessions"]')].map(readerSees).join();
  window.__app.sessionTab = 'table';
  window.__app.sessionTopicSpec = 'status:open:owner';
  await until(() => /^open · you$/m.test(chip()), 'the status with its party');
  window.__app.sessionTopicSpec = 'status:open';
  await until(() => /^open$/m.test(chip()), 'the status alone');
  window.__app.sessionTopicSpec = '';
});

test('By area says how many of the sessions have one', async () => {
  const seg = (topic, area) => ({ topic, area, kind: 'new', prs: [], turns: 1, start: 1 }), day = '2026-12-05';
  data.sessionRows_ = [[seg('Map tiles', 'Maps')], [seg('Speed')], []].map((topicAgenda, i) => ({ id: 'cccccc0' + i, day, started: day + 'T08:00:00Z', repos: [], branches: [], topicAgenda }));
  await until(() => [...doc.querySelectorAll('p')].some((p) => p.textContent === '1 of 3 sessions have areas'), 'the coverage, without the topic that has no area');
});
