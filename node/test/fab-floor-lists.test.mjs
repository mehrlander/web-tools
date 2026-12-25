// The floor panel draws what the reader asked for and no more: the page of the
// tab opened, and of its list only the rows shown (lib/alpineComponents/fab.js,
// floorDrawn, FLOOR_FINDS and floorReach). Until 2026-12-24 a tab whose
// neighbour's file it needed drew that neighbour too, so opening Prompts drew
// New's whole list first, and the Prompts tab built a row for every prompt in
// the list to show 20 of them.
//
// No time is measured here; node/render/floor-timing.mjs does that.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', width: 1280 });
window.GH = fakeGH().GH;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/kits/doc-kinds.js',
  'lib/kits/recent-renders.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/panel-tip.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
  ...['prompts', 'finds', 'questions', 'threads', 'matters', 'standing'].map(k => `lib/alpineComponents/floor-${k}.js`),
]);
// The browser is idle when a test says so.
const waiting = [];
window.requestIdleCallback = (fn) => waiting.push(fn);
const idle = async () => { while (waiting.length) { waiting.shift()(); await tick(3); } };

const mount = async (token = '') => {
  waiting.length = 0;
  window.localStorage.clear();
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  d._savedToken = () => token;
  return { host, d, part: (k) => Alpine.$data(host.querySelector(`[data-fab-floor-part="${k}"]`)) };
};
const page = (host, key) => host.querySelector(`[data-fab-floor-page="${key}"]`);
// Whether a tab's page holds its own markup: what follows a kit's seat, or a
// mounted component. Traffic mounts its view only while it shows.
const holds = (host, key) => {
  const seat = page(host, key).querySelector(':scope > [data-fab-seat]');
  return seat ? !!seat.nextElementSibling : !!page(host, key).querySelector('[data-fab-floor-part]');
};
const drawn = (host, d) => d.FLOOR_SUBJECTS.filter(k => k !== 'traffic' && holds(host, k)).join();

test('opening a tab draws its page alone, and the two beside it once it has read and the browser is idle', async () => {
  for (const [i, tab] of ['branches', 'new', 'search', 'threads', 'matters', 'standing', 'prompts', 'stage'].entries()) {
    const { host, d } = await mount();
    try {
      d.openFloor(tab);
      await until(() => holds(host, tab), tab + '\'s page');
      await until(() => waiting.length, tab + ' to wait for an idle browser');
      assert.equal(drawn(host, d), tab, `opening ${tab} drew another tab's page`);
      await idle();
      const beside = d.FLOOR_SUBJECTS.slice(Math.max(0, i - 1), i + 2).filter(k => k !== 'traffic').join();
      assert.equal(drawn(host, d), beside, `the pages a swipe from ${tab} reveals`);
    } finally { host.remove(); await tick(2); }
  }
});

test('a tab still reading leaves the pages beside it undrawn', async () => {
  const { host, d, part } = await mount();
  try {
    d.openFloor('threads');
    await until(() => holds(host, 'threads'), 'the page');
    part('threads').floorThreadsLoading = true; await tick(3);
    await idle();
    assert.equal(drawn(host, d), 'threads');
    part('threads').floorThreadsLoading = false; await tick(3);
    await idle();
    assert.equal(drawn(host, d), 'search,threads,matters');
  } finally { host.remove(); }
});

