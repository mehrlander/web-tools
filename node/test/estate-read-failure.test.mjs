// alpineComponents/estate.js: a cache that could not be read is not an empty
// one. The sessions and activity caches are each one file; when GitHub refuses
// or drops the read, the Sessions, Branches and Writes panes say so with its
// words, the job that ran the read ends failed (lib/gh-boot.js, the job
// ledger, run here as it ships), and the next check reads the file again.
// An empty cache keeps its own text and its job ends done.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, until, repoRoot, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
const REFUSED = Object.assign(new Error('GitHub Error 403: API rate limit exceeded (Rate Rem: 0)'), { status: 403, rateRemaining: 0 });
const WHY = "GitHub's hourly limit is used up (403)";
const [SESSIONS, ACTIVITY, CONFIGS] = ['sessions', 'activity', 'configs'].map((k) => 'state/' + k + '.json');
// Longer than a frame. Alpine loses the last hide when a hide, a show and a hide
// all fall inside one.
const frames = () => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
const gh = fakeGH({ files: { [SESSIONS]: REFUSED, [ACTIVITY]: REFUSED },
  answers: { '/user/repos': () => { accounts++; return []; }, 'contents/docs/assistant-branches.csv': 404, '/repos/*/*': {}, 'commits': [] } });
let accounts = 0;   // how often the account's repositories were listed
// What the registry holds, a value a file (fake-gh.mjs), and the page's copies dropped.
const holds = (files) => { Object.assign(gh.files, files); forgetFiles(window); };

// gh-boot on a stub window, for the ledger alone. It wraps the loader's
// prototype, so the stub is a class instance and not a bare object.
class Loader { async load() {} async get() { return { text: 'x', sha: 'd', size: 1 }; } async read() {} }
const ledger = { gh: new Loader(), fetch: async () => ({ status: 200, headers: { get: () => null } }),
                 location: { hash: '' }, addEventListener() {}, dispatchEvent() {} };
await new Function('gh', 'window', 'CustomEvent', 'performance', 'setTimeout', 'clearTimeout', 'document', 'console',
  readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8'))(
  ledger.gh, ledger, CustomEvent, performance, setTimeout, clearTimeout, undefined, console);

const { window } = makeWindow({ html: '<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>' });
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
window.__job = ledger.__job;
window.__app = { REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'branches',
                 refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {}, goSessions() {}, goBranches() {} };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', ...STATE_FILES, 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js', 'lib/kits/write-kinds.js',
  'lib/kits/surface.js', 'lib/kits/dated-store.js', 'lib/alpineComponents/compactions.js', ...ESTATE_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
const shell = window.__app;
data.authed = true;

// The text of the open view a reader can see: no x-show has put it away.
const seen = (re) => {
  const out = [];
  for (const el of window.document.querySelectorAll('#es p, #es div')) {
    if (!re.test(el.textContent) || el.querySelector('p, div')) continue;
    let shown = true;
    for (let n = el; n && n.id !== 'es'; n = n.parentElement) if (n.style?.display === 'none' || n.classList?.contains('hidden')) shown = false;
    if (shown) out.push(el.textContent.trim().replace(/\s+/g, ' '));
  }
  return out;
};
const job = (what) => ledger.__jobs.filter(j => j.name.endsWith(what)).at(-1);
const load = async (view) => {
  data._loaded = { ...data._loaded, activity: false, sessions: false, notes: true };
  data.loadFor(view);
  await until(() => job('session cache').state !== 'running' && job('branch cache').state !== 'running');
};
const EMPTY = /cache is empty|No commits cached/;

test('a refused read says so on each pane, and its job ends failed', async () => {
  await load('sessions');
  assert.equal(job('session cache').state, 'failed');
  assert.equal(job('branch cache').state, 'failed');
  assert.equal(job('session cache').result.error, WHY);
  for (const [view, text] of [['sessions', 'sessions'], ['branches', 'branch'], ['writes', 'branch']]) {
    shell.view = view;
    await tick(4);
    await until(() => seen(/^\s*Could not read the/)[0]?.includes(text + ' cache'));
    assert.deepEqual(seen(/^\s*Could not read the/), [`Could not read the ${text} cache: ${WHY}`], view);
    assert.deepEqual(seen(EMPTY), [], view + ' does not call the cache empty');
  }
});

test('the standing rows do not say a session has no record when none could be read, or none is read yet', async () => {
  shell.sidebarPrograms = [{ name: 'p', label: 'P', icon: 'ph-cube', repo: 'me/tools', session: 'session_01Standing' }];
  shell.view = 'sessions';
  const block = await until(() => window.document.querySelector('[data-standing-sessions]'));
  await tick(6);
  assert.equal(data.standingRows.length, 1);
  assert.equal(block.style.display, 'none');
  data.sessionsReadError = '';
  await until(() => block.style.display !== 'none', 'they show once the sessions are read');
  const says = () => [...block.querySelectorAll('span')].find((x) => /^No record of this session yet$/.test(x.textContent)).style.display !== 'none';
  assert.equal(says(), true);
  data.sessionsLoading = true;
  await until(() => !says(), 'nor while they are still being read');
  data.sessionsLoading = false;
  shell.sidebarPrograms = [];
});

