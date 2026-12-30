// kits/panel-tip.js — the panel-tip of the house popup rule (html-style mechanics.md,
// "Title-tips and panel-tips"), held at the edges that decide whether a reader can get
// out of one.
//
// What is checked here is the dismissal contract: there is no close control
// and no room kept for one, every way out the kit owns (Escape, a press
// outside, the staleness guards) reaches the same callback, a press outside is
// not swallowed, and the anchor a caller toggles on is not "outside".

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeClock, makeWindow, runLib } from './bootstrap.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <button id="toggle">i</button>
    <div id="pop"><p>a panel-tip</p></div>
    <a id="under" href="#x">something under the page</a>
  </body></html>`,
});

// jsdom answers every media query false, so the fine-pointer path is the
// default here and the coarse path is driven by replacing matchMedia.
const setHover = (has) => {
  window.matchMedia = (q) => ({ matches: q.includes('hover: none') ? !has : has });
};
setHover(true);

runLib(window, 'lib/kits/panel-tip.js');
const PanelTip = window.PanelTip;
const $ = (sel) => window.document.querySelector(sel);
const press = (el) => {
  const ev = new window.Event('pointerdown', { bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  return ev;
};

test('the kit registers window.PanelTip beside TitleTip, the other half of one rule', () => {
  assert.equal(typeof PanelTip, 'object');
  assert.equal(typeof PanelTip.closeHTML, 'function');
  assert.equal(typeof PanelTip.wire, 'function');
});

test('there is no close control, pinned or not, with hover or without', () => {
  // The owner's rule (2026-12-16): no ✕ on a panel-tip, and no empty right
  // column kept for one. closeHTML stays, empty, so callers still run.
  for (const has of [true, false]) {
    setHover(has);
    assert.equal(PanelTip.closeHTML(false), '');
    assert.equal(PanelTip.closeHTML(true), '');
  }
  setHover(true);
  assert.equal(PanelTip.CSS, undefined, 'and no stylesheet for one');
  assert.equal(window.document.getElementById('wt-panel-tip-css'), null);
});

test('every way out the kit owns reaches the same callback: Escape and a press outside', () => {
  const pop = $('#pop');
  let closed = 0;
  const w = PanelTip.wire(pop, { onClose: () => { closed += 1; } });

  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.equal(closed, 1, 'Escape');

  press($('#under'));
  assert.equal(closed, 2, 'a press outside');

  press(pop.querySelector('p'));
  assert.equal(closed, 2, 'a press inside the panel-tip is not a dismissal');

  pop.querySelector('p').dispatchEvent(new window.Event('click', { bubbles: true }));
  assert.equal(closed, 2, 'nor is a click inside it');

  w.detach();
  press($('#under'));
  assert.equal(closed, 2, 'detach removes the document listeners');
});

test('Escape is spent on the panel-tip that is showing, so a deck listening behind it stays open', () => {
  const pop = $('#pop'), late = [];
  // The deck listens first, and skips a key another took (swipe-deck.js).
  const deck = (e) => { if (!e.defaultPrevented) late.push('deck'); };
  window.document.addEventListener('keydown', deck);
  const w = PanelTip.wire(pop, { onClose: () => {} });
  const esc = () => window.document.body.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  esc();
  assert.deepEqual(late, []);
  pop.hidden = true;
  esc();
  assert.deepEqual(late, ['deck'], 'with none showing the key is the deck\'s');
  pop.hidden = false;
  w.detach();
  window.document.removeEventListener('keydown', deck);
});

test('a press outside is not swallowed, which is why it cannot be the only way out', () => {
  // What was pressed still acts: dismissing never costs the press.
  const pop = $('#pop');
  const w = PanelTip.wire(pop, { onClose: () => {} });
  let heard = 0;
  $('#under').addEventListener('pointerdown', () => { heard += 1; }, { once: true });
  const ev = press($('#under'));
  assert.equal(ev.defaultPrevented, false);
  assert.equal(heard, 1, 'what was pressed hears the press');
  w.detach();
});

test('the control that toggles a panel-tip is not "outside" it', () => {
  // A second tap on the anchor is the caller's way out, so the kit must leave
  // it alone. Without this the press closes the panel-tip and the toggle
  // immediately reopens it, or the reverse, depending on listener order.
  const pop = $('#pop');
  let closed = 0;
  const w = PanelTip.wire(pop, { onClose: () => { closed += 1; }, except: ['#toggle'] });
  press($('#toggle'));
  assert.equal(closed, 0);
  press($('#under'));
  assert.equal(closed, 1);
  w.detach();
});

test('on a screen with no hover Escape and a press outside still close it, and nothing is warned', () => {
  setHover(false);
  const pop = $('#pop');
  pop.style.pointerEvents = 'none';
  const warnings = [];
  const real = window.console.warn;
  window.console.warn = (...a) => warnings.push(a[0]);
  try {
    let closed = 0;
    const w = PanelTip.wire(pop, { onClose: () => { closed += 1; } });
    window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
    press($('#under'));
    assert.equal(closed, 2, 'and Escape and a press outside still close it there');
    w.detach();
  } finally {
    window.console.warn = real;
    pop.style.pointerEvents = '';
    setHover(true);
  }
  assert.equal(warnings.length, 0);
});

// ── The staleness guards ───────────────────────────────────────────────────
//
// The half a leave event cannot promise. Each of these is a way the pointer
// stops being over the trigger, or the placement stops meaning anything, with
// no leave ever firing; before the guards, each left a panel-tip on screen anchored
// to content that had moved out from under it.

const over = (el) => el.dispatchEvent(
  new window.Event('pointerover', { bubbles: true }));
const scrollOn = (el) => el.dispatchEvent(
  new window.Event('scroll', { bubbles: false }));
// Longer than the grace the kit gives a pointer that has left.
const GRACE = 320;

test('a pointer demonstrably elsewhere closes the panel-tip, with no leave fired', async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, except: ['#toggle'] });
  over($('#under'));
  await time.advance(GRACE);
  assert.equal(closed, 1, 'the pointer being over something else is the close');
  w.detach();
});

test('the panel-tip and its trigger are not elsewhere, and cancel a pending close', async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, except: ['#toggle'] });
  over($('#under'));      // start the grace
  over($('#pop'));        // the reader crossed the gap into the panel-tip
  await time.advance(GRACE);
  assert.equal(closed, 0, 'arriving on the panel-tip cancels the fade');
  over($('#under'));
  over($('#toggle'));     // and the trigger counts the same way
  await time.advance(GRACE);
  assert.equal(closed, 0, 'a pointer on the trigger has not left');
  w.detach();
});

test('a page scroll closes it, and a scroll inside it does not', async () => {
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; } });
  scrollOn($('#pop'));
  assert.equal(closed, 0, 'a reader reaching the rest of a long panel-tip is not a departure');
  scrollOn(window.document);
  assert.equal(closed, 1, 'the content moved and the panel-tip did not');
  w.detach();
});

test('a scroll in a box that does not hold what the panel-tip was placed against leaves it open', () => {
  let closed = 0;
  const pop = $('#pop'), at = $('#toggle'), aside = window.document.body.appendChild(window.document.createElement('div'));
  const w = PanelTip.wire(pop, { onClose: () => { closed += 1; } });
  PanelTip.place(at, pop);
  scrollOn(aside);
  assert.equal(closed, 0, 'the box cannot have moved the anchor');
  scrollOn(at.parentElement);
  assert.equal(closed, 1, 'a box around the anchor can');
  PanelTip.place({ left: 0, top: 0, bottom: 10 }, pop);
  scrollOn(aside);
  assert.equal(closed, 2, 'placed against a spot on the screen, any scroll closes it');
  w.detach(); aside.remove();
});

test('resize and window blur close it, since the placement stops meaning anything', () => {
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; } });
  window.dispatchEvent(new window.Event('resize'));
  assert.equal(closed, 1);
  window.dispatchEvent(new window.Event('blur'));
  assert.equal(closed, 2);
  w.detach();
});

test('a hidden panel-tip is not closed again by any of them', async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  const pop = $('#pop');
  const w = PanelTip.wire(pop, { onClose: () => { closed += 1; } });
  for (const hide of [
    () => { pop.classList.add('hidden'); },
    () => { pop.classList.remove('hidden'); pop.style.display = 'none'; },
    () => { pop.style.display = ''; pop.hidden = true; },
  ]) {
    hide();
    over($('#under'));
    scrollOn(window.document);
    window.dispatchEvent(new window.Event('resize'));
    await time.advance(GRACE);
    assert.equal(closed, 0, 'the guards read actual visibility, all three ways');
  }
  pop.hidden = false;
  w.detach();
});

test('stale:false leaves a panel-tip that must survive a scroll alone', async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, stale: false });
  scrollOn(window.document);
  over($('#under'));
  await time.advance(GRACE);
  assert.equal(closed, 0, 'the opt-out is the whole opt-out');
  w.detach();
});

test('detach releases the guards, so a rebuilt panel-tip does not close twice', async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  PanelTip.wire($('#pop'), { onClose: () => { closed += 1; } }).detach();
  scrollOn(window.document);
  over($('#under'));
  await time.advance(GRACE);
  assert.equal(closed, 0);
});

// ── stale:'geometry', the mode a TITLE-TIP takes ───────────────────────────────
//
// A panel that is `pointer-events: none` is never the pointer's target, so
// `el.contains(target)` is false for every point on the panel itself and the
// pointer guard would arm the moment the panel opened. These three say the
// geometry guards still fire and that one does not, which is the whole
// difference between the two modes and the reason the mode exists.
test("stale:'geometry' still closes on a scroll, a resize and a blur", async (t) => {
  const time = fakeClock(t, window);
  for (const fire of [
    () => scrollOn(window.document),
    () => window.dispatchEvent(new window.Event('resize')),
    () => window.dispatchEvent(new window.Event('blur')),
  ]) {
    let closed = 0;
    const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, stale: 'geometry' });
    fire();
    await time.advance(GRACE);
    assert.equal(closed, 1, 'the geometry half is on');
    w.detach();
  }
});

test("stale:'geometry' ignores a pointer elsewhere, which is the point of it", async (t) => {
  const time = fakeClock(t, window);
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, stale: 'geometry' });
  over($('#under'));
  await time.advance(GRACE);
  assert.equal(closed, 0,
    'a title-tip is left to its trigger own leave; the pointer guard would close it on open');
  w.detach();
});

test("stale:'geometry' keeps Escape and the press outside", async () => {
  let closed = 0;
  const w = PanelTip.wire($('#pop'), { onClose: () => { closed += 1; }, stale: 'geometry' });
  window.document.dispatchEvent(
    new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  assert.equal(closed, 1, 'Escape is not a staleness guard and is never gated');
  press($('#under'));
  assert.equal(closed, 2, 'nor is the press outside');
  w.detach();
});

// ── place: the one placement for a panel-tip anchored to what opened it ──
// jsdom lays nothing out, so the anchor is passed as a rect and the tip as an
// object carrying the measurements a browser would report. The viewport is
// jsdom's 1024 x 768.
test('place: under the anchor, from its left edge, where the tip fits', () => {
  const { innerWidth: vw, innerHeight: vh } = window;
  assert.equal(vw, 1024); assert.equal(vh, 768);
  const tip = { offsetHeight: 200, scrollHeight: 200, style: {} };
  const p = PanelTip.place({ left: 600, right: 620, top: 100, bottom: 120 }, tip, { width: 420 });
  assert.equal(p.above, false);
  assert.equal(p.top, 124, 'gap 4 under the anchor');
  assert.equal(p.left, 588, 'from the anchor\'s left edge, clamped to the 16px gutter at the right');
  assert.equal(p.width, 420);
  assert.equal(p.maxHeight, 768 - 8 - 124, 'capped to the room under it');
  assert.match(p.style, /^left:588px;top:124px;width:420px;max-height:636px$/);
  assert.equal(tip.style.left, undefined, 'nothing written unless apply is asked for');
});

test('place: a mark at a row\'s right end opens at the mark, not the row\'s left', () => {
  // The floor panel's Questions tip, measured by the owner: anchored on the
  // row it opened at the far left. Anchored on the mark, it opens at the mark.
  const row = { left: 20, right: 1000, top: 600, bottom: 630 };
  const mark = { left: 900, right: 920, top: 604, bottom: 626 };
  const tip = { offsetHeight: 300, scrollHeight: 300 };
  assert.equal(PanelTip.place(row, tip, { width: 300 }).left, 20);
  const p = PanelTip.place(mark, tip, { width: 300 });
  assert.equal(p.left, 1024 - 300 - 16, 'clamped as near the mark as the gutter allows');
  assert.ok(p.left + p.width >= mark.left, 'the tip spans the mark\'s column');
});

test('place: over the anchor when it does not fit under and there is more room above', () => {
  const a = { left: 100, top: 600, bottom: 620 };
  const p = PanelTip.place(a, { offsetHeight: 300, scrollHeight: 300 }, { width: 300 });
  assert.equal(p.above, true);
  assert.equal(p.top, 600 - 4 - 300, 'its bottom sits gap 4 over the anchor');
  assert.equal(p.maxHeight, 600 - 4 - 8);
  // A tip taller than either side takes the roomier one, capped, so it scrolls
  // inside rather than covering the anchor.
  const q = PanelTip.place(a, { offsetHeight: 900, scrollHeight: 900 }, { width: 300 });
  assert.equal(q.above, true);
  assert.equal(q.top, 8, 'the top edge, since its height is capped to the room');
  assert.equal(q.top + q.maxHeight + 4, 600, 'and it stops short of the anchor');
  // More room under than over: it stays under, capped.
  const r = PanelTip.place({ left: 100, top: 100, bottom: 120 }, { offsetHeight: 900, scrollHeight: 900 }, {});
  assert.equal(r.above, false);
  assert.equal(r.maxHeight, 768 - 8 - 124);
});

test('place: a tip stops above the floor panel\'s bar, unless it opens from inside the panel', () => {
  const floor = window.document.createElement('div');
  floor.setAttribute('data-fab-bottom', '');
  window.document.body.append(floor);
  const at = top => { floor.getBoundingClientRect = () => ({ top }); };
  const a = { left: 100, top: 400, bottom: 420 }, tip = { offsetHeight: 330, scrollHeight: 330 };
  try {
    at(768);
    assert.equal(PanelTip.place(a, tip, { width: 300 }).above, false, 'the bar put away takes no room');
    at(738);
    const p = PanelTip.place(a, tip, { width: 300 });
    assert.equal(p.above, true, 'the tip no longer fits under');
    const tall = PanelTip.place({ left: 100, top: 100, bottom: 120 }, { offsetHeight: 900, scrollHeight: 900 }, {});
    assert.equal(tall.top + tall.maxHeight, 738 - 8);
    at(300);
    assert.equal(PanelTip.place(a, tip, { width: 300 }).maxHeight, 768 - 8 - 424, 'an anchor in the panel keeps the whole screen');
  } finally { floor.remove(); }
});

test('place: with no tip yet it answers "under", and a caller\'s cap and alignment apply', () => {
  const a = { left: 400, right: 440, top: 600, bottom: 620 };
  const p = PanelTip.place(a, null, { width: 200, maxHeight: 100 });
  assert.equal(p.above, false);
  assert.equal(p.maxHeight, 100);
  assert.equal(PanelTip.place(a, null, { width: 200, align: 'center' }).left, 320);
  assert.equal(PanelTip.place(a, null, { width: 200, align: 'end' }).left, 240);
  assert.equal(PanelTip.place(a, null, { width: 200, shift: -12 }).left, 388);
  assert.equal(PanelTip.place(a, null, { width: 2000 }).width, 1024 - 32, 'never wider than the viewport less both gutters');
});

test('place: with no width given, the tip keeps its own and is clamped by it', () => {
  const tip = { offsetWidth: 300, offsetHeight: 50, scrollHeight: 50, style: {} };
  const p = PanelTip.place({ left: 900, top: 10, bottom: 30 }, tip, { apply: true });
  assert.equal(p.left, 1024 - 300 - 16);
  assert.doesNotMatch(p.style, /width/);
  assert.equal(tip.style.left, p.left + 'px', 'apply writes onto the tip');
  assert.equal(tip.style.width, undefined);
});

test('place: an element anchor is measured', () => {
  const el = $('#toggle');
  el.getBoundingClientRect = () => ({ left: 50, right: 70, top: 10, bottom: 30, width: 20, height: 20 });
  assert.equal(PanelTip.place(el, null, { width: 100 }).top, 34);
});

test('place: a point anchor, such as the pointer over a chart, is a zero-size rect', () => {
  const p = PanelTip.place({ x: 500, y: 300 }, null, { width: 200, align: 'center' });
  assert.equal(p.left, 400);
  assert.equal(p.top, 304);
  assert.equal(p.above, false);
});


// ── A drop-down menu at its control ────────────────────────────────────────
// A box laid out by hand: a control, and a menu 200 by 90 that stands where its
// own style puts it, less `shift` for an ancestor `fixed` is measured from.
function laidOut(html, shift = 0) {
  const root = window.document.createElement('div');
  root.innerHTML = html;
  window.document.body.append(root);
  const control = root.querySelector('[data-control]'), menu = root.querySelector('[data-menu]');
  const at = { left: 300, top: 100, height: 90 };
  let open = true;
  control.getBoundingClientRect = () => ({ left: at.left, right: at.left + 40, width: 40, top: at.top, bottom: at.top + 20 });
  menu.getBoundingClientRect = () => ({ left: parseFloat(menu.style.left) + shift, width: 200, top: parseFloat(menu.style.top) + shift });
  menu.getClientRects = () => (open ? [{}] : []);
  for (const [k, get] of [['offsetWidth', () => 200], ['offsetHeight', () => at.height], ['scrollHeight', () => at.height]]) Object.defineProperty(menu, k, { get });
  return { root, control, menu, at, show: (on) => { open = on; }, where: () => [menu.style.left, menu.style.top] };
}
const PAIR = '<button data-control>Menu</button><ul data-menu><li>One</li></ul>';

test('a held menu stands at its control, and follows it through a scroll and a resize', () => {
  const m = laidOut(PAIR), held = PanelTip.hold(m.menu, m.control, { align: 'end' });
  assert.equal(m.menu.style.position, 'fixed');
  assert.deepEqual(m.where(), ['140px', '124px'], 'its right edge on the control\'s, 4px under it');
  m.at.top = 60;
  window.document.dispatchEvent(new window.Event('scroll'));
  assert.deepEqual(m.where(), ['140px', '84px']);
  m.at.left = 20;
  window.dispatchEvent(new window.Event('resize'));
  assert.deepEqual(m.where(), ['8px', '84px'], 'inside the screen');
  m.show(false); m.at.top = 200;
  window.dispatchEvent(new window.Event('resize'));
  assert.deepEqual(m.where(), ['8px', '84px'], 'a menu that is away is left alone');
  m.show(true); held.detach();
  window.dispatchEvent(new window.Event('resize'));
  assert.deepEqual(m.where(), ['8px', '84px']);
  m.root.remove();
});

test('a menu that opened above stays above as filtering shortens it', () => {
  const m = laidOut(PAIR);
  m.at.top = 500; m.at.height = 300;
  const held = PanelTip.hold(m.menu, m.control);
  assert.equal(m.where()[1], '196px', 'no room below, so its bottom edge is 4px over the control');
  m.at.height = 90;
  held.place();
  assert.equal(m.where()[1], '406px');
  m.show(false); held.place(); m.show(true); held.place();
  assert.equal(m.where()[1], '524px', 'opened again, it takes the side with room');
  held.detach(); m.root.remove();
});

test('under an ancestor that fixed is measured from, the menu still stands at its control', () => {
  const m = laidOut(PAIR, 50);
  PanelTip.put(m.control, m.menu);
  const r = m.menu.getBoundingClientRect();
  assert.deepEqual([r.left, r.top], [300, 124]);
  m.root.remove();
});

test('a daisyUI dropdown opens at its own control, with no call from the page', () => {
  const d = laidOut('<details class="dropdown dropdown-end"><summary data-control>More</summary><ul class="dropdown-content" data-menu></ul></details>');
  const box = d.root.querySelector('details');
  box.open = true;
  box.dispatchEvent(new window.Event('toggle'));
  assert.deepEqual(d.where(), ['140px', '124px']);
  const f = laidOut('<div class="dropdown"><button data-control tabindex="0">More</button><ul class="dropdown-content" data-menu></ul></div>');
  f.control.dispatchEvent(new window.Event('focusin', { bubbles: true }));
  assert.deepEqual(f.where(), ['300px', '124px']);
  d.root.remove(); f.root.remove();
});
