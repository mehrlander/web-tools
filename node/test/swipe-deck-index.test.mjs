// kits/swipe-deck.js — the contents list, and the history entry it owns.
//
// The deck holds a count and a render callback and has never seen the caller's
// array, which is exactly what lets one kit page documents, diffs, mounted
// Alpine components and canvas-drawn PDF pages through one door. So it cannot
// build a list of itself, and scraping the built slides cannot stand in: only
// the active slide and its neighbours exist, so a 47-slide deck would list
// three rows and 44 blanks. `index` is the answer, `render`'s cheap twin: a
// label is metadata the caller already holds, so the list is complete while the
// deck stays three slides deep.
//
// The half worth testing hardest is the history entry. The list takes one for
// the same reason the deck itself does (on a phone, Back is what a reader
// reaches for), and that single decision has to hold in three directions: Back
// leaves the LIST and not the deck, the kit's own programmatic close does not
// then read its own tidy-up as a Back press, and ✕ with a list open still
// unwinds to exactly the right depth.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deckGeometry, makeWindow, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow();
const { swipeDeck: sd } = runLib(deckGeometry(window), 'lib/kits/swipe-deck.js');
// A Back press. Closing from the page goes through history, so its popstate comes later.
const pop = () => window.dispatchEvent(new window.Event('popstate'));
const key = (k) => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: k }));
const overlays = () => window.document.body.querySelectorAll('.sd-overlay').length;

const DOCS = ['APP.md', 'CONVENTIONS.md', 'CONVERSATION.md', 'TRACKER.md'];
const open = (extra = {}) => sd.open({
  count: DOCS.length,
  title: DOCS[0],
  render: (i, el) => { el.textContent = DOCS[i]; },
  index: (i) => ({ title: DOCS[i], subtitle: 'what ' + DOCS[i] + ' is about' }),
  ...extra,
});
// The mark: a button when there is a list behind it, a plaque when there is not.
const markOf = (h) => h.el.querySelector('.sd-header')?.children[1];
const sheetOf = (h) => h.el.querySelector('.sd-index');
const toggle = (h) => markOf(h).click();
const rowsOf = (h) => [...(sheetOf(h)?.children || [])];

test('no labeler leaves the mark a plaque, so nothing advertises a list that is not there', async () => {
  const h = sd.open({ count: 3, render: () => {} });
  assert.equal(markOf(h).tagName, 'DIV', 'the header mark stays decorative');
  assert.equal(sheetOf(h), null, 'and no sheet is built');
  h.drop();
});

test('a labeler makes the mark a button, and it lists every slide with the reader marked', async () => {
  const h = open();
  const mark = markOf(h);
  assert.equal(mark.tagName, 'BUTTON');
  assert.equal(mark.getAttribute('data-title-tip'), 'Contents');

  toggle(h);
  const rows = rowsOf(h);
  assert.equal(rows.length, DOCS.length, 'every slide gets a row, not just the built ones');
  assert.match(rows[1].textContent, /CONVENTIONS\.md/);
  assert.match(rows[1].textContent, /what CONVENTIONS\.md is about/, 'the subtitle is the gloss');
  assert.equal(rows[0].getAttribute('aria-current'), 'true', 'the reader is marked');
  assert.equal(rows[1].getAttribute('aria-current'), null, 'and only the reader');

  // The glyph names what tapping does, never the state it is in, which is the
  // rule the pane toggle beside it already follows.
  assert.equal(mark.getAttribute('data-title-tip'), 'Back to the slide');
  assert.match(mark.querySelector('i').className, /ph-caret-up/,
    'a caret, not a second ✕ beside the header\'s own');
  h.drop();
});

test('a row goes to its slide, and the close does not read as a Back press', async () => {
  const h = open();
  toggle(h);
  rowsOf(h)[2].dispatchEvent(new window.MouseEvent('click'));
  assert.equal(h.deck.active(), 2, 'the deck is on the row\'s slide');
  assert.equal(sheetOf(h), null, 'the list is gone');
  assert.equal(overlays(), 1, 'and the deck is emphatically not');

  // Closing the list programmatically spends its history entry, and jsdom
  // delivers that popstate for real. The kit has to swallow exactly that one:
  // the very next Back belongs to the reader and takes the deck, so nothing is
  // left armed to eat it.
  await until(() => !window.history.state?.__sdIndex, 'the list to spend its entry');
  assert.equal(overlays(), 1, 'the close was not read as a Back press');
  pop();
  assert.equal(overlays(), 0, 'one entry in, one entry out, nothing still armed');
});

