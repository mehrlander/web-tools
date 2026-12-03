// alpineComponents/estate.js — the Lists pane's created lists (kits/lists.js):
// load (titled files only, built-ins and the autocorrect table left out),
// add, edit, delete with undo, check-off, creating a list and changing its
// settings, and deleting only an empty one. Driven over a fake GH and a
// stubbed shell; no network, no pixels. Which created list is on screen is the
// Lists view's open tab, the shell's listsTab (estate-lists-tabs.test.mjs).

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';

const REGISTRY = 'me/registry';

let FILES = {};    // "<path>" -> file text served from the registry
let SAVES = [];    // every save: { path, value, message }
let DELS = [];

const notFound = () => Object.assign(new Error('404'), { status: 404 });

class FakeGH {
  static FRESH = { cache: 'no-store' };
  constructor(conf = {}) { this.repo = conf.repo || ''; this.ref = conf.ref || 'main'; }
  ago() { return 'recently'; }
  async repos() { return []; }
  async ls() { return []; }
  async get(name) {
    if (this.repo === REGISTRY && name in FILES) return { text: FILES[name] };
    throw notFound();
  }
  async req(path) {
    if (typeof path === 'string' && path.startsWith('/repos/'))
      return { default_branch: 'main', description: '', private: true, pushed_at: '' };
    if (path === 'contents/lists')
      return Object.keys(FILES).filter(f => f.startsWith('lists/')).map(f => ({ type: 'file', name: f.slice(6), path: f }));
    return {};
  }
  async save(path, value, message) {
    SAVES.push({ path, value, message });
    FILES[path] = JSON.stringify(value, null, 2);
    return {};
  }
  async del(path, message) { DELS.push({ path, message }); delete FILES[path]; return { deleted: true }; }
}

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="estate()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = FakeGH;
window.__shell = {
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

// vanilla-bundle for window.esc, which a row's note escapes (noteHtml).
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js',
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  'lib/kits/notes.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/estate.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new FakeGH({ repo: REGISTRY });
const json = (v) => JSON.stringify(v);
const saved = (p) => JSON.parse(FILES[p]);

// Arrays built in the jsdom realm are not deepEqual to this realm's under
// strict mode, so a value read back from the component is copied across first.
const plain = (v) => JSON.parse(JSON.stringify(v));

function seed() {
  SAVES = []; DELS = [];
  window.__shell.listsTab = 'aphorisms';
  data.createdNew = false;
  FILES = {
    'lists/to-do.json': json({ items: [] }),
    'lists/jot.json': json({ items: [] }),
    'lists/autocorrect.json': json({ note: 'find and replace', items: [{ from: 'a', to: 'b' }] }),
    'lists/useful-words.json': json({ title: 'Useful words and phrases', icon: 'book-open-text',
      items: [{ id: 'l1', text: 'appurtenance', note: 'something that belongs to a larger thing', created_at: '2026-10-17T00:00:00Z' }] }),
    'lists/aphorisms.json': json({ title: 'Aphorisms', icon: 'quotes', kept: 'by hand',
      items: [{ id: 'l2', text: 'Testing beats guessing.', created_at: '2026-10-18T00:00:00Z' }] }),
  };
}

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('loadCreatedLists reads titled files only, sorted, and the open tab picks the one on screen', async () => {
  seed();
  await data.loadCreatedLists(reg());
  assert.deepEqual(plain(data.createdLists.map(l => l.path)), ['lists/aphorisms.json', 'lists/useful-words.json']);
  assert.equal(data.createdPick, 'lists/aphorisms.json');
  assert.equal(data.createdList.icon, 'quotes');
  assert.equal(data.createdErr, '');
  window.__shell.listsTab = 'useful-words';
  assert.equal(data.createdPick, 'lists/useful-words.json');
  window.__shell.listsTab = 'to-do';
  assert.equal(data.createdList, null, 'a built-in tab puts no created list on screen');
});

test('adding writes {id, text, note, created_at}, keeps the header, and clears the drafts', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.createdDraft = 'Reducing documentation is a virtue.';
  data.createdNoteDraft = 'A jot from 2026-08-31';
  await data.addToCreated();
  const file = saved('lists/aphorisms.json');
  assert.equal(file.kept, 'by hand', 'a key the pane does not know survives');
  const it = file.items[1];
  assert.match(it.id, /^l/);
  assert.equal(it.text, 'Reducing documentation is a virtue.');
  assert.equal(it.note, 'A jot from 2026-08-31');
  assert.ok(it.created_at);
  assert.equal(data.createdDraft, '');
  assert.equal(data.createdNoteDraft, '');
  assert.match(SAVES[0].message, /to Aphorisms via Web Tools$/);

  data.createdDraft = 'Without a note';
  await data.addToCreated();
  assert.ok(!('note' in saved('lists/aphorisms.json').items[2]), 'an empty note is absent, not empty');
});

