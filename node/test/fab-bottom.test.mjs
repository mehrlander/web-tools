// fab-bottom.test.mjs — the FAB's floor panel: a band along the foot of the
// window that holds Front, Recent, the console and Peek's readings when the
// menu's Peek starts it, opened on Front from the sidebar's one footer
// button. It takes turns with the sidebar on a phone, its header is the
// handle that sets its height, and the launcher stands on its top edge.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab() {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { d: Alpine.$data(host.firstElementChild), host };
}
const wide = (on) => {
  const mm = window.matchMedia;
  window.matchMedia = (q) => ({ ...mm(q), matches: on && /min-width/.test(q) });
  return () => { window.matchMedia = mm; };
};

test('the sidebar has no floor panel footer; the tap ring\'s floor circle opens the panel on Front', async () => {
  for (const isWide of [false, true]) {
    const restore = wide(isWide);
    const { d, host } = await mountFab();
    try {
      d.toggle(); await tick(3);
      assert.equal(d.open, true);
      assert.equal(host.querySelector('[data-fab-footer]'), null, 'the footer is gone');
      d.close(); await tick(3);
      d.openRadial(); await tick(3);
      host.querySelector('[data-fab-radial-item="floor"]').click(); await tick(3);
      assert.equal(d.radial, false, 'the ring puts itself away');
      assert.equal(d.bottom, 'front', 'it opens on Front');
      assert.equal(d.open, false);
      const panel = host.querySelector('[data-fab-bottom]');
      assert.ok(panel && !panel.closest('[data-fab-viewport]'), 'the panel is its own surface, outside the sidebar');
      assert.match(panel.className, /bottom-0/);
      assert.equal(panel.getAttribute('aria-label'), 'Floor panel');
      if (!isWide) {
        d.toggle(); await tick(3);
        assert.equal(d.bottom, '', 'opening the sidebar on a phone puts the panel away');
      }
    } finally { restore(); host.remove(); }
  }
});

test('the header names every view as a pill, Front first, under a dark blue header', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('console'); await tick(3);
    const head = host.querySelector('[data-fab-bottom-head]');
    assert.match(head.className, /\bbg-blue-900\b/);
    assert.match(head.className, /\btext-blue-50\b/);
    const pills = [...head.querySelectorAll('[data-fab-bottom-tabs] [role="tab"]')];
    assert.deepEqual(pills.map(p => p.querySelector('span').textContent).slice(0, 4), ['Front', 'Recent', 'Calls', 'Topics']);
    for (const p of pills) assert.doesNotMatch(p.innerHTML, /sr-only/, 'no pill hides its name');
    assert.equal(pills.find(p => p.getAttribute('aria-selected') === 'true')?.textContent.trim().startsWith('Console'), true);
    assert.ok(head.querySelector('[data-fab-floor-time]'), 'the time is in the header');
    assert.ok(head.firstElementChild.nextElementSibling, 'and leads it, after the grip');
    d.noteLoaded = true; d.notesList = [{ text: 'a' }, { text: 'b' }]; await tick(2);
    assert.equal(head.querySelector('[data-fab-comment-count]').textContent, '2', 'the Comment pill counts the page\'s comments');
    d.closeFloor(); await tick(2);
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'console', 'the menu row reopens the view shown last');
    d.bottomLast = ''; d.closeFloor(); await tick(2); d.bottomLast = '';
    d.openPanel(); await tick(2);
    assert.equal(d.bottom, 'front', 'or Front, when none has shown');
  } finally { host.remove(); }
});

test('on a wide screen the panel spans the width under an open sidebar, which ends at its top edge', async () => {
  const restore = wide(true);
  const { d, host } = await mountFab();
  try {
    d.toggle(); await tick(3);
    d.toggleConsole(); await tick(3);
    assert.equal(d.open, true, 'both stay up');
    assert.equal(d.bottom, 'console');
    assert.doesNotMatch(host.querySelector('[data-fab-bottom]').className, /sm:right-/, 'the panel keeps the full width');
    const drawer = host.querySelector('[data-fab-viewport] > div');
    assert.match(drawer.className, /sm:bottom-\[var\(--fab-floor\)\]/, 'the sidebar ends at the panel\'s top edge');
    d.bottomPct = 50; await tick(2);
    assert.equal(drawer.style.getPropertyValue('--fab-floor'), '50%', 'following the header as it is dragged');
    assert.equal(d.yShown, 0, 'and the launcher stays put');
    d.toggleConsole(); await tick(2);
    assert.equal(d.bottom, '', 'the row puts it away again');
    assert.doesNotMatch(drawer.className, /sm:bottom-/, 'and the sidebar runs full height again');
  } finally { restore(); host.remove(); }
});

