// alpineComponents/chats-view.js — the Chats pane's loader must attempt ONCE.
//
// This pins a fault that shipped and froze a phone. The pane is driven by
// `x-effect="tab === 'chats' && authed && loadChats()"`, and the loader writes
// reactive state the effect reads (chatsBusy). Guarding on SUCCESS
// (chatFrontier) instead of on the attempt means a failed load relaunches
// itself the moment its own finally clears chatsBusy, forever. The kit's
// failure backoff then rejects without touching the network, so the retry is
// free and the loop runs at full speed: the main thread pegs and the pane
// appears frozen with no request traffic to explain it. Reproduced headlessly
// against chat-histories@main before the frontier landed there, where a
// Playwright click on the pill timed out at 30 seconds.
//
// So the assertion is a COUNT, not a state: one attempt per failure, however
// many times the effect re-runs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';
const CHATS = 'me/chats';

const FRONTIER = {
  archived_through: '2026-06-01',
  providers: {
    Claude: { frontier: '2026-07-06', chats: 2, months: ['2026-07'], snapshots: ['2026-06-01', '2026-07-06'] },
  },
};
const JULY = [
  { url: 'https://claude.ai/chat/aaa', date: '2026-07-06', title: 'One', tags: ['x'], summary: 's' },
];

const FRONTIER_FILE = 'annotations/catalog/frontier.json', JULY_FILE = 'annotations/summaries/by-month/2026-07.json';
const gh = fakeGH({ answers: { '/user/repos': [] } });
const reads = () => gh.reads.filter(r => r.endsWith('frontier.json')).length;

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
// Attempts are counted at the kit, since inside its failure backoff a second one
// is refused without a read. A runaway loader starts with the mount and would
// starve the test rather than fail it, so past a limit the load never answers.
let attempts = 0, kit;
Object.defineProperty(window, 'chatArchive', { get: () => kit, set(v) {
  const load = v.loadFrontier;
  kit = { ...v, loadFrontier: (o) => ++attempts > 20 ? new Promise(() => {}) : load(o) };
} });
const shell = {
  REGISTRY_REPO: REGISTRY, DEFAULT_REPO: 'me/tools', CHATS_REPO: CHATS,
  quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'chats',
  refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {},
  goBranches() { this.view = 'branches'; },
  goActivity() { this.view = 'branches'; },
  goSessions() { this.view = 'sessions'; },
  goChats() { this.view = 'chats'; },
  goLists() { this.view = 'lists'; },
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/closing-state.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/surface.js',
  'lib/kits/chat-archive.js',
  'lib/kits/assistant-mark.js',
  ...ESTATE_FILES,
  'lib/alpineComponents/chats-view.js',
]);
const estate = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(estate);
// The pane is its own component, mounted inside the estate.
const data = await until(() => Alpine.$data(window.document.querySelector('[x-data^="chatsView"]')), 'the Chats pane mounts');

test('chats is an Activity sub-tab and resolves its own view key', () => {
  shell.view = 'chats';
  assert.equal(estate.tab, 'chats');
  assert.equal(estate.isActivityTab, true);
  assert.equal(data.tab, 'chats', 'and the pane reads it from the estate');
});

test('a failing load is attempted once, however often the loader is re-entered', async () => {
  // Mounting the component already ran the effect once, which is itself the
  // guard working; reset to a known pre-attempt state so the count below is
  // about re-entry rather than about what mounting did.
  gh.reads.length = 0;
  attempts = 0;
  data.chatsTried = false;
  data.chatsErr = '';
  window.chatArchive.forget();
  await data.loadChats();
  assert.equal(reads(), 1, 'the first attempt reads');
  assert.ok(data.chatsErr, 'and the failure is reported rather than swallowed');
  assert.equal(data.chatsBusy, false, 'the spinner clears');

  // The effect re-runs on every reactive write the loader made (chatsBusy went
  // true then false, chatsErr was set). Each of those re-entries is the loop's
  // first iteration; none of them may start a second load.
  for (let i = 0; i < 25; i++) await data.loadChats();
  assert.equal(attempts, 1, 'a failed load never relaunches itself');
});

test('the error survives re-entry, so the pane keeps saying what went wrong', async () => {
  await data.loadChats();
  assert.match(data.chatsErr, /404/, 'a 404, which may be a token that cannot see the repo');
  assert.deepEqual([...data.chatsLost].map((f) => f.path.split('/').pop()), ['frontier.json', 'catalog_coverage.py'], 'and links the file and the script that writes it');
});

test('an explicit retry clears the guard and the backoff, and succeeds', async () => {
  Object.assign(gh.files, { [`${CHATS}:${FRONTIER_FILE}`]: FRONTIER, [`${CHATS}:${JULY_FILE}`]: JULY });
  await data.retryChats();
  assert.equal(reads(), 2, 'Retry re-reads rather than being refused by the backoff');
  assert.equal(data.chatsErr, '', 'and the error clears on success');
  assert.equal(data.chatBanner.archivedThrough, '2026-06-01');
  // Alpine hands back reactive proxies: structurally equal, never
  // reference-equal, and deepEqual sees the difference. Compare plain shapes.
  assert.deepEqual(JSON.parse(JSON.stringify(data.chatLoadedMonths)), ['2026-07'],
    'the newest month opens, and only it');
  assert.equal(data.chatRows.length, 1);
});

test('a settled load is not re-attempted either', async () => {
  const before = reads();
  for (let i = 0; i < 10; i++) await data.loadChats();
  assert.equal(reads(), before, 'the success path is idempotent for the same reason');
});

test('a refused month is a failure to retry, never an empty month', async () => {
  FRONTIER.providers.Claude.months = ['2026-06', '2026-07'];
  data.chatFrontier = JSON.parse(JSON.stringify(FRONTIER));
  gh.files['annotations/summaries/by-month/2026-06.json'] = 403;
  await data.loadMoreChats();
  assert.match(data.chatsMonthErr, /403/, 'the status reaches the reader');
  assert.equal(data.chatsErr, '', 'and nothing says the archive did not open');
  assert.equal(data.monthWord(data.chatsFailedMonth), 'Jun 2026');
  assert.deepEqual([...data.chatLoadedMonths], ['2026-07'], 'and the month does not count as loaded');
  gh.files['annotations/summaries/by-month/2026-06.json'] = [];
  await data.loadMoreChats();
  assert.equal(data.chatsMonthErr, '');
  assert.deepEqual([...data.chatLoadedMonths], ['2026-07', '2026-06'], 'the button asks for the month that failed');
});

test('reading again sees an export that landed since: the frontier and its months', async () => {
  JULY.push({ url: 'https://chatgpt.com/c/bbb', date: '2026-07-20', title: 'Two', tags: [], summary: 's' });
  FRONTIER.providers.Claude.months = ['2026-07', '2026-08'];
  await data.retryChats();
  assert.deepEqual([...data.chatLoadedMonths], ['2026-08'], 'opened at the month the export added');
  await data.loadMoreChats();
  assert.equal(data.chatRows.length, 2, 'and an older month as the export left it');
  const marks = () => [...window.document.querySelectorAll('[data-part="item"] > div > [role="img"]')].filter((m) => m.querySelector('svg')).map((m) => m.getAttribute('aria-label'));
  await until(() => marks().sort().join() === 'ChatGPT,Claude', 'each chat under its provider\'s mark and name');
});