test('a swipe draws the page it moves toward at once', async () => {
  const { host, d } = await mount();
  try {
    d.openFloor('threads');
    await until(() => holds(host, 'threads'), 'the page');
    // jsdom lays nothing out: give the track and its pages the boxes a scroll puts them in.
    const track = host.querySelector('[data-fab-floor-track]'), W = 390;
    let left = 0;
    Object.defineProperty(track, 'clientWidth', { value: W, configurable: true });
    Object.defineProperty(track, 'scrollLeft', { get: () => left, set: (v) => { left = v; }, configurable: true });
    const box = (x) => ({ left: x, right: x + W, top: 0, bottom: 300, width: W, height: 300 });
    track.getBoundingClientRect = () => box(0);
    [...track.querySelectorAll(':scope > [data-fab-floor-page]')].forEach((p, i) => { p.getBoundingClientRect = () => box(i * W - left); });
    await until(() => left === 3 * W, 'the opening jump to Threads');
    track.dispatchEvent(new window.Event('scroll')); await tick(3);
    assert.equal(drawn(host, d), 'threads', 'at rest on its page, a scroll event draws nothing');
    left += 30;
    track.dispatchEvent(new window.Event('scroll')); await tick(3);
    assert.equal(drawn(host, d), 'threads,matters');
  } finally { host.remove(); }
});

test('a press on a pill draws its page before the tap', async () => {
  const { host, d } = await mount();
  try {
    host.querySelector('[data-fab-bottom-head]').dispatchEvent(new window.Event('pointerenter')); await tick(3);
    assert.equal(drawn(host, d), '', 'the body is built with no page in it');
    host.querySelector('[data-floor-key="stage"] span').dispatchEvent(new window.Event('pointerdown', { bubbles: true })); await tick(3);
    assert.equal(drawn(host, d), 'stage');
    assert.equal(d.bottom, '', 'and opens nothing');
  } finally { host.remove(); }
});

test('what looks in a page as its tab opens finds it drawn: the Files box takes the focus, a named row is scrolled to', async () => {
  const { host, d } = await mount();
  const media = window.matchMedia, scroll = window.HTMLElement.prototype.scrollIntoView, seen = [];
  try {
    window.matchMedia = (q) => ({ matches: /pointer: fine|min-width/.test(q), addEventListener() {}, removeEventListener() {} });
    window.HTMLElement.prototype.scrollIntoView = function () { seen.push(this.dataset.key); };
    d.openFloor('search');
    await until(() => window.document.activeElement?.matches('[data-fab-search-q]'), 'the box to take the focus');
    d.closeFloor(); await tick(2);
    d._recentRepos = { 'mehrlander/web-tools': { openPRs: Array.from({ length: 60 }, (_, i) => ({ number: 1 + i, head: 'claude/x' + i, updatedAt: new Date(Date.UTC(2026, 11, 20) - i * 3600000).toISOString(), sessions: [], pages: ['pages/p' + i + '.html'] })) } };
    await tick(3);
    const key = d.pageRows[45].key;
    d.floorAddress({ tab: 'new', at: key });
    await until(() => seen.includes(key), 'the row named, past those a list first shows');
  } finally { window.matchMedia = media; if (scroll) window.HTMLElement.prototype.scrollIntoView = scroll; else delete window.HTMLElement.prototype.scrollIntoView; host.remove(); }
});

// ── The rows of a long list ─────────────────────────────────────────────────
const N = 2000, T0 = Date.parse('2026-12-20T12:00:00Z');
const at = (i) => new Date(T0 - i * 3600000).toISOString();
const short = (i) => (i % 50).toString(16).padStart(8, 'a');
const LISTS = {
  'lists/prompts.json': { header: {}, items: Array.from({ length: N }, (_, i) => ({ session: short(i), created_at: at(i), text: 'Prompt ' + i, questions: i % 2 ? [] : ['q' + i] })) },
  'lists/questions.json': { header: {}, items: Array.from({ length: N }, (_, i) => ({ id: 'q' + i, session: short(i), created_at: at(i), text: 'Question ' + i, hits: [] })) },
  'lists/finds.json': { header: {}, items: Array.from({ length: N }, (_, i) => ({ id: 'f' + i, session: short(i), created_at: at(i), text: 'Find ' + i, hits: [] })) },
};
// The Prompts tab reads each file's bytes (kits/kept-files.js, nothing kept), the others through Lists.read.
const reads = (lists = LISTS, wait = {}) => {
  window.GH = class {
    constructor(o) { Object.assign(this, o); }
    readRef() { return this.ref; }
    async bytes(path) {
      await wait[path];
      const bytes = new TextEncoder().encode(JSON.stringify({ ...lists[path].header, items: lists[path].items }));
      return { bytes, size: bytes.length, sha: path };
    }
  };
  window.GH.ago = () => '1h ago';
  window.Lists.read = async (reg, path) => { await wait[path]; return lists[path]; };
};
const later = () => { let go; const p = new Promise(r => { go = r; }); return [p, go]; };

