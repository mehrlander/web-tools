// The estate's half of the freshness rule (app/index.html, "Freshness"; the
// shell's half is shell-freshness.test.mjs). Two jobs land here.
//
//   THE PILL'S READING  The age pill reads the shell's record of when this tab
//                       last CONFIRMED each cache, and says one of three
//                       things: checked N, checking…, or check failed. It read
//                       the file's own stamp until 2026-10-05, as "as of", and
//                       a write time keeps aging over a store nobody changed.
//   THE COPY            Each cache is the page's one copy (kits/state-files.js),
//                       drawn by a pane from the first time it needs it on, and
//                       again when another comes, whichever read brought it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
const [SESSIONS, ACTIVITY, CONFIGS] = ['sessions', 'activity', 'configs'].map((k) => 'state/' + k + '.json');
const gh = fakeGH({ files: {}, answers: { '/user/repos': [], 'contents/state/session-topics.json': 404, 'contents/notes/**': 404, '/repos/*/*': {} } });

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
const shell = {
  REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', quickLinks: [],
  hasToken: () => true, _authState: 'auth', view: 'calls',
  clock: Date.now(),
  crawlChecking: { configs: false, activity: false, sessions: false },
  cacheCheck: { configs: { at: 0, tried: 0, failed: '' },
                activity: { at: 0, tried: 0, failed: '' },
                sessions: { at: 0, tried: 0, failed: '' } },
  refreshConfigCache() {}, refreshSessions() {}, goSessions() {}, goBranches() {},
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', ...STATE_FILES,
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/branch-status.js',
  'lib/alpineComponents/estate.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
// The files of the registry's that a step read, by path or by sha, and a folder it listed.
const asked = () => gh.requests.splice(0).map((r) => r.path.replace(/(blobs\/).+/, '$1')).filter((p) => /state|blobs/.test(p) && !/topics/.test(p));
const land = async (key, doc, opts) => { gh.files['state/' + key + '.json'] = doc; await data.readCache(key, opts); };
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
  const src = await import('node:fs').then(fs => fs.readFileSync(new URL('../../lib/alpineComponents/estate.js', import.meta.url), 'utf8'));
  const pill = src.slice(src.indexOf('const agePill = '), src.indexOf('</button>`;', src.indexOf('const agePill = ')));
  assert.doesNotMatch(pill, /:title=|\stitle=/);
  assert.match(pill, /:data-title-tip=/);
});

// ── The copy ────────────────────────────────────────────────────────────────

test('a copy the page has just read is drawn without asking, and one confirmed unmoved is not drawn again', async () => {
  await land('sessions', { rows: [{ id: 'one' }] });
  assert.equal(data.sessionRows_[0].id, 'one');
  assert.ok(asked().length);
  const rows = data.sessionRows_;
  await data.readCache('sessions');
  assert.deepEqual(asked(), []);
  const drawn = data.sessionRows_;
  await window.StateFiles.read(data.regGH(), 'state/sessions.json', { fresh: true });
  assert.deepEqual(asked(), ['git/trees/main:state']);
  assert.equal(data.sessionRows_, drawn, 'the same rows: nothing drawn again');
  assert.notEqual(rows, null);
});

test('another copy is drawn, whichever reader of the page brought it, and a pane not opened yet takes none', async () => {
  Object.assign(gh.files, { [SESSIONS]: { rows: [{ id: 'later' }] }, [ACTIVITY]: { repos: { 'me/a': {} } } });
  await window.StateFiles.read(data.regGH(), 'state/sessions.json', { fresh: true });
  assert.equal(data.sessionRows_[0].id, 'later');
  await window.StateFiles.read(data.regGH(), 'state/activity.json');
  assert.deepEqual(Object.keys(data.activity), [], 'no pane that draws it has been opened');
});

// The cards are the config cache's alone, so another copy of it leaves the
// megabytes of the other two on screen.
test('another copy of the config cache draws the cards again and nothing else', async () => {
  const configs = (names) => ({ repos: Object.fromEntries(names.map((n) => [n, { config: { estate: true } }])) });
  gh.files[CONFIGS] = configs(['me/a']);
  await data.load();
  assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
  const rows = data.sessionRows_;
  asked(); gh.files[CONFIGS] = configs(['me/a', 'me/b']);
  await window.StateFiles.read(data.regGH(), 'state/configs.json', { fresh: true });
  assert.deepEqual(asked(), ['git/trees/main:state', 'git/blobs/']);
  assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a', 'me/b']);
  assert.equal(data.sessionRows_, rows);
});

// Seconds after this page's own commit GitHub can still answer with the copy that
// commit replaced (kits/last-write.js).
test('an answer that lags does not replace what this page itself just wrote', async () => {
  await land('sessions', { rows: [{ id: 'before' }] }, { fresh: true });
  const lagging = await data.regGH().req('git/trees/main:state', window.GH.FRESH), was = await data.regGH().get(SESSIONS, window.GH.FRESH);
  await data.regGH().save(SESSIONS, { rows: [{ id: 'mine' }] }, 'a crawl', { sha: was.sha, strict: true });
  gh.answers['git/trees/*'] = lagging;
  await window.StateFiles.read(data.regGH(), 'state/sessions.json', { fresh: true });
  assert.equal(data.sessionRows_[0].id, 'mine');
  delete gh.answers['git/trees/*'];
});
