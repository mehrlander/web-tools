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
