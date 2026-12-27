// alpineComponents/estate.js — the open row. A deck docked beside the Branches
// or Sessions list makes the pair a list and detail, and the list marks the
// item the deck shows (data/ui-units/codebook.md, "The selected item"):
// aria-current on the row, drawn in the row's own colour. Beside a list, the
// list's own axis is the one a reader reaches for, so ArrowUp and ArrowDown
// step the docked deck as ArrowLeft and ArrowRight do.
//
// The deck kit is the real one, so a key reaches the component the way a swipe
// does: go() scrolls the track, the track reports, onDeckSlide moves the mark.
// The branch view in a slide is a stub; its own suite covers it.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body><div id="es" x-data="estate()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.GH = fakeGH({ answers: { '/user/repos': [] } }).GH;
window.open = () => null;
const shell = {
  REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools',
  quickLinks: [], hasToken: () => true, _authState: 'auth', view: 'branches',
  anchorMenu: (ev, rows, opts = {}) => ({ x: 10, y: 20, rows, ...opts }),
  menuStyle: () => 'left:-9999px;top:-9999px',
  refreshConfigCache() {}, refreshActivity() {}, refreshSessions() {},
};
window.__app = shell;
const { shown } = fakeLayout(window);
// What the page watches for a change of size as it mounts, so a test can say one happened.
const sized = [];
window.ResizeObserver = class {
  constructor(fire) { this.fire = () => fire([], this); this.seen = []; sized.push(this); }
  observe(el) { this.seen.push(el); }
  unobserve(el) { this.seen = this.seen.filter((x) => x !== el); }
  disconnect() { this.seen = []; }
};
// jsdom has no offsetParent, by which the list finds the marked row on screen.
Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', { get() { return this.getClientRects().length ? this.parentElement : null; } });
window.gh = { load: async () => {} };

// vanilla-bundle for window.esc, which a branch row's repository mark escapes
// through; gh-boot loads it first on every page.
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js',
  'lib/alpine-bundle.js',
  'lib/kits/closing-state.js',
  'lib/kits/repo-sessions-cache.js',
  'lib/kits/branch-status.js',
  'lib/kits/swipe-deck.js',
  'lib/kits/panel-tip.js',
  'lib/kits/subject-channel.js',
  'lib/kits/surface.js',
  ...ESTATE_FILES,
]);

const slides = [];
Alpine.data('sessionBrief', () => ({}));
Alpine.data('branchBrief', (opts) => ({
  init() { this.$el.textContent = opts.branch; slides.push(opts.branch); },
}));

const doc = window.document;
const data = Alpine.$data(doc.getElementById('es'));
await openEstateParts(data);
delete window.ResizeObserver;   // the decks below size themselves by hand

// A pane mounts on its first visit. The shell here is a plain object, so setting
// its view wakes no watcher; the list panes are opened by hand.
Object.assign(data.openedPanes, { sessions: true, branches: true });
await until(() => doc.querySelectorAll('[data-pattern="list"]').length >= 2, 'both panes to mount');

const AGENT = 'https://claude.ai/code/session_01SX';
function rec(over = {}) {
  return {
    schema: 3, session_id: 'b8fae678-x', short: 'b8fae678', agent_session: AGENT,
    day: '2026-08-05', started: '2026-08-05T13:00:00Z', ended: '2026-08-05T16:00:00Z',
    repos: [{ name: 'tools', branch: 'feat/a', lines: 10 }],
    opening_ask: 'do the thing', exchanges: 4, assistant_messages: 9,
    tools: { Bash: 4 }, tokens: { input: 1, output: 2, cache_read: 3, cache_write: 4 },
    files_total: 0, files: {}, calls_total: 4, failures: 0, transcript_bytes: 100,
    ...over,
  };
}

const seed = () => {
  slides.length = 0;
  data.activity = {
    'me/tools': { defaultBranch: 'main', openPRs: [], scan: { branches: [
      { name: 'feat/a', sha: 'a1', group: 'stranded', date: '2026-07-19T22:00:00Z',
        firstDate: '2026-07-05T00:00:00Z', subject: 'work a', aheadBy: 4, behindBy: 1,
        sessions: [AGENT] },
      { name: 'feat/b', sha: 'b1', group: 'stranded', date: '2026-07-18T00:00:00Z',
        firstDate: '2026-07-17T20:00:00Z', subject: 'work b', aheadBy: 1, behindBy: 0 },
    ] } },
  };
  data.openRepoFilter = '';
  data.branchScope = 'open';
};

