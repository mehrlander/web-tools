// kits/swipe-deck.js — the keys of a strip embedded in a page.
//
// A deck opened with open() steps on Left and Right itself. A strip a page
// embeds with core() answered nothing until 2026-10-06 unless its caller wired
// a handler, and five callers had, each to the same rule. `core({ keys })` and
// `swipeDeck.keys()` are that rule, held once: the strip takes the arrows while
// the pointer is over its host or focus is inside it, never while typing, the
// innermost host wins, and a strip under a deck is out of reach.
//
// jsdom has no pointer, so `:hover` never matches here and every case arms the
// strip by focus, which is the other half of the same condition.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow();
fakeLayout(window, { width: 400 });
const { swipeDeck: sd } = runLib(window, 'lib/kits/swipe-deck.js');
const doc = window.document;

// From the element that has focus, as a key from a reader's keyboard is, so the
// event travels the document and reaches window in both phases.
const key = (k, extra = {}) => (doc.activeElement || doc.body).dispatchEvent(
  new window.KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...extra }));

// A card the way a page builds one: a head row with a control in it, and the
// track under it. `keys` is the card, so focus on the head's button arms it.
function strip(n, parent = doc.body) {
  const card = doc.createElement('div');
  const btn = doc.createElement('button');
  btn.textContent = 'head';
  card.append(btn);
  const core = sd.core(n, (i, el) => { el.textContent = 'card ' + i; }, { keys: card });
  card.append(core.track);
  parent.append(card);
  return { card, btn, core };
}

test('focus in the card arms it: Right steps the track, Left steps it back', () => {
  const s = strip(4);
  s.btn.focus();
  key('ArrowRight');
  assert.equal(s.core.active(), 1);
  key('ArrowLeft');
  assert.equal(s.core.active(), 0);
  s.card.remove();
});

test('with neither the pointer nor focus in the card, the keys are not taken', () => {
  const s = strip(4);
  doc.body.focus();
  const ev = new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  doc.body.dispatchEvent(ev);
  assert.equal(s.core.active(), 0);
  assert.equal(ev.defaultPrevented, false, 'an event the strip did not take is left alone');
  s.card.remove();
});

test('typing in a field inside the card, or a modifier held, leaves the keys to the page', () => {
  const s = strip(4);
  const input = doc.createElement('input');
  s.card.prepend(input);
  input.focus();
  key('ArrowRight');
  assert.equal(s.core.active(), 0, 'the caret moves, not the strip');
  input.remove();
  const ta = doc.createElement('textarea');
  s.card.prepend(ta);
  ta.focus();
  const taEv = new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  ta.dispatchEvent(taEv);
  assert.equal(s.core.active(), 0, 'a textarea keeps the arrows too');
  assert.equal(taEv.defaultPrevented, false);
  ta.remove();
  const ce = doc.createElement('div');
  ce.setAttribute('contenteditable', 'true');
  ce.tabIndex = 0;
  Object.defineProperty(ce, 'isContentEditable', { value: true, configurable: true });
  s.card.prepend(ce);
  ce.focus();
  const ceEv = new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  ce.dispatchEvent(ceEv);
  assert.equal(s.core.active(), 0, 'a contenteditable keeps the arrows too');
  assert.equal(ceEv.defaultPrevented, false);
  ce.remove();
  s.btn.focus();
  key('ArrowRight', { shiftKey: true });
  key('ArrowRight', { metaKey: true });
  assert.equal(s.core.active(), 0);
  s.card.remove();
});

test('a strip of one card does not take the key', () => {
  const s = strip(1);
  s.btn.focus();
  const ev = new window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  doc.activeElement.dispatchEvent(ev);
  assert.equal(ev.defaultPrevented, false);
  s.card.remove();
});

test('the innermost strip wins: a strip inside another card takes the key from it', () => {
  const outer = strip(5);
  const inner = strip(3, outer.card);
  inner.btn.focus();
  key('ArrowRight');
  assert.equal(inner.core.active(), 1, 'the inner strip stepped');
  assert.equal(outer.core.active(), 0, 'and the strip around it did not');
  outer.btn.focus();
  key('ArrowRight');
  assert.equal(outer.core.active(), 1, 'focus elsewhere on the outer card steps the outer strip');
  assert.equal(inner.core.active(), 1);
  outer.card.remove();
});

test('a key pressed again before the track arrives counts from where it is headed', () => {
  const s = strip(6);
  // A smooth scroll still in flight: the track has not moved yet.
  s.core.track.scrollTo = () => {};
  s.btn.focus();
  key('ArrowRight');
  key('ArrowRight');
  let to = null;
  s.core.track.scrollTo = ({ left }) => { to = left / 400; };
  key('ArrowRight');
  assert.equal(to, 3, 'three presses, three cards, though the track had not moved');
  s.card.remove();
});

test('a strip under a deck is out of reach; one inside the deck on top takes the key from the deck', () => {
  const under = strip(4);
  under.btn.focus();
  const deck = sd.open({ count: 3, title: 'deck', render: (i, el) => { el.textContent = 'slide ' + i; } });
  // Focus is still on the strip under the overlay, which the reader cannot see.
  under.btn.focus();
  key('ArrowRight');
  assert.equal(under.core.active(), 0, 'the covered strip did not step');
  assert.equal(deck.deck.active(), 1, 'the deck did, by its own keys');

  const inside = strip(3, deck.el);
  inside.btn.focus();
  key('ArrowRight');
  assert.equal(inside.core.active(), 1, 'the strip in the deck stepped');
  assert.equal(deck.deck.active(), 1, 'and the deck around it did not');
  deck.drop();
  under.card.remove();
});

test('keys() serves a track built some other way, one registration per host, and off() forgets it', () => {
  const host = doc.createElement('div');
  const btn = doc.createElement('button');
  host.append(btn);
  doc.body.append(host);
  let at = 0, n = 3;
  const off1 = sd.keys(host, d => { at += d; }, () => n);
  const off2 = sd.keys(host, d => { at += 10 * d; }, () => n);
  btn.focus();
  key('ArrowRight');
  assert.equal(at, 10, 'registering the host again replaced the first registration');
  off1();
  key('ArrowRight');
  assert.equal(at, 20, 'an off() from a replaced registration does not remove its successor');
  n = 1;
  key('ArrowRight');
  assert.equal(at, 20, 'under two, the key is not taken');
  n = 3;
  off2();
  key('ArrowRight');
  assert.equal(at, 20, 'after its own off() the host no longer answers');
  host.remove();
});

test('a click in the card hands it the keys: a host is made focusable, and focus on it arms the strip', () => {
  // The head row's title is plain text, and a click on plain text puts focus
  // nowhere, so the arrows answered only while the pointer stayed over the
  // card (owner, 2026-11-03). keys() makes the host itself focusable; a host
  // that already declares a tabindex keeps its own.
  const host = doc.createElement('div');
  const title = doc.createElement('span');
  title.textContent = 'a view';
  host.append(title);
  doc.body.append(host);
  let at = 0;
  sd.keys(host, d => { at += d; }, () => 3);
  assert.equal(host.getAttribute('tabindex'), '-1');
  host.focus();
  assert.equal(doc.activeElement, host, 'the card itself takes focus');
  key('ArrowRight');
  assert.equal(at, 1, 'and with focus on it, Right steps the strip');
  host.remove();
  const own = doc.createElement('div');
  own.setAttribute('tabindex', '0');
  doc.body.append(own);
  sd.keys(own, () => {}, () => 3);
  assert.equal(own.getAttribute('tabindex'), '0', 'a declared tabindex stays');
  own.remove();
});
