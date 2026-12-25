// The gate on each crawl, and the promise the State view used to print over it.
//
// This file replaces state-view-throttles.test.mjs, which held a different
// invariant for a different design. There were three intervals, one per cache,
// owned by the shell that enforced them, and the State view printed each one on
// its row as "auto every 30m". That test existed because the view kept its own
// copy of each number and the copy was the half that aged.
//
// Both sides of that are gone. The view prints no interval, because there is no
// schedule of the source to name: the intervals were floors with a promise
// written on them. (A timer does exist since 2026-10-05, the freshness rule in
// shell-freshness.test.mjs, and it is about the reading on screen.) Each crawl now gates itself per unit of
// work on whether its source moved, which is evidence rather than a guess, and
// what remains of the clock is one shared debounce nothing renders.
//
// The gates run here through the shell harness, over fake-gh.mjs's GitHub. Each
// clause is a way a gate could be wrong that would look right on screen, and the
// worst of them fail by serving stale data rather than by throwing.
//
// No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const shellSrc = readFileSync(path.join(repoRoot, 'app', 'index.html'), 'utf8');
const viewSrc = readFileSync(path.join(repoRoot, 'lib', 'alpineComponents', 'state-view.js'), 'utf8');

// This browser's storage, one for the file: each case that crawls starts it empty.
const ls = new Map();
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) };
test.beforeEach(() => ls.clear());

// ── The clock is a debounce now, not a policy ──────────────────────────────

test('one floor, shared, and no per-cache interval left to drift', () => {
  // Three constants became one. The old names are asserted absent rather than
  // merely unused: a reintroduced CONFIG_CACHE_INTERVAL_MS would gate a crawl
  // on the clock again with nothing else in the suite to notice.
  assert.doesNotMatch(shellSrc, /_CACHE_INTERVAL_MS/,
    'a per-cache interval is back; the gate belongs inside the crawl');
  assert.match(shellSrc, /^ {2}CRAWL_FLOOR_MS: 60 \* 1000,$/m);
});

test('an unforced config pass inside the floor asks GitHub nothing, and an unforced activity or sessions pass never does', async () => {
  const h = configShell({ 'me/a': 't1' });
  const asked = () => h.gh.requests.splice(0).length;
  await h.shell.refreshConfigCache(false);
  assert.ok(asked() > 0, 'the first pass crawls');
  const last = () => Number(ls.get(h.shell._cacheCheckKey));
  assert.ok(last() > 0, 'and stamps when it looked');
  assert.equal((await h.shell.refreshConfigCache(false)).skipped, true);
  assert.equal(asked(), 0);
  await h.shell.refreshConfigCache(true);
  assert.ok(asked() > 0, 'a Refresh crawls inside the floor');
  ls.set(h.shell._cacheCheckKey, String(Date.now() - h.shell.CRAWL_FLOOR_MS - 1));
  await h.shell.refreshConfigCache(false);
  assert.ok(asked() > 0, 'and so does an arrival after it');

  Object.assign(h.win, { RepoActivityCache: {}, BranchStatus: {}, RepoSessionsCache: {} });
  for (const [pass, key] of [['refreshActivityCache', h.shell._activityCheckKey], ['refreshSessionsCache', h.shell._sessionsCheckKey]]) {
    assert.equal((await h.shell[pass](false)).skipped, true, pass);
    assert.ok(Number(ls.get(key)) > 0, pass + ' stamps the check');
  }
  assert.equal(asked(), 0);
});

test('refreshActivityCache skips _crawlActivity on unforced passes and runs it on manual Refresh', async () => {
  const h = makeShell();
  h.shell.hasToken = () => true;
  h.win.RepoActivityCache = {};
  h.win.BranchStatus = {};
  const calls = [];
  h.shell._crawlActivity = async (deep, force) => { calls.push([deep, force]); return { committed: false }; };
  const skipped = await h.shell.refreshActivityCache(false, { deep: false });
  assert.equal(skipped.skipped, true);
  assert.deepEqual(calls, []);
  assert.ok(Number(ls.get(h.shell._activityCheckKey)) > 0, 'unforced pass stamps _activityCheckKey');
  await h.shell.refreshActivityCache(true, { deep: true });
  assert.deepEqual(calls, [[true, true]], 'manual Refresh still crawls');
});