test('the launcher keeps its place over the panel, which runs to the edge, and the fab-open event still reaches the console', async () => {
  // The owner, 2026-12-03: "We don't adjust for the FAB. It sits on top of
  // whatever else is there." No gutter, whatever the launcher is doing.
  const { d, host } = await mountFab();
  try {
    window.dispatchEvent(new window.CustomEvent('web-tools:open-drawer', { detail: { console: true } })); await tick(3);
    assert.equal(d.bottom, 'console', 'a caller asking for the console gets it');
    assert.equal(d.yShown, 0, 'the panel does not lift the launcher');
    const cls = () => host.querySelector('[data-fab-bottom]').className;
    for (const [why, set, reset] of [
      ['in its corner', () => {}, () => {}],
      ['hidden from the menu', () => { d.hidden = true; }, () => { d.hidden = false; }],
      ['dragged to the left', () => { d.x = -400; }, () => { d.x = 0; }],
      ['docked in a walkthrough', () => { d.lookSlot = { left: 20, top: 600 }; }, () => { d.lookSlot = null; }],
    ]) {
      set(); await tick(2);
      assert.match(cls(), /\bright-0\b/, why + ': the panel runs to the edge');
      assert.doesNotMatch(cls(), /right-20/, why + ': no gutter');
      reset(); await tick(2);
    }
    // Drawn over the panel: the launcher's layer is above the panel's.
    const z = (el) => Number((el.className.match(/z-\[(\d+)\]/) || [])[1]);
    assert.ok(z(host.querySelector('[data-fab-wrap]')) > z(host.querySelector('[data-fab-bottom-viewport]')), 'the launcher sits above the panel');
    d.closeFloor(); await tick(2);
    assert.equal(d.yShown, 0);
  } finally { host.remove(); }
});

