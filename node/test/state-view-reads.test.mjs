// The State view over a small GitHub (alpineComponents/state-view.js): what its
// rows say while a file is being read and when GitHub refuses it, whose answer
// an open file shows, and what leaving the view ends.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, fakeLayout, makeWindow, mount, readerSees, readerSettles, startAlpine, tick, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const ago = (h) => new Date(Date.now() - h * 3600e3).toISOString();
const commit = (h, sha = 'c' + h) => ({ sha, commit: { message: 'state', committer: { date: ago(h) }, author: { date: ago(h), name: 'crawl' } } });
const FILES = {
  'state/configs.json': { repos: { a: { hash: '1' }, b: { hash: '1' } } },
  'state/activity.json': { repos: { 'me/a': { recentCommits: [{ sha: 'abcdef1234', date: ago(3), msg: 'one' }] } } },
  'state/files.json': { repos: {} },
  'state/sessions.json': { titlesAt: '', rows: [{ id: 's1', agent: 'x', title: 'Named', started: ago(9), ended: ago(5) }, { id: 's2', agent: 'y', started: ago(9), ended: ago(6) }] },
  'state/entities.json': { repos: {} },
  'state/scheduled-tasks.json': { tasks: { nightly: { outcome: 'ok', last_run: ago(2) } } },
  'state/calls.json': { runs: { activity: { verb: 'Refreshing activity', at: ago(1), ms: 4000, calls: 1, rows: [{ m: 'GET', u: 'repos/me/a', s: 200, ms: 40 }] } } },
  'docs/app-routes.csv': 'key,reads\nbranches,activity\nsessions,sessions;titles\n',
};
const gh = fakeGH();
const history = { 'state/configs.json': [commit(2, 'v2'), commit(50, 'v1')] };
const heal = () => {
  for (const o of [gh.files, gh.answers]) for (const k of Object.keys(o)) delete o[k];
  Object.assign(gh.files, FILES);
  gh.answers.commits = (r) => (history[r.query.path] || [commit(4)]).slice(0, +r.query.per_page || 30);
};
heal();
// GitHub answers anew, and the page holds no copy of the crawl files.
const anew = (files = {}) => { heal(); Object.assign(gh.files, files); forgetFiles(window); };
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window);
const notes = [], jobs = [];
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, __note: (e, about) => notes.push(about.why),
  __job: (name, opts, fn) => { jobs.push(name); return (fn || opts)(); },
  __app: { REGISTRY_REPO: 'me/registry', hasToken: () => true, estateRepos: [{ repo: 'me/a' }, { repo: 'me/b' }], setStateItem() {}, crawlProgress: {}, crawlChecking: {} } });
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/repo-activity-cache.js', 'lib/kits/crawl-runs.js', ...STATE_FILES, 'lib/kits/estate-search.js', 'lib/kits/csv.js',
  'lib/kits/swipe-deck.js', 'lib/kits/drag-splitter.js', 'lib/kits/linked-swiper.js', 'lib/kits/view-declarations.js', 'lib/alpineComponents/state-view.js']);
const { el: shell } = await mount(window, '<div x-data="{}"></div>');

const open = async () => {
  notes.length = 0;
  const v = await mount(window, 'stateView()', { parent: shell });
  await until(() => !v.data.loading && Object.keys(v.data.pulseErr).length === 2, 'the ages');
  v.card = (key) => v.el.querySelector('#state-' + key);
  v.show = async (key, tab) => { v.data.tab = tab; await v.data.toggleOpen(v.data.rowOf(key)); await tick(); };
  return v;
};
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();

test('nothing on the view is drawn from a value that is not there', async () => {
  const v = await mount(window, 'stateView()', { parent: shell });
  const seen = [readerSees(v.el), await readerSettles(v.el)];
  v.done();
  for (const s of seen) assert.doesNotMatch(s, /undefined|NaN/);
});