test('the view names no schedule, since naming one is what went wrong', () => {
  // "auto every 30m" read as a promise the shell never made. The whole row of
  // machinery behind it goes with the words: the view held a fallback copy of
  // each interval and resolved the live one off the shell by name.
  // The rendered string, not the word: the comment recording why this went is
  // the kind of prose the repo keeps, and a test that forbade naming a retired
  // feature would forbid explaining it.
  assert.doesNotMatch(viewSrc, /'auto every '/);
  assert.doesNotMatch(viewSrc, /throttleKey|throttleMs|throttleOf/);
});

// ── The config gate: a repo that cannot have moved is not read ─────────────

// A shell over an account of repositories and when each was last pushed. The
// second pass of these cases is the one a gate can decline part of.
function configShell(pushed, cached = {}) {
  const h = makeShell();
  h.shell.hasToken = () => true;
  h.pushed = pushed;
  h.gh = fakeGH({
    files: { '.web-tools.json': { estate: true }, 'state/configs.json': { generatedAt: '', repos: cached } },
    answers: { '/user/repos': () => Object.entries(h.pushed).map(([full_name, pushed_at]) => ({ full_name, pushed_at })) },
  });
  h.win.GH = h.gh.GH;
  h.win.TOKEN = 'tkn';
  runLib(h.win, 'lib/kits/repo-config-cache.js', 'lib/kits/crawl-runs.js');
  // One crawl past the floor: the repositories whose manifest it read.
  h.crawl = async (force = false) => {
    h.gh.reads.length = 0;
    await h.shell._crawlConfigs(force, ls.delete(h.shell._cacheCheckKey));
    return h.gh.reads.filter(r => r.endsWith(':.web-tools.json')).map(r => r.split('@')[0]).sort();
  };
  h.marks = () => h.shell._marks(h.shell._configMarkKey);
  return h;
}

test('the config gate reads pushed_at off the enumeration it already makes', async () => {
  const h = configShell({ 'me/a': 't1', 'me/b': 't1' });
  assert.deepEqual(await h.crawl(), ['me/a', 'me/b']);
  h.pushed['me/b'] = 't2';
  h.gh.requests.length = 0;
  assert.deepEqual(await h.crawl(), ['me/b'], 'only the repository pushed since is read');
  assert.equal(h.gh.requests.filter(r => r.full === '/user/repos').length, 1, 'one listing');
  assert.deepEqual(h.gh.requests.filter(r => r.repo === 'me/a'), [], 'and nothing asked of a quiet one');
});

test('a forced config pass is never quiet, or Refresh means nothing', async () => {
  const h = configShell({ 'me/a': 't1' });
  await h.crawl();
  assert.deepEqual(await h.crawl(), []);
  assert.deepEqual(await h.crawl(true), ['me/a']);
});

test('nothing to carry forward is never quiet', async () => {
  // A skip serves the stored entry through buildCache's `carry`. A repo with
  // no stored entry has nothing to serve, however unmoved it is.
  const h = configShell({ 'me/a': 't1' });
  await h.crawl();
  h.gh.files['state/configs.json'] = { generatedAt: '', repos: {} };
  assert.deepEqual(await h.crawl(), ['me/a']);
});

test('an unreadable pushed_at is never quiet', async () => {
  // The fallback enumeration (this.estateRepos, when the listing throws) fills
  // no pushed_at at all, so a crawl that lost the listing must read every repo
  // rather than trust an empty map. Gating on a guess is worse than the calls
  // it saves.
  const h = configShell({ 'me/a': 't1' });
  await h.crawl();
  h.gh.answers['/user/repos'] = 500;
  Object.defineProperty(h.shell, 'estateRepos', { value: [{ repo: 'me/a' }] });
  assert.deepEqual(await h.crawl(), ['me/a']);
});