for (const [tab, row] of [['prompts', '[data-fab-prompt]'], ['questions', '[data-fab-question]'], ['finds', '[data-fab-find]']]) {
  test(`${tab}: a list of ${N} builds and draws only the rows shown, and makes no formatter of its own for any`, async () => {
    const { host, d, part } = await mount('token');
    const own = window.Date.prototype.toLocaleString, node = Date.prototype.toLocaleString;
    let built = 0, made = 0;
    try {
      reads();
      d._findSeats = async () => ({}); d._askedTitles = async () => false;
      const when = d.floorWhen;
      d.floorWhen = (t) => { built++; return when.call(d, t); };
      window.Date.prototype.toLocaleString = Date.prototype.toLocaleString = function (...a) { made++; return node.apply(this, a); };
      d.openFloor(tab);
      await until(() => host.querySelectorAll(row).length === d.FLOOR_FINDS && !d.floorLoading, 'the rows');
      assert.ok(built <= 3 * d.FLOOR_FINDS, `${built} rows were built to show ${d.FLOOR_FINDS}`);
      assert.equal(made, 0, 'a date was formatted without the shared formatter');
      const page = host.querySelector(`[data-fab-floor-list="${tab}"]`), foot = page.querySelector(`[data-fab-${tab}-foot]`);
      assert.match(foot.textContent, new RegExp('Showing 20 of ' + N), 'the count is of every one');
      const first = page.querySelector(row);
      page.querySelector(`[data-fab-${tab}-more]`).click();
      await until(() => page.querySelectorAll(row).length === 2 * d.FLOOR_FINDS, 'Show more adds as many again');
      assert.match(foot.textContent, new RegExp('Showing 40 of ' + N));
      assert.equal(page.querySelector(row), first, 'under the rows already there');
      if (tab === 'prompts') return assert.equal(part('prompts').floorPrompts.length, 2 * d.FLOOR_FINDS);
      // Read again, the panel keeps as many; with no more than it shows, it offers none.
      d.floorRefresh(); await until(() => !d.floorLoading && page.querySelectorAll(row).length === 2 * d.FLOOR_FINDS, 'the same rows');
      reads({ ...LISTS, [`lists/${tab}.json`]: { items: LISTS[`lists/${tab}.json`].items.slice(0, 40) } });
      d.floorRefresh(); await until(() => !d.floorLoading && foot.style.display === 'none', 'no foot under a whole list');
      assert.equal(page.querySelectorAll(row).length, 40);
    } finally { window.Date.prototype.toLocaleString = own; Date.prototype.toLocaleString = node; host.remove(); }
  });
}

test(`Threads: a list of ${N} draws only the rows shown, under a count of every one`, async () => {
  const { host, d, part } = await mount();
  try {
    d.openFloor('threads');
    await until(() => holds(host, 'threads'), 'the page');
    part('threads').floorThreads = Array.from({ length: N }, (_, i) => ({ id: 't' + i, title: 'Thread ' + i, at: at(i) })); await tick(3);
    const box = page(host, 'threads'), rows = () => box.querySelectorAll('[data-fab-thread]').length;
    assert.equal(rows(), d.FLOOR_FINDS);
    assert.match(box.querySelector('[data-fab-threads-head]').textContent, new RegExp(N + ' '));
    box.querySelector('[data-fab-threads-more]').click(); await tick(3);
    assert.equal(rows(), 2 * d.FLOOR_FINDS);
  } finally { host.remove(); }
});

