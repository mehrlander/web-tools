// The estate's half of the freshness rule (app/index.html, "Freshness"; the
// shell's half is shell-freshness.test.mjs). Two jobs land here.
//
//   THE PILL'S READING  The age pill reads the shell's record of when this tab
//                       last CONFIRMED each cache, and says one of three
//                       things: checked N, checking…, or check failed. It read
//                       the file's own stamp until 2026-10-05, as "as of", and
//                       a write time keeps aging over a store nobody changed.
//   THE CONFIRM         A check whose crawl handed back no document names
//                       main's blob sha instead. The pane re-reads only when
//                       that sha is not the copy it shows, and never lets a
//                       lagging read put an older copy back.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
const gh = fakeGH({ answers: { '/user/repos': [] } });
// Put a document on the registry's main, and return its sha there.
const land = (path, doc) => { gh.files[path] = doc; return blobSha(doc); };

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
const shell = {
  REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', quickLinks: [],
  hasToken: () => true, _authState: 'auth', view: 'sessions',
  clock: Date.now(),
  crawlChecking: { configs: false, activity: false, sessions: false },
  cacheCheck: { configs: { at: 0, tried: 0, failed: '' },
                activity: { at: 0, tried: 0, failed: '' },
                sessions: { at: 0, tried: 0, failed: '' } },
  refreshConfigCache() {}, refreshSessions() {}, goSessions() {}, goBranches() {},
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/last-write.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/branch-status.js',
  'lib/alpineComponents/estate.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
// The reads of the three caches, without the session topics' own beside them.
const cacheReads = () => gh.requests.filter((r) => /^contents\/state\/(configs|activity|sessions)\.json$/.test(r.path))
  .map((r) => ({ name: r.path.slice(9), fresh: r.cache === 'no-store' }));
const MIN = 60 * 1000;
const set = (key, v) => { shell.cacheCheck = { ...shell.cacheCheck, [key]: { at: 0, tried: 0, failed: '', ...v } }; };
const idle = () => { shell.crawlChecking = { configs: false, activity: false, sessions: false };
                     shell.sessionsRefreshing = shell.activityRefreshing = shell.activityGroupRefreshing = false; };

// ── The pill's three readings ───────────────────────────────────────────────

test('a confirmed reading says when it was checked, and nothing else', () => {
  idle();
  set('activity', { at: Date.now() });
  assert.equal(data.pillText(['activity']), 'checked now');
  set('activity', { at: Date.now() - 3 * MIN - 5000 });
  assert.equal(data.pillText(['activity']), 'checked 3m');
});

test('a check in flight says so, the background ones included', () => {
  idle();
  set('sessions', { at: Date.now() - 4 * MIN });
  shell.crawlChecking = { ...shell.crawlChecking, sessions: true };
  assert.equal(data.pillText(['sessions']), 'checking…', 'a check the freshness rule started');
  idle();
  shell.activityGroupRefreshing = true;
  assert.equal(data.pillText(['sessions', 'activity']), 'checking…', 'and a Refresh press');
  idle();
});

test('a failed check says it failed, with the age of the copy still on screen', () => {
  idle();
  set('sessions', { at: Date.now() - 23 * 60 * MIN, failed: 'GitHub Error 409' });
  assert.equal(data.pillText(['sessions']), 'failed · 23h');
  assert.match(data.pillTip(['sessions'], 'tap to check both now'), /409/);
  set('sessions', { at: 0, failed: 'no estate members in the config cache yet' });
  assert.equal(data.pillText(['sessions']), 'check failed');
  set('sessions', {});
});

// The Sessions pane draws a branch tile under each row, so its pill speaks for
// both caches and is only as current as the staler one.
test('a pill over two caches reports the older confirmation', () => {
  idle();
  set('sessions', { at: Date.now() - 1 * MIN });
  set('activity', { at: Date.now() - 4 * MIN - 5000 });
  assert.equal(data.pillText(['sessions', 'activity']), 'checked 4m');
});

test('the pills carry no native title, only a title-tip', async () => {
  const pills = await until(() => {
    const all = [...window.document.querySelectorAll('#es button')].filter((b) => /^checked|^check|^not/.test(b.textContent.trim()));
    return all.length && all;
  }, 'a drawn pill');
  for (const b of pills) {
    assert.equal(b.hasAttribute('title'), false);
    assert.match(b.getAttribute('data-title-tip'), /^Sessions and branches: \S/);
  }
});

// ── The confirm ─────────────────────────────────────────────────────────────

const SESSIONS = 'state/sessions.json';
test('main still holding the copy on screen costs no read', async () => {
  const sha = land(SESSIONS, { generatedAt: '2026-10-05T10:00:00Z', rows: [] });
  await data.readCache('sessions');
  assert.equal(data.cacheSha_.sessions, sha);
  gh.requests.length = 0;
  await data.refreshCache('sessions', null, sha);
  assert.deepEqual(cacheReads(), []);
});

test('main holding another copy re-reads it fresh, and records its sha', async () => {
  land(SESSIONS, { generatedAt: '2026-10-05T10:00:00Z', rows: [] });
  await data.readCache('sessions');
  const sha = land(SESSIONS, { generatedAt: '2026-10-05T17:07:50Z', rows: [{ id: 'later' }] });
  gh.requests.length = 0;
  await data.refreshCache('sessions', null, sha);
  assert.deepEqual(cacheReads(), [{ name: SESSIONS, fresh: true }]);
  assert.equal(data.sessionRows_[0].id, 'later');
  assert.equal(data.cacheSha_.sessions, sha);
});

test('a document handed over by a crawl carries its sha, so the next confirm can match it', async () => {
  await data.refreshCache('sessions', { generatedAt: '2026-10-05T17:30:00Z', rows: [] }, 's3');
  assert.equal(data.cacheSha_.sessions, 's3');
  gh.requests.length = 0;
  await data.refreshCache('sessions', null, 's3');
  assert.deepEqual(cacheReads(), []);
});

// A check over a quiet store hands back main's copy, restamped. Taking it
// would rebuild the whole Sessions tree every five minutes over identical rows.
test('a handed document with the sha already on screen is not taken again', async () => {
  await data.refreshCache('sessions', { generatedAt: '2026-10-05T17:30:00Z', rows: [] }, 's4');
  const rows = data.sessionRows_;
  await data.refreshCache('sessions', { generatedAt: '2026-10-05T17:35:00Z', rows: [] }, 's4');
  assert.equal(data.sessionRows_, rows, 'the same rows object: nothing re-rendered');
});

test('a pane this view has not loaded is not read on its account', async () => {
  data._loaded = { ...data._loaded, activity: false };
  gh.requests.length = 0;
  await data.refreshCache('activity', null, 'a7');
  await data.refreshCache('activity');
  assert.deepEqual(cacheReads(), [], 'neither on main\'s sha nor on a crawl that handed nothing over');
});

// The cards are the config cache's alone, so another copy of it re-reads that
// file and leaves the megabytes of the other two on screen.
test('another copy of the config cache re-reads that file alone', async () => {
  const configs = (names) => ({ repos: Object.fromEntries(names.map((n) => [n, { config: { estate: true } }])) });
  land('state/configs.json', configs(['me/a']));
  await data.load();
  assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
  data._loaded = { ...data._loaded, activity: true, sessions: true };
  const sha = land('state/configs.json', configs(['me/a', 'me/b']));
  gh.requests.length = 0;
  await data.refreshCache('configs', null, sha);
  assert.deepEqual(cacheReads(), [{ name: 'state/configs.json', fresh: true }]);
  assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a', 'me/b']);
  assert.equal(data._loaded.sessions, true);
});

// The contents API is read-after-write eventual: seconds after this page's own
// commit, a read can still be served the copy that commit replaced. A confirm
// that re-read through that lag must not put the older copy back.
test('a lagging read does not replace what this page itself just wrote', async () => {
  const mine = { generatedAt: '2026-10-05T17:40:00Z', rows: [{ id: 'mine' }] };
  window.LastWrite.note(REGISTRY, SESSIONS, mine, 's5');
  const older = land(SESSIONS, { generatedAt: '2026-10-05T17:07:50Z', rows: [] });
  data.cacheSha_ = { ...data.cacheSha_, sessions: 'x' };
  data._loaded = { ...data._loaded, sessions: true };
  await data.refreshCache('sessions', null, older);
  assert.equal(data.sessionRows_[0].id, 'mine');
  assert.equal(data.cacheSha_.sessions, 's5');
  window.LastWrite.forget(REGISTRY, SESSIONS);
});
