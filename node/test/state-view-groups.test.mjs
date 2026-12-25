// alpineComponents/state-view.js — the Activity group: two caches, one press.
//
// Branches and Sessions are two crawls over two sources into two files, and the
// State view drew them as two rows with a Refresh each. The split is real
// underneath and was wrong on screen, since a session ending moves both at
// once. So the rows stayed two and the button became one.
//
// What is worth holding here is the fold and the wiring, because both fail
// quietly. A group whose members drifted apart would still render, as two boxed
// rows with one button that refreshed one of them; a group naming a shell
// method that no longer exists would render an enabled button that does
// nothing. Neither shows up in a screenshot.
//
// The bar each row draws while its own half runs is state-view-progress.test.mjs.
//
// No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, repoRoot } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

// The real manifest, so the composition below is checked against the file the
// app fetches rather than against a fixture that could agree with a stale
// reading of it.
const ROUTES_CSV = readFileSync(path.join(repoRoot, 'docs/app-routes.csv'), 'utf8');

class FakeGH {
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'a while ago'; }
  async ls() { return []; }
  async repos() { return []; }
  async history() { return []; }
  async get(p) {
    if (p === 'docs/app-routes.csv') return { text: ROUTES_CSV };
    throw new Error('404');
  }
  async req() { throw new Error('404'); }
}

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="sv" x-data="stateView()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = FakeGH;
const calls = [];
const shell = {
  REGISTRY_REPO: 'me/registry',
  hasToken: () => true,
  configRefreshing: false, activityRefreshing: false, sessionsRefreshing: false,
  crawlProgress: { configs: null, activity: null, sessions: null },
  refreshActivityGroup(){ calls.push('group'); },
  refreshActivity(){ calls.push('activity'); },
  refreshSessions(){ calls.push('sessions'); },
  refreshConfigs(){ calls.push('configs'); },
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/csv.js',
  'lib/kits/crawl-runs.js',
  'lib/alpineComponents/state-view.js',
]);
const data = Alpine.$data(window.document.getElementById('sv'));
const group = () => data.rowGroups.find(g => g.group?.key === 'activity');

test('the fold: configs stands alone, the activity rows travel together', () => {
  // Joined rather than deep-compared: Alpine hands the getter's result back
  // through a reactive proxy, so a strict deepEqual fails on the prototype
  // while reporting the values as identical, which reads as a real failure.
  assert.equal(data.rowGroups.map(g => g.key).join(' '), 'configs group:activity');
  assert.equal(data.rowGroups[0].group, null);
  // A group takes the position of its FIRST member, so declaring one never
  // reorders the list: configs stays on top exactly where CACHES puts it.
  // File names is a leg of the activity crawl, so it sits between the two
  // crawls' rows under the same press.
  assert.equal(group().rows.map(r => r.key).join(' '), 'activity files sessions');
});

test('a grouped row surrenders its own button, an ungrouped one keeps it', () => {
  // `group` is what the template's x-if reads. The assertion is on the flag
  // rather than on rendered markup because the flag is what both the button
  // and the fold above turn on: they cannot disagree.
  assert.equal(data.rows.find(r => r.key === 'configs').group, undefined);
  for (const r of group().rows) assert.equal(r.group, 'activity');
  const presses = (key) => window.document.querySelectorAll('#state-' + key + ' button[data-part="actions"]').length;
  assert.deepEqual(['configs', 'activity', 'files', 'sessions'].map(presses), [1, 0, 0, 0]);
});

test('one press runs the group, not a member', () => {
  calls.length = 0;
  data.runGroup(group());
  assert.deepEqual(calls, ['group']);
});

test('busy while EITHER half runs, since the shell runs them in sequence', () => {
  const g = group();
  assert.equal(data.groupBusy(g), false);
  // Sessions first and cheap: the button must stay down through the gap, or it
  // offers a second press while the expensive half is still going.
  shell.sessionsRefreshing = true;
  assert.equal(data.groupBusy(g), true);
  shell.sessionsRefreshing = false;
  shell.activityRefreshing = true;
  assert.equal(data.groupBusy(g), true);
  shell.activityRefreshing = false;
  assert.equal(data.groupBusy(g), false);
});

test('the tooltip states both costs, which the rows no longer can', () => {
  const why = data.groupWhy(group());
  assert.match(why, /Branches:/);
  assert.match(why, /Sessions:/);
  // It used to state both INTERVALS too, one per row. There are none: the
  // crawls gate on whether their source moved rather than on a clock, so what
  // this button offers over simply arriving is the ungated pass, and that is
  // what the sentence now says.
  assert.doesNotMatch(why, /normally every/);
  assert.match(why, /past the gate/);
});

