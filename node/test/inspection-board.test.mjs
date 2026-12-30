// pages/inspection.html: a saved idea board opens there as it is, and what the
// reader sends from it is what the board's own page would send.
import test from 'node:test';
import assert from 'node:assert/strict';
import createDOMPurify from 'dompurify';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const IDEA = (n, more = {}) => ({ n, title: 'Idea ' + n, kind: 'metaphor', sketch: '<svg viewBox="0 0 3 2"></svg>', commentary: 'Why **' + n + '**', ...more });
const BOARD = { title: 'A board', subject: 'Of what', made: '2026-12-01', brief: { background: 'b', methodology: 'm' }, ideas: [IDEA(1), IDEA(2), IDEA(3)],
  selection: { pick: [2], grafts: [[3, 'its frame']], rationale: 'r', assumptions: ['Does it?'] } };
// The form's older fields, its sketches in HTML.
const OLDER = { ...BOARD, title: 'Older', brief: { result: 'A thing.', musts: ['Be small'] },
  ideas: [IDEA(1), IDEA(2)].map(({ commentary, ...d }) => ({ ...d, encounter: 'Meets it.', helps: 'Helps so.', sketch: '<p onclick="x()">drawn<script>x()</script></p>' })),
  selection: { ...BOARD.selection, grafts: [] } };
const CALL = { id: 'p1', kind: 'pick', question: 'Which?', board: { ideas: 'me/store@abc:board.json' } };
const LIVE = 'me/store:user-calls/p1.json', LOG = 'me/store@main:user-calls/p1.answers.jsonl';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/inspection.html' });
Object.assign(window, { marked: { parse: (t) => t }, DOMPurify: createDOMPurify(window), CSS: { escape: (t) => String(t).replace(/[^\w-]/g, '\\$&') }, matchMedia: () => ({ matches: false, addEventListener() {} }) });
const gh = fakeGH({ files: { 'me/store:board.json': BOARD, 'me/store@abc:board.json': BOARD, 'me/store:older.json': OLDER, [LIVE]: CALL }, answers: { '/user': { login: 'owner' } } });
// The page listens on the document, and the one before it is gone by then.
const heard = [], hear = window.document.addEventListener;
window.document.addEventListener = function (...a) { heard.push(a); return hear.apply(this, a); };
const open = async (hash) => {
  for (const a of heard.splice(0)) window.document.removeEventListener(...a);
  const p = await openPage(window, 'inspection.html', { gh, hash, needs: ['kits/url-params.js', 'kits/repo-address.js'], loads: { 'kits/swipe-deck.js': null, 'kits/dictate.js': null } });
  const $ = (s) => window.document.querySelector(s), all = (s) => [...window.document.querySelectorAll(s)];
  await until(() => $('#list [data-run]') || $('#root .text-error'), 'the board');
  return { ...p, $, all, picked: () => $('#list [aria-selected="true"]').dataset.run };
};
const type = (el, v) => { el.value = v; el.dispatchEvent(new window.Event('input', { bubbles: true })); };

test('a board opens on the idea its proposal builds on, every idea in the list and the proposal last', async () => {
  const p = await open('#src=me/store:board.json');
  assert.deepEqual(p.all('#list [data-run]').map((r) => r.dataset.run), ['1', '2', '3', '#proposed']);
  assert.equal(p.all('#list [data-run] img').length, 3);
  assert.equal(p.picked(), '2');
  assert.match(p.$('#list [data-run="3"] [data-title-tip-lead]').dataset.titleTip, /its frame/);
  assert.equal(p.$('#card [data-idea] img').getAttribute('alt'), 'Sketch 2: Idea 2');
  assert.ok(p.$('#card [data-commentary]').classList.contains('hidden'));
  p.$('#card [data-why]').click();
  assert.equal(p.$('#card [data-commentary]').textContent.trim(), 'Why 2');
  assert.doesNotMatch(p.$('#card').textContent, /character/);
});

test('a star leaves the reader where they are, and is there again on the next visit', async () => {
  let p = await open('#src=me/store:board.json');
  p.$('#list [data-star="1"]').click();
  assert.equal(p.picked(), '2');
  p = await open('#src=me/store:board.json');
  assert.equal(p.$('#list [data-star="1"]').getAttribute('aria-pressed'), 'true');
  assert.deepEqual(JSON.parse(window.localStorage.getItem('idea-board:me/store:board.json')).picks, [1]);
  window.localStorage.removeItem('idea-board:me/store:board.json');
});

test('a board of the older fields opens, and its HTML sketches lose what could run', async () => {
  const p = await open('#src=me/store:older.json');
  assert.match(p.$('#card [data-commentary]').textContent, /Meets it\.\s*Helps so\./);
  assert.match(p.$('#card').innerHTML, /<p>drawn<\/p>/);
  p.$('#head [data-brief]').click();
  assert.match(p.$('#method').textContent, /A thing\. A concept must show be small\./);
});

test('Send writes the answer the idea board writes', async () => {
  const p = await open('#user-call=' + LIVE);
  p.$('#list [data-star="1"]').click();
  p.$('#list [data-star="2"]').click();
  type(p.$('#card [data-note="2"]'), ' clear ');
  p.$('#list [data-run="#proposed"]').click();
  type(p.$('#card [data-note="selection"]'), 'smaller');
  p.$('#send').click();
  await until(() => gh.files[LOG], 'the answer');
  const { at, by, ...line } = JSON.parse(gh.files[LOG]);
  assert.deepEqual(line, { answer: 'Picked', board: 'me/store@abc:board.json',
    picks: [{ id: 'idea 1 Idea 1', href: '', n: 1 }, { id: 'idea 2 Idea 2', href: '', n: 2 }],
    notes: [{ on: 'idea 2 Idea 2', n: 2, note: 'clear' }, { on: 'selection', note: 'smaller' }] });
  assert.ok(Date.parse(at));
  await until(() => /Sent/.test(p.$('#send').textContent) && p.$('#send').disabled, 'the button to say so');
});