test('a file GitHub refuses is unread, not quiet, unnamed or never run', async () => {
  const good = await open();
  assert.match(text(good.card('titles')), /1 of 2 named/);
  assert.match(text(good.card('scheduled')), /nightly ok/);
  assert.deepEqual(notes, []);
  good.done();

  anew({ ...Object.fromEntries(['activity', 'sessions', 'scheduled-tasks'].map((f) => ['state/' + f + '.json', 403])), 'docs/app-routes.csv': 500 });
  const v = await open();
  for (const key of ['activity', 'sessions']) assert.match(text(v.card(key)), /last change unread/, key);
  assert.match(text(v.card('titles')), /unread named/);
  assert.match(text(v.card('titles')), /used by not read: GitHub had a fault/);
  assert.match(text(v.card('scheduled')), /could not be read: GitHub refused the read \(403\)/);
  assert.equal(notes.filter((w) => !/^Not read/.test(w)).length, 4);

  anew();
  await v.data.load();
  assert.match(text(v.card('titles')), /1 of 2 named/);
  anew({ 'state/sessions.json': 403 });
  await v.data.load();
  assert.match(text(v.card('titles')), /1 of 2 named/, 'a later failure keeps what was read');
  heal();
  gh.files['state/scheduled-tasks.json'] = 404;
  await v.data.load();
  await tick();
  assert.match(text(v.card('scheduled')), /No task run .* has written yet/);
  v.done();

  heal();
  gh.answers.commits = 403;
  const cold = await open();
  assert.match(text(cold.card('configs')), /written unread/);
  cold.done();
  heal();
});

test('a file never written says so, and one not asked about does not', async () => {
  history['state/scheduled-tasks.json'] = [];
  gh.files['state/scheduled-tasks.json'] = 404;
  const v = await open();
  try {
    assert.match(text(v.card('scheduled')), /written not yet/);
    assert.equal(v.data.builtAgo({}), 'unknown');
  } finally { v.done(); delete history['state/scheduled-tasks.json']; heal(); }
});

test('an answer that arrives late does not reach the file opened after it', async () => {
  const v = await open(), d = v.data;
  let free;
  const held = new Promise((r) => { free = r; });
  gh.files['state/configs.json'] = async () => { await held; throw Object.assign(new Error('refused'), { status: 403 }); };
  d.tab = 'contents';
  const first = d.toggleOpen(d.rowOf('configs'));
  await until(() => d.peekBusy === 'configs', 'the read to begin');
  const spins = () => ['configs', 'files'].filter((k) => v.card(k).querySelector('[data-part="actions"] .animate-spin'));
  const turned = await until(() => spins().join());
  d.select(d.rowOf('files'));
  await until(() => d.peekText, 'the second file');
  free(); await first; await tick();
  heal();
  assert.deepEqual([turned, spins()], ['configs', []], 'the row being read turns, and no other');
  assert.deepEqual([d.open, d.peekErr], ['files', '']);

  d.tab = 'history';
  await d.select(d.rowOf('configs'));
  let go;
  const wait = new Promise((r) => { go = r; });
  d._vers = null;
  gh.files['state/configs.json'] = async () => { await wait; return FILES['state/configs.json']; };
  const diff = d.diffAt(d.rowOf('configs'), 0);
  assert.match(d.histDiff[0].line, /reading configs\.json/);
  await d.select(d.rowOf('files'));
  go(); await diff;
  assert.deepEqual(Object.keys(d.histDiff), []);
  heal();
  v.done();
});

test('each file has the tabs it can fill, and says once who uses it', async () => {
  const v = await open(), d = v.data;
  const strip = () => v.el.querySelector('[data-at="state-strip"]');
  await v.show('files', 'calls');
  assert.equal(d.callsRun.verb, 'Refreshing activity', 'File names is read by the Activity crawl');
  await d.select(d.rowOf('entities'));
  assert.equal(d.tab, 'contents', 'no crawl of this app writes the entity index');
  await d.showTab(d.rowOf('entities'), 'history');
  const at = (await mount(window, d.stripCard('entities'), { parent: strip() })).el;
  const says = readerSees(at).replace(/\s+/g, ' ');
  assert.equal(says.match(/used by/g).length, 1);
  assert.match(says, /used by (\[[^\]]*\] )?Entities (\[[^\]]*\] )?Citations/);
  const byHand = (el) => Array.from(el.querySelectorAll('span')).some((n) => n.textContent === 'rebuilt by hand' && n.style.display !== 'none');
  assert.equal(byHand(at), true);
  await d.select(d.rowOf('scheduled'));
  const flow = (await mount(window, d.stripCard('scheduled'), { parent: strip() })).el;
  assert.equal(byHand(flow), false, 'a workflow writes it');
  v.done();
});

