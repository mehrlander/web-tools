// kits/swipe-deck.js — a go() into a track with no width lands once the track
// has width.
//
// Owner report, 2026-12-11: in the Docs view, two of six held edits on one
// document showed `old` with the `inline` stop lit. md-diff places a block on
// `inline` with deck.go(1) one frame after building it, and go() scrolls to
// `1 * track.clientWidth`. A track built inside `display:none`, or before it
// is attached, has clientWidth 0, so the scroll went nowhere; and hiding a
// track that has width resets its scrollLeft to 0, which the deck then reported
// as a move to slide 0. node/render/scenarios/md-diff-start.mjs shows both in a
// browser.
//
// jsdom has no layout and no ResizeObserver, so this file supplies both: a
// clientWidth the test sets per track, and an observer the test fires by hand.
// It asserts the contract (the target is kept, the track is placed on it when
// its width arrives, and a track with no width reports nothing), not pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });

const observers = [];
window.ResizeObserver = class {
  constructor(cb) { this.cb = cb; this.els = []; observers.push(this); }
  observe(el) { this.els.push(el); }
  disconnect() { this.els = []; }
};
const resized = (el) => observers.filter((o) => o.els.includes(el)).forEach((o) => o.cb([{ target: el }]));

const widths = new WeakMap();
Object.defineProperty(window.Element.prototype, 'clientWidth', {
  configurable: true, get() { return widths.get(this) || 0; } });
window.Element.prototype.scrollTo = function ({ left, behavior }) {
  (this.__moves ||= []).push({ left, behavior });
  // A track with no width cannot scroll anywhere.
  Object.defineProperty(this, 'scrollLeft', { value: this.clientWidth ? left : 0, configurable: true, writable: true });
  this.dispatchEvent(new window.Event('scroll'));
};

new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/swipe-deck.js'), 'utf8'))();
const sd = window.swipeDeck;
const frames = () => new Promise((r) => setTimeout(r, 40));

test('a go() into a track with no width lands on its slide once the track is laid out', async () => {
  const deck = sd.core(3, () => {}, { slideScroll: false });
  const seen = [];
  deck.onSlide((a) => seen.push(a));
  deck.go(1);
  assert.equal(deck.track.scrollLeft, 0, 'no width: the scroll goes nowhere');
  await frames();
  assert.deepEqual(seen, [], 'a track with no width reports no slide');

  widths.set(deck.track, 400);
  resized(deck.track);
  const last = deck.track.__moves.at(-1);
  assert.deepEqual(last, { left: 400, behavior: 'instant' }, 'placed on slide 1, instantly, when the width arrives');
  await frames();
  assert.equal(deck.active(), 1);
  assert.deepEqual(seen, [1], 'and it reports the slide it landed on');
});

test('hiding a track that has width keeps its slide, and showing it puts it back', async () => {
  const deck = sd.core(3, () => {}, { slideScroll: false });
  widths.set(deck.track, 400);
  resized(deck.track);
  const seen = [];
  deck.onSlide((a) => seen.push(a));
  deck.go(2, 'instant');
  await frames();
  assert.deepEqual(seen, [2]);

  // display:none: the width goes to 0 and the engine resets scrollLeft.
  widths.set(deck.track, 0);
  resized(deck.track);
  Object.defineProperty(deck.track, 'scrollLeft', { value: 0, configurable: true, writable: true });
  deck.track.dispatchEvent(new window.Event('scroll'));
  await frames();
  assert.deepEqual(seen, [2], 'the reset while hidden is not reported as a move to slide 0');

  widths.set(deck.track, 400);
  resized(deck.track);
  assert.deepEqual(deck.track.__moves.at(-1), { left: 800, behavior: 'instant' });
  await frames();
  assert.equal(deck.active(), 2);
});

test('a resize that keeps the width does not move the track', () => {
  const deck = sd.core(3, () => {}, { slideScroll: false });
  widths.set(deck.track, 400);
  resized(deck.track);
  const n = (deck.track.__moves || []).length;
  resized(deck.track);
  assert.equal((deck.track.__moves || []).length, n, 'a height change alone writes nothing');
});

// Owner report, 2026-12-16: the Held tab still opened change blocks on `old`
// with `inline` lit, after the fix above. The tab regroups its list when the
// matters arrive, and its strip's keyed x-for moves each card element: remove
// and put back in one task. The engine gives the track a new box, whose
// scrollLeft is 0, sends no scroll event, and the width is the same before
// and after, so the observer sees nothing. What the new box does start is the
// track's CSS animation, so the browser sends `animationstart`; jsdom has no
// CSS, so this test sends it, as it fires the observer above by hand.
test('a track moved in the document goes back to its slide', async () => {
  const host = window.document.createElement('div');
  window.document.body.append(host);
  const deck = sd.core(3, () => {}, { slideScroll: false });
  host.append(deck.track);
  widths.set(deck.track, 400);
  resized(deck.track);
  const seen = [];
  deck.onSlide((a) => seen.push(a));
  deck.go(1, 'instant');
  await frames();
  assert.deepEqual(seen, [1]);

  // A keyed x-for's move: out of the document and back, the width unchanged.
  deck.track.remove();
  Object.defineProperty(deck.track, 'scrollLeft', { value: 0, configurable: true, writable: true });
  host.append(deck.track);
  deck.track.dispatchEvent(new window.Event('animationstart', { bubbles: true }));
  assert.deepEqual(deck.track.__moves.at(-1), { left: 400, behavior: 'instant' }, 'put back on slide 1');
  await frames();
  assert.equal(deck.active(), 1);
  assert.deepEqual(seen, [1, 1], 'and it reports the slide it is on');
});

test('a nested deck\'s animationstart does not move the deck around it', () => {
  const outer = sd.core(3, () => {}, { slideScroll: false });
  const inner = sd.core(3, () => {}, { slideScroll: false });
  outer.track.firstElementChild.append(inner.track);
  widths.set(outer.track, 400);
  resized(outer.track);
  outer.go(2, 'instant');
  Object.defineProperty(outer.track, 'scrollLeft', { value: 0, configurable: true, writable: true });
  const n = outer.track.__moves.length;
  inner.track.dispatchEvent(new window.Event('animationstart', { bubbles: true }));
  assert.equal(outer.track.__moves.length, n, 'the event bubbled from the inner track; the outer stays put');
});