test('the panel opens at its default height for the width, and keeps a height the reader set', async () => {
  const { d, host } = await mountFab();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 38, 'a phone keeps 38%');
    assert.equal(host.querySelector('[data-fab-bottom]').style.height, '38%');
    d.closeFloor(); await tick(2);
    let restore = wide(true);
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 28, 'a wide screen opens lower');
    d.closeFloor(); await tick(2);
    window.localStorage.setItem('wt:fab-bottom-height:wide', '50');
    d.openFloor('console'); await tick(3);
    assert.equal(d.bottomPct, 50, 'a height kept in this browser wins');
    restore();
  } finally { try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

// A pointer event jsdom can dispatch: it has no PointerEvent, so a
// MouseEvent carries the pointer's id and the timestamp is the event's own.
const pointer = (type, y, x = 100) => {
  const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  return e;
};

test('the header is the handle: a vertical drag sets the height and keeps it, a tap on a pill stays a tap', async () => {
  const { d, host } = await mountFab();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openFloor('front'); await tick(3);
    assert.ok(!host.querySelector('[data-fab-bottom-splitter]'), 'no separate drag-splitter');
    const head = host.querySelector('[data-fab-bottom-head]');
    const vp = host.querySelector('[data-fab-bottom-viewport]');
    vp.getBoundingClientRect = () => ({ top: 0, left: 0, width: 400, height: 1000, right: 400, bottom: 1000 });
    const recent = head.querySelector('[data-fab-bottom-recent]');
    // A tap: down and up with no movement switches views.
    recent.dispatchEvent(pointer('pointerdown', 600)); recent.dispatchEvent(pointer('pointerup', 600));
    recent.click(); await tick(2);
    assert.equal(d.bottom, 'recent', 'a tap on a pill switches views');
    // A sideways move is not a drag.
    recent.dispatchEvent(pointer('pointerdown', 600, 100)); recent.dispatchEvent(pointer('pointermove', 603, 160));
    assert.equal(d.floorDragging, false, 'sideways is the pills\' scroll');
    recent.dispatchEvent(pointer('pointerup', 603, 160));
    // A drag up by 200px of a 1000px layer adds 20 points.
    const front = head.querySelector('[data-fab-bottom-front]');
    front.dispatchEvent(pointer('pointerdown', 600));
    front.dispatchEvent(pointer('pointermove', 590));
    front.dispatchEvent(pointer('pointermove', 400));
    assert.equal(d.floorDragging, true);
    assert.equal(Math.round(d.bottomPct), 58);
    front.dispatchEvent(pointer('pointerup', 400));
    front.click(); await tick(2);
    assert.equal(d.bottom, 'recent', 'the click a drag ends with does not switch views');
    assert.equal(window.localStorage.getItem('wt:fab-bottom-height:narrow'), '58', 'and the height is kept');
    // Dragged under 15%, the panel goes away and the kept height stands.
    head.dispatchEvent(pointer('pointerdown', 400));
    head.dispatchEvent(pointer('pointermove', 950));
    head.dispatchEvent(pointer('pointerup', 950)); await tick(2);
    assert.equal(d.bottom, '', 'a drag to the floor puts it away');
    d.openFloor('front'); await tick(2);
    assert.equal(d.bottomPct, 58, 'and it comes back at the kept height');
    // The grip takes the arrow keys, and draws nothing until keyboard focus.
    const grip = head.querySelector('[data-fab-floor-grip]');
    assert.match(grip.className, /(^|\s)opacity-0(\s|$)/, 'no handle shows on the header');
    assert.match(grip.className, /\bfocus-visible:opacity-100\b/);
    grip.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    assert.equal(d.bottomPct, 60);
    // A double-click on the header's ground goes back to the default.
    head.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }));
    assert.equal(d.bottomPct, 38);
  } finally { try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

test('the menu\'s Peek reads into the panel, which stays on the bottom edge whatever Peek asks, and putting the panel away ends it', async () => {
  const { d, host } = await mountFab();
  try {
    await d.openPeek(); await tick(3);
    assert.equal(window.Peek.enabled, true);
    assert.equal(d.bottom, 'peek');
    assert.equal(d.peekHosted, true);
    const hostEl = host.querySelector('[data-fab-peek-host]');
    assert.ok(hostEl.querySelector('[data-peek-panel]'), 'Peek\'s readings are inside the panel');
    assert.equal(doc.body.querySelectorAll(':scope > [data-peek-panel]').length, 0, 'and Peek drew no band of its own');
    assert.equal(doc.documentElement.hasAttribute('data-peek-open'), false, 'nor announced one');
    window.Peek.select(doc.body); await tick(1);
    host.querySelector('[data-peek-act="dock"]')?.click(); await tick(2);
    const panel = host.querySelector('[data-fab-bottom]');
    assert.match(panel.className, /\bbottom-0\b/, 'Peek\'s request for the other edge leaves the panel on the bottom');
    assert.doesNotMatch(panel.className, /\btop-0\b/);
    assert.equal(d.yShown, 0, 'and the launcher keeps its place');
    d.toggleConsole(); await tick(2);
    assert.equal(d.bottom, 'console', 'the console shares the panel');
    assert.equal(window.Peek.enabled, true, 'without ending Peek');
    d.toggleConsole(); await tick(2);
    assert.equal(d.bottom, 'peek', 'closing the console goes back to Peek');
    d.closeFloor(); await tick(2);
    assert.equal(window.Peek.enabled, false, 'putting the panel away ends Peek');
    assert.equal(d.peekHosted, false);
    await d.openPeek(); await tick(3);
    window.Peek.disable(); await tick(2);
    assert.equal(d.bottom, '', 'and Peek ending on its own puts the panel away');
  } finally { if (window.Peek?.enabled) window.Peek.disable(); host.remove(); }
});

test('the Probe pill shows with no probe armed', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('console'); await tick(3);
    const tab = host.querySelector('[data-fab-bottom-probe]');
    assert.ok(tab && tab.style.display !== 'none', 'the Probe pill shows with no probe armed');
  } finally { host.remove(); }
});

test('leaving the Probe tab turns the probe off, unless its trace is held', async () => {
  const { d, host } = await mountFab();
  let offs = 0;
  const off = d.probeOff;
  d.probeOff = function () { offs++; this.probeArmed = false; };
  try {
    d.probeArmed = true; d.openFloor('probe'); await tick(2);
    d.openFloor('console'); await tick(2);
    assert.equal(offs, 1, 'tabbing away turns it off');
    d.probeArmed = true; d.probeHeld = true; d.openFloor('probe'); await tick(2);
    d.closeFloor(); await tick(2);
    assert.equal(offs, 1, 'a held trace stays on');
  } finally { d.probeOff = off; d.probeArmed = false; d.probeHeld = false; host.remove(); }
});