test('the Areas and Topics tabs say the topics could not be read, rather than that there are none', async () => {
  gh.files['state/session-topics.json'] = 500;
  shell.view = 'sessions';
  await data.loadSessionTopics();
  for (const tab of ['topics', 'topic-map']) {
    data.sessionTab = tab;
    await until(() => seen(/^\s*Could not read the session topics: GitHub .*500/).length === 1, 'the reason on ' + tab);
    assert.deepEqual(seen(/^\s*No (areas|topics) in this scope/), []);
  }
  gh.files['state/session-topics.json'] = { sessions: {} };
  await data.loadSessionTopics();
  await until(() => seen(/^\s*No topics in this scope/).length === 1, 'the empty line, once they are read');
});

test('the Compactions tab says its listing could not be read', async () => {
  gh.answers['git/trees/main:sessions/compactions'] = 500;
  Object.assign(shell, { view: 'sessions', compactionsSeen: true });
  data.sessionTab = 'compactions';
  try {
    await until(() => seen(/^\s*sessions\/compactions: .*500/).length === 1, 'the reason on the tab');
    assert.deepEqual(seen(/No compaction summaries/), []);
  } finally { data.sessionTab = 'list'; }
});

test('a missing file and a private one the token cannot see are one answer, and it says both', async () => {
  for (const others of [{}, { 'state/calls.json': {} }]) {
    holds({ [SESSIONS]: 404, [ACTIVITY]: 404, ...others });
    await load('sessions');
    assert.equal(data.sessionsReadError, 'GitHub has no such file, or this token cannot see it (404)');
    assert.equal(job('session cache').state, 'failed');
  }
});

test('a failed read is tried again by the next check, though the file has not moved', async () => {
  holds({ [SESSIONS]: { rows: [] }, [ACTIVITY]: { repos: { 'me/a': {} } } });
  await load('sessions');
  gh.answers['git/trees/*'] = REFUSED;
  await window.StateFiles.read(data.regGH(), 'state/activity.json', { fresh: true }).catch(() => {});
  assert.equal(data.activityReadError, WHY);
  delete gh.answers['git/trees/*'];
  await window.StateFiles.read(data.regGH(), 'state/activity.json', { fresh: true });
  assert.equal(data.activityReadError, '', 'whoever asked');
});

test('a failed refresh leaves the copy on screen, and says how old it is', async () => {
  holds({ [SESSIONS]: { rows: [{ id: 'kept' }] }, [ACTIVITY]: { repos: { 'me/a': {} } } });
  await load('sessions');
  await frames();
  gh.answers['git/trees/*'] = REFUSED;
  await Promise.all(['sessions', 'activity'].map((k) => window.StateFiles.read(data.regGH(), 'state/' + k + '.json', { fresh: true }).catch(() => {})));
  assert.equal(data.sessionRows_[0]?.id, 'kept');
  assert.deepEqual(Object.keys(data.activity), ['me/a']);
  for (const [view, text] of [['sessions', 'sessions'], ['branches', 'branch']]) {
    shell.view = view;
    await frames();
    await until(() => seen(/^\s*Could not/)[0]?.includes(text + ' cache'));
    assert.deepEqual(seen(/^\s*Could not/), [`Could not refresh the ${text} cache, shown as of just now: ${WHY}`]);
  }
  delete gh.answers['git/trees/*'];
});

test('a refused config read keeps the cards, says why and starts neither a scan nor a crawl', async () => {
  let crawls = 0;
  shell.refreshConfigCache = () => { crawls++; };
  try {
    holds({ [CONFIGS]: { repos: { 'me/a': { config: { estate: true } } } } });
    await data.load();
    assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
    holds({ [CONFIGS]: REFUSED });
    accounts = 0;
    assert.equal((await data.load()).error, WHY, 'and the job that ran it ends failed');
    assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
    data.confMap_ = null;
    assert.equal((await data.load()).error, WHY);
    assert.deepEqual([accounts, crawls], [0, 0]);
    holds({ [CONFIGS]: 404 });
    await data.load();
    assert.deepEqual([accounts, crawls], [1, 1], 'a registry with no cache is the cold start they are for');
  } finally { shell.refreshConfigCache = () => {}; }
});

test('an empty cache is not a failure', async () => {
  const slowly = (doc) => async () => { await frames(); return doc; };
  holds({ [SESSIONS]: slowly({ rows: [] }), [ACTIVITY]: slowly({ repos: {} }) });
  await load('sessions');
  assert.equal(job('session cache').state, 'done');
  assert.equal(job('branch cache').state, 'done');
  for (const view of ['sessions', 'branches', 'writes']) {
    shell.view = view;
    await until(() => seen(EMPTY).length && !seen(/Could not (read|refresh) the/).length, 'the ' + view + ' pane says its cache is empty, and not that it could not be read');
  }
});

test('findings that could not be read keep the ones shown, and are read on the next arrival', async () => {
  let fail = false;
  window.Notes = { load: async () => { if (fail) throw REFUSED; return [{ id: 'n1' }]; } };
  await data.loadNotes(data.regGH());
  fail = true;
  data._loaded.notes = true;
  assert.equal((await data.loadNotes(data.regGH())).error, WHY);
  assert.equal(data.noteItems[0].id, 'n1');
  assert.equal(data._loaded.notes, false);
});
