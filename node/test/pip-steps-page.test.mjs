// pages/pip-steps.html: each card is as long as the video says, Float stays after a tap
// that came too early, and steps that cannot be read are said.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { openPage } from './open-page.mjs';

const { window } = makeWindow({ html: '<!doctype html><html data-no-fab><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/pip-steps.html' });
const cards = Array.from({ length: 7 }, (_, i) => ({ lines: ['Step ' + (i + 1)] })), on = {};
let answer, refusal;
window.AppCssProbe = { start() {} };
window.fetch = async () => typeof answer === 'number' ? { ok: false, status: answer } : { ok: true, json: async () => answer };
window.MediaMetadata = class {};
Object.defineProperty(window.navigator, 'mediaSession', { value: { setActionHandler: (k, fn) => { on[k] = fn; } } });
Object.defineProperty(window.document, 'pictureInPictureEnabled', { value: true });
Object.assign(window.HTMLMediaElement.prototype, { play: async () => {}, requestPictureInPicture: async () => { throw refusal; } });
async function open(length = 70) {
  const p = await openPage(window, 'pip-steps.html', { gh: fakeGH() }), v = p.root.querySelector('video');
  Object.defineProperty(v, 'duration', { configurable: true, value: length });
  let at = 0;
  Object.defineProperty(v, 'currentTime', { configurable: true, get: () => at, set: (t) => { at = t; } });
  return { p, d: p.data(), v, known: () => v.dispatchEvent(new window.Event('loadedmetadata')) };
}

test('the next button goes card by card through a video whose cards last ten seconds', async () => {
  answer = { title: 'Seven steps', cards };
  const { p, v, known } = await open();
  known();
  await p.says('7 cards · 10s each · 70s loop');
  const seen = [];
  for (let i = 0; i < 7; i++) { on.nexttrack(); seen.push(v.currentTime / 10 + 1); }
  assert.deepEqual(seen, [2, 3, 4, 5, 6, 7, 7]);
});

test('Float tapped before the video is in stays, and goes only where nothing can float', async () => {
  answer = { cards };
  const { p, d } = await open(), refuse = async (name) => { refusal = Object.assign(new Error('no'), { name }); await p.tap('Float'); };
  await until(() => p.button('Float'), 'the button');
  await refuse('InvalidStateError');
  await p.says('The video is still loading');
  assert.deepEqual([!!p.button('Float'), d.listed], [true, false]);
  await refuse('NotSupportedError');
  await until(() => !p.button('Float') && p.shows('Step 1'), 'the list in its place');
});

test('steps that cannot be read are said, and read again at a tap', async () => {
  answer = 404;
  const { p, d } = await open();
  await p.says('The steps could not be read: HTTP 404');
  answer = { cards };
  await p.tap('Try again');
  await until(() => d.cards.length === 7, 'the steps');
});
