// A user call whose answers could not be read is not known to be open. Every
// view that reads one call goes through UserCalls.readCall or answersAt
// (lib/kits/user-calls.js), which say "no answer yet" on a 404 alone; the
// Inquiries view then marks a record whose linked call did not read, where it
// used to drop the mark.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, withMarkdown, withReads } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const window = withReads(withMarkdown({ GH: {} }));
globalThis.window = window;
let factory = null;
globalThis.Alpine = { data: (name, f) => { if (name === 'inquiries') factory = f; } };
const run = (f) => new Function(readFileSync(path.join(repoRoot, 'lib', f), 'utf8'))();
run('kits/repo-address.js');
run('kits/kept-files.js');
run('kits/inquiry-records.js');
run('kits/user-calls.js');
globalThis.document = { addEventListener: (t, f) => { if (t === 'alpine:init') f(); } };
run('alpineComponents/inquiries.js');
globalThis.requestAnimationFrame = (f) => f();
const kit = { ...window.UserCalls };

const gh = (files) => new (fakeGH({ files }).GH)({ repo: 'me/store' });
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
for (const [what, bad] of [['a refused read', 403], ['a dropped connection', 0], ['a file with no line that parses', '<html>'],
  ['a last line cut short', '{"answer":"No"}\n{"answer":']])
  test('answers lost to ' + what + ' are not taken for none', async () => {
    await assert.rejects(kit.readCall(gh({ [CALL]: text, [ANSWERS]: bad }), CALL));
  });

// The view over a store whose list leaves out `unread`, or does not read at all.
const view = async (list, rows, { files = {}, registry = 'mehrlander/web-tools-private' } = {}) => {
  window.GH = fakeGH({ files }).GH;
  window.TOKEN = 't';
  window.UserCalls = { ...kit, list: async () => { if (list instanceof Error) throw list; return list; } };
  const c = Object.assign(factory(), { rows, loading: false, redraw() {}, hasToken: () => true, registry: () => registry });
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
  const c = await view(new Error('GitHub Error 403'), [row('r1', ['z1'])]);
  assert.match(c.err, /open calls.*were not read/);
  assert.match(c.errTip, /GitHub Error 403/, 'the reason');
});
test('a closed call is read when its card opens; one that does not read is counted, and asked for again', async () => {
  const files = { 'user-calls/c1.json': 500, 'user-calls/closed/c2.json': text.replace('c1', 'c2').replace('open', 'closed') };
  const c = await view([], [row('r1', ['c1', 'c2']), row('r2', ['c3'])], { files });
  assert.equal(c.callsSaid(c.rows[1]), null, 'a call that is not there is not waiting');
  c.paintCalls = () => {};
  await c.loadClosed(c.rows[0]);
  assert.equal(c.callsSaid(c.rows[0]).count, '?');
  assert.deepEqual(c.callIdsOf(c.rows[0]), ['c1', 'c2']);
  assert.doesNotMatch(c.callsPanel(c.rows[0]), /data-call="c1"/);
  assert.match(c.callsPanel(c.rows[0]), /data-call="c2"/);
  files['user-calls/c1.json'] = text.replace('open', 'closed');
  window.UserCalls.clear();
  await c.loadClosed(c.rows[0]);
  assert.match(c.callsPanel(c.rows[0]), /data-call="c1"/);
  assert.equal(c.callsSaid(c.rows[0]), null);
});
test('inquiry records that do not read are not shown as an empty list', async () => {
  const c = await view([], [], { files: {} });
  window.GH = fakeGH({ answers: { '**': 403 } }).GH;
  window.__job = (name, how, run) => run();
  await c.load();
  assert.match(c.err, /Inquiry records unavailable: GitHub refused the read \(403\)/);
});