// The Branches pane's rows, one per branch, by the slug each row prints.
const branchRows = () => [...doc.querySelectorAll('[data-pattern="list"] > [data-part="item"]')]
  .filter(el => !el.matches('[data-session-node], [data-branch-line]'));
const marked = (els) => els.filter(el => el.getAttribute('aria-current') === 'true');
const named = (el, name) => el.textContent.includes(name);

// The Sessions pane with one session drawn; the function returned leaves it.
async function openSessions() {
  seed();
  shell.view = 'sessions';
  data.sessionTab = 'list';
  data.sessionScope = 'all';
  data.sessionRepoFilter = '';
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec(), 'sha1')];
  // The first draw of the pane is one long block, over eight seconds on a crowded machine.
  await until(() => sessionCard() && branchLine(), 'the session with its branch line', 40000);
  return async () => {
    data.sessionRows_ = [];
    shell.view = 'branches';
    await Alpine.nextTick();
  };
}
const sessionCard = () => doc.querySelector('[data-session-node]:not([data-session-node^="stub"])');
// The branch is one line under the session, named in its label: the line
// shows what the branch is (its PR title or newest subject), not its name.
const branchLine = () => [...doc.querySelectorAll('[data-branch-line]')]
  .find(el => (el.getAttribute('aria-label') || '').endsWith('/feat/a'));

async function openAt(i) {
  seed();
  await Alpine.nextTick();
  data.openBranchDetail(data.openBranches[i]);
  await until(() => data.decks.branches && slides.length >= 2, 'the deck opened with both slides');
  await Alpine.nextTick();
  return window.swipeDeck.top();
}
const shut = async () => {
  delete doc.documentElement.dataset.deckPane;
  data.closeItem('branches');
  await until(() => !data.items.branches && !window.swipeDeck.top() && !marked(branchRows()).length, 'the deck to close and the mark to go');
};

test('the Branches list marks the row the deck shows, and the mark follows the deck', async () => {
  await openAt(0);
  const rows = branchRows();
  assert.equal(rows.length, 2, 'both branches listed');
  const on = marked(rows);
  assert.equal(on.length, 1, 'one row marked');
  assert.ok(named(on[0], 'feat/a'), 'the row the deck opened on');
  const off = rows.find(el => el !== on[0]);
  assert.equal(off.hasAttribute('aria-current'), false, 'an unmarked row carries no attribute at all');
  assert.notEqual(on[0].className, off.className, 'and the two are drawn apart');

  data.onDeckSlide('branches', 1);
  await Alpine.nextTick();
  const now = marked(branchRows());
  assert.equal(now.length, 1);
  assert.ok(named(now[0], 'feat/b'), 'a swipe moves the mark to the next row');
  await shut();   // waits until no row is marked
});

test('a session row and a branch tile under it carry the mark too', async () => {
  const leave = await openSessions();  const card = sessionCard, tile = branchLine;  assert.equal(card().hasAttribute('aria-current'), false);

  // The marks are read off which row the deck holds, so the state alone is
  // enough here; the deck that sets it is the other tests' subject.
  data.items.sessions = { rows: data.sessionDeckRows, i: 0, find: '', finds: {} };
  await Alpine.nextTick();
  assert.equal(card().getAttribute('aria-current'), 'true', 'the session row is marked');
  const lit = card().className;
  data.items.sessions = null;
  await Alpine.nextTick();
  assert.equal(card().hasAttribute('aria-current'), false);
  assert.notEqual(card().className, lit, 'and is drawn apart while it is');

  assert.equal(tile().hasAttribute('aria-current'), false);
  assert.doesNotMatch(tile().className, /bg-(success|warning|error|secondary)/,
    'no state fill: the state is the mark after the number');
  const plain = tile().className;
  data.items.branches = { rows: [{ repo: 'me/tools', name: 'feat/a' }], i: 0 };
  await Alpine.nextTick();
  assert.equal(tile().getAttribute('aria-current'), 'true', 'a branch deck marks the line for that branch');
  assert.notEqual(tile().className, plain);
  data.items.branches = null;

  // Every state a pull request can be in has a mark, ready included.
  for (const [pr, label] of [[{ state: 'open' }, 'Open, ready for review'], [{ state: 'open', draft: true }, 'Open, draft'],
    [{ state: 'merged' }, 'Merged'], [{ state: 'closed' }, 'Closed without merging']]) {
    data.activity = { 'me/tools': { ...data.activity['me/tools'], branchPRs: [{ number: 7, title: 'work a', head: 'feat/a', ...pr }] } };
    await until(() => { const m = tile().querySelector('[data-branch-mark]'); return m.style.display !== 'none' && m.getAttribute('aria-label') === label + '. Show the PR guide'; }, 'the mark for ' + label);
  }
  await leave();
});

