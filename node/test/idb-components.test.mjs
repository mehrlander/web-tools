// alpineComponents/idb-tree.js and idb-importer.js over a stand-in for
// kits/persistence.js: what each says of a database, a store or a write that
// failed, and that the importer writes what it says it wrote.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSettles, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow();
const fail = (m) => { throw new Error(m); }, wrote = [], noted = [];
const idb = {
  databases: async () => [{ name: 'shelf', version: 2 }, { name: 'locked', version: 1 }, { name: 'empty', version: 1 }],
  storesDetail: async (db) => db === 'locked' ? fail('open blocked') : db === 'empty' ? [] : [{ name: 'items', count: 3, keyPath: 'id' }, { name: 'torn', count: 1, keyPath: 'id' }],
  readAll: async (db, store) => store === 'torn' ? fail('data error') : [{ id: 1 }, { id: 2 }, { other: true }],
};
let full = false;
window.persistence = { idb, collection: () => ({ put: async (r) => { if (full && r.id === 2) fail('quota'); wrote.push(r.id); } }) };
window.dataShelf = { coerceShelfRecord: (r) => r, isShelfShaped: (r) => 'id' in r, describeRejection: () => 'no id' };
window.__note = (e, about) => noted.push(about.why);
window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
await startAlpine(window, ['lib/alpineComponents/idb-tree.js', 'lib/alpineComponents/idb-importer.js']);

test('the tree keeps a database it could not open, with why, and one with no stores', async () => {
  const { el, data } = await mount(window, 'idbTree()');
  await until(() => data.databases.length === 3 && !data.loading, 'the tree');
  const text = await readerSettles(el);
  assert.match(text, /locked\n[^]*Not opened: open blocked/); assert.match(text, /empty\n[^]*No stores/);
  assert.doesNotMatch(text, /No matches/);
  data.filter = 'item';
  assert.equal(data.visibleDBs.map((d) => d.name + ':' + d.stores.map((s) => s.name)).join(), 'shelf:items');
  data.filter = '';
  idb.databases = async () => fail('refused');
  await data.refresh();
  const said = await readerSettles(el);
  assert.match(said, /could not be listed: refused/); assert.doesNotMatch(said, /No databases on this origin/);
});

test('the importer says which step failed, and counts what was written apart from what was not', async () => {
  const { el, data } = await mount(window, "idbImporter({ target: 'dataShelf.items' })");
  await data.open();
  const says = async () => { const t = await readerSettles(el); return t; };
  assert.match(await says(), /could not be listed: refused/);
  await data.loadStores('locked'); assert.match(await says(), /locked could not be opened: open blocked/); assert.doesNotMatch(await says(), /No object stores/);
  await data.loadStores('shelf'); assert.match(await says(), /items\n3\nrecords/);
  await data.preview('torn'); assert.match(await says(), /torn could not be read: data error/); assert.doesNotMatch(await says(), /This store is empty|Found/);
  await data.preview('items'); assert.match(await says(), /Found\n3/);
  full = true; await data.doImport();
  assert.deepEqual([wrote, data.failed, data.result], [[1], true, 'Imported 1 record, skipped 1, 1 could not be written: quota.']);
  assert.ok(el.querySelector('[data-import-result]').classList.contains('alert-warning'));
  full = false; await data.doImport();
  assert.deepEqual([data.failed, data.result], [false, 'Imported 2 records, skipped 1.']);
  assert.ok(noted.includes('1 records were not imported'));
});
