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
import { JSDOM } from 'jsdom';
import { makeWindow, repoRoot, runLib } from './bootstrap.mjs';

const { window } = makeWindow();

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

const { swipeDeck: sd } = runLib(window, 'lib/kits/swipe-deck.js');
// The deck draws and reports on an animation frame; one asked for after it runs after it.
const frame = () => new Promise((r) => window.requestAnimationFrame(r));

test('a go() into a track with no width lands on its slide once the track is laid out', async () => {
  const deck = sd.core(3, () => {}, { slideScroll: false });
  const seen = [];
  deck.onSlide((a) => seen.push(a));
  deck.go(1);
  assert.equal(deck.track.scrollLeft, 0, 'no width: the scroll goes nowhere');
  await frame();
  assert.deepEqual(seen, [], 'a track with no width reports no slide');

  widths.set(deck.track, 400);
  resized(deck.track);
  const last = deck.track.__moves.at(-1);
  assert.deepEqual(last, { left: 400, behavior: 'instant' }, 'placed on slide 1, instantly, when the width arrives');
  await frame();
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
  await frame();
  assert.deepEqual(seen, [2]);

  // display:none: the width goes to 0 and the engine resets scrollLeft.
  widths.set(deck.track, 0);
  resized(deck.track);
  Object.defineProperty(deck.track, 'scrollLeft', { value: 0, configurable: true, writable: true });
  deck.track.dispatchEvent(new window.Event('scroll'));
  await frame();
  assert.deepEqual(seen, [2], 'the reset while hidden is not reported as a move to slide 0');

  widths.set(deck.track, 400);
  resized(deck.track);
  assert.deepEqual(deck.track.__moves.at(-1), { left: 800, behavior: 'instant' });
  await frame();
  assert.equal(deck.active(), 2);
});

// The Stage's Compare opened on the second of three files headed itself, and
// copied, the first pair: its slide draws in the deck's first frame, before the
// track has been moved to where it opens, and it asks the deck where it is.
test('a deck answers with the slide it opens on before its track is there', async () => {
  const said = [];
  const deck = sd.core(3, () => said.push(deck.active()), { start: 1, slideScroll: false });
  widths.set(deck.track, 400);
  await frame();
  assert.deepEqual(said, [1, 1, 1], 'each slide drawn in the first frame is told slide 1');
  resized(deck.track);
  assert.equal(deck.track.scrollLeft, 400);
  assert.equal(deck.active(), 1);
  widths.set(deck.track, 0);
  deck.track.scrollLeft = 0;
  assert.equal(deck.active(), 1, 'hidden, it is still on slide 1');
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
  await frame();
  assert.deepEqual(seen, [1]);

  // A keyed x-for's move: out of the document and back, the width unchanged.
  deck.track.remove();
  Object.defineProperty(deck.track, 'scrollLeft', { value: 0, configurable: true, writable: true });
  host.append(deck.track);
  deck.track.dispatchEvent(new window.Event('animationstart', { bubbles: true }));
  assert.deepEqual(deck.track.__moves.at(-1), { left: 400, behavior: 'instant' }, 'put back on slide 1');
  await frame();
  assert.equal(deck.active(), 1);
  assert.deepEqual(seen, [1], 'and says nothing, since the reader did not move');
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

// Each teardown case owns a clock, so pending work can be inspected without
// waiting for real time or sharing the earlier layout cases' scheduled work.
function lifecycle() {
  const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', {
    pretendToBeVisual: true, runScripts: 'outside-only', url: 'https://example.test/',
  });
  const w = dom.window, frames = new Map(), timers = new Map(), widths = new WeakMap();
  const subscriptions = new WeakMap(), observers = [];
  let id = 0;
  w.requestAnimationFrame = cb => { frames.set(++id, cb); return id; };
  w.cancelAnimationFrame = key => frames.delete(key);
  w.setTimeout = cb => { timers.set(++id, cb); return id; };
  w.clearTimeout = key => timers.delete(key);
  w.ResizeObserver = class {
    constructor(cb) { this.cb = cb; this.els = []; this.disconnects = 0; observers.push(this); }
    observe(el) { this.els.push(el); }
    disconnect() { this.els = []; this.disconnects++; }
  };
  const add = w.EventTarget.prototype.addEventListener, remove = w.EventTarget.prototype.removeEventListener;
  w.EventTarget.prototype.addEventListener = function (type, cb, options) {
    let types = subscriptions.get(this);
    if (!types) subscriptions.set(this, types = new Map());
    if (!types.has(type)) types.set(type, new Set());
    types.get(type).add(cb);
    return add.call(this, type, cb, options);
  };
  w.EventTarget.prototype.removeEventListener = function (type, cb, options) {
    subscriptions.get(this)?.get(type)?.delete(cb);
    return remove.call(this, type, cb, options);
  };
  Object.defineProperty(w.Element.prototype, 'clientWidth', { configurable: true,
    get() { return widths.get(this) ?? 400; } });
  w.Element.prototype.getBoundingClientRect = function () {
    return { left: 0, right: this.clientWidth, top: 0, bottom: 300, width: this.clientWidth, height: 300 };
  };
  w.Element.prototype.scrollTo = function ({ left, behavior }) {
    (this.moves ||= []).push({ left, behavior });
    this.scrollLeft = left;
    this.dispatchEvent(new w.Event('scroll'));
  };
  w.eval(readFileSync(path.join(repoRoot, 'lib/kits/swipe-deck.js'), 'utf8'));
  const host = w.document.createElement('div'), button = w.document.createElement('button');
  host.append(button); w.document.body.append(host);
  return { w, host, button, frames, timers, widths, observers,
    flush() { const callbacks = [...frames.values()]; frames.clear(); callbacks.forEach(cb => cb(0)); },
    listeners(el) { return [...(subscriptions.get(el)?.values() || [])].reduce((n, set) => n + set.size, 0); },
    key() { const event = new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
      button.focus(); button.dispatchEvent(event); return event; },
    close() { w.close(); },
  };
}

