// kits/swipe-deck.js — stacking, and the drill that rests on it.
//
// A deck opened from inside a deck is how drilling works: the child covers the
// parent, the header becomes the child's, and leaving the child returns you to
// the parent at the slide you left it on. That is a navigation stack, not
// visible nesting, and it is the shape chosen over a nested pager (the outer
// axis has no meaning at the inner position: files are not aligned across
// branches) and over a level picker (a mode has to be remembered; a place has a
// back button).
//
// Two things made it impossible until 2026-08-13, both found by opening one
// deck inside another in a real browser and driving it. Every deck registered
// its own `popstate`, so one Back closed the whole stack, which is the return
// path itself. And every deck registered its own `keydown`, so one ArrowRight
// stepped the child AND the parent underneath it, landing the reader on a slide
// they never chose with nothing on screen saying so.
//
// Both are one mistake, a deck assuming it is alone, and the cases below are
// the guard: only the top of the stack answers.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, runLib, tick, until } from './bootstrap.mjs';

const { window } = makeWindow();
fakeLayout(window, { width: 400 });
const { swipeDeck: sd } = runLib(window, 'lib/kits/swipe-deck.js');

// The deck draws and reports on an animation frame; one asked for after it runs after it.
const frame = () => new Promise((r) => window.requestAnimationFrame(r));
const deck = (title, count = 3, extra = {}) =>
  sd.open({ count, title, render: (i, el) => { el.textContent = title + ' ' + i; }, ...extra });
const key = (k) => window.dispatchEvent(new window.KeyboardEvent('keydown', { key: k }));
const pop = () => window.dispatchEvent(new window.Event('popstate'));
// The kit's stable hook, not its Tailwind frame: the overlay's inset classes
// became variables when the takeover moved into the app's view pane, and this
// counted zero decks while two were on screen.
const overlays = () => window.document.body.querySelectorAll('.sd-overlay').length;
// The stack is built inside the jsdom realm, so an array off it has jsdom's
// Array prototype and deepEqual fails on identity alone (the estate suites hit
// the same wall). Compare the titles as one string.
const titles = () => sd.stack.map(d => d.title).join(',');
// Leaving through the page's history, which answers later.
const left = (n) => until(() => sd.stack.length === n, n + ' decks to be left open');

test('opening pushes onto the stack; the last one opened is the top', async () => {
  const outer = deck('branches');
  assert.equal(sd.stack.length, 1);
  assert.equal(sd.top(), outer);
  assert.equal(outer.onTop, true);

  const inner = deck('files', 4);
  assert.equal(sd.stack.length, 2);
  assert.equal(sd.top(), inner);
  assert.equal(outer.onTop, false, 'the parent is still open, it is just not the one being read');
  assert.equal(overlays(), 2, 'both are in the DOM; the child simply covers the parent');
  inner.drop(); outer.drop();
});

test('one Back pops one deck, and the parent is still there underneath', () => {
  deck('branches'); deck('files', 4);
  pop();
  assert.equal(sd.stack.length, 1, 'the child left');
  assert.equal(sd.top().title, 'branches', 'and the parent is what the reader is back on');
  assert.equal(overlays(), 1);

  pop();
  assert.equal(sd.stack.length, 0, 'a second Back leaves the last one too');
  assert.equal(overlays(), 0);
});

test('only the top deck answers a key', async () => {
  const outer = deck('branches', 5);
  const inner = deck('files', 5);
  const outerAt = outer.deck.active();

  key('ArrowRight');
  await frame();
  assert.equal(inner.deck.active(), 1, 'the file deck, being on top, took the key');
  assert.equal(outer.deck.active(), outerAt,
    'the branch deck did not step under a key meant for the file deck');

  key('Escape');
  await left(1);
  assert.equal(sd.stack.length, 1, 'Escape dismissed the child only');
  assert.equal(sd.top(), outer);
  outer.drop();
});

// Leaving a level takes the levels above it. Nothing in the app closes a
// parent from under a live child, but the alternative reading (close the middle
// one, leave its child floating over a deck it did not come from) is incoherent
// enough that the answer belongs in the kit rather than in each caller's care.
test('leaving a deck leaves everything stacked on it', async () => {
  const a = deck('a'), b = deck('b'), c = deck('c');
  assert.equal(sd.stack.length, 3);
  b.close();                      // the middle one, by its own handle
  await left(1);
  assert.equal(titles(), 'a', 'b and the c above it both went');
  assert.equal(sd.top(), a);
  a.close(); await left(0);
  assert.equal(sd.stack.length, 0);
});

// ── drill ────────────────────────────────────────────────────────────────────

test('drill: the dismiss button becomes a back chevron, since it returns', async () => {
  const parent = deck('claude/some-branch');
  const child = sd.drill(parent, { count: 2, title: 'app.js', render: () => {} });

  const btn = child.el.querySelector('button[aria-label="Back"]');
  assert.ok(btn, 'a drilled deck says Back, not Close');
  assert.ok(btn.querySelector('.ph-caret-left'), 'and shows the chevron');
  assert.ok(!parent.el.querySelector('button[aria-label="Back"]'),
    'the root still closes, because that is what it does');
  child.drop(); parent.drop();
});

