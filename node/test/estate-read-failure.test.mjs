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

const REGISTRY = 'me/registry';
const REFUSED = Object.assign(new Error('GitHub Error 403: API rate limit exceeded (Rate Rem: 0)'), { status: 403 });
let answer = () => { throw REFUSED; };
let wait = 0;
class FakeGH {
  static ago() { return 'just now'; }
  static FRESH = { cache: 'no-store' };
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'just now'; }
  async repos() { return []; }
  async ls() { return []; }
  async commits() { return []; }
  async req() { return {}; }
  async get(name) {
    if (wait) await new Promise((r) => setTimeout(r, wait));
    if (this.repo === REGISTRY && /^state\/(sessions|activity)\.json$/.test(name)) return answer(name);
    throw Object.assign(new Error('404'), { status: 404 });
  }
}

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
window.GH = FakeGH;
window.gh = { load: async () => {} };
window.__job = ledger.__job;
window.__app = { REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'branches',
                 refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {}, goSessions() {}, goBranches() {} };
window.document.addEventListener('alpine:init', () => { window.__app = window.Alpine.reactive(window.__app); });
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/branch-status.js', 'lib/kits/write-kinds.js',
  'lib/kits/surface.js', 'lib/alpineComponents/estate.js',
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
const EMPTY = /holds no|is cold|No commits cached/;

test('a refused read says so on each pane, and its job ends failed', async () => {
  await load('sessions');
  assert.equal(job('session cache').state, 'failed');
  assert.equal(job('branch cache').state, 'failed');
  assert.match(job('session cache').result.error, /API rate limit exceeded/);
  for (const [view, text] of [['sessions', 'sessions'], ['branches', 'branch'], ['writes', 'branch']]) {
    shell.view = view;
    await tick(4);
    await until(() => seen(/^\s*Could not read the/)[0]?.includes(text + ' cache'));
    assert.deepEqual(seen(/^\s*Could not read the/), [`Could not read the ${text} cache: ${REFUSED.message}`], view);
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

test('a missing file and a private one the token cannot see are one answer, and it says both', async () => {
  answer = () => { throw Object.assign(new Error('GitHub Error 404: Not Found'), { status: 404 }); };
  await load('sessions');
  assert.equal(data.sessionsReadError, 'the file is missing, or this token cannot see it (404)');
  assert.equal(job('session cache').state, 'failed');
});

test('a failed read is tried again by the next check, though the sha has not moved', async () => {
  const docs = { 'state/sessions.json': { rows: [], generatedAt: '' }, 'state/activity.json': { repos: {}, generatedAt: '' } };
  answer = (name) => ({ text: JSON.stringify(docs[name]), sha: 's1' });
  await load('sessions');
  assert.equal(data.cacheSha_.activity, 's1');
  answer = () => { throw REFUSED; };
  await data.loadActivity(data.regGH());
  assert.ok(data.activityReadError);
  answer = (name) => ({ text: JSON.stringify(docs[name]), sha: 's1' });
  await data.confirmCache({ key: 'activity', sha: 's1' });
  assert.equal(data.activityReadError, '');
});

test('an empty cache is not a failure', async () => {
  wait = 40;   // longer than a frame, or x-show's late hide lands after the show
  await load('sessions');
  assert.equal(job('session cache').state, 'done');
  assert.equal(job('branch cache').state, 'done');
  for (const view of ['sessions', 'branches', 'writes']) {
    shell.view = view;
    await until(() => seen(EMPTY).length, 'the ' + view + ' pane says its cache is empty');
    assert.deepEqual(seen(/Could not read the/), [], view);
  }
});

test('a cache a crawl hands over clears the failure', async () => {
  data.sessionsReadError = data.activityReadError = 'x';
  data.takeSessions({ rows: [] }, 's2');
  data.takeActivity({ repos: {} }, 's2');
  assert.equal(data.sessionsReadError + data.activityReadError, '');
});