test('a branch line opens the branch panel-tip, which draws the whole tile', async () => {
  const leave = await openSessions();  const line = branchLine();

  assert.ok(line.textContent.trim().startsWith('tools'), 'led by the repo, as a PR citation is');
  assert.ok(line.textContent.includes('work a'), 'then saying what the branch is');
  assert.equal(line.querySelectorAll('button:not([data-branch-mark]), a').length, 0,
    'with no control of its own but the state mark');

  line.click();
  await until(() => data.branchTip?.key === 'tile:me/tools/feat/a', 'the panel');
  assert.equal(data.branchTip.pinned, true, 'a click pins it');
  const tip = await until(() => { const t = doc.querySelector('[data-branch-tip]'); return named(t, 'feat/a') && t; }, 'the panel to name the branch');
  assert.ok(tip.querySelector('[aria-label="GitHub links for feat/a"]'), 'and carries the tile\'s controls');

  line.click();
  await until(() => data.branchTip === null, 'a second click on the same line to close it');

  line.click();
  await until(() => data.branchTip, 'the panel again');
  data.items.branches = { rows: [{ repo: 'me/tools', name: 'feat/a' }], i: 0 };
  await until(() => data.branchTip === null, 'opening the branch deck to close it');
  data.items.branches = null;
  await leave();
});

test('a panel-tip kit that does not load opens nothing, and the next tap asks again', async () => {
  const kit = window.PanelTip, load = window.gh.load, row = { repo: 'me/tools', name: 'feat/a', sessions: [] };
  const el = doc.body.appendChild(doc.createElement('button'));
  const notes = []; window.__note = (e, about) => notes.push(e.message + ' | ' + about.why);
  try {
    delete window.PanelTip;
    window.gh.load = async () => { throw new Error('kits/panel-tip.js did not load'); };
    await data.toggleBranchTip(row, [], el);
    assert.equal(data.branchTip, null, 'a pinned panel with no place on screen would hold every hover shut');
    assert.deepEqual(notes, ['kits/panel-tip.js did not load | No panel opens on this view']);
    window.gh.load = async () => { window.PanelTip = kit; };
    await data.toggleBranchTip(row, [], el);
    assert.equal(data.branchTip?.pinned, true);
    data.closeBranchTip();
  } finally { window.PanelTip = kit; window.gh.load = load; delete window.__note; el.remove(); }
});

test('a branch line\'s state mark goes to the PR guide on a click, and peeks on a tap', async () => {
  const leave = await openSessions();  const line = branchLine();
  const mark = line.querySelector('[data-branch-mark]');
  assert.ok(mark, 'the mark is a control of its own');
  let asked = null;
  const real = data.openBranchDetail;
  data.openBranchDetail = function(row){ asked = { name: row.name, pane: this._openFiles?.pane }; };
  shell.finePointer = true;
  mark.click();
  data.openBranchDetail = real;
  data._openFiles = null;
  assert.deepEqual(asked, { name: 'feat/a', pane: 'guide' }, 'a click opens the branch on its Guide pane');
  assert.equal(data.branchTip, null, 'and opens no panel');
  shell.finePointer = false;
  mark.click();
  await until(() => data.branchTip, 'the peek');
  assert.equal(data.branchTip.kind, 'guide', 'where nothing hovers, a tap is the peek');
  assert.equal(data.branchTip.pinned, true);
  data.closeBranchTip();
  delete shell.finePointer;
  await leave();
});

test('the guide peek reads the PR body and shows its guide section alone', async () => {
  const saved = { BB: window.BranchBrief, GR: window.GuideRender };
  window.BranchBrief = { readGuide: async () => ({ pulls: [{ number: 7,
    body: 'lead\n[//]: # (guide)\n## What this PR does\nIt does X.\n[//]: # (/guide)\nfooter' }] }) };
  window.GuideRender = { needMarked: async () => {}, bodyClass: () => 'guide-body',
                         render: (md) => ({ html: '<p>' + md + ' <a href="x">f</a></p>', targets: [] }) };
  const row = { repo: 'me/tools', name: 'feat/a', pr: { number: 7, title: 't', draft: true } };
  const el = doc.createElement('button');
  doc.body.appendChild(el);
  data.showBranchTip(row, [], el, true, 'guide');
  await until(() => data.branchTip?.guide?.state === 'ready', 'the guide');
  assert.equal(data.branchTip.kind, 'guide');
  assert.match(data.branchTip.guide.html, /It does X\./);
  assert.doesNotMatch(data.branchTip.guide.html, /footer|lead/, 'the guide section alone');
  assert.match(data.branchTip.guide.html, /target="_blank"/, 'its links open in a new tab');
  await until(() => /Open guide/.test(doc.querySelector('[data-guide-peek]').textContent), 'a way through to the Guide pane');
  data.closeBranchTip();
  // A refused lookup is not a pull request without a guide.
  window.BranchBrief = { readGuide: async () => { throw new Error('GitHub Error 502'); } };
  data.showBranchTip(row, [], el, true, 'guide');
  await until(() => /could not be read/.test(doc.querySelector('[data-guide-peek]')?.textContent), 'the reason');
  assert.match(doc.querySelector('[data-guide-peek]').textContent, /The pull request could not be read: GitHub Error 502/);
  data.closeBranchTip();
  el.remove();
  window.BranchBrief = saved.BB;
  window.GuideRender = saved.GR;
});