test('leaving with a file open lets the next visit open one, and leaves nothing behind', async () => {
  const before = Object.keys(Alpine.$data(shell));
  const v = await open();
  await v.show('configs', 'contents');
  assert.equal(v.data.stripOpen, true);
  v.done();
  const again = await open();
  await again.show('files', 'contents');
  assert.deepEqual([again.data.open, again.data.stripOpen], ['files', true]);
  // A finished crawl has drawn what it saved before it says so.
  gh.files['state/activity.json'] = { repos: { 'me/a': { recentCommits: [{ sha: 'fresh', date: ago(0.05) }] } } };
  await window.StateFiles.read(new gh.GH({ repo: 'me/registry', ref: 'main', token: 't' }), 'state/activity.json', { fresh: true });
  window.document.dispatchEvent(new window.CustomEvent('web-tools:activity-refreshed'));
  await until(() => again.data.widest('activity').n === 1 && again.data.widest('activity').marks[0].detail === 'fresh', 'the finished crawl');
  assert.deepEqual(Object.keys(Alpine.$data(shell)), before, 'nothing is written on the page around it');
  again.done();
  assert.deepEqual(Array.from(window.ViewDeclarations.all().find((x) => x.id === 'state')?.refresh || []), [], 'its refresh is withdrawn');
  jobs.length = 0;
  for (const name of ['cache-checked', 'configs-refreshed', 'activity-refreshed', 'sessions-refreshed'])
    window.document.dispatchEvent(new window.CustomEvent('web-tools:' + name, { detail: { settled: true } }));
  window.document.dispatchEvent(new window.CustomEvent('web-tools:auth-state', { detail: 'auth' }));
  assert.deepEqual(jobs, [], 'a view that is gone reads nothing');
});

test('clearing the search caches is said on their card', async () => {
  const real = window.EstateSearch.stats;
  window.EstateSearch.stats = () => ({ ...real(), trees: 2, rows: 7, clearedAt: 0 });
  const v = await open();
  try {
    assert.match(text(v.card('search')), /2 trees · 7 records cleared never/);
    window.EstateSearch.stats = real;
    v.data.now = 0;
    v.data.clearSearch();
    await tick();
    assert.match(text(v.card('search')), /0 trees · 0 records cleared (?!never)/);
  } finally { window.EstateSearch.stats = real; v.done(); }
});

test('a live query draws its answer, and asks only the repositories not read yet', async () => {
  const asked = [], P = gh.GH.prototype, own = P.branchesDatedSessions;
  P.branchesDatedSessions = async function () {
    asked.push(this.repo);
    if (this.repo === 'me/b') throw Object.assign(new Error('refused'), { status: 403 });
    (window.__graphQLByRepo ||= {})[this.repo] = { repo: this.repo, at: ago(0), duration: 5, branches: [{ name: 'claude/x', date: ago(1) }], sessions: {}, ordered: true, raw: { ok: 1 } };
  };
  const v = await open();
  try {
    assert.equal(v.data.currentGraphQL, null);
    await v.data.fetchActivityGraphQL('all');
    await tick();
    assert.ok(asked.includes('me/a') && asked.includes('me/b'));
    assert.match(/Branches: (\d+)/.exec(text(v.el))[1], /^[1-9]/, 'drawn without another choice in the menu');
    assert.match(v.data.graphQLErr, /me\/b: GitHub refused the read \(403\)/);
    asked.length = 0;
    await v.data.fetchActivityGraphQL('all');
    assert.deepEqual(asked, ['me/b']);
    await v.data.fetchActivityGraphQL('all', true);
    assert.ok(asked.includes('me/a'));
  } finally { P.branchesDatedSessions = own; delete window.__graphQLByRepo; v.done(); }
});

test('a length of time is rounded before it is split', async () => {
  const v = await open(), s = v.data;
  assert.deepEqual([400, 5000, 119600, 95000].map((ms) => s.humanSecs(ms)), ['<1s', '5s', '2m00s', '1m35s']);
  assert.deepEqual([59.7 * 60e3, 23.8 * 3600e3, 47 * 3600e3].map((ms) => s.humanMs(ms)), ['1h', '1d', '1d23h']);
  v.done();
});

test('each read is in a job that names it', async () => {
  jobs.length = 0;
  const v = await open();
  await v.show('configs', 'history');
  await v.data.diffAt(v.data.rowOf('configs'), 0);
  for (const name of ['State: ages', 'State: source strips', 'State: route reads', 'State: history of configs.json', 'State: a change to configs.json']) assert.ok(jobs.includes(name), name);
  v.done();
});

// Last, since jsdom's animation frames run on the clock this one stops.
test('the ages and the marks move with the minute', async (t) => {
  const clock = fakeClock(t, window);
  const v = await mount(window, 'stateView()', { parent: shell });
  const drawn = () => /last change (\S+)/.exec(text(v.el.querySelector('#state-activity')))?.[1] || '';
  for (let i = 0; i < 200 && !/\d/.test(drawn()); i++) await clock.advance(1);
  const was = drawn(), mark = v.data.pulse.activity[24].ticks[0];
  await clock.advance(2 * 3600e3);
  assert.match(was, /\d/);
  assert.notEqual(drawn(), was);
  assert.ok(v.data.pulse.activity[24].ticks[0] < mark);
  v.done();
});
