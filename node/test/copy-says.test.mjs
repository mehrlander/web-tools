// A copy says whether the browser made it: window.copy (lib/vanilla-bundle.js) and
// Alpine's $clip over it (lib/alpine-bundle.js).
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, runLib, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><body></body>' });
runLib(window, 'lib/vanilla-bundle.js');
await startAlpine(window, ['lib/alpine-bundle.js'], { kits: false });
let refuse = false;
const written = [];
Object.defineProperty(window, 'isSecureContext', { value: true });
Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => {
  if (refuse) throw Object.assign(new Error('no'), { name: 'NotAllowedError' });
  written.push(t);
} } });
window.document.hasFocus = () => true;
window.document.execCommand = () => false;
const toasts = () => window.Alpine.store('toasts').map((t) => t.msg ?? t.message ?? JSON.stringify(t));

test('$clip says Copied when it was, and that the browser refused it when it was not', async () => {
  const { el } = await mount(window, '<div x-data="{}"><button @click="$clip(\'x\')">Copy</button></div>');
  el.querySelector('button').click();
  await until(() => toasts().some((m) => /Copied/.test(m)));
  assert.deepEqual(written, ['x']);
  window.Alpine.store('toasts').splice(0);
  refuse = true;
  el.querySelector('button').click();
  await until(() => toasts().some((m) => /refused the copy/.test(m)));
  assert.ok(!toasts().some((m) => /Copied/.test(m)));
  refuse = false;
});

test('a toast is drawn on a page that has no place for one, and once on a page that has', async () => {
  const { document: doc } = window, drawn = () => [...doc.querySelectorAll('.alert')].map((a) => a.querySelector('span').textContent);
  const store = window.Alpine.store('toasts'), box = () => doc.querySelectorAll('[x-show*="$store.toasts"]').length;
  store.splice(0);
  window.Alpine.store('toast')('check', 'Kept');
  await until(() => drawn().length);
  assert.deepEqual([drawn(), box()], [['Kept'], 1], 'nothing on the page drew the list, so the words were shown to nobody');
  window.Alpine.store('toast')('check', 'Again');
  await until(() => drawn().length === 2);
  assert.equal(box(), 1);
  store.splice(0);
  doc.querySelector('[x-show*="$store.toasts"]').remove();
  const { el } = await mount(window, '<div x-data="{}"><template x-for="t in $store.toasts" :key="t.id"><div class="alert"><span x-text="t.msg"></span></div></template></div>');
  window.Alpine.store('toast')('check', 'Its own place');
  await until(() => drawn().length);
  assert.deepEqual([drawn(), box()], [['Its own place'], 0]);
  el.remove(); store.splice(0);
});

test('copy() logs once, gives back the text, and never writes it again later', async (t) => {
  const logged = [];
  t.mock.method(window.console, 'log', (...a) => logged.push(a.join(' ')));
  t.mock.method(console, 'log', (...a) => logged.push(a.join(' ')));
  refuse = true; written.length = 0;
  assert.equal(window.copy({ a: 1 }), '{\n  "a": 1\n}');
  await new Promise((r) => setTimeout(r));
  refuse = false;
  window.dispatchEvent(new window.Event('focus'));
  await new Promise((r) => setTimeout(r));
  assert.deepEqual(written, []);
  assert.equal(logged.length, 1);
});
