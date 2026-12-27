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