test('nothing on the heading escalates, because nothing here is behind', () => {
  // Both readings the heading used to carry are gone with the probe: the
  // concatenated "2 pushed, 3 written" line and the button weight it drove.
  // Arriving at this view runs both crawls, so a heading that lit up would be
  // pointing at work that had already been done.
  assert.equal(typeof data.groupProbe, 'undefined', 'no heading probe survives');
  assert.equal(typeof data.groupMatters, 'undefined', 'no heading weight survives');
  assert.equal(typeof data.probe, 'undefined', 'no probe state survives');
});

// ── The wiring, read out of the shell ──────────────────────────────────────
// The view names a shell method by string, since the shell is not up when the
// component registers. That is the right call and it is also unchecked at
// runtime: `window.__app?.[name]?.()` on a name nobody defines is a silent
// no-op behind an enabled button. So the name is checked here instead.
const shellSrc = readFileSync(path.join(repoRoot, 'app', 'index.html'), 'utf8');
const viewSrc = readFileSync(path.join(repoRoot, 'lib', 'alpineComponents', 'state-view.js'), 'utf8');

test('every refresh the view names is a method the shell defines', () => {
  const named = new Set();
  for (const m of viewSrc.matchAll(/refresh: '(\w+)'/g)) named.add(m[1]);
  assert.ok(named.has('refreshActivityGroup'), 'the group refresh should be among them');
  assert.ok(named.size >= 4, `expected the three caches plus the group, got ${named.size}`);
  for (const name of named)
    assert.match(shellSrc, new RegExp('async ' + name + '\\s*\\(' ), `${name} is not defined in the shell`);
});

test('the group runs both crawls, each forced, sessions first and one at a time, and says one thing', async () => {
  const h = makeShell(), log = [];
  h.shell.hasToken = () => true;
  h.shell.noteCheck = () => {};
  h.shell.saveCrawlCalls = async (key) => { log.push('closed ' + key); };
  const crawl = (key, r) => async (force) => {
    log.push(key + ' ' + force + ' ' + !!h.shell.crawlProgress[key] + ' ' + h.shell[key + 'Refreshing'] + ' ' + h.shell.activityGroupRefreshing);
    await new Promise((ok) => setImmediate(ok));
    log.push(key + ' done');
    return r;
  };
  h.shell.refreshSessionsCache = crawl('sessions', { total: 9, read: 2, committed: true, deferred: 1 });
  h.shell.refreshActivityCache = crawl('activity', { total: 3, changed: ['me/a'], failed: [] });
  await h.shell.refreshActivityGroup();
  // Both commit to the registry's main, and two saves at once refuse each other.
  assert.deepEqual(log, ['sessions true true true true', 'sessions done', 'closed sessions', 'activity true true true true', 'activity done', 'closed activity']);
  assert.deepEqual([h.shell.activityGroupRefreshing, h.shell.sessionsRefreshing, h.shell.activityRefreshing], [false, false, false]);
  assert.deepEqual(h.events.map((e) => e.type).filter((t) => /refreshed/.test(t)), ['web-tools:sessions-refreshed', 'web-tools:activity-refreshed']);
  assert.deepEqual(h.toasts.map((t) => t.msg), ['Activity refreshed · 1 repo changed · 2 records read · 1 record deferred to the next pass']);
});

test('what a Refresh says: nothing new, a crawl that did not run, a failure', () => {
  const h = makeShell(), said = (got) => { h.toasts.length = 0; h.shell.reportRefresh(got); return h.toasts[0]?.msg; };
  const quiet = { total: 3, changed: [], failed: [] }, none = { total: 9, committed: false };
  assert.equal(said({ activity: quiet }), 'No activity changes · 3 repos checked');
  assert.equal(said({ sessions: none }), 'No new sessions · 9 records on file');
  assert.equal(said({ activity: quiet, sessions: none }), 'No activity changes · 3 repos checked, 9 records checked');
  assert.equal(said({ activity: { ...quiet, failed: ['me/a'] } }), 'No activity changes · 3 repos checked · 1 repo failed, see console');
  assert.equal(said({ activity: { skipped: true, reason: 'no estate' } }), 'Activity refresh skipped: no estate');
  assert.equal(said({ activity: { skipped: true, reason: 'no estate' }, sessions: none }), 'Activity refresh skipped · branches: no estate');
  assert.equal(said({ activity: { skipped: true } }), undefined, 'a crawl with no reason to give says nothing');
  assert.equal(said({ activity: { ...quiet, error: 'refused' }, sessions: { ...none, committed: true, read: 1 } }), 'Activity refresh failed · branches: refused');
  assert.equal(said({ sessions: { error: 'refused' } }), 'Sessions refresh failed: refused');
});

