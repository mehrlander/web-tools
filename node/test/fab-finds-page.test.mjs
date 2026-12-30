// The floor panel's Finds page: the newest finds of lists/finds.json, newest
// first. A row's top line is its index (F<n>), its cue, which pins the
// find's panel-tip, a mark where it asked for everything on a topic, and its age; under it the hits as
// Lists.hitRows draws them (a glyph per kind, five rows, then "+N more");
// last, apart from the results, the session it was asked in (the owner,
// 2026-12-15). Read on opening the page, at most once a minute, again on the
// bar's refresh, and not at all without a token. A later visit shows this
// device's copy first, with its age (kits/fab-finds.js _listRead, whose
// Prompts cases are in fab-prompts-page.test.mjs).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount as mountOn, tick, until } from './bootstrap.mjs';
import { files, github, later } from './lists-github.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js', 'lib/kits/user-calls.js', 'lib/kits/kept-files.js', 'lib/kits/panel-tip.js', 'lib/kits/inquiry-records.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', 'lib/alpineComponents/floor-finds.js',
]);

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const hit = (kind, url, title, glyph) => ({ kind, url, title, ...(glyph ? { glyph } : {}) });
const ITEMS = [
  { id: 'f-old', n: 1, text: 'Old find', created_at: ago(60 * 24 * 3), hits: [hit('page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'Map')] },
  { id: 'f-new', n: 2, text: 'Naming study', cue: 'the **naming study** page', kind: 'dish', created_at: ago(5), hits: [
    hit('session', 'https://mehrlander.github.io/web-tools/pages/session.html#id=aaaaaaaa', 'Search', '🔎'),
    hit('pr', 'https://github.com/mehrlander/web-tools/pull/1900', 'A pull request'),
    hit('file', 'https://github.com/mehrlander/web-tools/blob/main/docs/fab.md'),
    hit('branch', 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/x'),
    hit('inquiry', 'https://github.com/mehrlander/web-tools/blob/main/docs/inquiry.md', 'An inquiry'),
    hit('chat', 'https://claude.ai/chat/1', 'A chat'),
    hit('commit', 'https://github.com/mehrlander/web-tools/commit/0123456789abcdef'),
  ] },
  { id: 'f-blank', text: '  ', created_at: ago(1) },
];

const mount = async () => {
  const { el: host, data: d } = await mountOn(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  return { host, d };
};
// The tab's own state lives in its component (floor-finds.js), mounted in
// the page box once the tab is shown.
const tab = (host) => { const el = host.querySelector('[data-fab-floor-part="finds"]'); return el ? Alpine.$data(el) : {}; };

test('the Finds page draws the newest finds with their hits', async () => {
  const { host, d } = await mount();
  try {
    const { reads } = github(window, files({ finds: { items: ITEMS } }));
    d._savedToken = () => 'token';
    window.GH.agoShort = () => '5m';
    d.openFloor('finds');
    await until(() => host.querySelector('[data-fab-find]') && !d.floorLoading, 'the rows');
    assert.deepEqual(reads, ['lists/finds.json'], 'read on opening: ' + tab(host).floorFindsError);
    assert.equal(d.floorShown, 'finds', 'a list of the Prompts tab');
    const page = host.querySelector('[data-fab-floor-list="finds"]');
    const rows = [...page.querySelectorAll('[data-fab-find]')];
    assert.deepEqual(rows.map(r => r.dataset.fabFind), ['f-new', 'f-old'], 'newest first, a blank find dropped');
    const first = rows[0];
    assert.equal(first.querySelector('[data-fab-find-link] strong').textContent, 'naming study', 'the cue keeps its bold word');
    assert.equal(first.querySelector('[data-fab-find-link]').tagName, 'BUTTON', 'the cue opens the find here, with nowhere else to leave for');
    assert.equal(first.querySelector('[data-fab-find-age]').textContent, '5m');
    assert.deepEqual(rows.map(r => r.querySelector('[data-fab-find-n]').textContent), ['F2', 'F1'], 'each find leads with its index');
    const top = first.querySelector('[data-fab-find-link]').parentElement;
    assert.deepEqual([...top.children].map(e => Object.keys(e.dataset)[0]), ['fabFindN', 'fabFindLink', 'fabFindDish', 'fabFindAge'],
      'the top line is the index, the cue, the dish mark and the age, and nothing else');
    assert.deepEqual(rows.map(r => r.querySelector('[data-fab-find-dish]').style.display), ['', 'none'], 'only a dish has the mark');
    const hits = [...first.querySelectorAll('[data-fab-find-hit]')];
    assert.equal(hits.length, 5, 'five hits');
    assert.deepEqual(hits.map(h => h.dataset.kind), ['session', 'pr', 'file', 'branch', 'inquiry']);
    assert.equal(hits[0].textContent.trim().startsWith('🔎'), true, "a session takes its seat's glyph");
    assert.match(hits[1].textContent, /web-tools#1900/);
    assert.ok(hits[2].querySelector('i.ph-file-text'), 'a file has no glyph, so its kind icon shows');
    assert.match(hits[3].textContent, /🌿/);
    assert.equal(first.querySelector('[data-fab-find-more]').textContent.trim(), '+2 more');
    assert.equal(rows[1].querySelector('[data-fab-find-more]').style.display, 'none', 'no "+N more" under five');

    d.openFloor('branches'); await tick(2);
    d.openFloor('finds'); await tick(2);
    assert.equal(reads.length, 1, 'not again within the minute');
    d.floorRefresh(); await until(() => reads.length > 1 && !d.floorLoading, 'the refresh');
    assert.deepEqual(reads.slice(1), ['git/trees/main:lists'], 'the refresh button reads again');
    assert.equal(d.floorRefreshTip, 'Read the finds again');
  } finally { host.remove(); }
});

test('without a token the Finds page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    const { reads } = github(window, {});
    d._savedToken = () => '';
    d.openFloor('finds');
    await tick(3);
    assert.equal(reads.length, 0);
    assert.match(host.querySelector('[data-fab-finds]').textContent, /Save a GitHub token to read the finds: they are in a private repository\./);
  } finally { host.remove(); }
});

// What was found and where it was asked, kept apart (the owner,
// 2026-12-15): the hits are the results, each pull request and inquiry with
// its state; the session it was asked in is a muted line of its own under
// them; no per-kind count marks and no found state. "+N more" opens a
// panel-tip on every hit, and the cue's panel-tip holds only its header line
// and the owner's words.
const ASKED = [
  { id: 'f-ask', n: 7, text: 'Acronyms session', cue: 'The **acronyms** session', created_at: ago(30), session: '5b1e176c', backfill: true, found: 'open',
    ask: 'I recently had a session looking at acronyms. Can you find it?', asked: { title: 'Branch-Tracking Toss Render Links' },
    hits: [hit('session', 'https://mehrlander.github.io/web-tools/pages/session.html#id=71b7ac2a', 'Acronym session'),
           hit('pr', 'https://github.com/mehrlander/web-tools/pull/823', 'Blog'), hit('pr', 'https://github.com/mehrlander/web-tools/pull/824', 'Blog 2'),
           hit('branch', 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools@claude/x'),
           hit('inquiry', 'https://github.com/mehrlander/web-tools/blob/main/tracker/inquiries/finds-log-0td19o.md', 'Log a find')] },
  { id: 'f-live', text: 'CEM forum', created_at: ago(10), session: 'a5dce315', found: 'none', ask: 'Find the CEM forum session.',
    asked: { title: 'Search improvements', standing: 'Search' }, hits: [hit('page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'Map')] },
];
const PULLS = { 'pulls/823': { state: 'closed', merged_at: '2026-12-01' }, 'pulls/824': { state: 'open', draft: false } };
// GitHub with the finds, two pull requests and one inquiry record; `marks` is
// what was asked for the rows' states.
const holds = (items) => {
  const g = github(window, files({ finds: { items } })), { req } = window.GH.prototype;
  g.marks = [];
  window.GH.prototype.req = function (path) { if (!/^pulls/.test(path)) return req.call(this, path); g.marks.push(path); return Promise.resolve(PULLS[path]); };
  window.GH.prototype.get = async (path) => { if (!/inquiries.*\.json$/.test(path)) throw Object.assign(new Error('GitHub Error 404'), { status: 404 }); g.marks.push(path); return { text: '{ "id": "finds-log-0td19o", "status": "closed" }' }; };
  return g;
};
const read = async (d, items, seats = {}) => {
  d._savedToken = () => 'token';
  holds(items);
  d._findSeats = async () => seats;
  window.GH.agoShort = () => '5m';
  d.openFloor('finds');
  await until(() => window.document.querySelector('[data-fab-find]') && !d.floorLoading, 'the rows');
};

test('a Finds row keeps its results apart from where it was asked', async () => {
  const { host, d } = await mount();
  try {
    const many = { ...ASKED[0], id: 'f-many', n: 9, created_at: ago(5), hits: [...ASKED[0].hits,
      hit('page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'Map'), hit('pr', 'https://github.com/mehrlander/web-tools/pull/825', 'Blog 3')] };
    await read(d, [...ASKED, many, { id: 'f-bare', text: 'No n, no hits', created_at: ago(60), session: 'a5dce315' }], { search: '🔎' });
    const row = id => host.querySelector(`[data-fab-find="${id}"]`);
    await until(() => row('f-ask').querySelector('[data-kind="inquiry"] [data-fab-find-state]').textContent, 'the states');
    const back = row('f-ask'), live = row('f-live');
    const drawnIn = el => [...el.children].filter(e => e.tagName !== 'TEMPLATE').map(e => Object.keys(e.dataset)[0]);
    assert.deepEqual(drawnIn(back).slice(1), ['fabFindHits', 'fabFindAsked'], 'under the top line, the results and where it was asked, and nothing else');
    assert.deepEqual(drawnIn(back.querySelector('[data-fab-find-hits]')), [...Array(5).fill('fabFindHit'), 'fabFindNohits', 'fabFindMore'],
      'among the results no mark of their kinds, their number or their state');
    assert.equal(back.querySelector('[data-fab-find-n]').textContent, 'F7');
    assert.equal(row('f-bare').querySelector('[data-fab-find-n]').textContent, '', 'an entry without an index shows none');
    assert.equal(row('f-bare').querySelector('[data-fab-find-nohits]').style.display, '', 'a find with no hits says so');
    assert.equal(back.querySelector('[data-fab-find-nohits]').style.display, 'none');

    const hits = back.querySelector('[data-fab-find-hits]');
    const asked = back.querySelector('[data-fab-find-asked]');
    assert.ok(!hits.contains(asked), 'the asked-in line is not among the results');
    assert.equal(back.lastElementChild, asked, 'it closes the row, under the results');
    assert.match(asked.textContent.replace(/\s+/g, ' ').trim(), /^asked in \S+ Branch-Tracking Toss Render Links$/);
    const anon = asked.querySelector('[aria-hidden="true"]').textContent.trim();
    assert.equal(anon, '⛺', 'a session that is not standing wears the tent, its title beside it');
    assert.match(asked.getAttribute('href'), /pages\/session\.html#id=5b1e176c$/, 'linking to the session it was asked in');
    assert.match(live.querySelector('[data-fab-find-asked]').textContent.replace(/\s+/g, ' ').trim(), /^asked in 🔎 Search$/, "a standing seat's emoji and name");
    const sessionHit = back.querySelector('[data-fab-find-hit][data-kind="session"]');
    assert.equal(sessionHit.textContent.replace(/\s+/g, ' ').trim(), '⛺ Acronym session', 'and so does a session found, by its title');
    assert.equal(host.querySelectorAll('[data-fab-floor-list="finds"] [title]').length, 0, 'no native title on the page');

    const states = [...back.querySelectorAll('[data-fab-find-hit]')].map(h => h.dataset.kind + ':' + (h.querySelector('[data-fab-find-state]')?.textContent || ''));
    assert.deepEqual(states, ['session:', 'pr:merged', 'pr:open', 'branch:', 'inquiry:closed'], 'a pull request and an inquiry show their state on the row');

    const more = row('f-many').querySelector('[data-fab-find-more]');
    assert.equal(more.textContent.trim(), '+2 more');
    more.click();
    const tip = window.document.querySelector('[data-fab-find-tip]');
    await until(() => tip.querySelector('[data-part="all-head"]'), 'every hit');
    assert.equal(d.findTip && d.findTip.kind, 'all');
    assert.equal(d.findTip.pinned, true, 'a tap pins it');
    assert.equal(tip.querySelector('[data-part="all-head"]').textContent, 'F9: 7 hits');
    const all = [...tip.querySelectorAll('[data-part="hit-row"]')];
    assert.deepEqual(all.map(r => r.dataset.kind), ['session', 'pr', 'pr', 'branch', 'inquiry', 'page', 'pr'], 'every hit');
    assert.deepEqual(all.filter(r => r.dataset.kind === 'pr').map(r => r.querySelector('[data-part="state"]').textContent), ['merged', 'open', ''],
      'each PR with its state, a state not read yet left blank');
    assert.match(all[4].textContent, /Inquiry: Log a find/);
    assert.equal(all[4].querySelector('[data-part="state"]').textContent, 'closed');
    more.click(); await tick(2);
    assert.equal(d.findTip, null, 'a second tap closes it');

    d.findTipToggle(tab(host).floorFinds.find(f => f.id === 'f-ask'), back);
    await until(() => tip.querySelector('[data-part="ask"]')?.textContent, 'the words');
    assert.equal(tip.querySelector('[data-part="ask"]').textContent, '“I recently had a session looking at acronyms. Can you find it?”', "from the cue, the owner's words, verbatim");
    assert.equal(tip.querySelector('[data-part="n"]').textContent, 'F7');
    assert.match(tip.querySelector('[data-part="origin"]').textContent, /Backfilled/);
    assert.deepEqual([...tip.querySelectorAll('[data-part]')].map(e => e.dataset.part), ['meta', 'n', 'when', 'origin', 'ask'],
      'neither where it was asked nor the hits, which are on the row');
    assert.equal(tip.querySelectorAll('a').length, 0);
    d.findTipShut();
  } finally { host.remove(); }
});

// The owner's rule (2026-12-08): a floor link keeps the reader in the app.
// In the app, a link the app's resolver places opens through its router; a
// link it does not place opens in a new tab; a modified click is the
// browser's.
test('a floor link opens in the app where the app has a place for it', async () => {
  const { host, d } = await mount();
  const was = window.__app, wasOpen = window.open;
  const opened = [], routed = [];
  window.open = (u) => { opened.push(u); };
  window.__app = {
    linkRoute: (u) => /github\.com\/mehrlander\/[^/]+\/pull\//.test(u) ? { kind: 'app', href: '/app/?app=x#pr', here: true }
      : /mehrlander\.github\.io/.test(u) ? { kind: 'app', href: '/app/?x', here: true } : null,
    openLinkRoute: (r) => { routed.push(r.href); },
  };
  try {
    await read(d, ASKED);
    const back = host.querySelector('[data-fab-find="f-ask"]');
    const pr = back.querySelector('[data-fab-find-hit][data-kind="pr"]');
    assert.equal(pr.getAttribute('target'), null, 'no target=_blank');
    assert.equal(pr.dataset.fabStays, 'yes');
    pr.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.deepEqual(routed, ['/app/?app=x#pr'], 'a pull request opens its branch page in the app');
    back.querySelector('[data-fab-find-asked]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.equal(routed.length, 2, 'the session page opens in the app');
    d.floorLink(null, 'https://example.com/x');
    assert.deepEqual(opened, ['https://example.com/x'], 'a link the app does not place opens in a new tab');
    const ev = new window.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    pr.dispatchEvent(ev);
    assert.equal(routed.length, 2, 'a modified click is left to the browser');
    assert.equal(ev.defaultPrevented, false);
  } finally { window.__app = was; window.open = wasOpen; host.remove(); }
});

// The asking seat's emoji comes from every session started as a standing
// seat, wider than the Standing tab's list: Search was tagged standing, not
// program-session, and a later start of a seat wins.
test('the seat emoji map reads every standing seat start', async () => {
  const { host, d } = await mount();
  try {
    const rows = [{ spawned: [['session_s1', '🔎 Search', ['standing', 'search'], '2026-11-01'], ['session_s2', '🗂️ Alignment', ['program-session'], '2026-11-02'],
                              ['session_s3', 'A worker', ['worker'], '2026-11-03'], ['session_s4', '🔍 Search', ['standing'], '2026-12-01']] },
                  { id: 'aaaa1111', agent: 'https://claude.ai/code/session_s2' }, { id: 'bbbb2222', agent: 'https://claude.ai/code/session_s3' }];
    const seats = d._seatsOf(rows, {});
    assert.deepEqual({ ...seats }, { search: '🔍', alignment: '🗂️' });
    assert.deepEqual({ ...seats.bySession }, { session_s1: '🔎', session_s2: '🗂️', session_s4: '🔍', aaaa1111: '🗂️' },
      "by seat session key, and by the short of the row whose agent is that key; a worker's session has none");
    assert.deepEqual(seats.titles.bbbb2222, 'A worker', 'the title a session was started under, for one with no seat');
    assert.deepEqual({ ...seats.nameOf }, { session_s1: 'Search', session_s2: 'Alignment', session_s4: 'Search', aaaa1111: 'Alignment' });
  } finally { host.remove(); }
});

// A standing session the owner started has no `spawned` entry; the
// registry's .web-tools.json declares it, and its emoji there wins.
test('a declared standing session keeps its emoji and its name, whoever started it', async () => {
  const { host, d } = await mount();
  try {
    const rows = [{ spawned: [['session_s1', '🧱 Code', ['program-session'], '2026-11-01']] },
                  { id: 'aaaa1111', agent: 'https://claude.ai/code/session_s1' }, { id: 'bbbb2222', agent: 'https://claude.ai/code/session_b1' }];
    const config = { programs: [{ name: 'code', label: 'Code', emoji: '⚙️', session: 'session_s1' }, { name: 'none', emoji: '🚫' }],
                     standing: [{ name: 'bach', label: 'Bach', emoji: '🎼', session: 'session_b1' }] };
    const seats = d._seatsOf(rows, config);
    assert.deepEqual({ ...seats }, { code: '⚙️', bach: '🎼' });
    const mark = (it) => { const a = d._askedMark(window.Lists.askedIn(it), seats); return [a.emoji, a.tip]; };
    assert.deepEqual(mark({ session: 'bbbb2222' }), ['🎼', 'Asked in Bach'], 'an entry that names no seat still shows it');
    assert.deepEqual(mark({ session: 'cccc3333', asked: { title: 'House Policies' } }), ['⛺', 'Asked in House Policies']);
    assert.deepEqual(mark({ session: 'cccc3333' }), ['⛺', 'Asked in session cccc3333'], 'no title stored: its short');
    const glyph = (url, title) => d._hitGlyph(window.Lists.hitRows({ hits: [{ kind: 'session', url, title }] }).rows[0], seats);
    assert.equal(glyph('https://claude.ai/code/session_b1', 'Bach standing session'), '🎼');
    assert.equal(glyph('https://mehrlander.github.io/web-tools/pages/session.html#id=aaaa1111', 'A title'), '⚙️');
    assert.equal(glyph('https://claude.ai/code/session_c1', 'Some work'), '⛺');
  } finally { host.remove(); }
});

test('a find an address names is listed, rung and its panel-tip pinned, though older than the newest', async () => {
  const { host, d } = await mount();
  try {
    github(window, files({ finds: { items: ITEMS } }));
    d._savedToken = () => 'token';
    window.GH.agoShort = () => '5m';
    d.FLOOR_FINDS = 1;
    const pinned = [];
    d.findTipToggle = (f) => { pinned.push(f.id); };
    d.floorAddress({ tab: 'finds', find: 'f-old' });
    await until(() => pinned.length, 'the panel-tip');
    const rows = [...host.querySelectorAll('[data-fab-floor-list="finds"] [data-fab-find]')];
    assert.deepEqual(rows.map(r => r.dataset.fabFind), ['f-new', 'f-old'], 'the named find joins the newest one');
    assert.equal(tab(host).floorFindAt, 'f-old');
    assert.deepEqual(pinned, ['f-old']);
  } finally { host.remove(); }
});

// ── A later visit ───────────────────────────────────────────────────────────
const visit = async () => {
  const { host, d } = await mount();
  d._savedToken = () => 'token';
  d._findSeats = async () => ({});
  d.openFloor('finds');
  await until(() => host.querySelector('[data-fab-floor-part="finds"]'), 'the tab');
  return { host, d, rows: () => [...host.querySelectorAll('[data-fab-find]')],
           note: () => { const n = host.querySelector('[data-fab-floor-note]'); return n.style.display === 'none' ? '' : n.textContent; },
           // The read over, and the frame x-show hides the age on.
           quiet: async () => { await tick(2); await until(() => !d.floorLoading, 'the read'); await new Promise(r => window.requestAnimationFrame(r)); await tick(1); } };
};

test('a later visit shows the finds at once with their age, and asks for no state that is final', async () => {
  window.localStorage.clear();
  const g = holds(ASKED), first = await visit();
  await first.quiet(); first.host.remove(); await tick(2);
  assert.deepEqual(g.marks.sort(), ['pulls/823', 'pulls/824', 'tracker/inquiries/finds-log-0td19o.json']);
  const gate = later();
  g.wait = gate.wait; g.reads.length = g.marks.length = 0;
  const v = await visit();
  try {
    await until(() => v.rows().length === 2 && v.note(), 'the kept rows');
    assert.equal(v.note(), 'as of 2h ago');
    const was = v.rows();
    await until(() => v.d.findHitState['https://github.com/mehrlander/web-tools/pull/823']?.label === 'merged', 'the merge, kept');
    gate.go(); await v.quiet();
    assert.equal(v.note(), '');
    assert.deepEqual(v.rows(), was);
    assert.deepEqual(g.reads, ['git/trees/main:lists']);
    assert.deepEqual(g.marks.sort(), ['pulls/824', 'tracker/inquiries/finds-log-0td19o.json'], 'an open pull request and a record can change');
  } finally { v.host.remove(); }
});

test('a row\'s states are read once it is on screen, and one that does not read is noted', async () => {
  window.localStorage.clear();
  let see;
  const watched = [];
  window.IntersectionObserver = class { constructor(fn) { see = (el) => fn([{ isIntersecting: true, target: el }]); } observe(el) { watched.push(el); } unobserve() {} disconnect() {} };
  const notes = [], note = window.__note;
  window.__note = (e, how) => notes.push(how.why);
  const g = holds(ASKED), v = await visit();
  try {
    await v.quiet();
    assert.deepEqual([watched.length, g.marks], [2, []], 'both rows are drawn, and nothing is asked for them');
    const get = window.GH.prototype.get;
    window.GH.prototype.get = async () => { throw Object.assign(new Error('GitHub Error 500'), { status: 500 }); };
    see(v.rows().find(r => r.dataset.fabFind === 'f-ask'));
    await until(() => g.marks.includes('pulls/824'), 'its pull requests');
    const said = () => notes.find(n => n.startsWith('No state is shown'));
    await until(said, 'the note');
    window.GH.prototype.get = get;
    assert.match(said(), /^No state is shown for .*finds-log-0td19o\.md$/);
  } finally { delete window.IntersectionObserver; window.__note = note; v.host.remove(); }
});