test('a mark is stamped only for a repo this pass actually read', async () => {
  const h = configShell({ 'me/a': 't1', 'me/b': '' });
  await h.crawl();
  assert.deepEqual(h.marks(), { 'me/a': 't1' }, 'no mark for a push time the listing did not carry');
  delete h.pushed['me/a'];
  await h.crawl();
  assert.deepEqual(h.marks(), {}, 'and none kept for a repo that left the account');
});

// ── The sessions gate: the listing is the evidence ─────────────────────────

// The gate is the shell's; the fold behind it is lib/kits/sessions-crawl.js,
// held by sessions-crawl.test.mjs. The gate declines an unforced pass, which
// only _crawlSessions can be asked for: refreshSessionsCache returns first.
function sessionsShell({ complete = true } = {}) {
  const h = makeShell();
  h.shell.hasToken = () => true;
  h.win.RepoSessionsCache = {};
  h.win.GH = class {};
  h.listing = [{ path: 'sessions/a.json', sha: 's1' }];
  h.folds = 0;
  h.win.SessionsCrawl = {
    listRecords: async () => h.listing,
    fold: async ({ listing, onBuilt }) => { h.folds++; assert.equal(listing, h.listing); onBuilt({ complete }); return { committed: false }; },
  };
  return h;
}

test('the fingerprint covers path AND sha, or a rewrite reads as quiet', async () => {
  const h = sessionsShell();
  await h.shell._crawlSessions(false);
  h.listing = [{ path: 'sessions/a.json', sha: 's2' }];
  await h.shell._crawlSessions(false);
  assert.equal(h.folds, 2, 'a record rewritten in place is folded');
  h.listing = [{ path: 'sessions/b.json', sha: 's2' }];
  await h.shell._crawlSessions(false);
  assert.equal(h.folds, 3, 'and so is one under another path');
});

test('the gate sits ABOVE the cache read, which is its whole value', async () => {
  // The cache is read inside the kit's fold, so the gate has to return before
  // the shell calls it.
  const h = sessionsShell();
  await h.shell._crawlSessions(false);
  assert.equal((await h.shell._crawlSessions(false)).skipped, true);
  assert.equal(h.folds, 1);
});

test('a forced sessions pass never gates', async () => {
  const h = sessionsShell();
  await h.shell._crawlSessions(false);
  await h.shell._crawlSessions(true);
  assert.equal(h.folds, 2);
});

test('a gated pass still stamps `checked`, because it did check', async () => {
  const h = sessionsShell();
  await h.shell._crawlSessions(false);
  ls.delete(h.shell._sessionsCheckKey);
  await h.shell._crawlSessions(false);
  assert.ok(Number(ls.get(h.shell._sessionsCheckKey)) > 0);
});

test('an incomplete fold leaves the store looking moved, which it is', async () => {
  // A capped pass, or one whose blob read threw, leaves records for the next
  // pass. Stamping the fingerprint anyway would tell that pass the store had not
  // moved, and those records would never be read again.
  const h = sessionsShell({ complete: false });
  await h.shell._crawlSessions(false);
  await h.shell._crawlSessions(false);
  assert.equal(h.folds, 2);
});

// A Refresh has to go and look, and an arrival reads the committed cache and
// never crawls.
test('a Refresh folds the sessions again even when no record has moved', async () => {
  const h = sessionsShell();
  await h.shell.refreshSessionsCache(true);
  assert.ok(Number(ls.get(h.shell._sessionsCheckKey)) > 0, 'the pass stamps `checked`');
  await h.shell.refreshSessionsCache(true);
  assert.equal(h.folds, 2, 'the same listing is folded again');
  assert.equal((await h.shell.refreshSessionsCache(false)).skipped, true);
  assert.equal(h.folds, 2, 'an arrival does not crawl');
});

// ── Arrival ────────────────────────────────────────────────────────────────

