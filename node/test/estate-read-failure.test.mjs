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
import { makeWindow, startAlpine, tick, until, repoRoot } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
const REFUSED = Object.assign(new Error('GitHub Error 403: API rate limit exceeded (Rate Rem: 0)'), { status: 403, rateRemaining: 0 });
const WHY = "GitHub's hourly limit is used up (403)";
let answer = () => { throw REFUSED; };
let configs = null;   // the config cache's answer; null is a registry with none
let scans = 0;      // how often the account's repositories were listed
// An answer from GitHub takes longer than a frame. Alpine loses the last hide when
// a hide, a show and a hide all fall inside one.
const frames = () => new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
const read = (name) => async () => { await frames(); return name === 'configs' ? configs?.() ?? 404 : answer(name); };
const gh = fakeGH({
  files: Object.fromEntries(['sessions', 'activity', 'configs'].map((n) => [`${REGISTRY}:state/${n}.json`, read(n)])),
  answers: { '/user/repos': () => { scans++; return []; }, commits: [] },
});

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
  'lib/alpine-bundle.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js', 'lib/kits/write-kinds.js',
  'lib/kits/surface.js', 'lib/kits/dated-store.js', 'lib/alpineComponents/compactions.js', 'lib/alpineComponents/estate.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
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

test('the standing rows do not say a session has no record when none could be read', async () => {
  shell.sidebarPrograms = [{ name: 'p', label: 'P', icon: 'ph-cube', repo: 'me/tools', session: 'session_01Standing' }];
  shell.view = 'sessions';
  const block = await until(() => window.document.querySelector('[data-standing-sessions]'));
  await tick(6);
  assert.equal(data.standingRows.length, 1);
  assert.equal(block.style.display, 'none');
  data.sessionsReadError = '';
  await until(() => block.style.display !== 'none', 'they show once the sessions are read');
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
  answer = () => { throw Object.assign(new Error('GitHub Error 404: Not Found'), { status: 404 }); };
  await load('sessions');
  assert.equal(data.sessionsReadError, 'GitHub has no such file, or this token cannot see it (404)');
  assert.equal(job('session cache').state, 'failed');
});

test('a failed read is tried again by the next check, though the sha has not moved', async () => {
  const docs = { sessions: { rows: [], generatedAt: '' }, activity: { repos: {}, generatedAt: '' } };
  answer = (name) => docs[name];
  await load('sessions');
  assert.equal(data.cacheSha_.activity, blobSha(docs.activity));
  answer = () => { throw REFUSED; };
  await data.readCache('activity');
  assert.ok(data.activityReadError);
  answer = (name) => docs[name];
  await data.refreshCache('activity', null, blobSha(docs.activity));
  assert.equal(data.activityReadError, '');
});

test('a failed read leaves the copy on screen', async () => {
  answer = (name) => name === 'sessions' ? { rows: [{ id: 'kept' }] } : { repos: { 'me/a': {} } };
  await load('sessions');
  answer = () => { throw REFUSED; };
  await load('sessions');
  assert.equal(data.sessionRows_[0]?.id, 'kept');
  assert.deepEqual(Object.keys(data.activity), ['me/a']);
  assert.ok(data.sessionsReadError && data.activityReadError);
});

test('a refused config read keeps the cards, says why and starts neither a scan nor a crawl', async () => {
  let crawls = 0;
  scans = 0;
  shell.refreshConfigCache = () => { crawls++; };
  try {
    configs = () => ({ repos: { 'me/a': { config: { estate: true } } } });
    await data.load();
    assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
    configs = () => { throw REFUSED; };
    const said = await data.refreshCache('configs', null, 'c2').then(() => data.configsReadError);
    assert.equal(said, WHY);
    assert.deepEqual(Array.from(data.entries, (e) => e.repo), ['me/a']);
    data.confMap_ = null;
    assert.equal((await data.load()).error, WHY, 'and the job that ran it ends failed');
    assert.deepEqual([scans, crawls], [0, 0]);
    configs = null;
    await data.load();
    assert.deepEqual([scans, crawls], [1, 1], 'a registry with no cache is the cold start they are for');
  } finally { shell.refreshConfigCache = () => {}; configs = null; }
});

test('an empty cache is not a failure', async () => {
  answer = (name) => name === 'sessions' ? { rows: [] } : { repos: {} };
  await load('sessions');
  assert.equal(job('session cache').state, 'done');
  assert.equal(job('branch cache').state, 'done');
  for (const view of ['sessions', 'branches', 'writes']) {
    shell.view = view;
    await until(() => seen(EMPTY).length && !seen(/Could not read the/).length, 'the ' + view + ' pane says its cache is empty, and not that it could not be read');
  }
});

test('a cache a crawl hands over clears the failure', async () => {
  data.sessionsReadError = data.activityReadError = 'x';
  data.landCache('sessions', { rows: [] }, 's2');
  data.landCache('activity', { repos: {} }, 's2');
  assert.equal(data.sessionsReadError + data.activityReadError, '');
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
