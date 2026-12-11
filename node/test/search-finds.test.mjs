// alpineComponents/search-view.js, its Finds tab: the owner's finds log
// (web-tools-private lists/finds.json) as a list read for recognition. A bare
// arrival lands on it and reads the log from the registry; the finds run
// newest first under a label for each month, each a short story: a tile and
// kind word for what was found, the cue with its key word in bold (its text
// where it has none) and its age, the ask as a two-line quote, up to three
// hits as named links out, and a foot with the seat, the day and where the
// answer stands. The cue opens the find's panel-tip, which holds every hit and
// the ask in full; and the address names the find. GH is stubbed. No pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="sv" x-data="searchView()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
window.matchMedia ??= () => ({ matches: false });

const SESSION = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
const FINDS = { title: 'Finds', icon: 'binoculars', capabilities: ['asked'], items: [
  { id: 'f-old', text: 'An old find with only a note', note: 'The [acronym session](https://example.com/s), *landed*',
    found: 'landed', session: '5b1e176c', created_at: '2026-10-20T18:02:08.104Z', ask: 'Did it land?' },
  { id: 'f-new', text: 'Dropping links onto the app', cue: '**Drag and drop** a link <in>',
    found: 'landed', session: 'a5dce315', asked: { title: 'Search and App Finder', standing: 'Search' },
    created_at: '2026-12-02T22:04:34.000Z', ask: 'Which session was working on drag and drop of links?',
    hits: [
      { kind: 'file', url: 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/lists.js' },
      { kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1705', title: 'Open a dropped link in place' },
      { kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1711', title: 'Take a link dropped on a framed page' },
      { kind: 'session', url: SESSION + '39b6c9ca', title: 'Content session', glyph: '🖋️' },
    ] },
  { id: 'f-mid', text: 'Areas recast as concerns', found: 'open', session: 'a5dce315',
    created_at: '2026-11-21T22:58:52.000Z', ask: 'Which session looked at areas?',
    hits: [{ kind: 'session', url: SESSION + '8873f981', title: 'Discovery session' }] },
] };

let FETCHED = [];
window.GH = class {
  constructor(conf) { this.repo = conf.repo; this.ref = conf.ref || ''; }
  async get(path) {
    FETCHED.push({ repo: this.repo, ref: this.ref, path });
    if (path === 'lists/finds.json') return { text: JSON.stringify(FINDS), sha: 'abc' };
    return { text: 'body of ' + path };
  }
};
window.EstateSearch = { reset() {}, clip: (t) => String(t || '') };

const shell = {
  REGISTRY_REPO: 'me/registry',
  estateRepos: [],
  searchSeed: null,
  syncUrl() {},
};
window.__app = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/repo-address.js',
  'lib/kits/lists.js',
  'lib/kits/panel-tip.js',
  'lib/alpineComponents/viewer.js',
  'lib/alpineComponents/ref-picker.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/search-view.js',
]);

const root = window.document.getElementById('sv');
const data = Alpine.$data(root);
const $ = (sel) => root.querySelector(sel);
const $$ = (sel) => [...root.querySelectorAll(sel)];
const row = (id) => $(`[data-find="${id}"]`);

test('a bare arrival opens Finds and reads the log from the registry, newest first, no find open', async () => {
  await until(() => data.finds.length, 'the finds');
  assert.equal(data.tab, 'finds');
  assert.deepEqual(FETCHED[0], { repo: 'me/registry', ref: 'main', path: 'lists/finds.json' });
  assert.deepEqual([...data.finds.map(f => f.id)], ['f-new', 'f-mid', 'f-old']);
  assert.equal($('[data-search-tab]').style.display, 'none', 'the four modes wait under Search');
  assert.equal($('[data-finds]').getAttribute('data-pattern'), 'list');
  assert.equal(data.findId, '');
  assert.equal(data.findTip, null);
  assert.equal(!!$('[data-finds]').querySelector('[data-part="detail"], [data-part="pane"]'), false, 'no detail pane');
});

test('a find leads with its cue, the key word bold and the rest escaped; a find with no cue shows its text', async () => {
  await until(() => row('f-new')?.querySelector('[data-part="cue"] strong'), 'the cue');
  const cue = row('f-new').querySelector('[data-part="cue"]');
  assert.equal(cue.tagName, 'BUTTON');
  assert.equal(cue.querySelector('strong').textContent, 'Drag and drop');
  assert.equal(cue.textContent, 'Drag and drop a link <in>');
  assert.equal(!!cue.querySelector('in'), false, 'markup in a cue is text');
  assert.equal(!!$('[data-finds] [data-part="image"]'), false, 'no memory image');
  assert.equal(row('f-old').querySelector('[data-part="cue"]').textContent, 'An old find with only a note');
  assert.equal(!!row('f-old').querySelector('[data-part="cue"] strong'), false);
  assert.equal($$('[data-finds] [data-find-mark], [data-finds] [data-part="lineup"], [data-concept]').length, 0, 'no marks, no style switch');
});

test('the story: a kind tile and word for what was found, the ask as a quote, up to three hits named, and a foot', async () => {
  const r = row('f-new');
  // The lead is the most concrete hit: a PR before a file or a session.
  assert.equal(r.querySelector('[data-part="kind"]').textContent, 'PR');
  assert.ok(r.querySelector('[data-part="tile"]').className.includes('bg-violet-100'));
  assert.ok(r.querySelector('[data-part="tile"] i').className.includes('ph-git-merge'));
  assert.equal(r.querySelector('[data-part="ago"]').textContent.length > 0, true);
  const ask = r.querySelector('[data-part="ask"]');
  assert.equal(ask.textContent, 'Which session was working on drag and drop of links?');
  assert.ok(ask.className.includes('line-clamp-2'));
  await until(() => r.querySelectorAll('[data-part="hit"]').length === 3, 'three hits');
  const hits = [...r.querySelectorAll('[data-part="hit"]')];
  // The lead hit first, then the rest in the order logged.
  assert.deepEqual(hits.map(h => h.dataset.kind), ['pr', 'file', 'pr']);
  assert.equal(hits[0].getAttribute('href'), 'https://github.com/mehrlander/web-tools/pull/1705');
  assert.match(hits[0].textContent, /web-tools#1705\s*Open a dropped link in place/);
  assert.match(hits[1].textContent, /lists\.js/);
  assert.equal(r.querySelector('[data-part="more"]').textContent, '+1');
  assert.equal(r.querySelector('[data-part="seat"]').textContent.trim(), 'Search');
  assert.match(r.querySelector('[data-part="day"]').textContent, /^Dec \d+$/);
  assert.match(r.querySelector('[data-part="found"]').textContent, /Landed/);
  assert.ok(row('f-mid').querySelector('[data-part="found"]').className.includes('text-amber-600'));
  // A find whose only hit is a session is a session; one with only a note
  // has its hits read back out of the note's links.
  assert.equal(row('f-mid').querySelector('[data-part="kind"]').textContent, 'Session');
  assert.equal(row('f-old').querySelector('[data-part="kind"]').textContent, 'Page');
  assert.equal(row('f-old').querySelector('[data-part="hit"]').getAttribute('href'), 'https://example.com/s');
  assert.equal(row('f-old').querySelector('[data-part="seat"]').textContent.trim(), 'Session 5b1e176c');
  assert.doesNotMatch(r.textContent, /f-\w+/);
});

test('a month label heads the first find of each month', async () => {
  const heads = $$('[data-part="month"]').filter(el => el.style.display !== 'none').map(el => el.textContent);
  assert.deepEqual(heads.map(h => h.replace(/ 2026$/, '')), ['December', 'November', 'October']);
});

test("the cue opens the find's panel pinned, every hit a link out, the ask in full; a second tap closes it", async () => {
  row('f-new').querySelector('[data-find-cue]').click();
  await until(() => data.findTip?.id === 'f-new', 'the panel');
  assert.equal(data.findId, 'f-new');
  assert.equal(shell.searchSeed.find, 'f-new');
  const tip = $('[data-find-tip]');
  await until(() => tip.querySelectorAll('[data-hit]').length === 4, 'the hits');
  const hits = [...tip.querySelectorAll('[data-hit]')];
  assert.equal(hits[1].getAttribute('href'), 'https://github.com/mehrlander/web-tools/pull/1705');
  assert.equal(hits[1].querySelector('[data-part="lead"]').textContent, 'web-tools#1705');
  assert.ok(hits[0].querySelector('[data-part="lead"]').className.includes('font-mono'));
  assert.match(hits[3].textContent, /🖋️/);
  assert.equal(tip.querySelector('[data-part="ask"]').textContent, 'Which session was working on drag and drop of links?');
  assert.match(tip.querySelector('[data-part="found"]').textContent, /Landed/);
  assert.equal(tip.querySelector('[data-part="asked-in"]').getAttribute('href'), SESSION + 'a5dce315');
  row('f-new').querySelector('[data-find-cue]').click();
  await until(() => data.findTip === null, 'a second tap closes it');
});

test('a resize closes the open panel without asking the window whether it is inside; a scroll inside it does not', async () => {
  const errors = [];
  const onErr = (e) => errors.push(e.error || e.message);
  window.addEventListener('error', onErr);
  row('f-mid').querySelector('[data-find-cue]').click();
  await until(() => data.findTip?.id === 'f-mid', 'the panel');
  $('[data-find-tip]').dispatchEvent(new window.Event('scroll'));
  assert.equal(data.findTip?.id, 'f-mid', 'a scroll inside the panel keeps it');
  window.dispatchEvent(new window.Event('resize'));
  await until(() => data.findTip === null, 'the resize closes it');
  window.removeEventListener('error', onErr);
  assert.deepEqual(errors, []);
});

test('a find with no hits shows its note in the panel, nothing in italics', async () => {
  row('f-old').querySelector('[data-find-cue]').click();
  await until(() => data.findTip?.id === 'f-old', 'the old find');
  const note = await until(() => $('[data-find-tip] [data-part="note"] a'), 'the note link');
  assert.equal(note.getAttribute('href'), 'https://example.com/s');
  assert.equal(!!$('[data-find-tip] [data-part="note"] em'), false);
  assert.equal(shell.searchSeed.find, 'f-old');
  data.closeFindTip();
});

test('an address naming a find marks it; one carrying a search opens Search', async () => {
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { tab: 'finds', find: 'f-mid' } }));
  await until(() => data.findId === 'f-mid', 'the find');
  assert.equal(shell.searchSeed.find, 'f-mid');

  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { tab: 'finds', find: 'no-such-find' } }));
  await until(() => data.findId === '', 'none, for a find the log does not hold');

  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { q: '', mode: 'chats' } }));
  await until(() => data.tab === 'search', 'the Search tab');
  assert.equal(data.mode, 'chats');
  await until(() => $('[data-finds]').style.display === 'none', 'Finds hidden under Search');
  data.setTab('finds');
  assert.equal(data.tab, 'finds');
  assert.equal(shell.searchSeed.tab, 'finds');
});

