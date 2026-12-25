// A user call whose answers could not be read is not known to be open. Every
// view that reads one call goes through UserCalls.readCall or answersAt
// (lib/kits/user-calls.js), which say "no answer yet" on a 404 alone; the
// Inquiries view then marks a record whose linked call did not read, where it
// used to drop the mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, withReads } from './bootstrap.mjs';

const window = withReads({ GH: {}, esc: (s) => String(s ?? '') });
globalThis.window = window;
let factory = null;
globalThis.Alpine = { data: (name, f) => { if (name === 'inquiries') factory = f; } };
const run = (f) => new Function(readFileSync(path.join(repoRoot, 'lib', f), 'utf8'))();
run('kits/inquiry-records.js');
run('kits/user-calls.js');
globalThis.document = { addEventListener: (t, f) => { if (t === 'alpine:init') f(); } };
run('alpineComponents/inquiries.js');
globalThis.requestAnimationFrame = (f) => f();
const kit = { ...window.UserCalls };

const fails = (status) => Object.assign(new Error('GitHub Error ' + status), { status });
const gh = (files) => ({ repo: 'me/store', ref: 'main', async get(p) {
  const f = files[p];
  if (f instanceof Error) throw f;
  if (f === undefined) throw fails(404);
  return { text: f };
} });
const CALL = 'user-calls/c1.json', ANSWERS = 'user-calls/c1.answers.jsonl';
const text = JSON.stringify({ id: 'c1', status: 'open', question: 'Rename it?' });

test('a call with no answers file is open, and one with an answer is not', async () => {
  const open = await kit.readCall(gh({ [CALL]: text }), CALL);
  assert.deepEqual([open.open, open.answers.length, open._path, open._repo], [true, 0, CALL, 'me/store']);
  assert.equal((await kit.readCall(gh({ [CALL]: text, [ANSWERS]: '{"answer":"Yes"}\n' }), CALL)).open, false);
});
test('a closed call is read where it was moved, with its answers beside it', async () => {
  const c = await kit.readCall(gh({ 'user-calls/closed/c1.json': text, 'user-calls/closed/c1.answers.jsonl': '{"answer":"No"}' }), CALL);
  assert.deepEqual([c._path, c.answers[0].answer], ['user-calls/closed/c1.json', 'No']);
});
for (const [what, bad] of [['a refused read', fails(403)], ['a dropped connection', fails(0)], ['a file with no line that parses', '<html>'],
  ['a last line cut short', '{"answer":"No"}\n{"answer":']])
  test('answers lost to ' + what + ' are not taken for none', async () => {
    await assert.rejects(kit.readCall(gh({ [CALL]: text, [ANSWERS]: bad }), CALL));
  });

// The view over a store whose list leaves out `unread`, or does not read at all.
const view = async (list, rows) => {
  window.GH = class { static FRESH = {}; };
  window.TOKEN = 't';
  window.UserCalls = { ...kit, list: async () => { if (list instanceof Error) throw list; return list; } };
  const c = Object.assign(factory(), { rows, loading: false, redraw() {}, hasToken: () => true, registry: () => 'mehrlander/web-tools-private' });
  await c.loadCalls();
  return c;
};
const row = (id, calls) => ({ id, name: id, title: id, status: 'open', calls });
const live = (id) => ({ id, status: 'open', open: true, answers: [], question: id, _path: 'user-calls/' + id + '.json' });

test('a record says that a call it links could not be read', async () => {
  const c = await view(Object.assign([live('a1')], { unread: [{ id: 'b1', error: 'x' }] }), [row('r1', ['a1', 'b1']), row('r2', ['b1']), row('r3', [])]);
  const [one, two, three] = c.rows;
  assert.equal(c.callsSaid(one).count, '1+');
  assert.equal(c.callsSaid(two).count, '?');
  assert.match(c.callsSaid(two).tip, /1 linked call could not be read/);
  assert.equal(c.callsSaid(three), null);
  assert.match(c.callBadge(two, true), /^<span/, 'a call not read has no page to open');
});
test('a store that does not read is said above the list', async () => {
  const c = await view(fails(403), [row('r1', ['z1'])]);
  assert.match(c.err, /User calls could not be read: GitHub Error 403/);
});
