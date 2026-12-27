// kits/swipe-deck.js — the header's n / m count. It shows at every width on a
// deck of two or more (owner, 2026-11-07: a phone reader had no count where
// they look), and not at all on a deck of one, where "1 / 1" is no position.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deckGeometry, makeWindow, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow();
const { swipeDeck: sd } = runLib(deckGeometry(window), 'lib/kits/swipe-deck.js');

const count = () => window.document.body.querySelector('.sd-overlay [data-sd-count]');
const open = (n) => sd.open({ count: n, title: 'a.md', render: (i, el) => { el.textContent = 'slide ' + i; } });

test('a deck of several shows its count at every width, and it follows the slide', async () => {
  const d = open(4);
  const el = count();
  assert.ok(el, 'the header has a count');
  assert.equal(el.textContent.replace(/\s/g, ''), '1/4');
  assert.ok(!el.classList.contains('hidden'), 'not hidden on a phone');
  assert.ok(![...el.classList].some((c) => /^(sm|md|lg):/.test(c)), 'no breakpoint gates it');
  d.deck.go(2);
  await until(() => el.textContent.startsWith('3'));
  assert.equal(el.textContent, '3/4');
  d.drop();
});

test('a deck that names its parts says what the count counts', () => {
  const d = sd.open({ count: 6, title: 'Diagram 1 of 4', part: 'part', render: () => {} });
  assert.equal(count().textContent, 'part 1 of 6');
  d.drop();
});

test('a deck of one shows no count', () => {
  const d = open(1);
  assert.ok(count().classList.contains('hidden'));
  d.drop();
});

test('the pager is dots where they fit the footer and a bar where they do not, measured again as it changes width', () => {
  let width = 238;
  const seen = [], saved = Object.getOwnPropertyDescriptor(window.Element.prototype, 'clientWidth'), RO = window.ResizeObserver;
  window.ResizeObserver = class { constructor(cb) { this.cb = cb; seen.push(this); } observe() {} disconnect() {} };
  Object.defineProperty(window.Element.prototype, 'clientWidth', { configurable: true, get() { return this.classList.contains('min-w-0') ? width : 0; } });
  const shows = (d) => { const f = [...d.deck.track.closest('.sd-overlay').querySelectorAll('[data-deck-dots]')][0];
    return f && !f.classList.contains('hidden') ? 'dots' : 'bar'; };
  const deck = (n, group) => sd.open({ count: n, index: (i) => ({ title: String(i), group: group && String(i >> 2) }), render: () => {} });
  try {
    for (const [n, group, want] of [[16, false, 'dots'], [16, true, 'bar'], [17, false, 'bar'], [24, false, 'bar'], [35, false, 'bar']]) {
      const d = deck(n, group);
      assert.equal(shows(d), want, n + (group ? ' in groups' : ''));
      d.drop();
    }
    const d = deck(24, true);
    width = 700;
    seen.forEach((o) => o.cb([{ target: d.deck.track }]));
    assert.equal(shows(d), 'dots', 'a wider footer has room');
    d.drop();
  } finally {
    window.ResizeObserver = RO;
    if (saved) Object.defineProperty(window.Element.prototype, 'clientWidth', saved);
  }
});
