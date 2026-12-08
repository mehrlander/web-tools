// The floor panel's Finds page: the newest finds of lists/finds.json, newest
// first, each its cue and age, linking to the find open in the Search view's
// Finds tab, over its hits as Lists.hitRows draws them (a glyph per kind,
// five rows, then "+N more"). Read on opening the page, at most once a
// minute, again on the bar's refresh, and not at all without a token.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

const ago = (min) => new Date(Date.now() - min * 60000).toISOString();
const hit = (kind, url, title, glyph) => ({ kind, url, title, ...(glyph ? { glyph } : {}) });
const ITEMS = [
  { id: 'f-old', text: 'Old find', created_at: ago(60 * 24 * 3), hits: [hit('page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'Map')] },
  { id: 'f-new', text: 'Naming study', cue: 'the **naming study** page', created_at: ago(5), hits: [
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
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};

test('the Finds page draws the newest finds with their hits, linking each to the Finds tab', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => 'token';
    window.GH = window.GH || function GH(o) { Object.assign(this, o); };
    d._age = () => '5m';
    window.Lists.read = async (reg, path) => { reads++; assert.equal(path, 'lists/finds.json'); return { header: {}, items: ITEMS }; };
    d.openFloor('finds');
    await tick(3); await new Promise(r => setTimeout(r, 30));
    assert.equal(reads, 1, 'read on opening: ' + d.floorFindsError);
    assert.ok(window.FabParts.floorViews.some(v => v.key === 'finds' && v.label === 'Finds'), 'a floor view');
    const page = host.querySelector('[data-fab-floor-page="finds"]');
    const rows = [...page.querySelectorAll('[data-fab-find]')];
    assert.deepEqual(rows.map(r => r.dataset.fabFind), ['f-new', 'f-old'], 'newest first, a blank find dropped');
    const first = rows[0];
    assert.equal(first.querySelector('[data-fab-find-link] strong').textContent, 'naming study', 'the cue keeps its bold word');
    assert.match(first.querySelector('[data-fab-find-link]').getAttribute('href'), /\/app\/\?view=search&tab=finds&find=f-new$/);
    assert.equal(first.querySelector('[data-fab-find-age]').textContent, '5m');
    const hits = [...first.querySelectorAll('[data-fab-find-hit]')];
    assert.equal(hits.length, 5, 'five hits');
    assert.deepEqual(hits.map(h => h.dataset.kind), ['session', 'pr', 'file', 'branch', 'inquiry']);
    assert.equal(hits[0].textContent.trim().startsWith('🔎'), true, "a session takes its seat's glyph");
    assert.match(hits[1].textContent, /web-tools#1900/);
    assert.ok(hits[2].querySelector('i.ph-file-text'), 'a file has no glyph, so its kind icon shows');
    assert.match(hits[3].textContent, /🌿/);
    assert.equal(first.querySelector('[data-fab-find-more]').textContent, '+2 more');
    assert.equal(rows[1].querySelector('[data-fab-find-more]').style.display, 'none', 'no "+N more" under five');

    d.openFloor('calls'); await tick(2);
    d.openFloor('finds'); await tick(2);
    assert.equal(reads, 1, 'not again within the minute');
    d.floorRefresh(); await tick(2); await new Promise(r => setTimeout(r, 10));
    assert.equal(reads, 2, 'the refresh button reads again');
    assert.equal(d.floorRefreshTip, 'Read the finds again');
  } finally { host.remove(); }
});

test('without a token the Finds page says so and reads nothing', async () => {
  const { host, d } = await mount();
  try {
    let reads = 0;
    d._savedToken = () => '';
    window.Lists.read = async () => { reads++; return { items: [] }; };
    d.openFloor('finds');
    await tick(3);
    assert.equal(reads, 0);
    assert.match(host.querySelector('[data-fab-finds]').textContent, /Save a GitHub token to read the finds: they are in a private repository\./);
  } finally { host.remove(); }
});

// A row's provenance (the owner, 2026-12-08: "show where it came from ...
// icon flare that would go on the item"): the kind of each hit, where the
// answer stands, live or backfilled, and a 💬 to the session it was asked
// in. The quote mark opens a panel-tip with the owner's own words, and no
// part of the page carries a native title.
const ASKED = [
  { id: 'f-ask', text: 'Acronyms session', cue: 'The **acronyms** session', created_at: ago(30), session: '5b1e176c', backfill: true, found: 'landed',
    ask: 'I recently had a session looking at acronyms. Can you find it?', asked: { title: 'Branch-Tracking Toss Render Links' },
    hits: [hit('session', 'https://mehrlander.github.io/web-tools/pages/session.html#id=71b7ac2a', 'Acronym session'),
           hit('pr', 'https://github.com/mehrlander/web-tools/pull/823', 'Blog'), hit('pr', 'https://github.com/mehrlander/web-tools/pull/824', 'Blog 2')] },
  { id: 'f-live', text: 'CEM forum', created_at: ago(10), session: 'a5dce315', found: 'open', ask: 'Find the CEM forum session.',
    asked: { title: 'Search improvements', standing: 'Search' }, hits: [hit('page', 'https://mehrlander.github.io/web-tools/app/?view=map', 'Map')] },
];
const read = async (d, items) => {
  d._savedToken = () => 'token';
  window.GH = window.GH || function GH(o) { Object.assign(this, o); };
  d._age = () => '5m';
  window.Lists.read = async () => ({ header: {}, items });
  d.openFloor('finds');
  await tick(3); await new Promise(r => setTimeout(r, 30));
};

test('a Finds row shows its provenance as flair, and its panel-tip the owner\'s own words', async () => {
  const { host, d } = await mount();
  try {
    await read(d, ASKED);
    const rows = [...host.querySelectorAll('[data-fab-find]')];
    const [live, back] = rows;
    assert.equal(back.dataset.fabFind, 'f-ask');
    assert.deepEqual([...back.querySelectorAll('[data-fab-find-kind]')].map(k => k.dataset.fabFindKind + ':' + k.dataset.titleTip),
      ['session:1 session', 'pr:2 PRs'], 'one mark per kind of hit, with a count');
    assert.equal(back.querySelector('[data-fab-find-found]').dataset.found, 'landed');
    assert.equal(back.querySelector('[data-fab-find-origin]').dataset.origin, 'backfill');
    assert.equal(live.querySelector('[data-fab-find-origin]').style.display, 'none', 'a live find, the usual case, wears no mark');
    const s = back.querySelector('[data-fab-find-session]');
    assert.equal(s.textContent, '💬');
    assert.match(s.getAttribute('href'), /pages\/session\.html#id=5b1e176c$/, 'the session it was asked in');
    assert.equal(s.dataset.titleTip, 'Asked in Branch-Tracking Toss Render Links');
    assert.equal(live.querySelector('[data-fab-find-session]').dataset.titleTip, 'Asked in Search standing session: Search improvements');
    assert.equal(host.querySelectorAll('[data-fab-floor-page="finds"] [title]').length, 0, 'no native title on the page');

    window.PanelTip = window.PanelTip || { closeHTML: () => '<button data-wt-panel-tip-close>✕</button>', wire: () => ({ detach() {} }) };
    back.querySelector('[data-fab-find-ask]').click();
    await tick(3); await new Promise(r => setTimeout(r, 10)); await tick(2);
    assert.equal(d.findTip && d.findTip.id, 'f-ask');
    assert.equal(d.findTip.pinned, true, 'a tap pins it');
    const tip = window.document.querySelector('[data-fab-find-tip]');
    assert.notEqual(tip.style.display, 'none');
    assert.equal(tip.querySelector('[data-part="ask"]').textContent, '“I recently had a session looking at acronyms. Can you find it?”', 'the owner\'s words, verbatim');
    assert.match(tip.querySelector('[data-part="asked-in"]').textContent, /Asked in Branch-Tracking Toss Render Links/);
    assert.match(tip.querySelector('[data-part="origin"]').textContent, /Backfilled/);
    assert.equal(tip.querySelectorAll('[data-part="hits"] a').length, 3, 'every hit');
    back.querySelector('[data-fab-find-ask]').click(); await tick(2);
    assert.equal(d.findTip, null, 'a second tap closes it');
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
    back.querySelector('[data-fab-find-session]').dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true }));
    assert.equal(routed.length, 2, 'the session page opens in the app');
    d.floorLink(null, 'https://example.com/x');
    assert.deepEqual(opened, ['https://example.com/x'], 'a link the app does not place opens in a new tab');
    const ev = new window.MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true });
    pr.dispatchEvent(ev);
    assert.equal(routed.length, 2, 'a modified click is left to the browser');
    assert.equal(ev.defaultPrevented, false);
  } finally { window.__app = was; window.open = wasOpen; host.remove(); }
});
