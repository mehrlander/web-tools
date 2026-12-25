// alpineComponents/lists-view.js — logic tests for the estate Pin list: load
// (404 -> empty, real error -> surfaced), add (address gate, title default,
// draft handling, commit message), delete (the "Unpin" message), the grouped
// render order, and the open routing (extension = file, else folder). Also
// pins the storage path to lists/pin.json in the registry, beside the other
// two lists. Driven over a fake GitHub and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';

const gh = fakeGH({ answers: { '/user/repos': [] } });
const { files, writes } = gh;
const PIN = REGISTRY + '@main:lists/pin.json';
let NAV = [];      // every shell navigation: ['ensureBrowser'|'openFile'|'openFolder', ...args]

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="listsView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: REGISTRY,
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
  refreshConfigCache() {},
  refreshActivity() {},
  async ensureBrowser(repo, ref) { NAV.push(['ensureBrowser', repo, ref]); },
  async openFile(path) { NAV.push(['openFile', path]); },
  async openFolder(path) { NAV.push(['openFolder', path]); },
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  // openPin and pinGroups speak the estate's one addressing grammar through
  // the shared parser, so the suite loads it the way the pre-build does; the
  // add form's tap route mounts the shared path-picker lazily, so this suite
  // loads it too (the other estate suites never toggle it and stay clean).
  'lib/kits/repo-address.js',
  'lib/alpineComponents/path-picker.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new gh.GH({ repo: REGISTRY });

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('loadPins reads lists/pin.json; a missing file is an empty list, not an error', async () => {
  delete files[PIN];
  await data.loadPins(reg());
  assert.equal(data.pinItems.length, 0);
  assert.equal(data.pinErr, '');

  files[PIN] = { items: [{ id: 'p1', target: 'me/home:docs/a.md', title: 'A', created_at: '2026-08-07T10:00:00Z' }] };
  await data.loadPins(reg());
  assert.equal(data.pinItems.length, 1);
  assert.equal(data.pinItems[0].title, 'A');
});

test('a load that fails says so and leaves the pins on screen', async () => {
  files[PIN] = 500;
  await data.loadPins(reg());
  assert.equal(data.pinItems.length, 1);
  assert.match(data.pinErr, /^Load failed: .*500/);
});

test('addPin gates on the address grammar: a non-address stays in the draft, no save', async () => {
  delete files[PIN]; writes.length = 0;
  await data.loadPins(reg());
  data.pinDraft = 'not an address';
  await data.addPin();
  assert.equal(data.pinDraft, 'not an address');   // the fix is one edit away
  assert.equal(data.pinItems.length, 0);
  assert.equal(writes.length, 0);
  assert.match(data.pinErr, /Not an address/);
});

test('addPin stores {id, target, title, created_at}, defaults the title from the path, and saves with a Pin message', async () => {
  writes.length = 0;
  data.pinDraft = '  me/home:chron/2026/08/2026-08-07-merge-methods.md  ';
  data.pinTitle = '';
  await data.addPin();
  assert.equal(data.pinDraft, '');
  assert.equal(data.pinErr, '');
  assert.equal(data.pinItems.length, 1);
  const it = data.pinItems[0];
  assert.equal(it.target, 'me/home:chron/2026/08/2026-08-07-merge-methods.md');
  assert.equal(it.title, '2026-08-07-merge-methods.md');   // path's last segment
  assert.ok(it.id && it.created_at);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].repo, REGISTRY);
  assert.equal(writes[0].path, 'lists/pin.json');          // authored content lives under lists/
  assert.match(writes[0].message, /^Pin "2026-08-07-merge-methods\.md" via Web Tools$/);
  assert.deepEqual(writes[0].value.items, JSON.parse(JSON.stringify(data.pinItems)));
});

test('a typed title wins over the path default', async () => {
  writes.length = 0;
  data.pinDraft = 'me/home@work:notes/';
  data.pinTitle = '  Notes  ';
  await data.addPin();
  const it = data.pinItems.at(-1);
  assert.equal(it.title, 'Notes');
  assert.match(writes[0].message, /^Pin "Notes" via Web Tools$/);
});

test('pinGroups keeps authored order, groups by group with the repo short name as fallback', () => {
  data.pinItems = [
    { id: 'a', target: 'me/home:x/one.md', title: 'One', group: 'Git' },
    { id: 'b', target: 'me/tools:y/two.md', title: 'Two' },
    { id: 'c', target: 'me/home:x/three.md', title: 'Three', group: 'Git' },
  ];
  const g = data.pinGroups;
  assert.deepEqual([...g.map(x => x.label)], ['Git', 'tools']);
  assert.deepEqual([...g[0].items.map(i => i.id)], ['a', 'c']);
  assert.deepEqual([...g[1].items.map(i => i.id)], ['b']);
});

test('openPin routes like the sidebar Pinned block: extension opens a file, no extension the folder', async () => {
  NAV = [];
  await data.openPin({ target: 'me/home@work:docs/a.md' });
  await data.openPin({ target: 'me/home:projects/budget/' });
  assert.deepEqual(NAV, [
    ['ensureBrowser', 'me/home', 'work'],
    ['openFile', 'docs/a.md'],
    ['ensureBrowser', 'me/home', ''],
    ['openFolder', 'projects/budget/'],
  ]);
});

test('a pick fills the draft with the formatted address and never saves on its own', async () => {
  writes.length = 0;
  data.pinDraft = ''; data.pinErr = 'stale error';
  data.pinPicked({ repo: 'me/home', ref: 'work', path: 'docs/a.md' });
  assert.equal(data.pinDraft, 'me/home@work:docs/a.md');
  assert.equal(data.pinErr, '');            // a pick clears a stale gate error
  assert.equal(writes.length, 0);            // commit stays with the + button
});

test('the picker panel mounts lazily on first toggle and opens', async () => {
  assert.equal(data.pinPickerWanted, false);
  assert.equal(data.pinPickerOpen, false);
  data.togglePinPicker();
  assert.equal(data.pinPickerWanted, true);
  await until(() => data.pinPickerOpen, 'the picker to mount and open');
});

test('a pick closes the picker and fills the draft without saving', () => {
  assert.equal(data.pinPickerOpen, true);
  writes.length = 0;
  data.pinPicked({ repo: 'me/home', path: 'a.md' });
  assert.equal(data.pinPickerOpen, false);
  assert.equal(data.pinDraft, 'me/home:a.md');
  assert.equal(writes.length, 0);
});

test('deletePin removes the item and saves with an Unpin message', async () => {
  files[PIN] = { items: [
    { id: 'a', target: 'me/home:x/one.md', title: 'One' },
    { id: 'b', target: 'me/tools:y/two.md', title: 'Two' },
  ] };
  await data.loadPins(reg());
  writes.length = 0;
  await data.deleteItem(data.PIN_PATH, data.pinItems[0]);
  assert.deepEqual([...data.pinItems.map(i => i.id)], ['b']);
  assert.equal(writes[0].path, 'lists/pin.json');
  assert.match(writes[0].message, /^Unpin "One" via Web Tools$/);
});