test(`New: a list of ${N} draws only the rows shown, a few a frame, and its counts are of every row`, async () => {
  const { host, d } = await mount();
  try {
    d._recentRepos = { 'mehrlander/web-tools': { openPRs: Array.from({ length: N }, (_, i) => ({ number: 1 + i, head: 'claude/x' + i, updatedAt: at(i), sessions: [], pages: ['pages/p' + i + '.html'] })) } };
    d.openFloor('new'); await tick(3);
    const box = page(host, 'new'), rows = () => box.querySelectorAll('[data-fab-page-row]').length;
    await until(() => rows(), 'the first rows');
    assert.ok(rows() <= 2 * d.FLOOR_STEP, rows() + ' rows in the first drawing');
    await until(() => rows() === d.FLOOR_FINDS, 'the rows shown');
    await new Promise(r => setTimeout(r, 60));
    assert.equal(rows(), d.FLOOR_FINDS);
    assert.match(box.querySelector('[data-fab-pages-review]').textContent, new RegExp(N + ' not yet reviewed'));
    const band = [...box.querySelectorAll('[data-fab-pages-band]')].at(-1);
    assert.equal(+band.querySelector('h3 .font-mono').textContent, d.pageBands.find(b => b.key === band.dataset.fabPagesBand).rows.length, 'a band counts all it holds');
    box.querySelector('[data-fab-pages-more]').click();
    await until(() => rows() === 2 * d.FLOOR_FINDS, 'as many again');
    // The row an address names is drawn, however far down it is.
    d._floorAt = d.pageRows[70].key; d._floorAtApply();
    await until(() => box.querySelector(`[data-fab-page-row][data-key="${d.pageRows[70].key}"]`), 'the row named');
  } finally { host.remove(); }
});

test('the prompts show once their own list is in, and what other files give fills in without moving a row', async () => {
  const { host, d } = await mount('token');
  const [questions, asked] = later(), [finds, found] = later(), [index, indexed] = later();
  try {
    reads({ ...LISTS, 'lists/finds.json': { header: {}, items: [{ id: 'f1', session: short(0), created_at: at(0), text: 'A find', hits: [] }] } },
      { 'lists/questions.json': questions, 'lists/finds.json': finds });
    d._findSeats = async () => { await index; const seats = { bach: '🎼' }; Object.defineProperty(seats, 'bySession', { value: { [short(0)]: '🎼' } }); return seats; };
    d.openFloor('prompts'); await tick(3);
    const box = page(host, 'prompts'), rows = () => [...box.querySelectorAll('[data-fab-prompt]')];
    await until(() => rows().length === d.FLOOR_FINDS, 'the rows, before the questions, the finds or the session index');
    const first = rows(), mark = (row, sel) => { const m = row.querySelector(sel); return m.style.display === 'none' ? '' : m.textContent.trim(); };
    assert.equal(mark(first[0], '[data-fab-prompt-questions]'), '1', 'its questions are counted by its own list of them');
    assert.equal(mark(first[0], '[data-fab-prompt-finds]'), '');
    assert.equal(first[0].querySelector('[data-fab-prompt-session]').textContent, '', 'no emoji stands in for one not known yet');
    assert.ok(first.every(r => r.querySelector('[data-fab-prompt-marks]').classList.contains('min-h-7')), 'the marks keep their height when empty');
    found(); asked(); indexed();
    await until(() => mark(first[0], '[data-fab-prompt-finds]') === '~1' && !d.floorLoading, 'the rest');
    assert.equal(first[0].querySelector('[data-fab-prompt-session]').textContent, '🎼');
    assert.deepEqual(rows(), first, 'the same rows in the same places');
  } finally { host.remove(); }
});
