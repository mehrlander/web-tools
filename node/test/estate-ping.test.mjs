// alpineComponents/lists-view.js — Ping, questions put to Gemini from the Lists
// view. Sending files a lenovo-daemon `ping` errand in the registry; the pane
// then follows each ask through the folder listings (sent, thinking once
// claimed, reply arriving until explicitly settled) and shows Gemini's reply. Driven over
// a fake GitHub and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { blobSha, fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
// Errands and the topics rollup are on the registry's `background` branch
// (kits/errands.js BRANCH), so a read aimed at main finds none of them.
const BG = REGISTRY + '@background:';
let COMMITS = [];
const gh = fakeGH({ answers: { commits: () => COMMITS } });
const { files: FILES, writes: SAVES } = gh;

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="listsView()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', quickLinks: [],
  hasToken: () => true, _authState: 'auth', refreshConfigCache() {}, refreshActivity() {},
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  'lib/kits/errands.js', 'lib/kits/repo-sessions-cache.js',
  'lib/kits/user-calls.js',
  'lib/alpineComponents/lists-view.js',
]);
const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new gh.GH({ repo: REGISTRY });
// Reads of one file's content as it stands now: asks and replies are read by
// blob sha, so a rewrite is a new sha and an unchanged file is never reread.
const readsOf = (path) => gh.requests.filter(r => r.path === 'git/blobs/' + blobSha(FILES[BG + path])).length;
const settle = () => { clearTimeout(data.pingTimer); data.pingTimer = null; };

async function seed(files = {}) {
  for (const p of Object.keys(FILES)) delete FILES[p];
  for (const [p, v] of Object.entries(files)) FILES[BG + p] = v;
  gh.requests.length = 0;
  data.pingItems = [];
  await data.loadPings();
  settle();
  SAVES.length = 0;
}

async function send(prompt) {
  data.pingDraft = prompt;
  await data.sendPing();
  settle();
  return data.pingItems[0].id;
}

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('sending files one ping errand and lists the question as sent', async () => {
  await seed();
  const id = await send('Which rivers feed the Columbia? A short list.');
  assert.equal(SAVES.length, 1, 'one write');
  const { path, value, message, branch } = SAVES[0];
  assert.equal(path, 'errands/requests/' + id + '.json');
  assert.equal(branch, 'background', 'filed on the errand branch, not main');
  assert.equal(value.dest, REGISTRY + '@background:errands/results');
  assert.match(id, /^daemon-\d{4}-\d{2}-\d{2}-ping-[a-z0-9]+$/);
  assert.equal(value.run.method, 'lenovo-daemon');
  assert.equal(value.run.venue, 'lenovo');
  assert.equal(value.run.op, 'ping');
  assert.equal(value.run.args.prompt, 'Which rivers feed the Columbia? A short list.');
  assert.match(message, /^Ping Gemini/);
  assert.equal(data.pingItems[0].stage, 'sent');
  assert.equal(data.pingDraft, '', 'the box clears');
});

test('a question moves to thinking when claimed, then shows the reply', async () => {
  await seed();
  const id = await send('rivers?');
  FILES[BG + 'errands/claims/' + id + '.json'] = { id, by: 'lenovo' };
  await data.loadPings({ quiet: true }); settle();
  assert.equal(data.pingItems[0].stage, 'thinking');

  delete FILES[BG + 'errands/claims/' + id + '.json'];
  FILES[BG + 'errands/results/' + id + '.json'] = { id, ok: true, closedAt: '2026-10-02T17:03:00Z',
    message: 'The Snake.', data: { op: 'ping', model: 'flash', reply: 'The Snake.\nThe Willamette.' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].stage, 'answered');
  assert.equal(data.pingItems[0].reply, 'The Snake.\nThe Willamette.');
  assert.equal(data.pingTimer, null, 'nothing left to watch, so polling stops');
});

test('an interim reply stays visible and polling until the final result replaces it', async () => {
  await seed();
  const id = await send('rivers?'), result = 'errands/results/' + id + '.json';
  FILES[BG + result] = { id, ok: true, data: { settled: false, reply: 'Interim reply' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].stage, 'reply');
  assert.equal(data.pingItems[0].reply, 'Interim reply');
  assert.ok(data.pingTimer, 'an interim result does not disarm polling');
  settle();
  await data.loadPings({ quiet: true }); settle();
  assert.equal(readsOf(result), 1, 'an unchanged interim result comes from the sha store; the fresh listing is what notices a change');

  FILES[BG + result] = { id, ok: true, closedAt: '2026-10-02T17:03:00Z', data: { settled: true, reply: 'Final reply' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].stage, 'answered');
  assert.equal(data.pingItems[0].outcome, 'complete');
  assert.equal(data.pingItems[0].reply, 'Final reply');
  assert.equal(data.pingTimer, null, 'the final result ends polling');
  await data.loadPings({ quiet: true });
  assert.equal(readsOf(result), 1, 'the final reply is read once, under its own sha');
});

