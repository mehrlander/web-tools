// alpineComponents/cm-editor.js: the plain editor a page mounts, over a
// stand-in for kits/cm6.js that answers when a case says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow();
await startAlpine(window, ['lib/alpineComponents/cm-editor.js']);
const notes = [];
window.__note = (e) => notes.push(e.message);

// The options each editor was made with, what it was told since, and its answer.
const made = [];
globalThis.cm6 = window.cm6 = { create: (el, o) => new Promise((yes, no) => {
  const told = [], to = (name) => (...a) => told.push([name, ...a]);
  let text = o.value;
  const handle = { view: {}, getValue: () => text, setValue(v) { text = v; told.push(['setValue', v]); },
    setLanguage: to('setLanguage'), setWrap: to('setWrap'), setReadOnly: to('setReadOnly'), focus: to('focus'), destroy: to('destroy') };
  made.push({ o, told, type(v) { text = v; o.onChange(v); }, ready: () => yes(handle), fail: (m) => no(new Error(m)) });
}) };
const show = async (opts) => {
  const { el, data, done } = await mount(window, 'cmEditor', { props: opts });
  return { el, data, done, cm: made.pop() };
};

test('the editor opens on what the page gave it, tells the page what is typed, and follows what the page changes', async () => {
  const typed = [], picked = [];
  const { data, cm, done } = await show({ value: 'a', language: 'js', readonly: true, onChange: (t) => typed.push(t), onSelection: (s) => picked.push(s) });
  assert.deepEqual([cm.o.value, cm.o.language, cm.o.wrap, cm.o.readOnly], ['a', 'js', true, true]);
  cm.ready();
  await until(() => data.cm, 'the editor');
  cm.type('ab'); await tick(2);
  assert.deepEqual([typed, data.value], [['ab'], 'ab']);
  assert.deepEqual(cm.told, [], 'what was typed is not set again, which would move the cursor');
  cm.o.onSelection({ start: 0, end: 1, text: 'a' });
  assert.equal(picked[0].text, 'a');
  Object.assign(data, { value: 'new', language: 'html', wrap: false, readonly: false }); await tick(2);
  assert.deepEqual(cm.told, [['setValue', 'new'], ['setLanguage', 'html'], ['setWrap', false], ['setReadOnly', false]]);
  data.focus(); done(); await tick(2);
  assert.deepEqual(cm.told.slice(4), [['focus'], ['destroy']]);
});

test('an editor that does not load says so in its place, and one that arrives after its page has gone is taken down', async () => {
  const lost = await show({});
  lost.cm.fail('module imports failed');
  await until(() => lost.el.textContent === 'The editor did not load: module imports failed', 'the words');
  assert.deepEqual(notes, ['module imports failed']);
  lost.done();
  const late = await show({});
  late.done(); await tick(2);
  late.cm.ready(); await tick(2);
  assert.deepEqual(late.cm.told, [['destroy']]);
});