test('drill: the parent is the head of the child’s breadcrumb', async () => {
  const parent = deck('claude/some-branch');
  const child = sd.drill(parent, { count: 2, title: 'app.js', subtitle: 'lib/', render: () => {} });
  assert.equal(child.el.querySelector('h1 + p').textContent, 'claude/some-branch · lib/',
    'the crumb says where you are on both levels, and offers to change neither');
  child.drop(); parent.drop();
});

// ── eviction ─────────────────────────────────────────────────────────────────
//
// Building lazily was only half the job: `built[i]` never cleared, so a deck
// retained every slide the reader had ever visited. Free when a slide is inert
// DOM, and not free at all when it is a live app. Measured 2026-08-13 by
// stepping the app's branch deck through twelve branches of a fourteen-file
// changeset: twelve mounted branch views, 168 mounted file cards, and the DOM
// climbing 7,100 → 25,160 nodes, monotonically. Zero network requests over the
// same eleven steps, so it was never a download; it just got slower the longer
// you read.

test('a cold late-result address builds only its own neighbourhood', async () => {
  const built = [];
  const c = sd.core(67, i => built.push(i), { start: 66 });
  c.go(66, 'instant');
  await frame();
  assert.deepEqual(built.slice().sort((a, b) => a - b), [65, 66]);
  assert.equal(c.builtCount, 2, 'the first two unrelated records must not be fetched');
});

test('a slide the reader has left is emptied, and rebuilt on return', async () => {
  const built = [], freed = [];
  const c = sd.core(8, (i, el) => { built.push(i); el.textContent = 'slide ' + i; },
                    { keep: 1, release: (i) => freed.push(i) });
  await frame();
  assert.equal(c.builtCount, 2, 'open builds the first slide and its neighbour');

  c.go(4);
  await frame();
  assert.deepEqual(freed.slice().sort(), [0, 1], 'the slides two behind are let go');
  assert.equal(c.builtCount, 3, 'and what is held is the reader’s slide and its neighbours');
  assert.equal(c.track.children[0].textContent, '', 'the far slide is empty DOM, not a live tree');

  const seen = built.length;
  c.go(0);
  await frame();
  assert.ok(built.slice(seen).includes(0), 'coming back renders it again');
  assert.equal(c.track.children[0].textContent, 'slide 0');
});

test('one slide of hysteresis, so a step back does not rebuild', async () => {
  const built = [];
  const c = sd.core(8, (i) => built.push(i), { keep: 2 });
  await frame();
  c.go(2); await frame();
  const seen = built.length;
  c.go(1); await frame();
  assert.equal(built.length, seen, 'slide 1 was still held, so nothing was rendered twice');
});

test('closing lets every slide go, not just the far ones', async () => {
  const freed = [];
  const d = sd.open({ count: 4, title: 'x', render: (i, el) => { el.textContent = String(i); },
                      release: (i) => freed.push(i) });
  await frame();
  assert.equal(d.deck.builtCount, 2);
  d.drop();
  assert.deepEqual(freed.slice().sort(), [0, 1],
    'a deck that leaves takes its live slides with it, which is where a mount’s references are handed back');
});

test('the header is writable, which is how a deck follows its own slides', async () => {
  const d = deck('one');
  d.setTitle('two');
  d.setSubtitle('a · b');
  assert.equal(d.title, 'two');
  assert.equal(d.el.querySelector('h1').textContent, 'two');
  assert.equal(d.el.querySelector('h1 + p').textContent, 'a · b');
  d.drop();
});

const fire = (el) => el.dispatchEvent(new window.Event('click', { bubbles: true }));

// The desktop margin is the only part of the overlay a reader can hit, and it
// used to do nothing. The stage's dialog dismissed on an outside click before
// it moved onto this kit, so the affordance is a restoration rather than an
// invention; making it the kit's means every deck has it.
test('a click on the ground beside the panel dismisses, a click inside does not', async () => {
  const d = deck('one');

  fire(d.el.querySelector('h1'));
  await tick();
  assert.ok(d.el.isConnected, 'a click on the header is a click in the deck, not out of it');

  fire(d.el);
  await left(0);
  assert.ok(!d.el.isConnected, 'a click on the overlay itself leaves');
});

// A click that STARTS inside and is released on the ground is a drag or a
// selection, not a dismissal, and `e.target === overlay` is what tells them
// apart: the event's target is the element it was dispatched on.
test('only the topmost deck answers a click on the ground', async () => {
  const under = deck('under');
  const over = sd.drill(under, { count: 2, title: 'over', render: (i, el) => { el.textContent = String(i); } });

  fire(under.el);
  await tick();
  assert.ok(under.el.isConnected, 'the deck beneath does not leave while another is on top');

  over.drop(); under.drop();
});