test('a rewritten terminal result is reread while the unchanged request stays cached', async () => {
  const id = 'daemon-2026-10-02-ping-rewritten', request = 'errands/requests/' + id + '.json', result = 'errands/results/' + id + '.json';
  await seed({ [request]: { id, createdAt: '2026-10-02T17:00:00Z', run: { args: { prompt: 'rivers?' } } },
    [result]: { id, ok: true, data: { reply: 'First answer' } } });
  await data.loadPings({ quiet: true });
  assert.equal(readsOf(result), 1);
  FILES[BG + result] = { id, ok: true, data: { reply: 'Corrected answer' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].reply, 'Corrected answer');
  assert.equal(readsOf(result), 1, 'the rewrite is a new sha, read once');
  assert.equal(readsOf(request), 1, 'the unchanged request is read once across both loads');
});

test('a temporarily unreadable final result preserves the interim reply and keeps polling', async () => {
  await seed();
  const id = await send('rivers?'), result = 'errands/results/' + id + '.json';
  FILES[BG + result] = { id, ok: true, data: { settled: false, reply: 'Interim reply' } };
  await data.loadPings({ quiet: true }); settle();
  FILES[BG + result] = [];
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].stage, 'reply');
  assert.equal(data.pingItems[0].reply, 'Interim reply');
  assert.ok(data.pingTimer);
  settle();
  const said = window.document.querySelector('[x-text="pingErr"]');
  await until(() => said.style.display !== 'none' && /^1 question could not be read/.test(said.textContent), 'the tab to say so');
  FILES[BG + result] = { id, ok: true, data: { settled: true, reply: 'Final reply' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].reply, 'Final reply');
  assert.equal(data.pingTimer, null);
});

test('a declined ping is terminal with its reason and a neutral label', async () => {
  await seed();
  const id = await send('rivers?');
  FILES[BG + 'errands/results/' + id + '.json'] = { id, ok: true, answered: false, message: 'Cancelled by owner',
    closedAt: '2026-10-02T17:05:00Z', data: { settled: false, reply: 'Old interim reply', updatedAt: '2026-10-02T17:03:00Z' } };
  await data.loadPings({ quiet: true });
  assert.equal(data.pingItems[0].outcome, 'declined');
  assert.equal(data.pingItems[0].reply, 'Cancelled by owner');
  assert.equal(data.pingItems[0].at, '2026-10-02T17:05:00Z', 'the decline time supersedes old interim metadata');
  assert.equal(data.pingItems[0].ok, true, 'a decline is not failure');
  assert.equal(data.pingTimer, null, 'a decline closes the errand');
  const row = await until(() => [...window.document.querySelectorAll('[data-part="item"]')].find(el => el.textContent.includes('Cancelled by owner')), 'the row');
  assert.ok(row.textContent.includes('Declined'));
});

test('a question just sent survives a listing that has not caught up with it', async () => {
  await seed();
  const id = await send('rivers?');
  delete FILES[BG + 'errands/requests/' + id + '.json'];      // the listing lags the write
  await data.loadPings({ quiet: true }); settle();
  assert.equal(data.pingItems[0]?.id, id);
  assert.equal(data.pingItems[0].stage, 'sent');
});

test('a listing GitHub refuses is said on the tab, and a poll that fails keeps the questions shown', async () => {
  await seed();
  const id = await send('rivers?');
  const said = window.document.querySelector('[x-text="pingErr"]');
  await until(() => said.style.display === 'none', 'the case before to have left no error');
  gh.answers['contents/errands/requests'] = 500;
  try { await data.loadPings({ quiet: true }); settle(); } finally { delete gh.answers['contents/errands/requests']; }
  await until(() => said.style.display !== 'none' && /^Load failed: /.test(said.textContent), 'the tab to say so');
  assert.equal(data.pingItems[0].id, id);
  await data.loadPings({ quiet: true }); settle();
  assert.equal(data.pingErr, '', 'and a poll that reads clears it');
});