// Executed rather than read since 2026-10-05: goState routes through the
// shell's checkCache, the path the freshness rule uses, so the harness can
// stage each crawl's answer and watch what the arrival does with it.
function stateShell() {
  const h = makeShell();
  h.shell.hasToken = () => true;
  h.shell.syncUrl = () => {};
  h.shell.checkStamp = () => Date.now();
  const calls = [];
  h.shell.refreshConfigCache = async (force) => { calls.push(['configs', force]); return { committed: false }; };
  h.shell.refreshActivityCache = async (force, o) => { calls.push(['activity', force, o?.deep]); return { doc: { repos: {} }, sha: 'a1' }; };
  h.shell.refreshSessionsCache = async (force) => { calls.push(['sessions', force]); return { doc: { rows: [] }, sha: 's1' }; };
  h.shell.confirmCache = async () => {};
  return { ...h, calls };
}
const drain = async () => { for (let i = 0; i < 20; i++) await new Promise(r => setImmediate(r)); };

test('opening State checks all three caches', async () => {
  // Unlike the freshness rule, whatever their age: arriving here is asking.
  const h = stateShell();
  h.shell.goState('sessions');
  await drain();
  assert.deepEqual(h.calls.map(c => c[0]).sort(), ['activity', 'configs', 'sessions']);
});

test('the arrival passes are unforced, or the gates would never fire', async () => {
  // A forced pass skips every gate by design. Arriving with force would make
  // every visit a full estate crawl, which is the cost the gates exist to
  // avoid and the reason arriving is affordable at all. The activity pass also
  // leaves out its content scan here.
  const h = stateShell();
  h.shell.goState();
  await drain();
  for (const c of h.calls) assert.equal(c[1], false, c[0] + ' must be unforced');
  assert.equal(h.calls.find(c => c[0] === 'activity')[2], false, 'no scan on arrival');
});

// ── A kick that lands has to say so ────────────────────────────────────────
// The half this change shipped without, and the way it failed is the reason it
// needs a test rather than a careful reader. The crawls ran, gated correctly,
// and stamped their `checked` keys. The view had read those stamps once at
// mount and had no reason to read them again, so every row sat there reporting
// an age from before the crawl: on a phone, "checked 1d ago" over a crawl that
// had finished a second earlier. Nothing threw, nothing logged, and the only
// symptom was a number that looked plausible.

test('goState announces each kick as it lands, and once when all settle', async () => {
  const h = stateShell();
  h.shell.goState();
  await drain();
  const checked = h.events.filter(e => e.type === 'web-tools:cache-checked');
  // Per kick, so a row updates as its own crawl lands rather than at the pace
  // of the slowest of the three.
  assert.equal(checked.filter(e => !e.detail.settled).length, 3);
  // And once at the end: a crawl that committed also moved `written`, which no
  // localStorage read can see.
  assert.equal(checked.filter(e => e.detail.settled).length, 1);
  assert.equal(checked.at(-1).detail.settled, true, 'the settled pass comes last');
});

test('goState announces the activity and sessions documents it was handed', async () => {
  const h = stateShell();
  h.shell.goState();
  await drain();
  assert.equal(h.events.filter(e => e.type === 'web-tools:activity-refreshed').length, 1);
  assert.equal(h.events.filter(e => e.type === 'web-tools:sessions-refreshed').length, 1);
});

// The view's own listeners, over a document of its own, counting its re-reads.
function stateListener() {
  let make = null;
  const document = new EventTarget(), shown = new EventTarget();
  document.addEventListener('alpine:init', () => {}, { once: true });
  const win = { addEventListener: shown.addEventListener.bind(shown), removeEventListener: shown.removeEventListener.bind(shown) };
  // own way: a bare document and Alpine, since the case reads the listeners the view adds
  new Function('window', 'document', 'Alpine', viewSrc)(win, document, { data: (name, f) => { if (name === 'stateView') make = f; } });
  document.dispatchEvent(new Event('alpine:init'));
  const view = make();
  let loads = 0;
  Object.assign(view, { $el: {}, $nextTick() {}, load: async () => { loads++; }, loadRouteReads: async () => {}, aim: () => {} });
  view.init();
  loads = 0;
  return { view, send: (type, detail) => { document.dispatchEvent(new CustomEvent('web-tools:' + type, { detail })); return loads; } };
}

