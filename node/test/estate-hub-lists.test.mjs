// alpineComponents/lists-view.js: the Lists view reads the hub's lists/ (the app's
// own repo, the shell's DEFAULT_REPO) beside the registry's, as web-tools keeps
// the house policies and the peeves there. What breaks without these: a hub
// list missing from the view, an edit to one written into the registry
// instead, a note about one of its items addressed to the registry, a
// proposed list that does not say so, and a rename that moves a file the
// builders read at its path. Driven over a fake GH that serves each repo its
// own files; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry', HUB = 'me/tools';

const gh = fakeGH();
const written = () => gh.writes.map(w => [w.repo, w.path]);
const reg = () => new gh.GH({ repo: REGISTRY });

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="listsView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: REGISTRY,
  DEFAULT_REPO: HUB,
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
  refreshConfigCache() {},
  refreshActivity() {},
  listsTab: 'to-do',
  goListsTab(tab) { this.listsTab = tab; },
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  'lib/kits/notes.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));

const plain = (v) => JSON.parse(JSON.stringify(v));

function seed() {
  gh.writes.length = 0;
  gh.files[`${REGISTRY}:lists/aphorisms.json`] = { title: 'Aphorisms', icon: 'quotes', items: [{ id: 'l1', text: 'Testing beats guessing.' }] };
  gh.files[`${HUB}:lists/house-policies.json`] = { title: 'House policies', icon: 'scales', edit: 'propose', show_id: true, id_prefix: 'h:', note: 'lead',
    items: [{ id: 'qualify', text: 'Qualified writing', group: 'Writing', note: 'Write clearly.' }] };
}

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('the hub\'s lists load beside the registry\'s, each tagged with its repo, in title order', async () => {
  seed();
  await data.loadCreatedLists(reg());
  assert.deepEqual(plain(data.createdLists.map(l => [l.path, l.repo])),
    [['lists/aphorisms.json', REGISTRY], ['lists/house-policies.json', HUB]]);
  assert.equal(data.createdErr, '');
});

test('a proposed list says so, and an edit to it is written to the hub', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.goList('house-policies');
  const list = data.createdList;
  assert.equal(data.listProposed(list), true);
  assert.equal(data.listProposed(data.createdLists[0]), false);
  assert.equal(data.listRepo(list), HUB);
  assert.match(data.listUrl(list.path, data.listRepo(list)), /me\/tools/);

  const it = list.items[0];
  data.startEdit(list, it);
  data.editDraft = 'Qualified writing (rule)';
  await data.commitEdit(it);
  assert.deepEqual(written(), [[HUB, 'lists/house-policies.json']]);
  const file = gh.writes[0].value;
  assert.equal(file.edit, 'propose', 'the header survives the write');
  assert.equal(file.items[0].group, 'Writing', 'an item key the pane does not know survives');
});

test('a note about a hub list\'s item names the hub, and finds its way back to the tab', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const list = data.createdLists.find(l => l.repo === HUB);
  const about = data.itemAbout(list.path, list.items[0], data.listRepo(list));
  assert.match(about, /^me\/tools:/);
  assert.equal(data.listTabOf(window.Notes.subject(about)), 'house-policies');
});

test('renaming a proposed list keeps its file where the builders read it', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.goList('house-policies');
  data.toggleCreatedSettings();
  data.createdSetTitle = 'Policies';
  await data.saveCreatedSettings();
  assert.deepEqual(written(), [[HUB, 'lists/house-policies.json']]);
  assert.equal(gh.writes[0].value.title, 'Policies');
});

test('a list whose header sets show_id labels each item with its prefixed id, and others show none', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const [aph, hp] = data.createdLists;
  assert.equal(data.createdIdLabel(hp, hp.items[0]), 'h:qualify');
  assert.equal(data.createdIdLabel(aph, aph.items[0]), '');
});

// Each repository's folder is its own read. The reader would see the hub's lists,
// or their own, gone from the tabs with nothing said.
test('a folder that cannot be read is named, and the other repository\'s lists stay', async () => {
  const refuse = (repo) => { gh.answers['contents/lists'] = (r) => r.repo === repo ? 403 : undefined; };
  try {
    seed(); refuse(HUB);
    await data.loadCreatedLists(reg());
    assert.deepEqual(plain(data.createdLists.map(l => l.path)), ['lists/aphorisms.json']);
    assert.deepEqual([data.createdErr, data.createdErrTip], ['Could not be read: lists in tools', 'lists in tools: GitHub refused the read (403)']);
    refuse(REGISTRY);
    await data.loadCreatedLists(reg());
    assert.deepEqual(plain(data.createdLists.map(l => l.path)), ['lists/house-policies.json']);
    assert.equal(data.createdErr, 'Could not be read: lists in registry');
  } finally { delete gh.answers['contents/lists']; }
  await data.loadCreatedLists(reg());
  assert.equal(data.createdErr, '');
});

test('To-do, Jot, Snag and Pin say a dropped connection or a server error, keep what is on screen, and stay quiet for a list not begun', async () => {
  const lists = [['loadTodos', 'todoErr', 'todoItems'], ['loadJots', 'jotErr', 'jotItems'], ['loadSnags', 'snagErr', 'snagItems'], ['loadPins', 'pinErr', 'pinItems']];
  for (const [load, err, items] of lists) {
    data[items] = [{ id: 'kept', text: 'on screen' }];
    for (const [status, said] of [[0, /^Load failed: .*Failed to fetch/], [500, /^Load failed: .*500/]]) {
      gh.answers['contents/lists/*'] = status;
      await data[load](reg());
      assert.match(data[err], said, load);
      assert.deepEqual(plain(data[items].map(i => i.id)), ['kept'], load);
    }
    delete gh.answers['contents/lists/*'];
    await data[load](reg());
    assert.equal(data[err], '', load);
  }
});