test('opening the view lists earlier asks newest first, from the app and the command line', async () => {
  const older = 'daemon-2026-09-30-ping-a1b2c3';                // filed by errand_runner.py file ping
  const newer = 'daemon-2026-10-01-ping-mfoo1234';
  await seed({
    ['errands/requests/' + older + '.json']: { id: older, createdAt: '2026-09-30T08:00:00Z', run: { args: { prompt: 'from a session' } } },
    ['errands/requests/' + newer + '.json']: { id: newer, createdAt: '2026-10-01T08:00:00Z', run: { args: { prompt: 'from the app' } } },
    ['errands/results/' + newer + '.json']: { id: newer, ok: false, message: 'Gemini did not answer: timeout' },
    'errands/requests/ask-2026-08-12-wps.json': { id: 'ask-2026-08-12-wps', note: 'a person errand' },
  });
  assert.deepEqual(Array.from(data.pingItems, p => p.prompt), ['from the app', 'from a session']);
  assert.equal(data.pingItems[0].ok, false);
  assert.equal(data.pingItems[0].reply, 'Gemini did not answer: timeout', 'a failure shows its reason');
  assert.equal(data.pingItems[1].stage, 'sent');
});

// ── The daemon's status ─────────────────────────────────────────────────────
const minsAgo = (m) => new Date(Date.now() - m * 60000).toISOString().replace(/\.\d{3}Z$/, 'Z');

test('the marker reads the daemon as active when its topics follow the last record', async () => {
  await seed({ 'state/session-topics.json': { sessions: {
    a: { analyzed_at: minsAgo(40) }, b: { analyzed_at: minsAgo(6) } } } });
  COMMITS = [{ commit: { committer: { date: minsAgo(8) } } }];
  await data.loadDaemon(reg());
  assert.equal(data.daemonHealth.level, 'up');
  assert.equal(data.daemonText, 'Daemon active 6m ago');
});

test('the marker reads the daemon as behind when a record has waited ten minutes', async () => {
  await seed({ 'state/session-topics.json': { sessions: { a: { analyzed_at: minsAgo(40) } } } });
  COMMITS = [{ commit: { committer: { date: minsAgo(14) } } }];
  await data.loadDaemon(reg());
  assert.equal(data.daemonHealth.level, 'behind');
  assert.equal(data.daemonText, 'Daemon behind: sessions waiting 14m');
});

test('Check files a status errand, and the answer turns the marker active', async () => {
  await seed({ 'state/session-topics.json': { sessions: { a: { analyzed_at: minsAgo(200) } } } });
  COMMITS = [{ commit: { committer: { date: minsAgo(210) } } }];
  await data.loadDaemon(reg());
  assert.equal(data.daemonHealth.level, 'quiet');
  data.daemon = { ...data.daemon, check: null };
  await data.checkDaemon();
  clearTimeout(data.daemonTimer); data.daemonTimer = null;
  assert.equal(SAVES.length, 1);
  assert.equal(SAVES[0].value.run.op, 'status');
  assert.equal(SAVES[0].branch, 'background');
  assert.equal(data.daemonHealth.level, 'checking');
  const id = data.daemon.check.id;
  FILES[BG + 'errands/results/' + id + '.json'] = { id, ok: true, closedAt: minsAgo(0), data: { op: 'status', host: 'lenovo' } };
  await data.readCheck();
  assert.equal(data.daemonHealth.level, 'up');
  assert.equal(data.daemonText, 'Daemon active just now');
});

test('an interim status check remains open and cancellation does not claim daemon activity', async () => {
  await seed({ 'state/session-topics.json': { sessions: { a: { analyzed_at: minsAgo(200) } } } });
  COMMITS = [{ commit: { committer: { date: minsAgo(210) } } }];
  await data.loadDaemon(reg());
  data.daemon = { ...data.daemon, check: null };
  await data.checkDaemon();
  clearTimeout(data.daemonTimer); data.daemonTimer = null;
  const id = data.daemon.check.id, result = 'errands/results/' + id + '.json';
  FILES[BG + result] = { id, ok: true, closedAt: minsAgo(0), data: { settled: false } };
  await data.readCheck();
  assert.equal(data.daemon.check.closedAt, '');
  assert.equal(data.daemonHealth.level, 'checking');
  FILES[BG + result] = { id, ok: true, answered: false, closedAt: minsAgo(0), message: 'Cancelled by owner' };
  await data.readCheck();
  assert.equal(data.daemon.check.outcome, 'declined');
  assert.equal(data.daemonHealth.level, 'quiet');
});

// An unanswered question keeps the pane polling, as it should; stop it so the
// run can exit.
test.after(() => {
  data.pingItems = []; data.pingUntil = 0; settle();
  clearTimeout(data.daemonTimer); data.daemonTimer = null;
});
