// alpineComponents/lists-view.js — editing a Lists item in place. Every row in that
// view could be added and deleted and nothing else until 2026-09-15, so these
// cover the commits that close the gap and, more importantly, the three shared
// rules a reader is entitled to rely on across all three lists: an empty draft
// cancels rather than deletes, an unchanged draft writes nothing at all, and an
// optional field that is cleared is DELETED from the item rather than stored
// empty. Driven over a fake GH and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tapUndo, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';

const gh = fakeGH();

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="listsView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
// Alpine hears a click outside only for an element that has a size.
Object.defineProperty(window.HTMLElement.prototype, 'offsetWidth', { get: () => 400 });
window.__app = {
  REGISTRY_REPO: REGISTRY,
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
  refreshConfigCache() {},
  refreshActivity() {},
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/surface.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new gh.GH({ repo: REGISTRY });
const saved = (path) => gh.writes.filter(s => s.path === path).at(-1)?.value;

async function seedTodos(items) {
  gh.files['lists/to-do.json'] = { items };
  await data.loadTodos(reg());
  gh.writes.length = 0;
}
async function seedJots(items) {
  gh.files['lists/jot.json'] = { items };
  await data.loadJots(reg());
  gh.writes.length = 0;
}
async function seedPins(items) {
  gh.files['lists/pin.json'] = { items };
  await data.loadPins(reg());
  gh.writes.length = 0;
}

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

// ── One slot, shared ─────────────────────────────────────────────────────────

test('one editId serves all three lists, so opening an edit closes the other', async () => {
  await seedJots([{ id: 'j1', text: 'an idea', created_at: '2026-09-01T10:00:00Z' }]);
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A', created_at: '2026-09-01T10:00:00Z' }]);

  await seedTodos([{ id: 't1', text: 'a task', done: false, created_at: '2026-09-01T10:00:00Z' }]);

  data.startEdit(data.JOT_PATH, data.jotItems[0]);
  data.editDraft = 'a better idea';
  data.startEdit(data.PIN_PATH, data.pinItems[0]);
  assert.equal(data.editId, 'p1');
  await until(() => saved('lists/jot.json'), 'the jot edit to be saved as the pin edit opens');
  assert.equal(saved('lists/jot.json').items[0].text, 'a better idea');
  data.editDraft = 'A2';
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await until(() => saved('lists/pin.json'), 'and the pin edit as the to-do opens');
  assert.equal(saved('lists/pin.json').items[0].title, 'A2');
  data.cancelEdit();
});

// ── To-do ────────────────────────────────────────────────────────────────────

test('an edit of a to-do rewrites the text and names both sides in the commit message', async () => {
  await seedTodos([{ id: 't1', text: 'Re-date the enviroment notes', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  assert.equal(data.editDraft, 'Re-date the enviroment notes', 'the draft opens on the current text');
  data.editDraft = 'Re-date the environment notes';
  await data.commitEdit(it);

  assert.equal(data.editId, null, 'the slot closes on commit');
  assert.equal(saved('lists/to-do.json').items[0].text, 'Re-date the environment notes');
  const msg = gh.writes.at(-1).message;
  assert.match(msg, /enviroment/, 'the old text says which item moved');
  assert.match(msg, /environment notes/, 'the new text says what it became');
});

test('an empty draft cancels the edit; it never deletes the item', async () => {
  await seedTodos([{ id: 't1', text: 'keep me', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  data.editDraft = '   ';
  await data.commitEdit(it);

  assert.equal(gh.writes.length, 0, 'nothing was written');
  assert.equal(data.todoItems.length, 1, 'the item is still here');
  assert.equal(data.todoItems[0].text, 'keep me', 'and unchanged');
  assert.equal(data.editId, null);
});

test('an unchanged draft writes nothing, so an opened-and-closed edit leaves no commit', async () => {
  await seedTodos([{ id: 't1', text: 'as it was', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  await data.commitEdit(it);
  assert.equal(gh.writes.length, 0);

  // Whitespace either side is not a change either.
  data.startEdit(data.TODO_PATH, it);
  data.editDraft = '  as it was  ';
  await data.commitEdit(it);
  assert.equal(gh.writes.length, 0);
});

test('cancelEdit leaves the item untouched however far the draft got', async () => {
  await seedTodos([{ id: 't1', text: 'original', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  data.editDraft = 'half-typed replacement';
  data.cancelEdit();

  assert.equal(data.editId, null);
  assert.equal(data.todoItems[0].text, 'original');
  assert.equal(gh.writes.length, 0);
});

test('a commit landing on an already-closed slot is a no-op', async () => {
  await seedTodos([{ id: 't1', text: 'one write only', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  data.editDraft = 'edited once';
  await data.commitEdit(it);
  assert.equal(gh.writes.length, 1);

  await data.commitEdit(it);   // the check, tapped after Enter already saved
  assert.equal(gh.writes.length, 1, 'the second event wrote nothing');
});

// ── Jot ──────────────────────────────────────────────────────────────────────

test('commitJotEdit rewrites text and kind together, slugging the kind through KIND', async () => {
  await seedJots([{ id: 'j1', text: 'combine serves cjs', created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.jotItems[0];

  data.startEdit(data.JOT_PATH, it);
  data.editDraft = 'the combine route serves CJS for alpinejs';
  data.editNote = 'Doc Failure';
  await data.commitEdit(it);

  const item = saved('lists/jot.json').items[0];
  assert.equal(item.text, 'the combine route serves CJS for alpinejs');
  assert.equal(item.kind, 'doc-failure', 'lowercased and hyphenated, as the add form would have');
});

test('clearing a jot kind DELETES the key rather than storing an empty one', async () => {
  await seedJots([{ id: 'j1', text: 'an idea', kind: 'snag', created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.jotItems[0];

  data.startEdit(data.JOT_PATH, it);
  assert.equal(data.editNote, 'snag', 'the draft opens on the current kind');
  data.editNote = '';
  await data.commitEdit(it);

  const item = saved('lists/jot.json').items[0];
  assert.equal('kind' in item, false,
    'a jot whose kind was cleared must read identically to one that never had a kind');
  assert.equal(item.text, 'an idea');
});

test('changing only the kind is a change, and changing neither is not', async () => {
  await seedJots([{ id: 'j1', text: 'an idea', kind: 'snag', created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.jotItems[0];

  data.startEdit(data.JOT_PATH, it);
  await data.commitEdit(it);
  assert.equal(gh.writes.length, 0, 'nothing touched, nothing written');

  data.startEdit(data.JOT_PATH, it);
  data.editNote = 'idea';
  await data.commitEdit(it);
  assert.equal(saved('lists/jot.json').items[0].kind, 'idea');
});

test('editing one jot leaves every other jot in the file alone', async () => {
  await seedJots([
    { id: 'j1', text: 'first', created_at: '2026-09-01T10:00:00Z' },
    { id: 'j2', text: 'second', kind: 'snag', created_at: '2026-09-02T10:00:00Z' },
    { id: 'j3', text: 'third', created_at: '2026-09-03T10:00:00Z' },
  ]);
  const it = data.jotItems[1];

  data.startEdit(data.JOT_PATH, it);
  data.editDraft = 'second, corrected';
  await data.commitEdit(it);

  const items = saved('lists/jot.json').items;
  assert.equal(items.length, 3);
  // Array.from rebuilds the list in THIS realm. items comes back through the
  // jsdom window, so its prototype is that realm's Array and deepStrictEqual
  // rejects it on the prototype check alone, with the contents identical.
  assert.deepEqual(Array.from(items, i => i.text), ['first', 'second, corrected', 'third']);
  assert.equal(items[1].kind, 'snag', 'the untouched field survived the rewrite');
});

// ── Pin ──────────────────────────────────────────────────────────────────────

test('commitPinEdit writes the three authored fields, note and group included', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/showing.md', title: 'showing.md',
                    created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  data.editDraft = 'Showing: which link shows what';
  data.editNote = 'the frame and the record';
  data.editGroup = 'docs';
  await data.commitEdit(it);

  const item = saved('lists/pin.json').items[0];
  assert.equal(item.title, 'Showing: which link shows what');
  assert.equal(item.note, 'the frame and the record');
  assert.equal(item.group, 'docs');
});

test('a pin edit never re-aims the pin: target survives untouched', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools@main:docs/showing.md', title: 'old',
                    created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  data.editDraft = 'new title';
  await data.commitEdit(it);

  assert.equal(saved('lists/pin.json').items[0].target, 'me/tools@main:docs/showing.md');
});

test('clearing a pin note or group DELETES the key, matching the jot kind rule', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A',
                    note: 'a note', group: 'docs', created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  assert.equal(data.editNote, 'a note');
  assert.equal(data.editGroup, 'docs');
  data.editNote = '';
  data.editGroup = '';
  await data.commitEdit(it);

  const item = saved('lists/pin.json').items[0];
  assert.equal('note' in item, false);
  assert.equal('group' in item, false);
  assert.equal(item.title, 'A', 'the required field is untouched');
});

test('changing only the pin group is a change, in both directions', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A', group: 'docs',
                    created_at: '2026-09-01T10:00:00Z' }]);
  let it = data.pinItems[0];
  data.startEdit(data.PIN_PATH, it);
  data.editGroup = '';
  await data.commitEdit(it);
  assert.equal('group' in saved('lists/pin.json').items[0], false);

  gh.writes.length = 0;
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A',
                    created_at: '2026-09-01T10:00:00Z' }]);
  it = data.pinItems[0];
  data.startEdit(data.PIN_PATH, it);
  data.editGroup = 'docs';
  await data.commitEdit(it);
  assert.equal(saved('lists/pin.json').items[0].group, 'docs');
});

test('an empty pin title cancels rather than falling back to the raw address', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A readable title',
                    created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  data.editDraft = '  ';
  await data.commitEdit(it);

  assert.equal(gh.writes.length, 0);
  assert.equal(data.pinItems[0].title, 'A readable title');
});

test('a pin edit that changes nothing writes nothing', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A', note: 'n', group: 'g',
                    created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  await data.commitEdit(it);
  assert.equal(gh.writes.length, 0);
});

// ── The markup, not just the logic ───────────────────────────────────────────
// listsView() writes its own template into its host element (this.$el.innerHTML =
// this.template), so the rows are real DOM here and Alpine drives them. These
// cover what a screenshot of a hand-built harness cannot prove: that the field
// actually swaps in, that the row's other controls stand down while it is open,
// and that only ONE row opens at a time.

const doc = window.document;
// A to-do row is a DIV holding a label that holds the checkbox. It was a label
// wrapping the whole row until 2026-09-15, when a click anywhere on it checked
// the item off; see estate-todo-checkoff.test.mjs for why that changed.
const todoRows = () => [...doc.querySelectorAll('div')].filter(
  el => el.querySelector(':scope > label > input[type="checkbox"].checkbox'));
// The edit controls sit in a wrapper inside the row (it is what @click.outside
// attaches to), so this reaches one level in. The field is a textarea, not an
// input: a to-do is one sentence that has to WRAP rather than scroll sideways.
const FIELD = 'textarea.textarea';
const openFields = () => todoRows().map(r => r.querySelector(FIELD)).filter(Boolean);
const shown = (el) => !!el && !el.hasAttribute('hidden') && el.style.display !== 'none';

// x-show hides at once and shows in an animation frame, so what is on the page
// is current after a frame asked for once Alpine has run its effects.
const settle = async () => { await Alpine.nextTick(); await new Promise(r => window.requestAnimationFrame(r)); await tick(1); };

test('the pencil swaps the row text for a field, and swaps it back on cancel', async () => {
  await seedTodos([{ id: 't1', text: 'a typo to fix', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  window.__app.view = 'lists';   // `tab` is a getter over the shell's view
  await settle();

  const row = todoRows().find(el => el.textContent.includes('a typo to fix'));
  assert.ok(row, 'the to-do row rendered');
  assert.equal(row.querySelector(FIELD), null, 'no field before the pencil is tapped');

  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await settle();

  const field = row.querySelector(FIELD);
  assert.ok(field, 'the field mounted into the row');
  assert.equal(field.value, 'a typo to fix', 'seeded with the current text');

  data.cancelEdit();
  await settle();
  assert.equal(row.querySelector(FIELD), null, 'and unmounted again on cancel');
});

test('the row stands its other controls down while the field is open', async () => {
  await seedTodos([{ id: 't1', text: 'editing me', done: false, urgent: true,
                     created_at: '2026-09-01T10:00:00Z' }]);
  window.__app.view = 'lists';   // `tab` is a getter over the shell's view
  data.editId = null;
  await settle();

  const row = todoRows().find(el => el.textContent.includes('editing me'));
  // x-show is on the menu's wrapper, which holds the More button.
  const more = row.querySelector('[data-part="actions"]');
  // The flag rides with the text in one x-if, so an edit unmounts it and a
  // cancel mounts a new one: look it up each time rather than hold it.
  const flag = () => row.querySelector('button[aria-label="Clear urgent"]');
  await until(() => more && shown(more) && more.querySelector('button[aria-label="More"]'), "the row's menu button, at rest");
  await until(() => shown(flag()), 'and the flag of an urgent row');

  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await until(() => !shown(more), 'the menu to step aside mid-edit');
  await until(() => !shown(flag()), 'and so does the flag');

  data.cancelEdit();
  await until(() => shown(more) && shown(flag()), 'both to come back');
});

test("a to-do row shows the state it has, and its verbs are behind one menu", async () => {
  await seedTodos([
    { id: 't1', text: 'plain', done: false, created_at: '2026-09-01T10:00:00Z' },
    { id: 't2', text: 'dated and flagged', done: false, urgent: true, due: '2026-09-09', created_at: '2026-09-02T10:00:00Z' },
  ]);
  window.__app.view = 'lists';
  data.editId = null;
  await settle();

  const rowOf = (words) => todoRows().find(el => el.textContent.includes(words));
  const plain = rowOf('plain'), busy = rowOf('dated and flagged');
  // Beside its text a row carries its age and its menu, unless it has a date or a flag to show.
  // The text and its chips share one wrapping line, a div with no part of its own.
  const visible = (row) => [...row.querySelectorAll(':scope > span, :scope > button, :scope > [data-part="actions"], '
    + ':scope > div:not([data-part]) > span, :scope > div:not([data-part]) > button')].filter(shown);
  await until(() => shown(plain.querySelector('[data-part="actions"]')) && shown(busy.querySelector('.badge')), 'the rows to be drawn');
  assert.equal(visible(plain).length, 3, 'the text, its age and the menu');
  assert.equal(plain.querySelector('[data-part="meta"] [data-title-tip]').getAttribute('data-title-tip'), 'Added 2026-09-01');
  await until(() => shown(busy.querySelector('.badge')), 'a due date as its chip');
  await until(() => shown(busy.querySelector('button[aria-label="Clear urgent"]')), 'and an urgent row its flag');
  assert.equal(plain.querySelector('i.ph-pencil-simple'), null, 'no verb sits in the row');

  plain.querySelector('[data-part="actions"] button[aria-label="More"]').click();
  await until(() => plain.querySelector('[role="menu"]'), 'the menu to open');
  const items = [...plain.querySelectorAll('[role="menu"] [role="menuitem"]')].map(el => el.getAttribute('aria-label'));
  assert.deepEqual(items, ['Set a due date', 'Mark urgent', 'Notes', 'Edit', 'Delete']);
  plain.querySelector('[role="menuitem"][aria-label="Edit"]').click();
  await until(() => !plain.querySelector('[role="menu"]'), 'the menu to close');
  assert.equal(data.editId, 't1', 'a menu row runs its verb');
  data.cancelEdit();
  await settle();
});

test('only one row is ever open, across the whole view', async () => {
  await seedTodos([
    { id: 't1', text: 'first to-do', done: false, created_at: '2026-09-01T10:00:00Z' },
    { id: 't2', text: 'second to-do', done: false, created_at: '2026-09-02T10:00:00Z' },
  ]);
  window.__app.view = 'lists';   // `tab` is a getter over the shell's view
  await settle();

  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await settle();
  assert.equal(openFields().length, 1);

  data.startEdit(data.TODO_PATH, data.todoItems[1]);
  await settle();
  const open = openFields();
  assert.equal(open.length, 1, 'opening the second row closed the first');
  assert.equal(open[0].value, 'second to-do');

  data.cancelEdit();
  await settle();
});

// ── Undo, and the implicit save that makes it necessary ──────────────────────
// An edit commits on a click anywhere else now, so a save can happen because
// the reader looked away. These cover the way back: that it is offered, that
// it restores the prior value, that it is spent once, and that the writes
// which already had a visible reversal do not offer a second one.

const toasts = () => Alpine.store('toasts') || [];
const lastToast = () => toasts().at(-1);
const offers = () => toasts().filter(t => t.action?.label === 'Undo');

test('an edit offers an undo that puts the old text back', async () => {
  await seedTodos([{ id: 't1', text: 'the original', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.todoItems[0];

  data.startEdit(data.TODO_PATH, it);
  data.editDraft = 'the replacement';
  await data.commitEdit(it);
  assert.equal(data.todoItems[0].text, 'the replacement');

  const t = lastToast();
  assert.ok(t?.action, 'the toast carries an action');
  assert.equal(t.action.label, 'Undo');
  assert.match(t.msg, /the original/, 'and names what it would put back');

  await tapUndo(Alpine, gh.writes);
  assert.equal(data.todoItems[0].text, 'the original');
  assert.match(gh.writes.at(-1).message, /Undo/, 'the reversal is its own commit, not a silent rewrite');
});

test('a delete offers an undo that gives back the same item, not a copy', async () => {
  await seedTodos([
    { id: 't1', text: 'keep', done: false, created_at: '2026-09-01T10:00:00Z' },
    { id: 't2', text: 'remove me', done: false, urgent: true, due: '2026-09-20', created_at: '2026-09-02T10:00:00Z' },
  ]);
  const doomed = data.todoItems[1];

  await data.deleteItem(data.TODO_PATH, doomed);
  assert.equal(data.todoItems.length, 1);

  await tapUndo(Alpine, gh.writes);
  assert.equal(data.todoItems.length, 2);
  const back = data.todoItems.find(x => x.id === 't2');
  assert.equal(back.text, 'remove me');
  assert.equal(back.urgent, true, 'every field came back, not just the text');
  assert.equal(back.due, '2026-09-20');
});

test('each delete keeps its own way back, and its button goes once tapped', async () => {
  await seedTodos([
    { id: 't1', text: 'first', done: false, created_at: '2026-09-01T10:00:00Z' },
    { id: 't2', text: 'second', done: false, created_at: '2026-09-02T10:00:00Z' },
  ]);
  await data.deleteItem(data.TODO_PATH, data.todoItems.find(x => x.id === 't1'));
  await data.deleteItem(data.TODO_PATH, data.todoItems.find(x => x.id === 't2'));
  assert.equal(data.todoItems.length, 0);
  const [one, two] = offers().slice(-2);
  assert.match(one.msg, /first/);
  one.action.run();
  await until(() => saved('lists/to-do.json').items.length === 1, 'the first to come back');
  assert.deepEqual(Array.from(saved('lists/to-do.json').items, x => x.id), ['t1'], 'its own button brings back its own item');
  assert.equal(offers().some(t => t.id === one.id), false, 'and the button is gone');
  two.action.run();
  await until(() => saved('lists/to-do.json').items.length === 2, 'the second to come back');
  assert.deepEqual(Array.from(saved('lists/to-do.json').items, x => x.id).sort(), ['t1', 't2']);
});

test('an unchanged edit offers nothing, since nothing happened to undo', async () => {
  await seedTodos([{ id: 't1', text: 'untouched', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const was = offers().length;
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await data.commitEdit(data.todoItems[0]);
  assert.equal(offers().length, was);
});

test('checking off offers no undo, because the done pile already is one', async () => {
  await seedTodos([{ id: 't1', text: 'a task', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  const was = offers().length;
  await data.toggleTodo(data.todoItems[0]);
  assert.equal(offers().length, was,
    'the reversal is the same checkbox, now visible in the pile toggleTodo opened');
  assert.equal(data.todoShowDone, true);
});

test('a jot edit and a jot delete each offer a way back', async () => {
  await seedJots([{ id: 'j1', text: 'an idea', kind: 'snag', created_at: '2026-09-01T10:00:00Z' }]);

  data.startEdit(data.JOT_PATH, data.jotItems[0]);
  data.editDraft = 'a better idea';
  await data.commitEdit(data.jotItems[0]);
  assert.equal(data.jotItems[0].text, 'a better idea');
  await tapUndo(Alpine, gh.writes);
  assert.equal(data.jotItems[0].text, 'an idea');
  assert.equal(data.jotItems[0].kind, 'snag', 'the kind came back with it');

  await data.deleteItem(data.JOT_PATH, data.jotItems[0]);
  assert.equal(data.jotItems.length, 0);
  await tapUndo(Alpine, gh.writes);
  assert.equal(data.jotItems.length, 1);
});

test('a pin edit undo restores every field, including one that was cleared', async () => {
  await seedPins([{ id: 'p1', target: 'me/tools:docs/a.md', title: 'A', note: 'the note',
                    group: 'docs', created_at: '2026-09-01T10:00:00Z' }]);
  const it = data.pinItems[0];

  data.startEdit(data.PIN_PATH, it);
  data.editDraft = 'B';
  data.editNote = '';
  data.editGroup = '';
  await data.commitEdit(it);
  assert.equal('note' in data.pinItems[0], false);

  await tapUndo(Alpine, gh.writes);
  assert.equal(data.pinItems[0].title, 'A');
  assert.equal(data.pinItems[0].note, 'the note', 'a cleared field is not lost by the clearing');
  assert.equal(data.pinItems[0].group, 'docs');
});

test('opening a second row commits the first rather than dropping its typing', async () => {
  await seedTodos([
    { id: 't1', text: 'first', done: false, created_at: '2026-09-01T10:00:00Z' },
    { id: 't2', text: 'second', done: false, created_at: '2026-09-02T10:00:00Z' },
  ]);
  const a = data.todoItems[0], b = data.todoItems[1];

  data.startEdit(data.TODO_PATH, a);
  data.editDraft = 'first, edited';
  data.startEdit(data.TODO_PATH, b);              // the reader moves on without saving

  assert.equal(data.editId, 't2', 'the slot moved');
  assert.equal(data.editDraft, 'second', 'and the draft is the new row, not a leftover');
  assert.equal(data.todoItems[0].text, 'first, edited', "the first row's typing was committed, not discarded");
  // The write itself lands after the fresh read, a few turns later.
  await until(() => gh.writes.some(s => /first, edited/.test(s.message)), 'the first row to be saved');
});

test('the outside-click commit is disarmed until the opening click is over', async () => {
  await seedTodos([{ id: 't1', text: 'a row', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  window.__app.view = 'lists';
  data.editId = null;
  await settle();
  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  data.editDraft = 'a row, edited';
  // The field mounts in the opening click's own task, before any timer runs.
  for (let i = 0; i < 50 && !openFields().length; i++) await null;
  assert.equal(openFields().length, 1);
  doc.body.click();
  assert.equal(data.editId, 't1', 'a click still propagating must not reach the handler it just mounted');
  await tick(2);
  doc.body.click();
  assert.equal(data.editId, null, 'and one in a later task commits');
  await until(() => saved('lists/to-do.json'), 'the write');
  assert.equal(saved('lists/to-do.json').items[0].text, 'a row, edited');
});

test('the editor is a textarea, so a long item wraps instead of scrolling sideways', async () => {
  await seedTodos([{ id: 't1', done: false, created_at: '2026-09-01T10:00:00Z',
    text: 'Check the CEM survey, which came on August 19 last year and wants an answer before the allotment closes' }]);
  window.__app.view = 'lists';
  data.editId = null;          // a prior test may have left a row open
  await settle();

  // Grab the row BEFORE the edit: once it is open the text lives in a field's
  // value rather than its textContent, so it cannot be found by its words.
  const row = todoRows().find(el => el.textContent.includes('CEM survey'));
  assert.ok(row, 'the row rendered');

  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await settle();

  assert.ok(row.querySelector('textarea.textarea'), 'a textarea, not a single-line input');
  assert.equal(row.querySelector('input.input'), null, 'and no input left behind');
  data.cancelEdit();
  await settle();
});

test('the display text mounts and unmounts rather than being hidden', async () => {
  await seedTodos([{ id: 't1', text: 'here and gone', done: false, created_at: '2026-09-01T10:00:00Z' }]);
  window.__app.view = 'lists';
  data.editId = null;
  await settle();

  const textOf = () => [...doc.querySelectorAll('span')].find(el => el.textContent === 'here and gone');
  assert.ok(textOf(), 'present at rest');

  data.startEdit(data.TODO_PATH, data.todoItems[0]);
  await settle();
  assert.equal(textOf(), undefined,
    'gone from the DOM while editing, not merely display:none, which is what keeps the ' +
    'commit from leaving the row blank for two frames on the way back');

  data.cancelEdit();
  await settle();
  assert.ok(textOf(), 'back again');
});