test('a session row\'s controls agree: the hand on every button, one popup per hover', async () => {
  // Tailwind 4 gives a plain button the arrow, and a link the hand, so a row
  // mixing the two showed both; and a count that opens a card on hover while
  // also carrying a title-tip raised two popups at once (2026-11-23).
  const leave = await openSessions();  const card = sessionCard();
  const buttons = [...card.querySelectorAll('button')];
  assert.ok(buttons.length > 3, 'the row has its controls');
  assert.deepEqual(buttons.filter(b => !b.classList.contains('cursor-pointer')).map(b => b.outerHTML.slice(0, 90)), [],
    'every button shows the hand');
  assert.ok([...card.querySelectorAll('button')].some(el => el.hasAttribute('@mouseenter')),
    'the hover openers are readable in the DOM, so the next check has something to check');
  const both = [...card.querySelectorAll('[data-title-tip]')].filter(el => el.hasAttribute('@mouseenter'));
  assert.deepEqual(both.map(el => el.outerHTML.slice(0, 90)), [],
    'nothing opens a card on hover and carries a title-tip as well');
  await leave();
});

const key = (k, target = doc.body, opts = {}) => {
  const e = new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...opts });
  target.dispatchEvent(e);
  return e;
};

test('ArrowDown and ArrowUp step a docked deck, and the list follows', async () => {
  await openAt(0);
  doc.documentElement.dataset.deckPane = 'dock';
  data.branchShowN = 1;   // the next row is past the page the list has drawn
  await until(() => branchRows().length === 1, 'the short list');
  shown.length = 0;
  const down = key('ArrowDown');
  assert.equal(down.defaultPrevented, true, 'the key is taken, so the page does not scroll as well');
  await until(() => data.items.branches?.i === 1, 'ArrowDown moved the deck to the next row');
  await until(() => shown.some(el => el.getAttribute('aria-current') === 'true'), 'the list to scroll to the marked row');
  assert.ok(named(marked(branchRows())[0], 'feat/b'), 'the mark moves with it, onto a row the list grew to show');
  key('ArrowUp');
  await until(() => data.items.branches?.i === 0, 'ArrowUp moved it back');
  await shut();
});

test('the arrows are left alone when the deck is not docked, or the key belongs to something else', async () => {
  const h = await openAt(0);
  const steps = [];
  const go = h.deck.go;
  h.deck.go = (i) => steps.push(i);
  try {
    // Full pane: the deck covers the list, so the list's axis means nothing.
    assert.equal(key('ArrowDown').defaultPrevented, false, 'not docked: the page keeps the key');
    doc.documentElement.dataset.deckPane = 'dock';
    // A field, and the deck's own slide, whose pane scrolls on the arrows.
    const input = doc.createElement('input');
    doc.body.append(input);
    key('ArrowDown', input);
    input.remove();
    const fields = [doc.createElement('textarea'), doc.createElement('select'), doc.createElement('div')];
    fields[2].setAttribute('contenteditable', 'true');
    for (const f of fields) { doc.body.append(f); key('ArrowDown', f); f.remove(); }
    key('ArrowDown', h.el.querySelector('section') || h.el);
    // A modifier is someone else's shortcut.
    key('ArrowDown', doc.body, { shiftKey: true });
    assert.deepEqual(steps, [], 'none of those stepped the deck');

    // A deck stacked on the list's deck is not the list's to step.
    // (A session slide opens one of its own, session-brief.js.) Neither deck
    // moves: the one on top is not stepped by the list behind it.
    const over = window.swipeDeck.open({ count: 2, render: () => {} });
    const overSteps = [];
    over.deck.go = (i) => overSteps.push(i);
    key('ArrowDown');
    over.drop();
    assert.deepEqual([...steps, ...overSteps], [], 'a deck on top of the list deck is left alone');

    key('ArrowDown');
    assert.deepEqual(steps, [1], 'and with the list deck back on top, the key steps it');
  } finally {
    h.deck.go = go;
    await shut();
  }
});