test('the call log is the run\'s own calls to GitHub, and says it was cut only where the ledger lost some', async () => {
  const h = makeShell(), REG = 'mehrlander/web-tools-private', call = (n, url = 'https://api.github.com/x' + n) => ({ n, url, method: 'GET', status: 200, t: 1 });
  const gh = fakeGH({ files: { [REG + ':state/calls.json']: { runs: { activity: { calls: 7 } } } } });
  Object.assign(h.win, { GH: gh.GH, TOKEN: 't' });
  const logged = async (traffic) => { h.win.__traffic = traffic; await h.shell.saveCrawlCalls('sessions', { t0: 1, calls0: 10, verb: 'v', unit: 'u' }); return gh.writes.at(-1).value.runs; };
  const runs = await logged([call(9), call(11), call(12, 'https://cdn.example/marked.js'), call(13)]);
  assert.deepEqual([runs.sessions.calls, runs.sessions.rows.map((r) => r.u), runs.sessions.truncated], [2, ['x11', 'x13'], false], 'another file loaded meanwhile is no lost row');
  assert.equal(runs.activity.calls, 7, 'the other crawl\'s last run stays');
  const cut = (await logged([call(14), call(15)])).sessions;
  assert.deepEqual([cut.calls, cut.rows.length, cut.truncated], [5, 2, true]);
});

// Last, and not optional. The component's init() starts a 60-second interval to
// age the rows, so a file that boots one and never tears it down leaves a handle
// open and `node --test` never exits. Locally that reads as a slow suite;
// in CI, where the workflow sets no timeout-minutes, it reads as a check that
// runs for six hours and then fails. state-view-progress.test.mjs ends the same
// way for the same reason.
// ── The consumer chips, composed ───────────────────────────────────────────
// `feeds` used to be an authored array on each cache row. It is now the inverse
// of `reads` on docs/app-routes.csv, built at read time. state-feeds.test.mjs
// holds the authored side to the code that does the reading; what it cannot
// see is whether the app actually inverts it, since that is a file check and
// this is a mount.

test('a cache row draws the views that declare a read of it', async () => {
  await data.loadRouteReads();
  // Both directions on one relation. The Map declares configs (its Reach ›
  // Estate grid, the Repos view until 2026-12-16), so configs draws the Map;
  // anything the manifest does not name draws nothing at all.
  assert.ok(data.routeReads.map.includes('configs'), 'the manifest parsed no reads for the Map');
  assert.ok(data.feedsOf('configs').includes('map'));
  assert.ok(data.feedsOf('sessions').includes('sessions'));
  // Joined, not deep-compared, for the reason the fold assertion above states:
  // Alpine hands these back through a reactive proxy, which fails deepEqual on
  // the prototype while reporting the values as identical.
  assert.equal(data.feedsOf('entities').join(' '), '',
    'the entity index is consumed by pages, not views, so it draws no view chip');
  assert.equal(data.feedsOf('no-such-cache').join(' '), '');
});

test('a chip carries the label and the shell method a tap needs', () => {
  for (const v of data.feedsOf('sessions')) {
    assert.notEqual(data.viewLabel(v), v, `${v}: no label, so the chip would show its raw key`);
    assert.notEqual(data.viewIcon(v), 'ph-square', `${v}: no icon`);
  }
  // The label is a copy of the manifest's and has drifted from it before: the
  // chip read "Search" for a route the nav calls Files.
  const manifest = Object.fromEntries(window.Csv.rows(ROUTES_CSV).map(r => [r.key, r.label]));
  for (const v of Object.keys(data.routeReads)) {
    assert.equal(data.viewLabel(v), manifest[v], `${v}: the chip label and the manifest have parted`);
    const was = window.__app, asked = [];
    window.__app = new Proxy({}, { get: (_, name) => () => asked.push(name) });
    try { data.goView(v); } finally { window.__app = was; }
    // own way: the shell cannot be run here, as in the case above
    assert.match(shellSrc, new RegExp('^ +(async )?' + asked[0] + '\\s*\\(', 'm'), v + ': ' + asked[0] + ' is no method of the shell');
  }
});

test('teardown clears the tick and the listeners', () => {
  data.destroy();
});
