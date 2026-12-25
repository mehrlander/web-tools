// alpineComponents/lists-view.js and app/index.html: the Lists view's tabs. Every
// list is a tab and one is open at a time; the open one is the shell's
// listsTab, stamped as &tab=, and the estate draws listOpen. Driven over a
// fake GH and a stubbed shell for the view's side; the shell's own row and
// navigations run through shell.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const REGISTRY = 'me/registry';
const gh = fakeGH();
// Put these files in the registry, in place of what a case before left there,
// and count what is asked from here on.
const seedFiles = (files) => {
  for (const k of Object.keys(gh.files)) delete gh.files[k];
  for (const [p, v] of Object.entries(files)) gh.files[REGISTRY + ':' + p] = v;
  for (const log of [gh.reads, gh.writes, gh.requests]) log.length = 0;
};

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
  listsTab: 'to-do',
  goListsTab(tab) { this.listsTab = tab; },
};

const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js',
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  'lib/kits/lists.js',
  'lib/kits/notes.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new gh.GH({ repo: REGISTRY });
const plain = (v) => JSON.parse(JSON.stringify(v));

async function seed(extra = {}) {
  window.__app.listsTab = 'to-do';
  data.createdNew = false;
  seedFiles({
    'lists/to-do.json': { items: [
      { id: 't1', text: 'flagged', urgent: true },
      { id: 't2', text: 'plain' },
      { id: 't3', text: 'finished', done: true },
    ] },
    'lists/snag.json': { items: [
      { id: 's1', text: 'a render failed headless', seen: ['2026-10-20'] },
      { id: 's2', text: 'a link opened the wrong tab', seen: ['2026-10-21'] },
    ] },
    'lists/useful-words.json': { title: 'Useful words and phrases', icon: 'book-open-text', items: [{ id: 'l1', text: 'appurtenance' }] },
    'lists/aphorisms.json': { title: 'Aphorisms', icon: 'quotes', items: [] },
    ...extra,
  });
  await data.loadTodos(reg());
  await data.loadSnags(reg());
  await data.loadCreatedLists(reg());
}

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('the tabs run To-do, Jot, Pin, Snag, Ping and Note, then the created lists by title', async () => {
  await seed();
  const tabs = plain(data.listTabs);
  assert.deepEqual(tabs.map(t => t.key), ['to-do', 'jot', 'pin', 'snag', 'ping', 'note', 'aphorisms', 'useful-words']);
  assert.deepEqual(tabs.filter(t => t.first).map(t => t.key), [], 'no hairline without a list a run writes');
  assert.equal(tabs.find(t => t.key === 'useful-words').count, 1);
  assert.equal(tabs.find(t => t.key === 'to-do').count, 2, 'To-do counts its open items');
  assert.equal(tabs.find(t => t.key === 'to-do').hot, 1, 'and carries how many are hot');
});

test('the lists a scheduled run writes follow a hairline, and a list that checks off counts its open items', async () => {
  await seed({
    'lists/log.json': { title: 'Asked', window: { rows: 2 }, items: [{ id: 'a', text: 'a' }, { id: 'b', text: 'b' }] },
    'lists/again.json': { title: 'Again', repeats_by: 'gemini', items: [] },
    'lists/seeds.json': { title: 'Seeds', capabilities: ['done'], items: [{ id: 'a', text: 'a', done: true }, { id: 'b', text: 'b' }] },
  });
  const tabs = plain(data.listTabs);
  assert.deepEqual(tabs.map(t => t.title).slice(6), ['Aphorisms', 'Seeds', 'Useful words and phrases', 'Again', 'Asked']);
  assert.deepEqual(tabs.filter(t => t.first).map(t => t.title), ['Again'], 'one hairline, before the first of them');
  assert.equal(tabs.find(t => t.title === 'Seeds').count, 1);
});

test('a key no list answers to opens To-do, but not while the created lists are still read', async () => {
  await seed();
  window.__app.listsTab = 'nope';
  assert.equal(data.listOpen, 'to-do');
  data.createdLoading = true;
  assert.equal(data.listOpen, 'nope', 'a link to a created list does not flash To-do first');
  data.createdLoading = false;
  window.__app.listsTab = 'aphorisms';
  assert.equal(data.listOpen, 'aphorisms');
  assert.equal(data.listIsCreated, true);
  assert.equal(data.createdList.title, 'Aphorisms');
});