test('core destroy before first layout cancels initialization and relinquishes its keys', () => {
  const f = lifecycle(), rendered = [], released = [];
  try {
    const deck = f.w.swipeDeck.core(4, i => rendered.push(i), { keys: f.host, release: i => released.push(i) });
    f.host.append(deck.track);
    const pending = [...f.frames.values()];
    assert.equal(f.frames.size, 1, 'initial lazy rendering is pending');
    deck.destroy(); deck.destroy();
    assert.equal(f.frames.size, 0, 'the pending initial frame is cancelled');
    assert.equal(f.timers.size, 0);
    assert.equal(f.observers[0].disconnects, 1, 'the observer is disconnected once');
    assert.equal(f.listeners(deck.track), 0, 'the track no longer has event handlers');
    assert.equal(deck.track.isConnected, false);
    assert.equal(deck.track.childElementCount, 0, 'empty slide containers are released too');
    assert.equal(f.key().defaultPrevented, false, 'a connected former key host no longer claims arrows');
    pending.forEach(cb => cb(0));
    deck.build(2); deck.go(2);
    assert.deepEqual(rendered, [], 'a frame already queued for delivery cannot resurrect slides');
    assert.deepEqual(released, [], 'unbuilt slides do not receive release callbacks');
    assert.equal(deck.builtCount, 0);
  } finally { f.close(); }
});

