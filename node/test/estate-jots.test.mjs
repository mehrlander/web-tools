// alpineComponents/lists-view.js — logic tests for the two personal lists, mainly
// the jots pile: load (404 -> empty, real error -> surfaced), add (item shape,
// draft clear, clipped commit message carrying the text), delete, and the
// newest-first pile order. Also pins the lists' storage paths to lists/ in
// the registry (authored content; state/ stays derived caches only). Driven
// over a fake GH and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tapUndo } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';

const gh = fakeGH();
let BUILT = 0;     // how many clients the component has constructed
class GH extends gh.GH { constructor(conf) { super(conf); BUILT++; } }

// Put these files in the registry, in place of what a case before left there,
// and count what is asked from here on.
const seedFiles = (files) => {
  for (const k of Object.keys(gh.files)) delete gh.files[k];
  Object.assign(gh.files, files);
  for (const log of [gh.reads, gh.writes, gh.requests]) log.length = 0;
};
// The items a list file holds now.
const held = (path) => {
  const v = gh.files[Object.keys(gh.files).find(k => k.endsWith(path))];
  return (typeof v === 'string' ? JSON.parse(v) : v).items;
};
// Another writer adds an item to one.
const land = (path, item) => { gh.files[Object.keys(gh.files).find(k => k.endsWith(path))] = { items: [...held(path), item] }; };

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="listsView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = GH;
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
  // The shelf reads every surface through the shared envelope model, which
  // gh-boot loads ahead of the components for exactly this reason.
  'lib/kits/surface.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new GH({ repo: REGISTRY });

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('loadJots reads lists/jot.json; a missing file is an empty pile, not an error', async () => {
  seedFiles({});
  await data.loadJots(reg());
  assert.equal(data.jotItems.length, 0);
  assert.equal(data.jotErr, '');

  seedFiles({ 'lists/jot.json': { items: [{ id: 'j1', text: 'an idea', created_at: '2026-07-20T10:00:00Z' }] } });
  await data.loadJots(reg());
  assert.equal(data.jotItems.length, 1);
  assert.equal(data.jotItems[0].text, 'an idea');
});

test('a load that fails says so and leaves the jots on screen', async () => {
  seedFiles({ 'lists/jot.json': 500 });
  await data.loadJots(reg());
  assert.equal(data.jotItems.length, 1);
  assert.match(data.jotErr, /500|Server Error/);
});

test('addJot appends {id, text, created_at}, clears the draft, and saves with the text in the message', async () => {
  seedFiles({});
  await data.loadJots(reg());
  data.jotDraft = '  try the lightbulb icon  ';
  await data.addJot();
  assert.equal(data.jotDraft, '');
  assert.equal(data.jotItems.length, 1);
  const it = data.jotItems[0];
  assert.equal(it.text, 'try the lightbulb icon');            // trimmed
  assert.ok(it.id && it.created_at && !('done' in it));       // no done state on a jot
  assert.equal(gh.writes.length, 1);
  assert.equal(gh.writes[0].repo, REGISTRY);
  assert.equal(gh.writes[0].path, 'lists/jot.json');             // authored content lives under lists/
  assert.match(gh.writes[0].message, /Jot "try the lightbulb icon" via Web Tools/);
  assert.deepEqual(gh.writes[0].value.items, JSON.parse(JSON.stringify(data.jotItems)));
});

test('a long jot is clipped in the commit message, intact in the item', async () => {
  gh.writes.length = 0;
  const long = 'x'.repeat(100);
  data.jotDraft = long;
  await data.addJot();
  const saved = gh.writes[0];
  assert.equal(saved.value.items.at(-1).text, long);          // full text stored
  assert.match(saved.message, /^Jot "x{59}…" via Web Tools$/); // subject clipped
});

test('jotPile orders newest first regardless of stored order', () => {
  data.jotItems = [
    { id: 'a', text: 'old', created_at: '2026-07-01T00:00:00Z' },
    { id: 'c', text: 'new', created_at: '2026-07-21T00:00:00Z' },
    { id: 'b', text: 'mid', created_at: '2026-07-10T00:00:00Z' },
  ];
  assert.deepEqual([...data.jotPile.map(i => i.id)], ['c', 'b', 'a']);
});