test('Back leaves the list, not the deck', async () => {
  const h = open();
  toggle(h);
  assert.ok(sheetOf(h), 'the list is up');

  pop();
  assert.equal(sheetOf(h), null, 'Back closed the list');
  assert.equal(overlays(), 1, 'and left the reader in the deck, which is the whole point');
  assert.equal(markOf(h).getAttribute('data-title-tip'), 'Contents', 'the mark says what it offers again');

  pop();
  assert.equal(overlays(), 0, 'a second Back is the deck itself');
});

test('Escape closes the list first, and the arrows do not step a track nobody can see', async () => {
  const h = open();
  toggle(h);

  key('ArrowRight');
  assert.ok(sheetOf(h), 'an arrow is swallowed while the list is in front');
  assert.equal(h.deck.active(), 0, 'and the slide under it stays');

  key('Escape');
  assert.equal(sheetOf(h), null, 'Escape took the list');
  assert.equal(overlays(), 1, 'and not the deck under it');

  await until(() => !window.history.state?.__sdIndex, 'the list to spend its entry');
  key('Escape');
  await until(() => !overlays());
  assert.equal(overlays(), 0, 'a second Escape is the deck');
});

test('an open list is one extra history entry, and ✕ still unwinds the whole stack', async () => {
  const outer = open();
  const file = { count: 2, title: 'a file', render: () => {}, index: (i) => ({ title: 'part ' + i }) };
  assert.equal(outer.extraEntries, 0, 'nothing open yet');
  toggle(outer);
  assert.equal(outer.extraEntries, 1, 'the open list declares its entry');

  // The parent is holding a list. Dismissing the CHILD must not spend the
  // parent's extra entry, and dismissing the parent must spend it.
  sd.drill(outer, file).close();
  await until(() => overlays() === 1, 'the child to leave');
  assert.ok(sheetOf(outer), 'the parent still has its list');

  toggle(sd.drill(outer, file));
  const calls = [], { go } = window.history;
  window.history.go = (n) => { calls.push(n); return go.call(window.history, n); };
  outer.close();
  await until(() => !overlays());
  window.history.go = go;
  assert.deepEqual(calls, [-4], 'two decks, each with its list, in one step');
  assert.equal(overlays(), 0, 'one ✕ took both decks and their lists');
});

test('✕ with a list open spends the deck entry and the list entry in one history.go(-2)', async () => {
  const h = open();
  toggle(h);
  const calls = [];
  const go = window.history.go;
  window.history.go = (n) => { calls.push(n); return go.call(window.history, n); };
  h.close();
  await until(() => !overlays());
  window.history.go = go;
  assert.deepEqual(calls, [-2], 'both entries cleared at once, or the list\'s entry is left behind');
  assert.equal(overlays(), 0);
});


// ── Naming nothing, and grouping ────────────────────────────────────────────
//
// Two halves of the same question: what a deck offers when its slides have no
// names. The list is still worth opening, because reaching slide 11 is ten
// swipes or one tap, and the footer can still say where the boundaries are.

test('a labeler that names nothing still lists, and each row prints its number once', async () => {
  const h = open({ index: () => ({}) });
  toggle(h);
  const rows = rowsOf(h);
  assert.equal(rows.length, DOCS.length, 'the list opens on a set it cannot name');
  assert.equal(rows[2].textContent.trim(), '3',
    'the number, once: a gutter number beside a title falling back to it reads as a bug');
  rows[3].dispatchEvent(new window.MouseEvent('click'));
  assert.equal(h.deck.active(), 3);
  assert.equal(sheetOf(h), null, 'and a numbered row is a live jump, not decoration');
  await until(() => !window.history.state?.__sdIndex, 'the list to spend its entry');
  h.drop();
});

test('the pager clusters its dots where the labeler groups the slides', async () => {
  // Two sections over four slides: one owns the first three, the next owns the
  // last. The gap is at the boundary and nowhere else.
  const h = open({ index: (i) => ({ title: DOCS[i], group: i < 3 ? 'a' : 'b' }) });
  const dots = [...h.el.querySelectorAll('[aria-label^="Go to"]')];
  assert.equal(dots.length, DOCS.length);
  assert.equal(dots[0].style.marginLeft, '', 'the first dot opens the row rather than a group');
  assert.equal(dots[1].style.marginLeft, '', 'inside a run, nothing');
  assert.equal(dots[2].style.marginLeft, '', 'still inside it');
  assert.equal(dots[3].style.marginLeft, '0.75rem', 'the boundary, and only the boundary');
  h.drop();
});

test('a labeler with no groups leaves the pager exactly as it was', async () => {
  const h = open();
  const spaced = [...h.el.querySelectorAll('[aria-label^="Go to"]')].filter(d => d.style.marginLeft);
  assert.equal(spaced.length, 0, 'grouping is opt-in, and silence is not a group of its own');
  h.drop();
});