test('Escape closes the strip on screen, after whatever is open over it', () => {
  const closed = [], real = data.closeStrip, view = shell.view;
  data.closeStrip = (kind) => closed.push(kind);
  const esc = () => window.document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  try {
    data.strips.sessions = { rows: [], keys: [] };
    shell.view = 'branches';
    esc();
    assert.deepEqual(closed, [], 'not one left open on a hidden view');
    shell.view = 'sessions';
    data.timeMenu = true;
    esc();
    assert.deepEqual(closed, [], 'the time menu first');
    data.timeMenu = false;
    data.branchTip = { pinned: true };
    esc();
    assert.deepEqual(closed, [], 'then a pinned tip');
    data.branchTip = null;
    const field = window.document.body.appendChild(window.document.createElement('input'));
    field.addEventListener('keydown', (e) => e.stopPropagation());
    field.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    field.remove();
    assert.deepEqual(closed, [], 'then a field that keeps the key, as Find in conversation does');
    esc();
    assert.deepEqual(closed, ['sessions']);
  } finally { data.closeStrip = real; data.strips.sessions = null; data.timeMenu = false; data.branchTip = null; shell.view = view; }
});

test('the pane row keeps its open tab in view as a tab before it widens, and fades each end with more past it', async () => {
  const row = window.document.querySelector('[data-activity-tabs] > div'), tab = row.querySelector('[role=tab][aria-selected=true]');
  let widened = 0;
  const own = (k, get) => Object.defineProperty(row, k, { configurable: true, get });
  own('clientWidth', () => 390);
  own('scrollWidth', () => 800);
  row.getBoundingClientRect = () => ({ left: 0, right: 390 });
  tab.getBoundingClientRect = () => ({ left: 245 + widened - row.scrollLeft, right: 354 + widened - row.scrollLeft, width: 109 });
  const resized = async () => {
    sized.filter((o) => o.seen.some((el) => row.contains(el))).forEach((o) => o.fire());
    await new Promise((r) => window.requestAnimationFrame(() => window.requestAnimationFrame(r)));
  };
  const mask = () => [...row.classList].find((c) => c.startsWith('[mask-image')) || '';
  try {
    await resized();
    assert.equal(row.scrollLeft, 0, 'a tab already in view, with a piece of the next one, moves nothing');
    assert.match(mask(), /to_left/, 'only the right end has more past it');
    widened = 23;
    await resized();
    assert.equal(row.scrollLeft, 23);
    assert.match(mask(), /black_calc/, 'both ends have');
    row.scrollLeft = 200;
    await resized();
    assert.equal(row.scrollLeft, 200, 'a row the reader scrolled stays put');
  } finally {
    delete row.getBoundingClientRect; delete tab.getBoundingClientRect; delete row.clientWidth; delete row.scrollWidth; row.scrollLeft = 0;
  }
});

