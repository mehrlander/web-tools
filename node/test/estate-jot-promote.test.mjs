// alpineComponents/lists-view.js — moving a jot to the to-do list. The interesting
// half is not the happy path but the ORDER: this is two registry files and two
// writes with no transaction across them, so one can land alone. Written to-do
// first, the survivable failure is a duplicate the reader can see and clear;
// reversed, the same failure deletes the jot and writes nothing. These pin that
// order down, since nothing about the code's appearance would preserve it.
// Driven over a fake GH and a stubbed shell; no network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const REGISTRY = 'me/registry';

// Paths whose save is refused, for the half-landed cases.
const refused = new Set();
const gh = fakeGH({ answers: { 'PUT contents/**': (r) => refused.has(r.path.slice(9)) ? 422 : undefined } });
const { GH } = gh;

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
  'lib/kits/surface.js',
  'lib/kits/lists.js',
  'lib/alpineComponents/lists-view.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
const reg = () => new GH({ repo: REGISTRY });

async function seed({ jots = [], todos = [] } = {}) {
  refused.clear();
  seedFiles({ 'lists/jot.json': { items: jots }, 'lists/to-do.json': { items: todos } });
  await data.loadJots(reg());
  await data.loadTodos(reg());
  gh.writes.length = 0;
}

const JOT = { id: 'j1', text: 'the combine route serves CJS for alpinejs',
              kind: 'snag', created_at: '2026-08-20T10:00:00Z' };

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
});

test('a promoted jot arrives as a to-do and leaves the pile', async () => {
  await seed({ jots: [{ ...JOT }] });
  await data.promoteJot(data.jotItems[0]);

  const todos = held('lists/to-do.json');
  assert.equal(todos.length, 1);
  assert.equal(todos[0].text, 'the combine route serves CJS for alpinejs');
  assert.equal(todos[0].done, false);
  assert.equal(held('lists/jot.json').length, 0, 'the jot is gone from the pile');
  assert.equal(data.jotItems.length, 0, 'and gone from the pane');
});

test('the to-do is written BEFORE the jot is removed', async () => {
  await seed({ jots: [{ ...JOT }] });
  await data.promoteJot(data.jotItems[0]);

  assert.deepEqual(Array.from(gh.writes, s => s.path), ['lists/to-do.json', 'lists/jot.json'],
    'to-do first: a half-landed promotion must duplicate, never delete');
});

test('the kind rides in the commit message and not into the to-do item', async () => {
  await seed({ jots: [{ ...JOT }] });
  await data.promoteJot(data.jotItems[0]);

  const todo = held('lists/to-do.json')[0];
  assert.equal('kind' in todo, false, "a to-do's schema stays the smallest thing that works");
  assert.match(gh.writes[0].message, /\[snag\]/, 'the kind is kept where the capture log is read');
  assert.match(gh.writes[0].message, /Promote jot/);
});

test('a jot with no kind promotes just the same, with no empty bracket in the message', async () => {
  await seed({ jots: [{ id: 'j2', text: 'a bare idea', created_at: '2026-09-01T10:00:00Z' }] });
  await data.promoteJot(data.jotItems[0]);

  assert.equal(held('lists/to-do.json')[0].text, 'a bare idea');
  assert.doesNotMatch(gh.writes[0].message, /\[/);
});

test('promotion appends; it does not disturb the to-dos already there', async () => {
  await seed({
    jots: [{ ...JOT }],
    todos: [{ id: 't1', text: 'already here', done: false, urgent: true, created_at: '2026-09-01T10:00:00Z' }],
  });
  await data.promoteJot(data.jotItems[0]);

  const todos = held('lists/to-do.json');
  assert.equal(todos.length, 2);
  assert.equal(todos[0].text, 'already here');
  assert.equal(todos[0].urgent, true, 'the existing row round-tripped untouched');
});

// ── The half-landed cases, which are the reason for the order ────────────────

test('a refused to-do write leaves the jot alone and adds no to-do anywhere', async () => {
  await seed({ jots: [{ ...JOT }] });
  refused.add('lists/to-do.json');

  await data.promoteJot(data.jotItems[0]);

  assert.equal(gh.writes.length, 0, 'nothing was written at all');
  assert.equal(data.jotItems.length, 1, 'the jot is still in the pile, so nothing was lost');
  assert.equal(data.todoItems.length, 0,
    'and the local push was rolled back, so the pane shows no to-do that is not on disk');
});

test('a refused jot write leaves a visible duplicate, which is the survivable failure', async () => {
  await seed({ jots: [{ ...JOT }] });
  refused.add('lists/jot.json');

  await data.promoteJot(data.jotItems[0]);

  assert.equal(held('lists/to-do.json').length, 1, 'the to-do landed');
  assert.equal(data.jotItems.length, 1,
    'and the jot stayed, so the reader sees both and clears one rather than losing the text');
});

test('an empty or whitespace jot promotes nothing', async () => {
  await seed({ jots: [{ id: 'j3', text: '   ', created_at: '2026-09-01T10:00:00Z' }] });
  await data.promoteJot(data.jotItems[0]);
  assert.equal(gh.writes.length, 0);
  assert.equal(data.jotItems.length, 1);
});

test('writeTodos reports whether the write landed, which is what promoteJot reads', async () => {
  await seed({ todos: [] });
  const row = { id: 't1', text: 'x', done: false };
  assert.equal(await data.writeList(data.TODO_PATH, items => [...items, row], 'a message'), true);
  refused.add('lists/to-do.json');
  assert.equal(await data.writeList(data.TODO_PATH, items => [...items, { ...row, id: 't2' }], 'a message'), false);
  assert.deepEqual([...data.todoItems.map(i => i.id)], ['t1'], 'and a failed write takes the pane back');
});
