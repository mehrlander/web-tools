// The floor tabs that live in files of their own (lib/alpineComponents/fab.js,
// FLOOR_PARTS; Code program, 2026-12-16, the owner's go-ahead: "Go ahead").
// The panel draws a FLOOR_PARTS tab's page box at once and mounts the tab's
// component in it only once the tab is shown and its file has registered;
// a page whose loader cannot fetch the file says so in the box.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { floorPartFiles } from '../build/floor-anatomy.mjs';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const FAB = readFileSync(path.join(repoRoot, 'lib/alpineComponents/fab.js'), 'utf8');
const PARTS = floorPartFiles(FAB);

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/kept-files.js', 'lib/kits/matter-docket.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js', ...PARTS,
]);

const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};

test('every FLOOR_PARTS file is a flat component that registers its tab', () => {
  assert.ok(PARTS.length, 'FLOOR_PARTS names no file');
  for (const f of PARTS) {
    assert.match(f, /^lib\/alpineComponents\/floor-[\w-]+\.js$/, f + ' sits flat in lib/alpineComponents/ as floor-<tab>.js');
    const key = f.match(/floor-([\w-]+)\.js$/)[1];
    const src = readFileSync(path.join(repoRoot, f), 'utf8');
    assert.match(src, new RegExp(`window\\.__floorParts[^\\n]*\\.${key} = true`), f + ' sets window.__floorParts.' + key);
    assert.ok(window.__floorParts[key], f + ' registered itself in the test window');
  }
});

test('a FLOOR_PARTS tab mounts on first show, not before', async () => {
  const { host, d } = await mount();
  const wasGH = window.GH;
  try {
    window.Matters = { list: async () => [{ id: 'm1', title: 'T', why: 'Why one', status: 'open', drafted: true, updated: '2026-12-15', releases: [{ edits: [1, 2] }] }],
                       href: () => '#docs', page: () => '#page', edits: () => null };
    // The tab reads through kits/matter-docket.js: the placement CSV (none
    // here, so the matter is unplaced) and then the held releases.
    window.GH = class { async get() { return { text: '' }; } };
    window.DocReleases = { list: async () => [] };
    window.WordCounts = { edits: () => [] };
    window.MatterDocket.clear();
    d._savedToken = () => 'token';
    d.openFloor('new'); await tick(3);
    const box = host.querySelector('[data-fab-floor-page="matters"]');
    assert.ok(box, 'the page box is on the track while another tab shows');
    assert.equal(box.querySelector('[data-fab-floor-part="matters"]'), null, 'not mounted before the tab is shown');
    d.openFloor('matters'); await tick(4); await new Promise(r => setTimeout(r, 20)); await tick(2);
    const part = box.querySelector('[data-fab-floor-part="matters"]');
    assert.ok(part, 'mounted once shown');
    await tick(3);
    assert.deepEqual([...part.querySelectorAll('[data-fab-matter]')].map(e => e.dataset.fabMatter), ['m1'], 'the part read and drew its rows');
    assert.ok(part.querySelector('[data-fab-matter-drafted]'), 'its markup came with it');
    d.openFloor('new'); await tick(2);
    assert.ok(box.querySelector('[data-fab-floor-part="matters"]'), 'stays mounted once shown');
  } finally { delete window.Matters; delete window.DocReleases; delete window.WordCounts; window.GH = wasGH; host.remove(); await tick(2); }
});

// A part that listens on the window takes its listeners off when it is
// destroyed: the panel may rebuild a tab's body, and each mount would
// otherwise leave another pair (floor-matters.js, popstate and hashchange).
test('a destroyed Matters part leaves no listener on the window', async () => {
  const live = new Map();
  const add = window.addEventListener, rm = window.removeEventListener;
  window.addEventListener = function (type, fn, o) { if (type === 'popstate' || type === 'hashchange') live.set(type + ':' + fnId(fn), (live.get(type + ':' + fnId(fn)) || 0) + 1); return add.call(this, type, fn, o); };
  window.removeEventListener = function (type, fn, o) { const k = type + ':' + fnId(fn); if (live.has(k)) { const n = live.get(k) - 1; if (n) live.set(k, n); else live.delete(k); } return rm.call(this, type, fn, o); };
  const ids = new WeakMap(); let next = 0;
  function fnId(fn) { if (!ids.has(fn)) ids.set(fn, ++next); return ids.get(fn); }
  const { host, d } = await mount();
  const before = new Set(live.keys());
  const wasGH = window.GH;
  try {
    window.Matters = { list: async () => [], href: () => '', page: () => '', edits: () => null };
    window.GH = class { async get() { return { text: '' }; } };
    window.DocReleases = { list: async () => [] };
    window.WordCounts = { edits: () => [] };
    window.MatterDocket.clear();
    d._savedToken = () => 'token';
    d.openFloor('matters'); await tick(4); await new Promise(r => setTimeout(r, 20)); await tick(2);
    assert.ok(host.querySelector('[data-fab-floor-part="matters"]'), 'the part mounted');
    const mine = [...live.keys()].filter(k => !before.has(k));
    assert.ok(mine.length, 'the mounted part listens on the window');
    host.remove(); await tick(3);
    assert.deepEqual(mine.filter(k => live.has(k)), [], 'removing the panel takes the part\'s listeners off');
  } finally {
    window.addEventListener = add; window.removeEventListener = rm;
    delete window.Matters; delete window.DocReleases; delete window.WordCounts; window.GH = wasGH; host.remove(); await tick(2);
  }
});

