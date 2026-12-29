// alpineComponents/idea-board.js: a board of ideas the owner picks from. What
// can go wrong is a board from a link running script beside the GitHub token,
// picks and notes lost before they are sent, and a board that stops opening
// once its call is closed.

import test from 'node:test';
import assert from 'node:assert/strict';
import createDOMPurify from 'dompurify';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const IDEA = (n, sketch = '<svg></svg>') => ({ n, title: 'Idea ' + n, kind: 'metaphor', sketch, commentary: 'c' });
const BOARD = { title: 'A board', made: '2026-12-01', brief: { background: 'b' }, ideas: [IDEA(1), IDEA(2)], selection: { pick: [1], grafts: [[2, 'its frame']], rationale: 'r', assumptions: [] } };
const CALL = { id: 'p1', kind: 'pick', question: 'Which?', board: { ideas: 'me/store:board.json' } };
const LIVE = 'me/store:user-calls/p1.json', LOG = 'me/store@main:user-calls/p1.answers.jsonl';
let put;
const gh = fakeGH({ files: { 'me/store:board.json': BOARD, [LIVE]: CALL }, answers: { '/user': { login: 'owner' }, 'PUT contents/**': () => put } });
const { window } = makeWindow();
Object.assign(window, { GH: gh.GH, TOKEN: 't', gh: { load: async () => {} }, marked: { parse: (t) => t }, DOMPurify: createDOMPurify(window), io: { copy: async () => true }, Dictate: { available: () => false },
  swipeDeck: { core: () => ({ track: window.document.createElement('div'), onSlide() {}, active: () => 0, go() {}, destroy() {} }) } });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/kits/guide-render.js', 'lib/kits/call-answer.js', 'lib/kits/user-calls.js', 'lib/kits/call-marks.js', 'lib/kits/idea-board-model.js', 'lib/alpineComponents/idea-board.js']);
const open = async (param) => {
  const m = await mount(window, 'ideaBoard', { props: { param: (k) => param[k] || '' } });
  await until(() => m.data.B || m.data.err, 'the board');
  return m;
};
const onCall = () => open({ 'user-call': LIVE });

test('a board whose numbers are not numbers is refused, and a sketch loses whatever could run', async () => {
  gh.files['me/store:hostile.json'] = { ...BOARD, ideas: [IDEA('<img src=x onerror=alert(1)>')] };
  let m = await open({ src: 'me/store:hostile.json' });
  assert.match(m.data.err, /An idea of this board is numbered/);
  assert.equal(m.data.B, null);
  m.done();
  gh.files['me/store:html.json'] = { ...BOARD, ideas: [IDEA(1, '<details class="p-2" onclick="x()"><a href="jav\tascript:x()">go</a><form action="//e"></form><script>x()</script></details>'), IDEA(2)] };
  m = await open({ src: 'me/store:html.json' });
  assert.match(m.data.B.ideas[0].html, /^<details class="p-2"><a>go<\/a>/);
  assert.doesNotMatch(m.data.B.ideas[0].html, /script|onclick|form/);
  m.done();
});

test('a board opens on a page that loaded none of its kits', async () => {
  const KITS = { 'kits/gz-payload.js': 'GzPayload', 'kits/swipe-deck.js': 'swipeDeck', 'kits/user-calls.js': 'UserCalls', 'kits/call-marks.js': 'CallMarks', 'kits/dictate.js': 'Dictate', 'kits/idea-board-model.js': 'IdeaBoardModel', 'kits/call-answer.js': 'CallAnswer' };
  const load = window.gh.load, had = Object.fromEntries(Object.entries(KITS).map(([p, n]) => [p, window[n]]));
  for (const n of Object.values(KITS)) delete window[n];
  window.gh.load = async (p) => { window[KITS[p]] = had[p]; delete KITS[p]; };
  try {
    const m = await open({ src: 'me/store:board.json' });
    assert.deepEqual([m.data.err, Object.keys(KITS)], ['', []]);
    m.done();
  } finally { window.gh.load = load; for (const p in KITS) window[KITS[p]] = had[p]; }
});

test('picks changed after the last answer are what the board opens on, and a browser that keeps none says so', async () => {
  gh.files[LOG] = JSON.stringify({ answer: 'Picked', at: '2026-12-01T00:00:00Z', picks: [{ n: 1 }] }) + '\n';
  let m = await onCall();
  assert.deepEqual([...m.data.picks], [1], 'the answer sent');
  m.data.toggle(2);
  await until(() => window.localStorage.getItem(m.data.key), 'the pick to be kept');
  m.done();
  m = await onCall();
  assert.deepEqual([...m.data.picks], [1, 2], 'the pick not sent yet');
  const real = window.Storage.prototype.setItem;
  window.Storage.prototype.setItem = () => { throw new Error('full'); };
  m.data.toggle(1);
  await until(() => /not kept in this browser/.test(m.data.err), 'the warning');
  window.Storage.prototype.setItem = real;
  m.done(); window.localStorage.clear();
});

test('Send writes one line; refused, it says so and can be sent again; answered elsewhere, it is not sent over', async () => {
  const m = await onCall();
  m.data.toggle(2);
  put = 500;
  await m.data.send();
  assert.match(m.data.err, /Not sent/);
  assert.equal(m.data.sentNow, false);
  put = undefined;
  await m.data.send();
  assert.equal(m.data.sentNow, true);
  const lines = () => gh.files[LOG].trim().split('\n').length;
  assert.equal(lines(), 2);
  gh.files[LOG] += JSON.stringify({ answer: 'Picked', picks: [] }) + '\n';
  m.data.toggle(1);
  await m.data.send();
  assert.match(m.data.err, /answered since this page read it/);
  assert.equal(lines(), 3);
  m.done(); window.localStorage.clear();
});

test('a board opened by its call still opens once the call is closed', async () => {
  gh.files['me/store:user-calls/closed/p1.json'] = { ...CALL, status: 'closed' };
  delete gh.files[LIVE];
  const m = await onCall();
  assert.equal(m.data.err, '');
  assert.equal(m.data.sendLabel, 'Closed');
  m.done();
});
