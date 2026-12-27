// bootstrap.mjs gives a test window a browser's order of frames: what one
// callback leaves to a promise runs before the next callback. Alpine's x-show
// rests on it, since its hide waits on a promise and its show does not.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow } from './bootstrap.mjs';

const { window } = makeWindow();

test("a frame callback's promises run before the next callback of the same frame", async () => {
  const ran = [];
  await new Promise((done) => {
    window.requestAnimationFrame(() => { ran.push('hide asked'); Promise.resolve().then(() => ran.push('hidden')); });
    window.requestAnimationFrame(() => { ran.push('shown'); done(); });
  });
  assert.deepEqual(ran, ['hide asked', 'hidden', 'shown']);
});

test('a frame can be called off, before it or by a callback earlier in it', async () => {
  const ran = [];
  await new Promise((done) => {
    window.cancelAnimationFrame(window.requestAnimationFrame(() => ran.push('before')));
    let second;
    window.requestAnimationFrame(() => window.cancelAnimationFrame(second));
    second = window.requestAnimationFrame(() => ran.push('within'));
    window.requestAnimationFrame(() => done());
  });
  assert.deepEqual(ran, []);
});
