// alpineComponents/here-view.js: This browser's Page tab, which lists what the
// page a courier bookmark opened this window from keeps in its own storage.
// The courier link (window.__courier, kits/stage-errands.js courierLink) is stood in for by
// running the code it is handed against this window's own storage, exactly as
// the bookmark would run it on the page: so the list below is filled by the
// real kits/page-storage.js, and only the postMessage hop is skipped.

import { indexedDB as fakeIDB } from 'fake-indexeddb';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, repoRoot, until } from './bootstrap.mjs';

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body><div id="h" x-data="hereView()"></div></body></html>`,
  url: 'https://shop.example/catalog',
});
window.indexedDB = fakeIDB;
window.CSS = { escape: (v) => String(v).replace(/["\\]/g, '\\$&') };   // jsdom has no CSS namespace
window.fetch = async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) });
window.localStorage.setItem('cart', JSON.stringify({ n: 2 }));
window.localStorage.setItem('theme', 'dark');
await new Promise((res, rej) => {
  const r = fakeIDB.open('shop', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' }).put({ id: 7, name: 'lamp' });
  r.onsuccess = () => { r.result.close(); res(); };
  r.onerror = () => rej(r.error);
});

const asked = [];
window.__app = { hereTab: 'page', hereItem: '', hereNext: '', authFail: null, courierHost: 'shop.example', syncUrl() {} };
window.__courier = {
  host: 'shop.example',
  ask: async (code, request) => { asked.push(request); return new window.Function('ctx', code)({ errand: request }); },
};
window.gh = {
  async load(p) {
    if (p === 'kits/page-storage.js') new window.Function(readFileSync(path.join(repoRoot, 'lib', p), 'utf8'))();
  },
};

const Alpine = await startAlpine(window, ['lib/kits/browser-kind.js', 'lib/alpineComponents/here-view.js']);
const data = Alpine.$data(window.document.getElementById('h'));
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
// Objects made in the window realm carry its prototypes, which strict equality
// compares; the assertions are about values.
const plain = (v) => JSON.parse(JSON.stringify(v));
const listGone = () => window.document.querySelector('[x-ref="list"]').style.display === 'none';
await settle();

test('opened on the Page tab, the list is the page\'s storage, read through the courier', () => {
  assert.equal(data.source, 'page');
  assert.equal(data.srcHost, 'shop.example');
  assert.deepEqual(plain(asked[0]), { read: 'inventory' });
  assert.deepEqual(plain(data.lsRows.map(r => r.key)), ['cart', 'theme']);
  assert.ok(data.lsRows.every(r => r.owner === null), 'web-tools owner labels are not claimed for another site\'s keys');
  assert.deepEqual(plain(data.dbs.map(d => [d.name, d.stores.map(s => s.name + ':' + s.count)])), [['shop', ['items:1']]]);
  assert.deepEqual(plain(data.items.map(it => it.id)), ['ls:cart', 'ls:theme', 'idb:shop/items']);
  assert.equal(data.storageLine, 'shop.example', 'where the browser does not say whether it keeps the storage, the site is named');
  data.persisted = false;
  assert.equal(data.storageLine, 'Not persistent');
});

test('a card asks the page for its value or its records', async () => {
  const cart = await data.itemContent(data.items[0]);
  assert.deepEqual(plain(cart), { name: 'cart.json', content: JSON.stringify({ n: 2 }, null, 2) });
  const items = await data.itemContent(data.items[2]);
  assert.equal(items.name, 'shop.items.json');
  assert.deepEqual(JSON.parse(items.content), [{ id: 7, name: 'lamp' }]);
  assert.deepEqual(plain(asked.slice(1)), [{ read: 'ls', key: 'cart' }, { read: 'store', db: 'shop', store: 'items' }]);
});

test('another site\'s keys never take a web-tools owner label, and same-named stores in two databases stay apart', async () => {
  window.localStorage.setItem('diffTool.v2', '1');
  window.localStorage.setItem('visits', '1');
  await new Promise((res, rej) => {
    const r = fakeIDB.open('shop2', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' }).put({ id: 9, name: 'desk' });
    r.onsuccess = () => { r.result.close(); res(); };
    r.onerror = () => rej(r.error);
  });
  try {
    await data.loadPage();
    await settle();
    const owned = data.lsRows.filter(r => r.key === 'diffTool.v2' || r.key === 'visits');
    assert.equal(owned.length, 2);
    assert.ok(owned.every(r => r.owner === null), 'a key that looks like web-tools\' own is still the page\'s');
    const one = await data.itemContent(data.items.find(it => it.id === 'idb:shop/items'));
    assert.deepEqual(JSON.parse(one.content), [{ id: 7, name: 'lamp' }]);
    const two = await data.itemContent(data.items.find(it => it.id === 'idb:shop2/items'));
    assert.deepEqual(JSON.parse(two.content), [{ id: 9, name: 'desk' }]);
    assert.deepEqual(plain(asked.at(-1)), { read: 'store', db: 'shop2', store: 'items' });
  } finally {
    window.localStorage.removeItem('diffTool.v2');
    window.localStorage.removeItem('visits');
    await new Promise(res => { const r = fakeIDB.deleteDatabase('shop2'); r.onsuccess = r.onerror = r.onblocked = () => res(); });
    await data.loadPage();
    await settle();
  }
});

test('a tab opened while the other is still being read keeps its own list, and a store that cannot be read says why', async () => {
  let go; const held = new Promise((r) => { go = r; }), noted = [];
  const idb = { databases: async () => { await held; return [{ name: 'mine' }]; }, storesDetail: async () => [{ name: 's', count: 1, keyPath: 'id' }],
    readEntries: async () => { throw new Error('blocked'); } };
  window.persistence = { idb }; window.__note = (e, about) => noted.push(about.why);
  const here = data.loadStorage();
  await data.loadPage();
  go(); await here;
  assert.deepEqual([data.source, ...plain(data.dbs.map((d) => d.name))], ['page', 'shop'], 'the late answer changes nothing');
  await data.loadStorage();
  const it = data.items.find((x) => x.id === 'idb:mine/s');
  assert.deepEqual(plain(await data.itemContent(it)), { name: 'mine · s.txt', content: 'Not readable: blocked' });
  assert.deepEqual(noted, ['mine · s is not shown']);
  idb.readEntries = async () => [{ key: 1, value: { id: 1 } }];
  assert.match((await data.itemContent(it)).content, /"id": 1/, 'and it is asked again');
  delete window.persistence;
  await data.loadPage(); await settle();
});

test('every database web-tools names has its line in the list of owners', () => {
  const lib = path.join(repoRoot, 'lib'), pages = path.join(repoRoot, 'pages');
  const files = [...readdirSync(lib, { recursive: true }).filter((f) => f.endsWith('.js')).map((f) => path.join(lib, f)), ...readdirSync(pages).filter((f) => f.endsWith('.html')).map((f) => path.join(pages, f))];
  const text = (f) => readFileSync(f, 'utf8'), all = [...files, path.join(repoRoot, 'app/index.html')].map(text).join('\n');
  const named = new Set([...all.matchAll(/(?:DB\w*|CACHE)\s*=\s*'(web-tools-[a-z-]+)'|(?:shaStore|open)\('(web-tools-[a-z-]+)'|'(web-tools-[a-z-]+)\.\w+\.'/g)].map((m) => m[1] || m[2] || m[3]));
  assert.ok(named.size > 5, [...named].join());
  const owned = text(path.join(lib, 'alpineComponents/here-view.js')).split('const IDB_OWNERS')[1].split('};')[0];
  // own way: a table of names, held against the code that opens the databases
  assert.deepEqual([...named].filter((n) => !owned.includes("'" + n + "'")), []);
});

test('a key heads under the file that writes it, not the one that reads it', () => {
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/here-view.js'), 'utf8').split('const LS_OWNERS = ')[1].split('];')[0] + ']';
  // own way: a table inside the component, held against the files it names
  const owners = new Function('APP', 'KIT', 'COMP', 'return ' + src)('app/index.html', 'lib/kits/', 'lib/alpineComponents/');
  const text = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
  for (const [re, , f] of owners) assert.match(text(f), /localStorage\??\.setItem\(|dragSplitter\(/, f + ' writes no key, for ' + re);
  const writes = (key) => owners.find(([re]) => re.test(key))[2];
  assert.deepEqual(['wt:defaultFilesAt:4', 'findPill:map', 'wt:recentSeen', 'wt-user-call-list-h', 'fab:ring', 'wt:fab-bottom-height:wide', 'wt:configWatermarks', 'links:o/r@main data/a.json', 'audit:edits'].map(writes),
    ['lib/kits/estate-sessions.js', 'lib/alpineComponents/find-pill.js', 'lib/kits/fab-new.js', 'lib/alpineComponents/user-call-form.js', 'lib/kits/fab-ring.js', 'lib/kits/fab-floor.js', 'lib/kits/shell-crawls.js', 'pages/links.html', 'pages/audit-render.html']);
});

test('with no page on the line the tab says how to get one, and lists nothing', async () => {
  const link = window.__courier;
  delete window.__courier;
  await data.loadPage();
  assert.equal(data.items.length, 0);
  assert.match(data.pageErr, /courier bookmark/);
  await until(listGone, 'the list goes with no page to list');
  window.__courier = link;
});

// Measured on github.com on 2026-10-15: its policy refuses the reader, and the
// list beneath the reason still said "localStorage none", a claim about storage
// nobody had read.
test('a page whose policy refuses the reader says so, and the list claims nothing', async () => {
  const link = window.__courier;
  window.__courier = { host: 'shop.example', ask: async () => { throw new window.Error(
    'EvalError: Refused to evaluate a string as JavaScript because \'unsafe-eval\' is not an allowed source of script'
    + ' in the following Content Security Policy directive: "script-src assets.example"'); } };
  await data.loadPage();
  await settle();
  assert.match(data.pageErr, /^shop\.example's Content Security Policy refuses code sent to the page/);
  assert.match(data.pageErr, /The browser said: EvalError/, 'the directive the browser named is kept');
  assert.equal(data.items.length, 0);
  await until(listGone, 'the list goes, so no section says "none"');
  window.__courier = link;
});

test('backHref resolves both in-app queries and sibling pages under pages/', () => {
  window.__app.hereNext = '?view=map&tab=skills';
  assert.equal(data.backHref, '/catalog?view=map&tab=skills');
  assert.equal(data.nextName, 'Map › Skills', 'the way back is named, not spelled as an address');
  window.__app.hereNext = 'pages/toss-render.html#gh=mehrlander/home@main:index.html';
  assert.equal(data.backHref, '../pages/toss-render.html#gh=mehrlander/home@main:index.html');
  assert.equal(data.nextName, 'Toss render');
  window.__app.hereNext = '';
});

test('a classic token accepted with no repo scope warns that private repos will answer 404', () => {
  data.saved = 'ghp_' + 'a'.repeat(32) + '1ysY';
  data.check = { state: 'ok', login: 'mehrlander', scopes: [], rateRem: 4999, rateLimit: 5000, error: '' };
  assert.equal(data.missingRepoScope, true);
  assert.equal(data.scopesLine, 'none');
  assert.equal(data.statusIcon, 'ph-warning text-warning');
  assert.equal(data.cause, 'no repo scope · private repos will answer 404');

  data.check = { state: 'ok', login: 'mehrlander', scopes: ['repo'], rateRem: 4999, rateLimit: 5000, error: '' };
  assert.equal(data.missingRepoScope, false);
  assert.equal(data.scopesLine, 'repo');
  assert.equal(data.statusIcon, 'ph-shield-check text-success');
  assert.equal(data.cause, '');
});

test('a token saved here or in another tab is checked without a reload, and Back opens its view in place', async () => {
  const was = { fetch: window.fetch, ghAuth: window.ghAuth }, asked = [], opened = [], NEW = 'ghp_' + 'n'.repeat(36);
  let saved = '';
  const says = () => window.dispatchEvent(new window.Event('web-tools:token-changed'));   // lib/gh-auth.js, for either
  window.ghAuth = { resolve: () => saved, meta: () => null, looksLikeToken: () => true, save: (t) => { saved = t; says(); return t; } };
  window.fetch = async (url, { headers }) => { asked.push(headers.Authorization); return { ok: true, status: 200, headers: { get: () => null }, json: async () => ({ login: 'someone' }) }; };
  Object.assign(window.__app, { hereNext: '?view=map', restoreFromUrl: () => opened.push(window.location.search) });
  try {
    data.tokenDraft = NEW;
    data.saveToken();
    await until(() => data.check.state === 'ok', 'the check of the new token');
    assert.deepEqual([asked, data.justSaved, data.tokenDraft], [['Bearer ' + NEW], true, '']);
    const back = [...window.document.querySelectorAll('a')].find((a) => /^Back to/.test(a.textContent.trim()));
    back.click();
    assert.deepEqual(opened, ['?view=map']);
  } finally { Object.assign(window, was); Object.assign(window.__app, { hereNext: '', restoreFromUrl: undefined }); }
});

test('mounts with no warnings or errors', () => {
  assert.deepEqual(problems, []);
});
