// toss-load-focus.test.mjs — what the toss shell does with focus when the
// framed page finishes loading.
//
// jsdom cannot say whether a frame hears a key; toss-frame-focus.mjs asks a
// browser that. What it can hold is the shell's side: the frame still being the
// active element at load, it must be let go and focused again, and a control
// the reader has reached since the reveal must not lose the focus. The shipped
// functions are lifted out of pages/toss-render.html.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { JSDOM } from 'jsdom';

const SRC = fs.readFileSync(new URL('../../pages/toss-render.html', import.meta.url), 'utf8');
const from = SRC.indexOf('  function reveal() {'), to = SRC.indexOf('  // ── Forced frame width', from);
assert.ok(from > 0 && to > from, 'reveal() or the forced-width section moved in toss-render.html');

function shell({ framed = false } = {}) {
  const HTML = '<div id="empty"></div><iframe id="frame"></iframe><button id="b">b</button>';
  const outer = new JSDOM(framed ? '<iframe></iframe>' : HTML).window;
  const window = framed ? outer.document.querySelector('iframe').contentWindow : outer, { document } = window;
  if (framed) { document.body.innerHTML = HTML; document.hasFocus = () => framed.keys; }
  const frame = document.getElementById('frame');
  // A payload page is sealed: the shell cannot read its document.
  Object.defineProperty(frame, 'contentDocument', { value: null });
  const due = [];
  const reveal = new Function('window', 'document', 'frame', 'empty', 'clearDataView', 'applyWidth', 'setTimeout',
    SRC.slice(from, to) + '\nreturn reveal;')(window, document, frame, document.getElementById('empty'), () => {}, () => {}, (fn) => due.push(fn));
  const log = [];
  for (const type of ['blur', 'focus']) frame.addEventListener(type, () => log.push(type));
  // Focusing the frame takes this window's focus, which jsdom does not say.
  const say = (type) => window.dispatchEvent(new window.Event(type)), focus = frame.focus.bind(frame);
  frame.focus = () => { focus(); say('blur'); };
  reveal();
  log.length = 0;
  const loaded = () => frame.dispatchEvent(new window.Event('load')), settle = () => due.splice(0).forEach((fn) => fn());
  return { say, document, frame, log, loaded, settle, load: () => { loaded(); settle(); } };
}

test('at load the frame is let go and focused again', () => {
  const { say, document, frame, log, load } = shell();
  assert.equal(document.activeElement, frame, 'the reveal focused the frame');
  say('focus');   // the new document has replaced the old
  load();
  assert.deepEqual(log, ['blur', 'focus']);
  assert.equal(document.activeElement, frame);
});

test('a button the reader reached while the page loaded keeps the focus', () => {
  const { document, load } = shell();
  document.getElementById('b').focus();
  load();
  assert.equal(document.activeElement.id, 'b');
});

test('the frame is given the keyboard a moment after its load, unless the reader has gone elsewhere by then', () => {
  const one = shell(), two = shell();
  for (const s of [one, two]) { s.say('focus'); s.loaded(); assert.deepEqual(s.log, [], 'not at the load itself'); }
  one.settle();
  assert.deepEqual(one.log, ['blur', 'focus']);
  two.document.getElementById('b').focus();
  two.settle();
  assert.equal(two.document.activeElement.id, 'b');
});

test('a frame the reader has clicked into is left alone', () => {
  const { say, log, load } = shell();
  say('focus');
  say('blur');
  load();
  assert.deepEqual(log, []);
});

test('a click so soon after the new document that this window never had its focus back is left alone', () => {
  const { log, load } = shell();
  load();
  assert.deepEqual(log, []);
});

test('where the news of the new document comes just after its load, the frame is focused again then', () => {
  const { say, document, frame, log, load } = shell();
  load();
  assert.deepEqual(log, [], 'the frame seemed to have the keyboard');
  say('focus');
  assert.deepEqual(log, ['blur', 'focus']);
  assert.equal(document.activeElement, frame);
  say('focus');
  assert.equal(log.length, 2, 'once');
});

test('this window having its focus back later, or by way of a button, leaves the frame alone', (t) => {
  const at = performance.now(), one = shell(), two = shell();
  one.load();
  one.document.getElementById('b').focus();
  one.say('focus');
  assert.equal(one.document.activeElement.id, 'b');
  two.load();
  t.mock.method(performance, 'now', () => at + 5000);
  two.say('focus');
  assert.deepEqual(two.log, []);
});

test('in a frame of another page the keyboard stays where the reader is, and is handed on when it comes', () => {
  const framed = { keys: false };
  const { say, document, frame, load } = shell({ framed });
  assert.notEqual(document.activeElement, frame, 'not taken at the reveal');
  say('focus');
  load();
  framed.keys = false;
  assert.notEqual(document.activeElement, frame, 'nor at the load');
  framed.keys = true;
  say('focus');
  assert.equal(document.activeElement, frame, 'a click, or an outer renderer, brings it');
});