test('the two columns split by weight, and a month running over into the right one is labelled again there', async () => {
  const keep = data.finds;
  const day = (d) => ({ id: 'n' + d, text: 'November find ' + d, created_at: `2026-11-${String(d).padStart(2, '0')}T12:00:00Z` });
  data.finds = data.findRowsOf([1, 2, 3, 4, 5, 6].map(day));
  assert.equal(data.findCols.length, 2);
  assert.deepEqual([...data.findCols.map(c => c.rows.length)], [3, 3]);
  assert.equal(data.findCols[1].cont.replace(/ 2026$/, ''), 'November');
  await until(() => $$('[data-part="column"]').length === 2, 'two columns');
  const shown = () => $$('[data-part="month-cont"]').filter(el => el.style.display !== 'none');
  const cont = await until(() => shown().length && shown(), 'the continued label');
  assert.deepEqual(cont.map(el => el.textContent.replace(/ 2026,/, ',')), ['November, continued']);
  assert.ok(cont[0].className.includes('lg:block') && cont[0].className.includes('hidden'), 'labelled only where the columns stand side by side');

  // A right column that opens on a new month needs no second label.
  data.finds = data.findRowsOf([...[1, 2, 3].map(day), { id: 'd1', text: 'December find', created_at: '2026-12-01T12:00:00Z' }]);
  assert.deepEqual([...data.findCols.map(c => [...c.rows.map(r => r.id)])], [['d1', 'n3'], ['n2', 'n1']]);
  assert.equal(data.findCols[1].cont.replace(/ 2026$/, ''), 'November');
  data.finds = data.findRowsOf([{ id: 'd1', text: 'December find', created_at: '2026-12-01T12:00:00Z' }, day(3)]);
  assert.equal(data.findCols[1].cont, '');
  data.finds = keep;
});
