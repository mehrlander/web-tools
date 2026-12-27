// What the page keeps of its console: lib/gh-api.js from the first line, then
// lib/kits/console.js over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, repoRoot } from './bootstrap.mjs';
import { readFileSync } from 'node:fs';
import path from 'node:path';

const text = (p) => readFileSync(path.join(repoRoot, p), 'utf8');
const { window } = makeWindow({ html: '<!doctype html><body></body>' });
const said = [];
const con = Object.fromEntries(['log', 'info', 'warn', 'error', 'debug', 'table', 'clear'].map((k) => [k, (...a) => said.push(k)]));
const run = (code) => new Function('window', 'console', 'CustomEvent', code)(window, con, window.CustomEvent);

run(text('lib/gh-api.js').split('\n// THE SELECTION')[0]);   // the rest runs only as a module
con.warn('early');
run(text('lib/kits/console.js'));
const last = () => window.consoleKit.history.at(-1);

test('what was logged before the kit is in its history', () => {
  assert.deepEqual(window.consoleKit.history.map((e) => [e.level, e.msg]), [['warn', 'early']]);
});

test('an Error is kept by its message, in both records', () => {
  con.warn('x failed:', new TypeError('boom'), { a: 1 });
  for (const e of [last(), window.__consoleLogs.at(-1)]) assert.match(e.msg, /^x failed: TypeError: boom[^]* {"a":1}$/);
  // An engine whose stack does not open with the message.
  assert.match(window.__logText([Object.assign(new Error('boom'), { stack: 'at f (a.js:1:2)' })]), /^Error: boom\nat f /);
});

test('an element is kept by its opening tag, and not by the scope Alpine keeps on it', () => {
  const el = window.document.createElement('i');
  el.setAttribute('x-text', 'nope');
  el.textContent = 'what it holds';
  el._x_dataStack = [{ rows: [1, 2, 3], run() {} }];
  con.warn('Alpine Expression Error: nope', el, { at: el });
  assert.equal(last().msg, 'Alpine Expression Error: nope <i x-text="nope"> {"at":"<i x-text=\\"nope\\">"}');
  assert.equal(window.__consoleLogs.at(-1).msg, last().msg);
  assert.deepEqual(last().args, ['Alpine Expression Error: nope', '<i x-text="nope">', { at: '<i x-text="nope">' }]);
});

test('an uncaught error is kept once in each', () => {
  const was = window.consoleKit.history.length, had = window.__consoleLogs.length;
  window.dispatchEvent(new window.ErrorEvent('error', { message: 'bang' }));
  assert.equal(window.consoleKit.history.length, was + 1);
  assert.equal(window.__consoleLogs.length, had + 1);
  assert.deepEqual([last().level, last().msg, last().uncaught], ['error', 'bang', true]);
});

test('each keeps the newest thousand', () => {
  for (let i = 0; i < 1500; i++) con.log('line ' + i);
  assert.equal(window.__consoleLogs.length, 1000);
  assert.equal(window.consoleKit.history.length, 1000);
  assert.equal(last().msg, 'line 1499');
  assert.ok(window.consoleKit.truncated >= 500);
});