test('a failed add puts both drafts back', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const real = FakeGH.prototype.save;
  FakeGH.prototype.save = async () => { throw new Error('conflict'); };
  try {
    data.createdDraft = 'kept';
    data.createdNoteDraft = 'also kept';
    await data.addToCreated();
    assert.equal(data.createdDraft, 'kept');
    assert.equal(data.createdNoteDraft, 'also kept');
  } finally { FakeGH.prototype.save = real; }
});

test('an edit rewrites text and note, a cleared note goes, and an unchanged edit writes nothing', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.goList(data.listKey(data.createdLists[1].path));
  const list = data.createdList, it = list.items[0];
  data.startCreatedEdit(it);
  await data.commitCreatedEdit(list, it);
  assert.equal(SAVES.length, 0, 'opening and closing an edit leaves no commit');

  data.startCreatedEdit(it);
  data.editDraft = 'appurtenance (n.)';
  data.editNote = '';
  await data.commitCreatedEdit(list, it);
  const row = saved('lists/useful-words.json').items[0];
  assert.equal(row.text, 'appurtenance (n.)');
  assert.ok(!('note' in row));
  assert.equal(data.editId, null);
});

test('a delete offers an undo that puts the item back', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const list = data.createdList;
  await data.deleteFromCreated(list, list.items[0]);
  assert.equal(saved('lists/aphorisms.json').items.length, 0);
  await data.takeUndo();
  assert.deepEqual(saved('lists/aphorisms.json').items.map(i => i.id), ['l2']);
});

test('check-off is off until the list turns it on, then done items sink below open ones', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const list = data.createdList;
  assert.equal(data.createdHas(list, 'done'), false);

  data.toggleCreatedSettings();
  data.createdSetDone = true;
  await data.saveCreatedSettings();
  assert.deepEqual(saved('lists/aphorisms.json').capabilities, ['done']);
  assert.equal(data.createdHas(list, 'done'), true);

  data.createdDraft = 'second';
  await data.addToCreated();
  await data.toggleCreatedDone(list, list.items[0]);
  let first = saved('lists/aphorisms.json').items[0];
  assert.equal(first.done, true);
  assert.ok(first.done_at);
  assert.deepEqual(plain(data.createdRows(list).map(i => i.text)), ['second', 'Testing beats guessing.']);

  await data.toggleCreatedDone(list, list.items[0]);
  first = saved('lists/aphorisms.json').items[0];
  assert.ok(!('done' in first) && !('done_at' in first), 'reopening removes both keys');

  data.toggleCreatedSettings();
  data.createdSetDone = false;
  await data.saveCreatedSettings();
  assert.ok(!('capabilities' in saved('lists/aphorisms.json')), 'turning the last one off removes the key');
});