test('core destroy releases live slides once and cancels scroll work and resize delivery', () => {
  const f = lifecycle(), rendered = [], released = [], seen = [];
  try {
    const deck = f.w.swipeDeck.core(8, (i, el) => { rendered.push(i); el.textContent = 'slide ' + i; }, {
      release(i) { released.push(i); if (i === 1) throw new Error('release failed'); },
    });
    f.host.append(deck.track); deck.onSlide(i => seen.push(i));
    f.flush(); deck.build(4); deck.go(5, 'instant');
    assert.equal(f.frames.size, 1, 'a scroll reading is pending');
    assert.equal(f.timers.size, 1, 'the quiet timer is pending');
    const pending = [...f.frames.values()], moves = deck.track.moves.length;
    deck.destroy(); deck.destroy();
    assert.deepEqual(released, [0, 1, 4], 'all built slides release once, even if one release fails');
    assert.equal(deck.builtCount, 0);
    assert.equal(f.frames.size, 0); assert.equal(f.timers.size, 0);
    assert.equal(f.listeners(deck.track), 0); assert.equal(deck.track.isConnected, false);
    f.widths.set(deck.track, 500);
    f.observers[0].cb([{ target: deck.track }]);
    pending.forEach(cb => cb(0));
    deck.track.dispatchEvent(new f.w.Event('scroll'));
    deck.go(2); deck.build(2);
    assert.equal(deck.track.moves.length, moves, 'late resize delivery and stale handles cannot scroll');
    assert.deepEqual(rendered, [0, 1, 4], 'late scroll delivery cannot rebuild a slide');
    assert.deepEqual(seen, [], 'destroyed slide listeners are not notified');
    assert.equal(f.frames.size, 0); assert.equal(f.timers.size, 0);
  } finally { f.close(); }
});

test('card-backed core destroy clears its own gesture handlers and timer as well as its inner core', () => {
  const f = lifecycle(), released = [], seen = [];
  try {
    const deck = f.w.swipeDeck.core(4, (i, el) => { el.textContent = 'place ' + i; }, {
      card: i => Math.floor(i / 2), keys: f.host, release: i => released.push(i),
    });
    f.host.append(deck.track); deck.onSlide(i => seen.push(i)); f.flush();
    deck.go(1, 'instant');
    assert.equal(deck.active(), 1);
    assert.equal(f.timers.size, 2, 'inner and card-level quiet timers both exist');
    assert.ok(f.listeners(deck.track), 'the scroll and gesture handlers are installed');
    deck.destroy(); deck.destroy();
    assert.deepEqual(released, [0, 1, 2], 'each rendered place releases once, including the place redrawn earlier');
    assert.equal(deck.builtCount, 0); assert.equal(f.frames.size, 0); assert.equal(f.timers.size, 0);
    assert.equal(f.listeners(deck.track), 0); assert.equal(f.observers[0].disconnects, 1);
    assert.equal(f.key().defaultPrevented, false);
    deck.go(3); deck.build(3);
    assert.equal(deck.active(), 1, 'the destroyed card-level handle stops changing selection');
    assert.deepEqual(seen, [1]);
  } finally { f.close(); }
});

test('destroying an older core does not unregister a replacement on the same key host', () => {
  const f = lifecycle();
  try {
    const older = f.w.swipeDeck.core(3, () => {}, { keys: f.host });
    const newer = f.w.swipeDeck.core(3, () => {}, { keys: f.host });
    f.host.append(older.track, newer.track); f.flush();
    older.destroy();
    assert.equal(f.key().defaultPrevented, true);
    assert.equal(newer.active(), 1, 'the replacement retains keyboard navigation');
    newer.destroy();
    assert.equal(f.key().defaultPrevented, false, 'the last registration is released');
  } finally { f.close(); }
});

test('preload: 0 builds only the active slide instead of neighbours on start and navigation', async () => {
  const lazyBuilt = [], defaultBuilt = [];
  const lazyDeck = sd.core(5, (i) => lazyBuilt.push(i), { start: 2, preload: 0, slideScroll: false });
  const defDeck = sd.core(5, (i) => defaultBuilt.push(i), { start: 2, slideScroll: false });
  await frame();
  assert.deepEqual(lazyBuilt, [2], 'preload: 0 builds only start slide 2');
  assert.equal(lazyDeck.builtCount, 1);
  assert.deepEqual(defaultBuilt, [2, 1, 3], 'default builds start slide and both neighbours');
  assert.equal(defDeck.builtCount, 3);
  widths.set(lazyDeck.track, 400);
  resized(lazyDeck.track);
  lazyDeck.go(3, 'instant');
  await frame();
  assert.deepEqual(lazyBuilt, [2, 3], 'navigating to 3 builds only 3');
  lazyDeck.destroy();
  defDeck.destroy();
});