test('deleteJot removes the item and saves the remainder', async () => {
  seedFiles({ 'lists/jot.json': { items: ['old', 'new', 'mid'].map((text) => ({ id: text, text })) } });
  await data.loadJots(reg());
  await data.deleteItem(data.JOT_PATH, data.jotItems[1]);
  assert.deepEqual([...data.jotItems.map(i => i.id)], ['old', 'mid']);
  assert.equal(gh.writes[0].path, 'lists/jot.json');
  assert.match(gh.writes[0].message, /^Delete jot "new" via Web Tools$/);
});

test('the to-do and pin lists also live under lists/ (moved out of state/)', async () => {
  gh.writes.length = 0;
  await data.writeList(data.TODO_PATH, items => items, 'probe');
  await data.writeList(data.PIN_PATH, items => items, 'probe');
  assert.deepEqual(gh.writes.map(s => s.path), ['lists/to-do.json', 'lists/pin.json']);
});

test('a write merges against a FRESH read, so a jot added elsewhere survives (the spine regression)', async () => {
  gh.writes.length = 0;
  // The pane loaded when only A existed…
  seedFiles({ 'lists/jot.json': { items: [{ id: 'jA', text: 'A', created_at: '2026-01-01T00:00:00Z' }] } });
  await data.loadJots(reg());
  // …then something else (the sidebar finder, a second tab) wrote B.
  land('lists/jot.json', { id: 'jB', text: 'B', created_at: '2026-01-02T00:00:00Z' });
  data.jotDraft = 'C';
  await data.addJot();
  // The save carries all three: B was not clobbered by the pane's stale copy.
  assert.deepEqual([...gh.writes.at(-1).value.items.map(i => i.text)], ['A', 'B', 'C']);
  // Deletion goes through the same fresh read.
  await data.deleteItem(data.JOT_PATH, { id: 'jB', text: 'B' });
  assert.deepEqual([...gh.writes.at(-1).value.items.map(i => i.text)], ['A', 'C']);
});

// The test above passed for months against a read that was not fresh at all: the
// browser answered the merge read out of its 60-second cache and handed the
// mutation a pre-write copy. What a unit test can hold is the option itself, so
// it holds it: every list read carries GH.FRESH.
test('every list read asks to bypass the HTTP cache', async () => {
  const asked = () => gh.requests.filter(r => r.method === 'GET').map(r => [r.path, r.cache]);
  for (const [load, path] of [[data.loadJots, 'lists/jot.json'],
                              [data.loadTodos, 'lists/to-do.json'],
                              [data.loadPins, 'lists/pin.json'],
                              [data.loadSnags, 'lists/snag.json']]) {
    seedFiles({ [path]: { items: [] } });
    await load.call(data, reg());
    assert.deepEqual(asked(), [['contents/' + path, 'no-store']], 'a list read feeds a write, so it must be fresh');
  }
  // And the read a jot write merges against, which is the one with a documented
  // lost-update guard behind it.
  seedFiles({ 'lists/jot.json': { items: [] } });
  data.jotDraft = 'x';
  await data.addJot();
  assert.equal(asked().at(-1)[1], 'no-store');
});

// Until 2026-10-19 the To-do and Pin savers wrote the pane's own copy back,
// so anything written since the pane loaded (an item an agent session added,
// a second tab) was dropped by the next check-off or unpin.
test('a to-do or pin gesture keeps an item written elsewhere since the pane loaded', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'mine', done: false }] },
            'lists/pin.json': { items: [{ id: 'p1', target: 'me/home:a.md', title: 'A' }] } });
  await data.loadTodos(reg());
  await data.loadPins(reg());
  land('lists/to-do.json', { id: 't2', text: 'from a session', done: false });
  land('lists/pin.json', { id: 'p2', target: 'me/home:b.md', title: 'B' });
  await data.toggleTodo(data.todoItems[0]);
  await data.deleteItem(data.PIN_PATH, data.pinItems[0]);
  assert.deepEqual(held('lists/to-do.json').map(i => [i.id, i.done]), [['t1', true], ['t2', false]]);
  assert.deepEqual(held('lists/pin.json').map(i => i.id), ['p2']);
  assert.deepEqual([...data.todoItems.map(i => i.id)], ['t1', 't2'], 'and the pane shows what the file holds');
});

test('an undo puts back the one item, and keeps what landed since', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'a', done: false }, { id: 't2', text: 'b', done: false }] } });
  await data.loadTodos(reg());
  await data.deleteItem(data.TODO_PATH, data.todoItems[0]);
  land('lists/to-do.json', { id: 't3', text: 'from a phone', done: false });
  await tapUndo(Alpine, gh.writes);
  assert.deepEqual(held('lists/to-do.json').map(i => i.id), ['t1', 't2', 't3']);
});

