// kits/deck-find.js — Ctrl+F inside a deck finds in the slide on screen
// (inquiry view-search-9l12tr, question 3). Pinned here, browser-free: which
// presses it takes and which it leaves (the session reader's own find, a key
// a slide already took, the second press), and that it counts the matches in
// the slide in front and not in a neighbour. Painting is the CSS Custom
// Highlight API, which jsdom lacks, so nothing here asserts about pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, loadKit, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
// jsdom lays nothing out; every element counts as on screen, and the track's
// children answer the centre-line probe by the slide marked `data-front`.
window.Element.prototype.getClientRects = function () { return [{}]; };
window.Element.prototype.getBoundingClientRect = function () {
  if (this.hasAttribute?.('data-front')) return { left: 0, right: 100, width: 100 };
  if (this.hasAttribute?.('data-slide')) return { left: 100, right: 200, width: 100 };
  return { left: 0, right: 100, width: 100 };
};
window.Element.prototype.scrollIntoView = function () {};
loadKit('deck-find', { window });
const DF = window.DeckFind;

function deck({ session = false } = {}) {
  const el = doc.createElement('div');
  const track = doc.createElement('div');
  const front = doc.createElement('section');
  front.setAttribute('data-front', '');
  front.textContent = 'alpha beta Alpha gamma alpha';
  const next = doc.createElement('section');
  next.setAttribute('data-slide', '');
  next.textContent = 'alpha alpha alpha';
  track.append(front, next);
  el.append(track);
  if (session) {
    const f = doc.createElement('input');
    f.setAttribute('data-conversation-find', '');
    el.append(f);
  }
  doc.body.append(el);
  window.swipeDeck = { stack: [{}], top: () => ({ el, deck: { track } }) };
  return el;
}
const press = (ev = {}) => {
  let prevented = false;
  const e = { key: 'f', ctrlKey: true, defaultPrevented: false, preventDefault() { prevented = true; }, ...ev };
  return { took: DF.key(e), prevented };
};

test('Ctrl+F in a deck opens a find bar over the slide in front', async () => {
  const el = deck();
  const { took, prevented } = press();
  assert.equal(took, true);
  assert.equal(prevented, true);
  const input = el.querySelector('[data-deck-find] input');
  assert.ok(input, 'the bar is in the deck');
  assert.equal(doc.activeElement, input);
  input.value = 'alpha';
  input.dispatchEvent(new window.Event('input'));
  await until(() => DF.state().hits, 'the first matches');
  // Three in the front slide, case-insensitive; the neighbour's three are not counted.
  assert.equal(DF.state().hits, 3);
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.equal(DF.state().at, 1);
  const enter = (shiftKey) => input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', shiftKey }));
  enter(false); enter(false);
  assert.equal(DF.state().at, 0, 'past the last match comes the first');
  enter(true);
  assert.equal(DF.state().at, 2, 'and back from the first comes the last');
  // Pressed again with the field focused, the key is the browser's.
  assert.equal(press().took, false);
  DF.close();
  assert.equal(el.querySelector('[data-deck-find]'), null);
  assert.equal(DF.state().hits, 0);
  el.remove();
});

test('a match screens away is gone to at once, and a near one smoothly', async () => {
  const el = deck(), went = [], front = el.querySelector('[data-front]');
  front.innerHTML = '<p>delta near</p><p>delta far</p>';
  [...front.children].forEach((p, i) => {
    p.getBoundingClientRect = () => ({ left: 0, right: 100, width: 100, top: i * 100000 });
    p.scrollIntoView = (o) => went.push([p.textContent, o.behavior]);
  });
  press();
  const input = el.querySelector('[data-deck-find] input');
  input.value = 'delta';
  input.dispatchEvent(new window.Event('input'));
  await until(() => DF.state().hits, 'the matches');
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.deepEqual(went, [['delta near', 'smooth'], ['delta far', 'instant']]);
  DF.close();
  el.remove();
});

test('a swipe to another slide runs the query again there', async () => {
  const el = deck();
  press();
  const input = el.querySelector('[data-deck-find] input');
  input.value = 'gamma';
  input.dispatchEvent(new window.Event('input'));
  await until(() => DF.state().hits, 'the first match');
  assert.equal(DF.state().hits, 1);
  const track = el.firstElementChild, [front, next] = track.children;
  front.removeAttribute('data-front'); front.setAttribute('data-slide', '');
  next.removeAttribute('data-slide'); next.setAttribute('data-front', '');
  next.textContent = 'gamma gamma';
  track.dispatchEvent(new window.Event('scrollend'));
  assert.equal(DF.state().hits, 2, 'the matches are the new slide\'s');
  DF.close();
  el.remove();
});

test('the header magnifier over a deck opens the find bar, unless no deck is in front', () => {
  const el = deck();
  assert.equal(DF.openTop(), true);
  assert.ok(el.querySelector('[data-deck-find]'));
  DF.close();
  el.remove();
  window.swipeDeck = { stack: [], top: () => null };
  assert.equal(DF.openTop(), false, 'with no deck the magnifier keeps its own job');
});

test('the session reader and a slide that took the key keep it', () => {
  const s = deck({ session: true });
  assert.equal(press().took, false, 'the session reader answers Ctrl+F itself');
  s.remove();
  const p = deck();
  assert.equal(press({ defaultPrevented: true }).took, false, 'the PDF stage took it first');
  assert.equal(press({ shiftKey: true }).took, false);
  assert.equal(press({ ctrlKey: false }).took, false);
  p.remove();
});

test('a count that stopped at its limit says so on every step', async () => {
  const el = deck();
  el.querySelector('[data-front]').textContent = 'ab '.repeat(2100);
  press();
  const input = el.querySelector('[data-deck-find] input'), count = () => el.querySelector('[aria-live]').textContent;
  input.value = 'ab';
  input.dispatchEvent(new window.Event('input'));
  await until(() => count() === '1/2000+', 'the first count');
  input.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  assert.equal(count(), '2/2000+');
  DF.close?.();
  el.remove();
});