// The docket row's copy button (as the Docs view's Held list has it) puts a
// plain-text reference to the matter's held edits on the clipboard, and the
// tap neither shows the matter nor opens a tip.
test('a docket row copies a reference to its held edits without showing the matter', async () => {
  const { host, d } = await mount();
  const wasGH = window.GH, wasCopy = window.copy;
  const copied = [];
  try {
    window.copy = (t) => copied.push(t);
    window.Matters = { list: async () => [{ id: 'm1', title: 'Say what a hold is', why: 'Why', status: 'open', updated: '2026-12-15',
                                            releases: [{ id: 'r-a' }, { id: 'r-b' }] }],
                       href: () => '#docs', page: () => 'https://x.test/matter#id=m1', edits: () => null };
    window.GH = class { async get() { return { text: '' }; } };
    window.DocReleases = { list: async () => [
      { id: 'r-a', status: 'held', file: 'mehrlander/web-tools:docs/a.md' },
      { id: 'r-b', status: 'held', new: true, file: 'mehrlander/web-tools:docs/b.md' },
    ], href: (r) => 'https://x.test/docs#rel=' + r.id };
    window.WordCounts = { edits: () => [{ edit: 1, added: 2, removed: 1 }] };
    window.MatterDocket.clear();
    d._savedToken = () => 'token';
    let shown = 0; d.recentGoPage = () => { shown++; };
    d.openFloor('matters'); await tick(4); await new Promise(r => setTimeout(r, 20)); await tick(4);
    const part = host.querySelector('[data-fab-floor-part="matters"]');
    const btn = part.querySelector('[data-fab-matter="m1"] [data-fab-matter-copy]');
    assert.ok(btn, 'the row has a copy button');
    assert.equal(btn.tagName, 'BUTTON');
    assert.equal(btn.getAttribute('data-title-tip'), 'Copy reference to these edits');
    btn.click(); await tick(2);
    assert.deepEqual(copied, ['Say what a hold is\nhttps://x.test/matter#id=m1\n'
      + '- mehrlander/web-tools:docs/a.md · r-a · https://x.test/docs#rel=r-a\n'
      + '- mehrlander/web-tools:docs/b.md (new document) · r-b · https://x.test/docs#rel=r-b']);
    assert.equal(shown, 0, 'the tap does not show the matter');
    assert.ok(btn.querySelector('i').classList.contains('ph-check'), 'the button shows it copied');
    assert.equal(btn.getAttribute('data-title-tip'), 'Copied');
  } finally { window.copy = wasCopy; delete window.Matters; delete window.DocReleases; delete window.WordCounts; window.GH = wasGH; host.remove(); await tick(2); }
});

// A group (matters whose edits sit in one hold) says what they share,
// not that they land together: its link mark's tip names the documents.
test('a group of matters names the documents they share in its tip', async () => {
  const { host, d } = await mount();
  const wasGH = window.GH;
  try {
    window.Matters = { list: async () => [
        { id: 'm1', title: 'One', why: 'W', status: 'open', updated: '2026-12-15', releases: [{ id: 'r-a', edits: [1] }] },
        { id: 'm2', title: 'Two', why: 'W', status: 'open', updated: '2026-12-14', releases: [{ id: 'r-a', edits: [2] }] }],
      href: () => '#docs', page: () => '#page', edits: (m, rid) => m.releases.find((x) => x.id === rid)?.edits ?? null };
    window.GH = class { async get() { return { text: '' }; } };
    window.DocReleases = { list: async () => [{ id: 'r-a', status: 'held', file: 'mehrlander/web-tools:skills/find-session/SKILL.md' }], href: (r) => '#rel=' + r.id };
    window.WordCounts = { edits: () => [{ edit: 1, added: 1, removed: 0 }, { edit: 2, added: 1, removed: 0 }] };
    window.MatterDocket.clear();
    d._savedToken = () => 'token';
    d.openFloor('matters'); await tick(4); await new Promise(r => setTimeout(r, 20)); await tick(4);
    const mark = host.querySelector('[data-fab-matter-group] [data-fab-matter-holds]');
    assert.ok(mark, 'the two matters sit in one group');
    assert.equal(mark.getAttribute('data-title-tip'), '2 matters have edits held on the same document: find-session skill');
    const part = Alpine.$data(host.querySelector('[data-fab-floor-part="matters"]'));
    assert.equal(part.mattersGroupTip({ items: [1, 2], shared: [1, 2, 3, 4], docs: ['a', 'b', 'c', 'd'] }), '2 matters have edits held on the same documents: 4 documents', 'a count past three names');
  } finally { delete window.Matters; delete window.DocReleases; delete window.WordCounts; window.GH = wasGH; host.remove(); await tick(2); }
});

test('a page that cannot load the file says so in the box', async () => {
  const { host, d } = await mount();
  const was = window.__floorParts.matters;
  try {
    delete window.__floorParts.matters;
    d.openFloor('matters'); await tick(4);
    const box = host.querySelector('[data-fab-floor-page="matters"]');
    assert.equal(box.querySelector('[data-fab-floor-part="matters"]'), null);
    assert.match(box.querySelector('[data-fab-floor-part-loading]').textContent, /could not be loaded/);
  } finally { window.__floorParts.matters = was; host.remove(); await tick(2); }
});
