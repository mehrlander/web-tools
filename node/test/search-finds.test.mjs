// alpineComponents/search-view.js, its Finds tab: the owner's finds log
// (web-tools-private lists/finds.json) as a list and a detail. A bare arrival
// lands on it and reads the log from the registry; the rows run newest first,
// each the find's title and a flair of one icon per kind of hit, with nothing
// that expands; the detail lists the hits, and the hit picked shows its
// content in the pane below (a session in the session reader, a GitHub file
// in the shared viewer, anything else as a link out); and the address names
// the find and the hit. GH and the session reader are stubbed. No pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body><div id="sv" x-data="searchView()"></div></body></html>`,
});
window.TOKEN = 'tkn';
window.esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const SESSION = 'https://mehrlander.github.io/web-tools/pages/session.html#id=';
const FINDS = { title: 'Finds', icon: 'binoculars', capabilities: ['asked'], items: [
  { id: 'f-old', text: 'An old find with only a note', note: 'The [acronym session](https://example.com/s), *landed*',
    found: 'landed', session: '5b1e176c', created_at: '2026-10-20T18:02:08.104Z', ask: 'Did it land?' },
  { id: 'f-new', text: 'Dropping links onto the app', found: 'landed', session: 'a5dce315',
    asked: { title: 'Search and App Finder', standing: 'Search' },
    created_at: '2026-12-02T22:04:34.000Z', ask: 'Which session was working on drag and drop of links?',
    hits: [
      { kind: 'file', url: 'https://github.com/mehrlander/web-tools/blob/main/lib/kits/lists.js' },
      { kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1705', title: 'Open a dropped link in place' },
      { kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/1711', title: 'Take a link dropped on a framed page' },
      { kind: 'session', url: SESSION + '39b6c9ca', title: 'Content session', glyph: '🖋️' },
    ] },
  { id: 'f-mid', text: 'Areas recast as concerns', found: 'chat', session: 'a5dce315',
    created_at: '2026-12-01T22:58:52.000Z', ask: 'Which session looked at areas?',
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
window.__shell = shell;

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/repo-address.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/viewer.js',
  'lib/alpineComponents/ref-picker.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/search-view.js',
]);
// The session reader, recorded rather than rendered: what is checked is what
// the tab hands it.
const BRIEFS = [];
Alpine.data('sessionBrief', (o) => ({ init() { BRIEFS.push({ ...o }); } }));

const root = window.document.getElementById('sv');
const data = Alpine.$data(root);
const $ = (sel) => root.querySelector(sel);
const $$ = (sel) => [...root.querySelectorAll(sel)];

test('a bare arrival opens Finds and reads the log from the registry, newest first', async () => {
  await until(() => data.finds.length, 'the finds');
  assert.equal(data.tab, 'finds');
  assert.deepEqual(FETCHED[0], { repo: 'me/registry', ref: 'main', path: 'lists/finds.json' });
  assert.deepEqual([...data.finds.map(f => f.id)], ['f-new', 'f-mid', 'f-old']);
  assert.equal($('[data-search-tab]').style.display, 'none', 'the four modes wait under Search');
  assert.equal($('[data-finds]').getAttribute('data-pattern'), 'list-detail');
});

test('a row is its title and its flair: one icon per kind of hit, a count past one, where it stands, the day', async () => {
  await until(() => $('[data-find="f-new"] [data-flair="pr"]'), 'the flair');
  const row = $('[data-find="f-new"]');
  assert.equal(row.querySelector('[data-part="title"]').textContent, 'Dropping links onto the app');
  assert.deepEqual([...row.querySelectorAll('[data-flair]')].map(e => e.dataset.flair), ['session', 'pr', 'file']);
  assert.equal(row.querySelector('[data-flair="pr"]').textContent.trim(), '2');
  assert.ok(row.querySelector('[data-flair="pr"] i.ph-git-merge'));
  assert.ok(row.querySelector('[data-part="found"]').className.includes('ph-check-circle'));
  assert.match(row.querySelector('[data-part="meta"]').textContent, /^\d\d\/\d\d$/);
  // Nothing in a row expands, clamps or sets the ask or a note in italics.
  for (const r of $$('[data-find]')) {
    assert.equal(r.querySelector('.italic, .line-clamp-2, [data-part="note"], [data-part="ask"]'), null, r.dataset.find);
  }
});

test('the newest find opens with its first hit, a GitHub file, read into the shared viewer', async () => {
  assert.equal(data.findId, 'f-new');
  assert.equal(data.hitN, 1);
  await until(() => FETCHED.some(f => f.path === 'lib/kits/lists.js'), 'the file read');
  assert.deepEqual(FETCHED.find(f => f.path === 'lib/kits/lists.js'), { repo: 'mehrlander/web-tools', ref: 'main', path: 'lib/kits/lists.js' });
  assert.equal($('[data-part="pane"]').dataset.pane, 'file');
  const detail = $('[data-part="detail"]');
  assert.equal(detail.querySelector('h3').textContent, 'Dropping links onto the app');
  const ask = detail.querySelector('[data-part="ask"]');
  assert.equal(ask.textContent, 'Which session was working on drag and drop of links?');
  assert.ok(!ask.className.includes('italic') && !ask.className.includes('line-clamp'));
  const where = detail.querySelector('[data-part="asked-in"]');
  assert.equal(where.getAttribute('href'), SESSION + 'a5dce315');
  assert.match(where.textContent, /Search standing session: Search and App Finder/);
});

test('each hit row is drawn by kind: a path in code, a PR by repo#n, a session by its glyph', async () => {
  const rows = $$('[data-part="hits"] [data-hit]');
  assert.equal(rows.length, 4);
  const lead = (r) => r.querySelector('[data-part="lead"]');
  assert.equal(lead(rows[0]).textContent, 'lib/kits/lists.js');
  assert.ok(lead(rows[0]).className.includes('font-mono'));
  assert.equal(lead(rows[1]).textContent, 'web-tools#1705');
  assert.match(rows[1].textContent, /Open a dropped link in place/);
  assert.match(rows[3].textContent, /🖋️/);
  assert.match(rows[3].textContent, /Content session/);
  assert.equal(rows[1].querySelector('a').getAttribute('href'), 'https://github.com/mehrlander/web-tools/pull/1705');
});

test('a PR hit shows a link out in the pane, saying what it opens', async () => {
  data.pickHit(2);
  await until(() => $('[data-part="pane"]').dataset.pane === 'link', 'the link pane');
  const out = $('[data-part="link-out"]');
  assert.equal(out.getAttribute('href'), 'https://github.com/mehrlander/web-tools/pull/1705');
  assert.equal(out.textContent.trim(), 'Open the pull request on GitHub in a new tab');
  assert.equal(shell.searchSeed.tab, 'finds');
  assert.equal(shell.searchSeed.find, 'f-new');
  assert.equal(shell.searchSeed.hit, 2);
});

test('a session hit mounts the session reader on its record, framed by the hit row', async () => {
  BRIEFS.length = 0;
  data.pickHit(4);
  await until(() => BRIEFS.length, 'the reader');
  assert.equal(BRIEFS[0].id, '39b6c9ca');
  assert.equal(BRIEFS[0].repo, 'me/registry');
  assert.equal(BRIEFS[0].framed, true);
  data.pickHit(2);
  await until(() => !$('[data-part="pane"] [x-ref="findSession"]').children.length, 'the reader dropped');
});

test('a find with no hits shows its note as plain Markdown, nothing in italics', async () => {
  data.pickFind('f-old');
  await until(() => data.findId === 'f-old', 'the old find');
  assert.equal(data.hitN, 0);
  const note = await until(() => $('[data-part="detail"] [data-part="note"] a'), 'the note link');
  assert.equal(note.getAttribute('href'), 'https://example.com/s');
  assert.equal($('[data-part="detail"] [data-part="note"] em'), null);
  assert.equal(shell.searchSeed.find, 'f-old');
  assert.equal(shell.searchSeed.hit, 0);
});

test('an address naming a find and a hit opens them; one carrying a search opens Search', async () => {
  BRIEFS.length = 0;
  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { tab: 'finds', find: 'f-mid', hit: '1' } }));
  await until(() => data.findId === 'f-mid' && BRIEFS.length, 'the find and its session');
  assert.equal(BRIEFS[0].id, '8873f981');

  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { tab: 'finds', find: 'no-such-find' } }));
  await until(() => data.findId === 'f-new', 'the newest, for a find the log does not hold');

  window.document.dispatchEvent(new window.CustomEvent('web-tools:search-seed',
    { detail: { q: '', mode: 'chats' } }));
  await until(() => data.tab === 'search', 'the Search tab');
  assert.equal(data.mode, 'chats');
  await until(() => $('[data-finds]').style.display === 'none', 'Finds hidden under Search');
  data.setTab('finds');
  assert.equal(data.tab, 'finds');
  assert.equal(shell.searchSeed.tab, 'finds');
});