// ── The strip, which an open from the list shows where its kit loads ─────────
const strip = (at) => doc.querySelector('[data-at="' + at + '-strip"]');
const up = (at) => strip(at).style.display !== 'none';
const lit = (at) => [...strip(at).querySelectorAll('[role=option][aria-selected=true]')].map((r) => r.dataset.brow || r.dataset.srow);
// What the address is told, the link a copy leaves, and the kit, for these two alone.
async function withStrip(run) {
  runLib(window, 'lib/kits/drag-splitter.js', 'lib/kits/linked-swiper.js');
  window.CSS = globalThis.CSS = { escape: (x) => String(x).replace(/["\\]/g, '\\$&') };
  const told = [], copied = [], had = { setDetail: shell.setDetail, setSession: shell.setSession }, copy = window.copy;
  shell.setDetail = (spec) => told.push(spec); shell.setSession = (id) => told.push(id);
  window.copy = { text: async (t) => { copied.push(t); return true; } };
  try { await run({ told, copied }); }
  finally { Object.assign(shell, had); window.copy = copy; delete window.linkedSwiper; }
}

test('a branch opens in a strip beside the others, a pick there moves the address, and its full view comes back to it', async () => {
  seed(); shell.view = 'branches';
  await withStrip(async ({ told, copied }) => {
    await until(() => branchRows().length === 2, 'the list');
    [...branchRows().find((r) => named(r, 'feat/a')).querySelectorAll('button')].find((b) => (b.getAttribute('@click') || '').startsWith('openBranchDetail(row')).click();
    await until(() => up('branch') && lit('branch').join() === 'me/tools@feat/a', 'the strip on the branch');
    assert.match(strip('branch').textContent, /2 branches/);
    assert.equal(told.at(-1), 'me/tools@feat/a');
    strip('branch').querySelector('[data-brow="me/tools@feat/b"]').click();
    await until(() => told.at(-1) === 'me/tools@feat/b', 'the address');
    assert.deepEqual(lit('branch'), ['me/tools@feat/b']);
    strip('branch').querySelector('[data-swipe-cards]').click();
    await until(() => data.decks.branches, 'the full view');
    data.onDeckSlide('branches', 0);
    await until(() => lit('branch').join() === 'me/tools@feat/a', 'the strip under it to follow');
    doc.querySelector('[data-title-tip="Copy a link that opens this branch here"]').click();
    await until(() => copied.length, 'the link');
    assert.match(copied[0], /item=me(\/|%2F)tools(@|%40)feat(\/|%2F)a/);
    data.decks.branches.close();
    await until(() => !data.decks.branches && lit('branch').join() === 'me/tools@feat/a', 'the strip where the full view was left');
    doc.querySelector('[data-at="branch-strip-close"]').click();
    await until(() => !up('branch') && told.at(-1) === '', 'the list again');
    assert.equal(branchRows().length, 2);
  });
});

test('a session opens in a strip the same way, and its link names it', async () => {
  const leave = await openSessions();
  data.sessionRows_ = [window.RepoSessionsCache.summarize(rec(), 'sha1'),
    window.RepoSessionsCache.summarize(rec({ session_id: 'c1111111-x', short: 'c1111111', agent_session: '', day: '2026-08-04', repos: [{ name: 'tools', branch: 'main', lines: 0 }] }), 'sha2')];
  await until(() => data.sessionNodes.length === 2, 'both');
  await withStrip(async ({ told, copied }) => {
    data.openSessionDetail(data.sessionNodes.find((n) => n.id === 'b8fae678').row);
    await until(() => up('session') && lit('session').join() === 'b8fae678', 'the strip on the session');
    strip('session').querySelector('[data-srow="c1111111"]').click();
    await until(() => told.at(-1) === 'c1111111', 'the address');
    await data.copyItemLink('sessions');
    assert.match(copied[0], /view=sessions&item=c1111111/);
    // Its full view, swiped and closed by Back: the shell reads the strip's own entry
    // again before the deck has gone, and the strip stays where the deck left it.
    window.history.replaceState(null, '', '/?view=sessions&item=c1111111');
    window.addEventListener('popstate', () => doc.dispatchEvent(new window.CustomEvent('web-tools:restore-session')), { once: true });
    const slide = await until(() => strip('session').querySelector('[data-ls="body"] [x-data]'), 'a slide');
    strip('session').querySelector('[data-swipe-cards]').click();
    await until(() => data.decks.sessions, 'the full view');
    data.onDeckSlide('sessions', 0);
    shell.setSession = (id) => { told.push(id); window.history.replaceState(null, '', '/?view=sessions&item=' + id); };
    window.history.back();
    await until(() => !data.decks.sessions, 'the deck to go');
    // own way: that nothing moves it back
    await tick(6);
    assert.deepEqual(lit('session'), ['b8fae678']);
    assert.ok(slide.isConnected, 'and is not built again');
    doc.querySelector('[data-at="session-strip-close"]').click();
    await until(() => !up('session') && told.at(-1) === '', 'the list again');
  });
  await leave();
});

// An address naming a row, opened before its list has come: the pane's own caches answer
// late, and hold the row where the list on screen does not show it.
const arrive = async (kind, key, id, land) => {
  window.history.replaceState(null, '', '/?view=' + kind + '&item=' + id);
  data._fromUrl[kind] = false;
  data.cacheSettled(key);                       // the read is over, with no rows yet
  const at = kind === 'branches' ? 'branch' : 'session';
  await until(() => up(at) && lit(at).join() === id, 'the strip on the bare name');
  const slide = await until(() => strip(at).querySelector('[data-ls="body"] [x-data]'), 'a slide');
  land(); data.cacheSettled(key);
  return { at, slide, text: () => strip(at).querySelector('[role=option]').textContent, head: () => strip(at).querySelector('[data-ls="head"]').textContent };
};
const leaveStrip = async (kind) => { data.closeItem(kind); window.history.replaceState(null, '', '/'); await until(() => !data.strips[kind], 'the strip to go'); };

test('a session an address opened before its row came is named by the row once it has, in the strip and its head', async () => {
  const leave = await openSessions();
  data.sessionRows_ = [];
  await withStrip(async () => {
    const old = window.RepoSessionsCache.summarize(rec({ session_id: 'd2222222-x', short: 'd2222222', day: '2025-01-04', started: '2025-01-04T13:00:00Z', ended: '2025-01-04T16:00:00Z', agent_session: '', repos: [{ name: 'home', branch: 'main', lines: 0 }, { name: 'tools', branch: 'claude/old-question', lines: 0 }] }), 'sha3');
    data.sessionScope = 'day';
    const s = await arrive('sessions', 'sessions', 'd2222222', () => { data.sessionRows_ = [old]; });
    assert.equal(data.sessionNodes.length, 0, 'the list on screen does not hold it');
    await until(() => /old-question/.test(s.text()), 'its name in the list');
    assert.match(s.head(), /old-question/);
    assert.match(s.text(), /tools/, 'and the repository it branched in, not the first it checked out');
    assert.ok(strip('session').querySelector('[data-ls="body"] [x-data]') === s.slide, 'the session open is not drawn again');
    await leaveStrip('sessions');
  });
  data.sessionScope = 'all';
  await leave();
});

test('a branch an address opened before its row came has its pull request and state once it has', async () => {
  shell.view = 'branches'; data.activity = {}; data.branchScope = 'open';
  await withStrip(async () => {
    const s = await arrive('branches', 'activity', 'me/tools@feat/gone', () => {
      data.activity = { 'me/tools': { defaultBranch: 'main', openPRs: [], branchPRs: [{ number: 41, title: 'gone', head: 'feat/gone', state: 'merged' }],
        scan: { branches: [{ name: 'feat/gone', sha: 'g1', group: 'landed', date: '2026-01-19T22:00:00Z', subject: 'gone' }] } } };
    });
    assert.equal(data.openRows.length, 0, 'the list on screen does not hold it');
    await until(() => /#41/.test(s.text()), 'its pull request in the list');
    assert.ok(strip('branch').querySelector('[role=option] i.ph-git-merge'), 'and what became of it');
    assert.ok(strip('branch').querySelector('[data-ls="body"] [x-data]') === s.slide, 'the branch open is not drawn again');
    await leaveStrip('branches');
  });
});

test('a row opened by a tap stays as it is when its cache lands again', async () => {
  seed(); shell.view = 'branches';
  await withStrip(async () => {
    window.history.replaceState(null, '', '/?view=branches');
    data._fromUrl.branches = false;
    data.cacheSettled('activity');
    data.openBranchDetail(data.openRows[0]);
    await until(() => up('branch') && strip('branch').querySelector('[data-ls="body"] [x-data]'), 'the strip');
    window.history.replaceState(null, '', '/?view=branches&item=me/tools@feat/a');   // as the shell stamps it
    const slide = strip('branch').querySelector('[data-ls="body"] [x-data]');
    data.activity = { ...data.activity }; data.cacheSettled('activity');
    // own way: that nothing is drawn again
    await tick(6);
    assert.ok(strip('branch').querySelector('[data-ls="body"] [x-data]') === slide, 'the same slide');
    await leaveStrip('branches');
  });
});

test('a strip attaches once it is drawn, and the list is on screen again by the time its place is put back', async () => {
  seed(); shell.view = 'branches';
  const sets = [], had = Object.getOwnPropertyDescriptor(doc, 'scrollingElement'), cards = data.$refs.branchCards;
  Object.defineProperty(doc, 'scrollingElement', { configurable: true, value: { get scrollTop() { return 500; }, set scrollTop(v) { sets.push([v, cards.style.display]); } } });
  try {
    await withStrip(async () => {
      const { attach } = window.linkedSwiper; let drawn = null;
      window.linkedSwiper.attach = (o) => { drawn = [strip('branch').style.display, cards.style.display]; return attach(o); };
      data.openBranchDetail(data.openRows[0]);
      await until(() => drawn, 'the strip');
      assert.deepEqual(drawn, ['', 'none'], 'the strip is drawn, and the list put away, by the time the kit measures it');
      window.history.replaceState(null, '', '/?view=branches');
      doc.dispatchEvent(new window.CustomEvent('web-tools:restore-branches'));      // Back
      await until(() => sets.length, 'the place');
      assert.deepEqual(sets, [[500, '']]);
    });
  } finally { delete doc.scrollingElement; if (had) Object.defineProperty(doc, 'scrollingElement', had); }
});

test('a strip a link opened, scrolled into view, leaves the page where it stood', async () => {
  seed(); shell.view = 'branches';
  const sets = [], box = strip('branch');
  Object.defineProperty(doc, 'scrollingElement', { configurable: true, value: { scrollHeight: 0, get scrollTop() { return 7; }, set scrollTop(v) { sets.push(v); } } });
  box.getBoundingClientRect = () => ({ left: 0, top: 200, bottom: 5000 }); doc.elementFromPoint = () => box;
  let into = 0; box.scrollIntoView = () => { into++; };
  try {
    await withStrip(async () => {
      window.history.replaceState(null, '', '/?view=branches&item=me/tools@feat/b');
      data._fromUrl.branches = false; data.openItemFromUrl('branches');
      await until(() => into, 'the strip to be scrolled to');
      await leaveStrip('branches');
      await until(() => sets.length, 'the place');
      assert.deepEqual(sets, [7]);
    });
  } finally { delete box.getBoundingClientRect; delete box.scrollIntoView; delete doc.elementFromPoint; delete doc.scrollingElement; }
});

test('nothing reported a console error along the way', () => {
  assert.deepEqual(problems, []);
});

// ── The Branches rows, read as drawn ─────────────────────────────────────────
const rowOf = (name) => branchRows().find((r) => named(r, name));

test('a branch row counts its head\'s other pull requests, its missing files, and a true 0 ahead', async () => {
  seed();
  const entry = data.activity['me/tools'];
  Object.assign(entry.scan.branches[1], { aheadBy: 0, behindBy: 2, nUnique: 5, nLanded: 3, nDiffers: 0, nMissing: 2, missing: ['a.md', 'b.md'] });
  entry.branchPRs = [{ number: 9, title: 'work a, again', head: 'feat/a', state: 'merged', count: 3 }];
  data.activity = { 'me/tools': { ...entry } };
  data.branchScope = 'all';
  const says = (name, words) => until(() => rowOf(name) && words.test(readerSees(rowOf(name))), name + ' ' + words);
  await says('feat/a', /^#9\n\+2$/m);   // the two besides the one shown
  await says('feat/b', /^\[Commits this branch has that main does not\]\n0$/m);
  const missing = [...rowOf('feat/b').querySelectorAll('button')].find((x) => x.textContent === '2 missing');
  missing.click();
  const head = await until(() => doc.querySelector('[data-card-head]'), 'the card');
  await until(() => /^2\nmissing$/m.test(readerSees(head)), 'the missing files\' card');
  data.closeRowCard();
});

test('the repo menu narrows the list to its repo, and offers every repo back', async () => {
  seed();
  data.activity = { ...data.activity, 'me/home': { defaultBranch: 'main', openPRs: [], scan: { branches: [
    { name: 'feat/h', sha: 'h1', group: 'stranded', date: '2026-07-19T00:00:00Z', firstDate: '2026-07-18T00:00:00Z', subject: 'work h', aheadBy: 1, behindBy: 0 }] } } };
  let menu = null;
  shell.toggleRepoMenu = (repo, ev, at, opts) => { menu = opts.extra; };
  const pick = async (label, names) => {
    rowOf('feat/a').querySelector('[aria-label="Repo menu: me/tools"]').click();
    menu.find((m) => m.label === label).run();
    await until(() => branchRows().map((r) => ['feat/a', 'feat/b', 'feat/h'].find((n) => named(r, n))).sort().join() === names, names);
  };
  await until(() => rowOf('feat/h'), 'both repos');
  try {
    await pick('Show tools branches only', 'feat/a,feat/b');
    await pick('Show all repos', 'feat/a,feat/b,feat/h');
  } finally { delete shell.toggleRepoMenu; seed(); }
});

test('the guide peek shows the guide of the pull request its row names, and says when that one has none', async () => {
  const saved = { BranchBrief: window.BranchBrief, GuideRender: window.GuideRender }, el = doc.body.appendChild(doc.createElement('button'));
  const row = { repo: 'me/tools', name: 'feat/a', pr: { number: 7, title: 't' } };
  let bodies;
  window.BranchBrief = { readGuide: async () => ({ pulls: bodies }) };
  window.GuideRender = { needMarked: async () => {}, bodyClass: () => '', render: (md) => ({ html: '<p>' + md + '</p>', targets: [] }) };
  const says = async (words, pulls) => {
    bodies = pulls;
    data.showBranchTip(row, [], el, true, 'guide');
    await until(() => { const p = doc.querySelector('[data-guide-peek]'); return p && readerSees(p).endsWith(words); }, words);
    data.closeBranchTip();
  };
  try {
    await says('The older one.', [{ number: 9, body: 'The newer one.' }, { number: 7, body: 'The older one.' }]);
    await says('This pull request has no guide.', [{ number: 7, body: '' }]);
  } finally { Object.assign(window, saved); el.remove(); }
});