test('kinds turn on with their chips, an edit tags an item, and a cleared kind goes', async () => {
  seed();
  await data.loadCreatedLists(reg());
  const list = data.createdList;
  data.toggleCreatedSettings();
  data.createdSetKind = true;
  data.createdSetKinds = 'Draft, draft, open question';
  await data.saveCreatedSettings();
  let file = saved('lists/aphorisms.json');
  assert.deepEqual(plain(file.capabilities), ['kind']);
  assert.deepEqual(plain(file.kinds), ['draft', 'open-question'], 'normalized and deduplicated');
  assert.deepEqual(plain(data.createdKinds(list)), ['draft', 'open-question']);

  const it = list.items[0];
  data.startCreatedEdit(it);
  data.editKind = 'draft';
  await data.commitCreatedEdit(list, it);
  assert.equal(saved('lists/aphorisms.json').items[0].kind, 'draft');

  data.startCreatedEdit(list.items[0]);
  assert.equal(data.editKind, 'draft', 'the edit opens on the item\u2019s kind');
  data.editKind = '';
  await data.commitCreatedEdit(list, list.items[0]);
  assert.ok(!('kind' in saved('lists/aphorisms.json').items[0]), 'a cleared kind removes the key');

  data.toggleCreatedSettings();
  assert.equal(data.createdSetKinds, 'draft, open-question');
  data.createdSetKind = false;
  data.createdSetKinds = '';
  await data.saveCreatedSettings();
  file = saved('lists/aphorisms.json');
  assert.ok(!('capabilities' in file) && !('kinds' in file), 'turning kinds off removes both keys');
});

test('a rename moves the file to the new title\u2019s name, and a taken name is refused', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.toggleCreatedSettings();
  data.createdSetTitle = 'Sayings';
  data.createdSetIcon = 'chat-centered-text';
  await data.saveCreatedSettings();
  assert.ok(!('lists/aphorisms.json' in FILES), 'the old file is gone');
  const file = saved('lists/sayings.json');
  assert.equal(file.title, 'Sayings');
  assert.equal(file.icon, 'chat-centered-text');
  assert.equal(file.kept, 'by hand', 'the header rides along');
  assert.deepEqual(plain(file.items.map(i => i.id)), ['l2']);
  assert.equal(data.createdList.path, 'lists/sayings.json');
  assert.equal(data.createdPick, 'lists/sayings.json');
  assert.equal(window.__shell.listsTab, 'sayings', 'the open tab follows the file');
  assert.match(SAVES.at(-1).message, /^Rename the list "Aphorisms" to "Sayings"/);
  assert.deepEqual(plain(data.createdLists.map(l => l.title)), ['Sayings', 'Useful words and phrases']);

  // A case change keeps the same file name, so it is an edit in place.
  const before = DELS.length;
  data.toggleCreatedSettings();
  data.createdSetTitle = 'SAYINGS';
  await data.saveCreatedSettings();
  assert.equal(DELS.length, before);
  assert.equal(saved('lists/sayings.json').title, 'SAYINGS');

  // A title whose file name another list holds writes nothing.
  const saves = SAVES.length;
  data.toggleCreatedSettings();
  data.createdSetTitle = 'Useful words';   // lists/useful-words.json in this fixture
  await data.saveCreatedSettings();
  assert.equal(SAVES.length, saves);
  assert.equal(saved('lists/sayings.json').title, 'SAYINGS');
});

test('creating a list writes a titled empty file and puts it on screen; a taken title is refused', async () => {
  seed();
  await data.loadCreatedLists(reg());
  data.openCreatedNew();
  data.createdNewTitle = 'Groceries';
  data.createdNewIcon = 'shopping-cart';
  await data.createList();
  assert.deepEqual(saved('lists/groceries.json'), { title: 'Groceries', icon: 'shopping-cart', items: [] });
  assert.equal(data.createdPick, 'lists/groceries.json');
  assert.equal(window.__shell.listsTab, 'groceries', 'the new list opens as its own tab');
  assert.equal(data.createdNew, false);

  const before = SAVES.length;
  data.openCreatedNew();
  data.createdNewTitle = 'Aphorisms';
  await data.createList();
  assert.equal(SAVES.length, before, 'nothing written over the existing list');
  assert.equal(data.createdNew, true, 'the form stays open on a refusal');
});

