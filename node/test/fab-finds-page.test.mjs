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
    hit('inquiry', 'https://github.com/mehrlander/web-tools-private/blob/main/tracker/inquiries/a.md', 'An inquiry'),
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
