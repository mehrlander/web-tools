// alpineComponents/user-call-form.js — a decision call's tree drawing a
// decision open or closed by the tree file's own `state` when the decision
// names a call, though the call has since closed or reopened. A decision that
// names a call takes its state from that call (owner, 2026-11-15); one with no
// call, or whose call cannot be read, keeps the tree's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const STORE = 'me/private';
const OWN = 'c0ffee03-own';
// Each decision's tree `state` is the opposite of what its call says, where it
// names a call that can be read.
const TREE = { goal: { text: 'Ship the widget' }, decisions: [
  { id: 'own', call: OWN, state: 'closed', text: 'Ship it this week?', decisions: [
    { id: 'other', call: 'c0ffee03-other', state: 'open', text: 'Paint it blue?' },
    { id: 'moved', call: 'c0ffee03-moved', state: 'open', text: 'Paint it grey?' },
    { id: 'plain', state: 'closed', text: 'Paint it red', not: 'red' },
    { id: 'lost', call: 'c0ffee03-lost', state: 'open', text: 'Paint it green?' },
    { id: 'lostclosed', call: 'c0ffee03-lostclosed', state: 'closed', text: 'Paint it gold?' },
  ] },
] };
const CALL = { id: OWN, session: 'c0ffee03', kind: 'decision', status: 'open', question: 'Ship it this week?',
  brief: 'The widget is ready.', recommend: 'Ship it', tree: STORE + '@main:trees/widget.json',
  glossary: STORE + '@main:glossary.json', materials: [] };
const GLOSSARY = { entities: [{ id: 'widget', terms: ['widget'], asks: 'What is it?', aside: 'The part being shipped.', home: 'here' }] };
const OTHER = { id: 'c0ffee03-other', session: 'c0ffee03', kind: 'decision', status: 'closed', question: 'Paint it blue?' };
const MOVED = { id: 'c0ffee03-moved', session: 'c0ffee03', kind: 'decision', status: 'closed', question: 'Paint it grey?' };
const gh = fakeGH({
  files: {
    [STORE + ':user-calls/' + OWN + '.json']: CALL,
    [STORE + ':user-calls/c0ffee03-other.json']: OTHER,
    [STORE + ':user-calls/closed/c0ffee03-moved.json']: MOVED,
    [STORE + ':glossary.json']: GLOSSARY,
    [STORE + ':trees/widget.json']: TREE,
  },
  answers: { '/user': { login: 'owner' } },
});

const { window, problems } = makeWindow({ html: `<!doctype html><html><body>
  <div id="form" x-data="userCallForm(window.__form)"></div></body></html>` });
window.GH = gh.GH;
window.TOKEN = 'tkn';
window.gh = { load: async () => {} };
window.__form = { src: STORE + ':user-calls/' + OWN + '.json' };

const Alpine = await startAlpine(window, ['lib/kits/term-marks.js', 'lib/vanilla-bundle.js', 'lib/alpine-bundle.js',
  'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/user-call-form.js']);
const data = () => Alpine.$data(window.document.getElementById('form'));
await until(() => data().chainHTML || data().chainErr, 'the tree to be drawn');

// Whether the drawn tree shows a decision closed: a closed decision's pill
// takes the muted ground, an open one its kind's tint.
const box = window.document.createElement('div');
box.innerHTML = data().chainHTML;
const closed = (id) => {
  const line = box.querySelector('[data-node="' + id + '"] > [data-line]');
  assert.ok(line, 'decision ' + id + ' is drawn');
  return line.classList.contains('bg-base-200/50');
};

test('mounting is quiet, and the tree draws', () => {
  assert.deepEqual(problems, []);
  assert.equal(data().chainErr, '');
  assert.ok(box.querySelector('[data-tree]'));
});

test("the call's glossary terms are marked where the tree names them", () => {
  assert.equal(box.querySelector('[data-entity="widget"]')?.textContent, 'widget');
});

test("this call's own decision is drawn by this call's state, not the tree's", () => {
  assert.equal(closed('own'), false);
});

test("another call's decision is drawn by that call's state, read beside this call", () => {
  assert.equal(closed('other'), true);
  assert.ok(gh.reads.includes(STORE + '@main:user-calls/c0ffee03-other.json'));
});

test("a call whose file has moved to user-calls/closed/ is read there", () => {
  assert.equal(closed('moved'), true);
});

test("a decision with no call, or whose call cannot be read, keeps the tree's state", () => {
  assert.equal(closed('plain'), true);
  assert.equal(closed('lost'), false);
  assert.equal(closed('lostclosed'), true, "an unreadable call's closed tree state stands too");
});