test('only an empty list can be deleted', async () => {
  seed();
  await data.loadCreatedLists(reg());
  await data.deleteCreatedList();
  assert.equal(DELS.length, 0);
  FILES['lists/empty.json'] = json({ title: 'Empty', items: [] });
  await data.loadCreatedLists(reg());
  data.goList('empty');
  await data.deleteCreatedList();
  assert.deepEqual(DELS.map(d => d.path), ['lists/empty.json']);
  assert.ok(!data.createdLists.some(l => l.path === 'lists/empty.json'));
  assert.equal(window.__shell.listsTab, 'aphorisms', 'the next created list opens in its place');
});

test('starting another edit commits an open created-list edit first', async () => {
  seed();
  FILES['lists/jot.json'] = json({ items: [{ id: 'j1', text: 'a jot', created_at: '2026-10-01T00:00:00Z' }] });
  await data.loadCreatedLists(reg());
  await data.loadJots(reg());
  const list = data.createdList, it = list.items[0];
  data.startCreatedEdit(it);
  data.editDraft = 'Testing beats guessing, usually.';
  data.startJotEdit(data.jotItems[0]);
  await new Promise(r => setTimeout(r, 0));
  assert.equal(saved('lists/aphorisms.json').items[0].text, 'Testing beats guessing, usually.');
  assert.equal(data.editId, 'j1');
  data.cancelEdit();
});

test('a note about a created-list item is labelled with the list and the item', async () => {
  seed();
  await data.loadCreatedLists(reg());
  assert.equal(data.aboutLabel(REGISTRY + ':lists/aphorisms.json#l2'), 'Aphorisms: Testing beats guessing.');
  assert.equal(data.aboutLabel(REGISTRY + ':lists/elsewhere.json#x'), REGISTRY + ':lists/elsewhere.json#x');
});

test('the jot writer keeps the file’s other top-level keys', async () => {
  seed();
  FILES['lists/jot.json'] = json({ owner: 'me', items: [] });
  data.jotDraft = 'an idea';
  await data.addJot();
  assert.equal(saved('lists/jot.json').owner, 'me');
  assert.equal(saved('lists/jot.json').items.length, 1);
});

// ── A row reads before it edits ──────────────────────────────────────────────
// The rows are real DOM here (estate() writes its own template). A tap on a
// row opens it for reading: the note runs in full and the pencil shows. It
// does not open the edit form, which only the pencil does.
const doc = window.document;
const settle = async () => { await Alpine.nextTick(); await new Promise(r => setTimeout(r, 30)); };
const rowOf = (text) => [...doc.querySelectorAll('[data-pattern="list"] > [data-part="item"]')]
  .find(el => el.textContent.includes(text));

test('a tap on a row opens it for reading, and only the pencil opens the edit form', async () => {
  seed();
  FILES['lists/aphorisms.json'] = json({ title: 'Aphorisms', icon: 'quotes', items: [
    { id: 'l2', text: 'Testing beats guessing.', note: 'Run the check.', created_at: '2026-10-18T00:00:00Z' },
    { id: 'l3', text: 'Reducing documentation is a virtue.', created_at: '2026-10-19T00:00:00Z' },
  ] });
  window.__shell.view = 'lists';
  await data.loadCreatedLists(reg());
  data.goList('aphorisms');
  await settle();

  const row = rowOf('Testing beats guessing.');
  assert.ok(row, 'the row rendered');
  const note = row.querySelector('[data-part="note"]');
  assert.ok(note.className.includes('line-clamp-2'), 'a closed row clamps its note');
  assert.equal(row.querySelector('i.ph-quotes'), null, 'no icon column repeating the tab');

  row.querySelector('[data-part="read"] p').click();
  await settle();
  assert.equal(data.editId, null, 'a tap does not edit');
  assert.equal(row.dataset.open, 'true');
  assert.ok(!row.querySelector('[data-part="note"]').className.includes('line-clamp-2'), 'an open row shows the whole note');
  assert.ok(!row.querySelector('[data-part="edit"]').className.includes('hover:none'), 'the pencil shows on a touch screen once the row is open');

  rowOf('Reducing documentation').querySelector('[data-part="read"] p').click();
  await settle();
  assert.equal(row.dataset.open, 'false', 'one row is open at a time');

  const other = rowOf('Reducing documentation');
  other.querySelector('[data-part="edit"]').click();
  await settle();
  assert.equal(data.editId, 'l3', 'the pencil opens the edit form');
  assert.ok(other.querySelector('textarea'));
  data.cancelEdit();
  data.leaveList();
  assert.equal(data.createdOpenId, '', 'leaving the list closes the open row');
});