test('an undo puts a deleted item back at its old position, middle or alone', async () => {
  const t = id => ({ id, text: id, done: false });
  seedFiles({ 'lists/to-do.json': { items: [t('t1'), t('t2'), t('t3')] } });
  await data.loadTodos(reg());
  await data.deleteItem(data.TODO_PATH, data.todoItems[1]);
  await tapUndo(Alpine, gh.writes);
  assert.deepEqual(held('lists/to-do.json').map(i => i.id), ['t1', 't2', 't3']);
  seedFiles({ 'lists/to-do.json': { items: [t('t1')] } });
  await data.loadTodos(reg());
  await data.deleteItem(data.TODO_PATH, data.todoItems[0]);
  await tapUndo(Alpine, gh.writes);
  assert.deepEqual(held('lists/to-do.json').map(i => i.id), ['t1']);
});

// The three files took their lists' names on 2026-10-19 (todo, jots and pins
// before). kits/lists.js reads the old file until the new one exists.
// gh-store keeps the sha a successful write returns on the GH instance, and
// that record is the only copy of it the browser can trust for the next minute.
// Minting a GH per gesture threw it away and left the following write to
// rediscover the sha through the cache that could not have it: one check-off
// poisoned the next. Measured 2026-08-13; the account is on GH.FRESH.
test('the registry client is held, not rebuilt per gesture', async () => {
  const first = data.regGH();
  BUILT = 0;
  await data.writeList(data.TODO_PATH, items => [...items], 'probe');
  await data.writeList(data.PIN_PATH, items => [...items], 'probe');
  await data.loadTodos(data.regGH());
  assert.equal(BUILT, 0, 'no gesture builds its own client');
  assert.equal(data.regGH(), first, 'and they all share the one the writes cache their shas on');
});

// ── urgent ───────────────────────────────────────────────────────────────────
// The one flag the list carries. Written only when set and deleted when
// cleared, so "never urgent" and "no longer urgent" read identically in the
// file and the shape stays the smallest thing that works.
test('toggleUrgent sets the flag, and clearing it removes the key', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'Internal allotment by August 15', done: false, created_at: '2026-08-06T00:00:00Z' }] } });
  await data.loadTodos(reg());

  await data.toggleUrgent(data.todoItems[0]);
  assert.equal(data.todoItems[0].urgent, true);
  assert.equal(gh.writes.at(-1).value.items[0].urgent, true);
  assert.match(gh.writes.at(-1).message, /^Flag "Internal allotment by August 15" urgent via Web Tools$/);

  await data.toggleUrgent(data.todoItems[0]);
  assert.equal('urgent' in data.todoItems[0], false, 'cleared means absent, not false');
  assert.match(gh.writes.at(-1).message, /^Clear urgent on "Internal allotment by August 15" via Web Tools$/);
});

test('urgent items sort above the rest, keeping file order within each band', () => {
  data.todoItems = [
    { id: 'a', text: 'a', done: false },
    { id: 'b', text: 'b', done: false, urgent: true },
    { id: 'c', text: 'c', done: true, urgent: true },   // done, so not in the open list at all
    { id: 'd', text: 'd', done: false },
    { id: 'e', text: 'e', done: false, urgent: true },
  ];
  assert.deepEqual([...data.todoOpen.map(i => i.id)], ['b', 'e', 'a', 'd']);
  assert.deepEqual([...data.todoHot.map(i => i.id)], ['b', 'e'],
    'the count covers open items only: a done item is not urgent');
});

// ── due ──────────────────────────────────────────────────────────────────────
// The temporal half of the same signal. A date arrives on its own and stops
// mattering on its own, which is the thing the flag cannot do.
const isoDaysFromNow = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

test('a date that has arrived makes a row hot without anyone flagging it', () => {
  const late = { id: 'l', text: 'late', done: false, due: isoDaysFromNow(-2) };
  const today = { id: 't', text: 'today', done: false, due: isoDaysFromNow(0) };
  const soon = { id: 's', text: 'soon', done: false, due: isoDaysFromNow(2) };
  const far = { id: 'f', text: 'far', done: false, due: isoDaysFromNow(40) };
  const none = { id: 'n', text: 'none', done: false };
  data.todoItems = [none, far, soon, today, late];

  assert.equal(data.isHot(late), true);
  assert.equal(data.isHot(today), true);
  assert.equal(data.isHot(soon), false, 'three days out is not a summons');
  assert.equal(data.isHot(far), false);
  assert.equal(data.isHot(none), false);

  // Three bands: hot, dated-but-not-yet (soonest first), undated.
  assert.deepEqual([...data.todoOpen.map(i => i.id)], ['l', 't', 's', 'f', 'n']);
});