test('a created list named like a built-in tab takes -list, and a hand-named file its slug', async () => {
  await seed({
    'lists/ping.json': { title: 'Ping', items: [] },
    'lists/My_Reading.json': { title: 'Reading', items: [] },
  });
  const keys = plain(data.listTabs.map(t => t.key));
  assert.ok(keys.includes('ping-list'));
  assert.equal(keys.filter(k => k === 'ping').length, 1, 'the built-in Ping keeps its key');
  assert.ok(keys.includes('my-reading'));
  window.__app.listsTab = 'my-reading';
  assert.equal(data.createdList.path, 'lists/My_Reading.json');
});

test("a row's note button opens the Note tab on that item", async () => {
  await seed();
  // The row has the button once the item has a note.
  data.noteItems = [{ id: 'n1', at: '2026-10-22T00:00:00Z', author: 'me', about: REGISTRY + ':lists/to-do.json#t2', text: 'a note' }];
  const button = await until(() => [...window.document.querySelectorAll('[data-title-tip="Notes about this item"]')]
    .find(b => b.textContent.trim() === '1' && b.style.display !== 'none'), 'the note button');
  button.click();
  assert.equal(window.__app.listsTab, 'note');
  assert.equal(data.noteAbout, REGISTRY + ':lists/to-do.json#t2');
});

test('picking a tab closes the new-list form', async () => {
  await seed();
  data.openCreatedNew();
  assert.equal(data.createdNew, true);
  data.goList('snag');
  assert.equal(data.createdNew, false);
  assert.equal(window.__app.listsTab, 'snag');
});

test("Snag's tab reads how many match while the add box filters", async () => {
  await seed();
  data.snagDraft = 'render';
  assert.equal(data.listTabs.find(t => t.key === 'snag').count, '1 of 2');
  data.snagDraft = '';
  assert.equal(data.listTabs.find(t => t.key === 'snag').count, 2);
});

// ── The shell's side: the route row and the two navigations ────────────────
const { shell } = makeShell();
shell.syncUrl = () => {};
const row = shell.VIEWS.find(v => v.key === 'lists');
const address = () => { const p = new URLSearchParams(); row.stamp.call(shell, p); return p.toString(); };

test('a Lists link opens the list it names, and the default stays out of the address', () => {
  row.open.call(shell, { tab: 'snag' });
  assert.deepEqual([shell.view, shell.listsTab, address()], ['lists', 'snag', 'tab=snag']);
  shell.goLists('to-do');
  assert.equal(address(), '');
});

test('the key is a slug, and a bare goLists keeps the open list', () => {
  for (const ok of ['to-do', 'snag', 'useful-words', 'ping-list']) { shell.goLists(ok); assert.equal(shell.listsTab, ok); }
  shell.goLists();
  assert.equal(shell.listsTab, 'ping-list');
  for (const bad of ['', 'Snag', '../x', 'a b', '-lead']) {
    shell.goLists('snag');
    shell.goListsTab(bad);
    assert.equal(shell.listsTab, 'snag', 'a tap on ' + JSON.stringify(bad));
    shell.goLists(bad);
    assert.equal(shell.listsTab, 'to-do', 'a link to ' + JSON.stringify(bad));
  }
});

test('a list that does not read says so in its tab', async () => {
  await seed();
  const FILES = { todo: 'lists/to-do.json', jot: 'lists/jot.json', pin: 'lists/pin.json', snag: 'lists/snag.json', note: 'notes/notes.jsonl' };
  const load = { todo: 'loadTodos', jot: 'loadJots', pin: 'loadPins', snag: 'loadSnags', note: 'loadNotes' };
  for (const [name, file] of Object.entries(FILES)) {
    gh.files[REGISTRY + ':' + file] = 500;
    window.__app.listsTab = name === 'todo' ? 'to-do' : name;
    await data[load[name]](reg());
    const said = window.document.querySelector(`[x-text="${name}Err"]`);
    await until(() => said.style.display !== 'none' && /^Load failed: /.test(said.textContent), 'the ' + name + ' list to say it was not read');
  }
});

test('a link by a renamed list\'s old file name opens it, by its header\'s formerly', async () => {
  await seed({ 'lists/invocations.json': { title: 'Invocations', formerly: ['lists/acronyms.json'], items: [] } });
  window.__app.listsTab = 'acronyms';
  assert.equal(data.listOpen, 'invocations');
  assert.equal(data.createdList.title, 'Invocations');
  window.__app.listsTab = 'nope';
  assert.equal(data.listOpen, 'to-do', 'a key no list ever had still opens To-do');
  assert.deepEqual(problems, [], 'and no case left an error behind');
});