test('a list that cites ids leads the text with the id, not a column of its own', async () => {
  seed();
  FILES['lists/peeves.json'] = json({ title: 'Peeves', icon: 'prohibit', show_id: true,
    items: [{ id: 'P01', text: 'Documentation bloat', note: 'Instructions growing.' }] });
  window.__shell.view = 'lists';
  await data.loadCreatedLists(reg());
  data.goList('peeves');
  // The stub shell's listsTab is not reactive, so the rows are drawn again by hand.
  data.createdLists = [...data.createdLists];
  await settle();
  const row = rowOf('Documentation bloat');
  const id = row.querySelector('[data-part="id"]');
  assert.equal(id.textContent, 'P01');
  assert.equal(id.parentElement.tagName, 'P', 'the id runs inside the title line');
});

// Finds (the asked capability): a row is the find, then one run of text that
// traces it, from the session it was asked in, through where what it sought
// stands, to the note naming what answered. Opening it adds the owner's words
// and the asking session's title.
test("an ask's row traces where it was asked to where its answer stands, and opening it shows the ask", async () => {
  seed();
  FILES['lists/finds.json'] = json({ title: 'Finds', icon: 'binoculars', capabilities: ['asked'], items: [
    { id: 'f1', text: 'Areas recast as concerns', note: '[Discovery session](https://example.com/s): an outline',
      found: 'chat', session: 'a5dce315', asked: { title: 'Search and App Finder', standing: 'Search' },
      created_at: '2026-12-01T22:58:52.000Z', ask: 'Which session looked at recasting areas as concerns?' },
    { id: 'f2', text: 'Session detail caption work', session: '28cc5a0f', asked: { title: 'Turn Detail Page' },
      created_at: '2026-11-28T19:03:45.239Z', ask: 'Can you find the sessions on the caption?', backfill: true },
  ] });
  window.__shell.view = 'lists';
  await data.loadCreatedLists(reg());
  data.goList('finds');
  data.createdLists = [...data.createdLists];
  await settle();

  const row = rowOf('Areas recast as concerns');
  const trace = row.querySelector('[data-part="trace"]');
  assert.ok(trace.className.includes('line-clamp-2'), 'a closed trace clamps');
  assert.equal(row.querySelectorAll('[data-part="note"]').length, 1, 'the note runs inside the trace, once');
  assert.ok(trace.querySelector('[data-part="note"] a[href="https://example.com/s"]'), 'its link survives');
  const asked = trace.querySelector('[data-part="asked"]');
  assert.ok(asked.querySelector('i.ph-armchair'), 'a standing session wears the armchair');
  assert.match(asked.textContent, /Search/);
  assert.match(asked.textContent, /\d\d\/\d\d/, 'and the day it was asked');
  assert.ok(trace.querySelector('[data-part="found"]').className.includes('ph-chat-circle-dots'));
  assert.equal(trace.querySelector('[data-part="found-label"]').style.display, 'none', 'a closed row with a note leaves the word to the icon');
  assert.equal(row.querySelector('[data-part="ask-detail"]').style.display, 'none');

  const unlogged = rowOf('Session detail caption work');
  const t2 = unlogged.querySelector('[data-part="trace"]');
  assert.ok(t2.querySelector('[data-part="asked"] i.ph-user-circle'));
  assert.doesNotMatch(t2.querySelector('[data-part="asked"]').textContent, /Turn Detail/, 'a title waits for the open row');
  assert.ok(t2.querySelector('[data-part="found"]').className.includes('ph-question'));
  assert.equal(t2.querySelector('[data-part="found-label"]').textContent, 'Not logged');

  row.querySelector('[data-part="read"] p').click();
  await settle();
  assert.equal(row.dataset.open, 'true');
  assert.equal(row.querySelector('[data-part="ask-detail"]').style.display, '');
  assert.equal(row.querySelector('[data-part="ask"]').textContent, '“Which session looked at recasting areas as concerns?”');
  const where = row.querySelector('[data-part="asked-in"]');
  assert.equal(where.getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/session.html#id=a5dce315');
  assert.match(where.textContent, /^Search standing session: Search and App Finder · /);
  assert.equal(row.querySelector('[data-part="found-label"]').textContent, 'In chat \u00b7', 'an open row names the state');
  data.leaveList();
});

// A find logged by finds.py carries `hits`, and its row draws them in place
// of the note: glyph by kind, the title as a link, five rows, then "+N more".
// Opening the row draws them all.
test("a find with hits draws one row per hit in place of its note", async () => {
  seed();
  const pr = (n) => ({ kind: 'pr', url: 'https://github.com/mehrlander/web-tools/pull/' + n });
  FILES['lists/finds.json'] = json({ title: 'Finds', icon: 'binoculars', capabilities: ['asked'], items: [
    { id: 'f3', text: 'Dropping links onto the app', note: 'derived from hits', found: 'landed', session: 'a5dce315',
      asked: { standing: 'Search' }, created_at: '2026-12-03T02:17:39.699Z', ask: 'Which session did link drop?',
      hits: [{ kind: 'session', url: 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca', title: 'Content standing session' },
             { kind: 'commit', url: 'https://github.com/mehrlander/web-tools/commit/208b1364652fb0b81b9cc3338f88b73ef1b6480f', title: 'drop' },
             pr(1), pr(2), pr(3), pr(4), pr(5)] },
  ] });
  window.__shell.view = 'lists';
  await data.loadCreatedLists(reg());
  data.goList('finds');
  data.createdLists = [...data.createdLists];
  await settle();

  const row = rowOf('Dropping links onto the app');
  assert.equal(row.querySelector('[data-part="note"]').style.display, 'none', 'the rows stand in for the note');
  assert.equal(row.querySelector('[data-part="found-label"]').textContent, 'Landed', 'the state is named, with no note to follow');
  const hits = () => [...row.querySelectorAll('[data-part="hit"]')];
  assert.equal(hits().length, 5);
  assert.equal(hits()[0].textContent.trim(), '💬Content standing session');
  assert.equal(hits()[0].querySelector('a').getAttribute('href'), 'https://mehrlander.github.io/web-tools/pages/session.html#id=39b6c9ca');
  const commit = hits()[1].querySelector('a');
  assert.equal(commit.textContent, '208b13646');
  assert.ok(commit.className.includes('font-mono'), 'a hash is set in code font');
  assert.equal(hits()[2].querySelector('a').textContent, 'web-tools#1');
  assert.equal(row.querySelector('[data-part="hits-more"]').textContent, '+2 more');

  row.querySelector('[data-part="read"] p').click();
  await settle();
  assert.equal(hits().length, 7, 'the open row draws every hit');
  assert.equal(row.querySelector('[data-part="hits-more"]').style.display, 'none');
  data.leaveList();
});

test('a list without the asked capability keeps its plain note and no trace', async () => {
  seed();
  FILES['lists/aphorisms.json'] = json({ title: 'Aphorisms', icon: 'quotes', items: [
    { id: 'l2', text: 'Testing beats guessing.', note: 'Run the check.', session: 'a5dce315', found: 'open' },
  ] });
  window.__shell.view = 'lists';
  await data.loadCreatedLists(reg());
  data.goList('aphorisms');
  data.createdLists = [...data.createdLists];
  await settle();
  const row = rowOf('Testing beats guessing.');
  assert.equal(row.querySelector('[data-part="trace"]'), null);
  assert.equal(row.querySelector('[data-part="note"]').textContent, 'Run the check.');
});