test('the view listens for it, and cleans the listener up', () => {
  const { view, send } = stateListener();
  view.rows = [{ key: 'configs', checkedKey: 'k', checkedAgo: '' }];
  view.checkedAgo = (k) => 'just now by ' + k;
  // The cheap pass reads localStorage only. Calling load() on every kick would
  // put three five-call reads on every visit to the view.
  assert.equal(send('cache-checked', { key: 'configs' }), 0);
  assert.equal(view.rows[0].checkedAgo, 'just now by k');
  assert.equal(send('cache-checked', { settled: true }), 1, 'the settled pass reads everything once');
  view.destroy();
  assert.equal(send('cache-checked', { settled: true }), 1, 'nothing is heard after the view goes');
});

test('the manual events are still separate, since they mean something else', () => {
  // `*-refreshed` says a crawl the USER forced has finished and the panes it
  // feeds should re-read. Folding the arrival kicks into it would put a full
  // estate reload behind every visit to this view.
  const { view, send } = stateListener();
  const heard = ['configs-refreshed', 'activity-refreshed', 'sessions-refreshed'].map((ev) => send(ev));
  view.destroy();   // before any check, since a view left up holds the process open
  assert.deepEqual(heard, [1, 2, 3]);
  assert.equal(send('configs-refreshed'), 3);
});

// ── Saying it is checking, while it checks ─────────────────────────────────
// The row went from "1d ago" to "22m ago" with nothing in between, so the one
// stretch where the view had something live to report was the stretch it said
// nothing at all.

test('the arrival flag is separate from the buttons, and has to be', async () => {
  // The `*Refreshing` flags bracket a run whose progress slot is opened and
  // closed, and closeCrawl writes that run's call log, which is a COMMIT.
  // Borrowing them for the arrival kicks would put a commit on every visit to
  // this view. That is the whole reason for a second flag rather than reuse.
  assert.match(shellSrc, /^ {2}crawlChecking: \{ configs: false, activity: false, sessions: false \},$/m);
  const h = stateShell();
  h.shell.openCrawl = () => assert.fail('an arrival check must not open a progress slot');
  let during = null;
  h.shell.refreshSessionsCache = async () => {
    during = { checking: h.shell.crawlChecking.sessions, button: h.shell.sessionsRefreshing };
    return { doc: { rows: [] }, sha: 's1' };
  };
  h.shell.goState();
  await drain();
  assert.deepEqual(during, { checking: true, button: false });
});

test('a crawl that threw still stops saying it is checking', async () => {
  // A failed crawl has still stopped running, and a row left spinning forever
  // over one is a worse reading than the stale age it replaced, because it
  // claims work is happening. Nor may it strand the settled announcement.
  const h = stateShell();
  h.shell.refreshSessionsCache = async () => { throw new Error('GitHub Error 409'); };
  h.shell.goState();
  await drain();
  assert.equal(h.shell.crawlChecking.sessions, false);
  assert.match(h.shell.cacheCheck.sessions.failed, /409/);
  assert.equal(h.events.filter(e => e.type === 'web-tools:cache-checked' && e.detail.settled).length, 1);
});

test('the row reads the flag, which is what subscribes it', () => {
  // window.__app is the shell's own Alpine data, so reading a property of it
  // inside a component expression registers the dependency and the row
  // re-renders when the flag moves. Same mechanism as busy().
  assert.match(viewSrc, /checking\(r\) \{ return !!window\.__app\?\.crawlChecking\?\.\[r\.key\]; \}/);
  assert.match(viewSrc, /<template x-if="checking\(r\)">/);
  assert.match(viewSrc, /<template x-if="!checking\(r\)">/);
});