test('the labels read forward, and lateness never abbreviates to a date', () => {
  assert.equal(data.dueLabel(isoDaysFromNow(-3)), '3d late');
  assert.equal(data.dueLabel(isoDaysFromNow(0)), 'today');
  assert.equal(data.dueLabel(isoDaysFromNow(1)), 'tomorrow');
  assert.equal(data.dueLabel(isoDaysFromNow(4)), '4d');
  assert.equal(data.dueLabel(isoDaysFromNow(400)), new Date(new Date().setDate(new Date().getDate() + 400))
    .toLocaleDateString('en-US', { month: 'short', day: 'numeric' }));
  assert.equal(data.dueLabel(''), '', 'no date, no label');
  assert.equal(data.dueLabel('not-a-date'), '');
});

test('the chip colors by band', () => {
  assert.equal(data.dueClass(isoDaysFromNow(-1)), 'badge-error');
  assert.equal(data.dueClass(isoDaysFromNow(0)), 'badge-error');
  assert.equal(data.dueClass(isoDaysFromNow(2)), 'badge-warning');
  assert.equal(data.dueClass(isoDaysFromNow(30)), 'badge-ghost');
});

test('setDue stores a plain date, and anything else clears it', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'Internal allotment', done: false }] } });
  await data.loadTodos(reg());
  const it = () => data.todoItems[0];

  await data.setDue(it(), '2026-08-15');
  assert.equal(it().due, '2026-08-15');
  assert.match(gh.writes.at(-1).message, /^Set "Internal allotment" due 2026-08-15 via Web Tools$/);

  const before = gh.writes.length;
  await data.setDue(it(), '2026-08-15');
  assert.equal(gh.writes.length, before, 'no write when the value did not change');

  await data.setDue(it(), '');                     // the picker's own clear control
  assert.equal('due' in it(), false, 'cleared means absent, not empty');
  assert.match(gh.writes.at(-1).message, /^Clear due date on "Internal allotment" via Web Tools$/);

  await data.setDue(it(), '2026-8-1');             // half-typed: not a stored value
  assert.equal('due' in it(), false);
});

test('urgent and due are independent, and either one alone is enough', () => {
  const flagged = { id: 'a', text: 'a', done: false, urgent: true, due: isoDaysFromNow(60) };
  assert.equal(data.isHot(flagged), true, 'a flag outranks a distant date');
  delete flagged.urgent;
  assert.equal(data.isHot(flagged), false);
});

// A long text is clipped in the subject the same way every other gesture clips
// it, so the file's history stays readable as a log.
test('a long to-do is clipped in the urgent commit message', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'y'.repeat(100), done: false }] } });
  await data.loadTodos(reg());
  await data.toggleUrgent(data.todoItems[0]);
  assert.match(gh.writes.at(-1).message, /^Flag "y{59}…" urgent via Web Tools$/);
});

// The pane must not be the only thing that can write this field: the file is
// hand-editable and an agent session drains it, and every write changes a fresh
// read of the file. This is the property that made `urgent` possible to add
// without a migration, so it is worth holding.
test('a key the pane does not know survives a round trip', async () => {
  seedFiles({ 'lists/to-do.json': { items: [{ id: 't1', text: 'x', done: false, due: '2026-08-15', urgent: true, owner_tag: 'kept' }] } });
  await data.loadTodos(reg());
  await data.toggleTodo(data.todoItems[0]);
  const saved = gh.writes.at(-1).value.items[0];
  assert.equal(saved.owner_tag, 'kept', 'an unrecognized field is preserved');
  assert.equal(saved.due, '2026-08-15');
  assert.equal(saved.urgent, true);
  assert.equal(saved.done, true);
});

test('swapping the registry repo or the token gets a new client', () => {
  const before = data.regGH();
  window.TOKEN = 'different';
  const after = data.regGH();
  assert.notEqual(after, before, 'a new token must not write through the old identity');
  window.TOKEN = 'tkn';
  const mine = data.regGH();
  window.__app.REGISTRY_REPO = 'other/registry';
  try { assert.equal(data.regGH().repo, 'other/registry'); }
  finally { window.__app.REGISTRY_REPO = REGISTRY; }
  assert.equal(mine.repo, REGISTRY);
});
