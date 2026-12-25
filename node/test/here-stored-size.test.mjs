// alpineComponents/here-view.js with a browser that has stored a lot: every row
// asks which item is shown, so the list must be built once per reading and not
// once per ask. Asked per row, 2,500 keys took over a minute and 4 GB in
// Chrome, which ended the tab (2026-12-25).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const KEYS = 400;
const { window, problems } = makeWindow({
  html: '<!doctype html><html><body><div id="h" x-data="hereView()"></div></body></html>',
});
window.CSS = { escape: (v) => String(v).replace(/["\\]/g, '\\$&') };
window.fetch = async () => ({ ok: false, status: 503, headers: { get: () => null }, json: async () => ({}) });
for (let i = 0; i < KEYS; i++) window.localStorage.setItem('wt:prFiles:o/r#' + String(i).padStart(4, '0'), '[]');
window.__app = { view: 'here', hereTab: 'token', hereItem: '', hereNext: '', authFail: null, courierHost: '', syncUrl() {} };
window.gh = { async load() {} };

const Alpine = await startAlpine(window, ['lib/kits/browser-kind.js', 'lib/alpineComponents/here-view.js']);
window.__app = Alpine.reactive(window.__app);
const data = Alpine.$data(window.document.getElementById('h'));
const settle = async () => { for (let i = 0; i < 20; i++) await tick(); };
await settle();

test('the Token tab opens without reading what is stored', () => {
  assert.equal(data.lsRows.length, 0);
});

test('the list is built once for a reading, however many rows ask', async () => {
  await data.loadStorage();
  await settle();
  assert.equal(data.items.length, KEYS);
  assert.equal(data.items, data.items);
  const first = data.items;
  window.__app.hereItem = 'ls:wt:prFiles:o/r#0007';
  assert.equal(data.shownId, 'ls:wt:prFiles:o/r#0007');
  assert.equal(data.at, 7);
  assert.equal(data.items, first);
  await data.loadStorage();
  assert.notEqual(data.items, first, 'a new reading is a new list');
});

test('an address naming no stored item shows the first', () => {
  window.__app.hereItem = 'ls:gone';
  assert.equal(data.shownId, data.items[0].id);
  assert.equal(data.at, 0);
});

test('no warnings or errors', () => assert.deepEqual(problems.filter(Boolean), []));
