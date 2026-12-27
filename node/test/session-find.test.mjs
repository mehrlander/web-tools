// The shared reader turns an indexed session hit into literal source excerpts.
// Exercise the real matching kit with Alpine; only the unrelated deck painter
// is a stand-in here. Pixel and real deck checks live in session-find-browser.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, mount, startAlpine, tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const at = n => '2026-10-01T10:' + String(n).padStart(2, '0') + ':00Z';
const record = {
  schema: 13, short: 'ab12cd34', day: '2026-10-01', opening_ask: 'Find the launch discussion',
  started: at(0), ended: at(8), exchanges: 2, prompts_stored: 2, repos: [],
  prompts: [{ at: at(0), text: 'Where was launch decided?' },
    { at: at(4), text: 'Can the budget change?' }],
  replies: [{ at: at(2), text: 'Launch requires <img src=x onerror=alert(1)> approval.' },
    { at: at(6), text: 'The budget is unchanged.' }],
};
const { window, problems } = makeWindow({ html: '<html><body></body></html>' });
window.claudeMark = { svg: () => '<svg></svg>' };
window.gh = { load: async () => {} };
window.chatRender = {};
window.readAloud = {};
window.TitleTip = {};
const opens = [];
window.swipeDeck = { top: () => null };
fakeLayout(window);
await startAlpine(window, ['lib/kits/closing-state.js', 'lib/kits/session-render.js', 'lib/kits/session-record.js', 'lib/alpineComponents/session-brief.js']);
window.sessionRender.open = async (_r, options) => { opens.push(options); return {}; };
const ADDRESS = '/pages/session.html?use=feature%2Ffind&refs=me%2Frepo%40draft#gz=synthetic-payload&find=launch';
beforeEach(() => {
  window.history.replaceState(null, '', ADDRESS);
  window.GH = fakeGH().GH;
  delete window.__lib;
  opens.length = 0;
});

// The reader over that record, taken off the page when the case ends, and what
// it told its host: each query.
async function reader(t, options = {}) {
  const changed = [];
  const { el: box, data: d, done } = await mount(window, 'sessionBrief', { props: { record, find: 'launch budget', framed: true, repo: 'me/private',
    path: 'sessions/2026/10/2026-10-01-ab12cd34.json', onFind: value => changed.push(value), ...options } });
  t.after(done);
  await tick(6);
  return { box, d, changed };
}

test('a supplied search lists its matching turns without changing the host address at mount', async (t) => {
  const { box: el, d, changed } = await reader(t);
  assert.deepEqual(problems, []);
  assert.equal(d.findResult.hits.length, 2);
  assert.equal(d.findResult.total, 4);
  assert.equal(d.findResult.occurrenceTotal, 4);
  assert.deepEqual([...d.findResult.matchedTerms], ['launch', 'budget']);
  assert.equal(d.findResult.allTerms, true);
  assert.deepEqual(changed, []);
  // The search filters the Turns tab (session-head.test.mjs).
  assert.equal(d.pane, 'turns');
});

test('a deck opened on a match carries the query, and next/previous wrap within matches', async (t) => {
  const { d } = await reader(t);
  d.selectTurn = () => {};
  Object.defineProperty(d, 'turnIds', { get: () => [] });
  assert.equal(d.findAt, 0);
  d.stepFind(1);
  assert.equal(d.findAt, 1);
  d.stepFind(1);
  assert.equal(d.findAt, 0);
  d.stepFind(-1);
  assert.equal(d.findAt, 1);
  await d.openDeck(d.findResult.hits[1].card);
  assert.equal(opens.at(-1).start, d.findResult.hits[1].card);
  assert.equal(opens.at(-1).find, 'launch budget');
});

test('search updates and clear notify only actual query changes', async (t) => {
  const { box: el, d, changed } = await reader(t);
  d.findText = 'missing'; d.runFind();
  await tick(2);
  assert.equal(d.findResult.hits.length, 0);
  assert.match(el.textContent, /No matching turns/);
  d.runFind();
  assert.deepEqual(changed, ['missing']);
  d.clearFind();
  await tick(3);
  assert.equal(d.findQuery, '');
  assert.deepEqual(changed, ['missing', '']);
  assert.equal(d.pane, 'turns', 'the search leaves the reader on Turns');
});

test('a passage is cut around the match even when lowercasing lengthens the text before it', () => {
  const rec = { ...record, replies: [{ at: at(2), text: 'İ'.repeat(100) + ' the needle sits here ' + 'z'.repeat(50) }] };
  const hit = window.sessionRender.find(rec, 'needle').hits[0];
  assert.match(hit.passages[0].text, /needle/);
});
