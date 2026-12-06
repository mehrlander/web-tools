// fab-bottom.test.mjs — the FAB's bottom panel: a band along the foot of the
// window that holds the console, opened from the sidebar's Console row, and
// Peek's readings when the menu's Peek starts it. It takes turns with the
// sidebar on a phone, and the launcher stands on its top edge.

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

test('the sidebar\'s Console row opens the console in the bottom panel, and on a phone puts the sidebar away', async () => {
  const { d, host } = await mountFab();
  try {
    d.toggle(); await tick(3);
    assert.equal(d.open, true);
    const row = host.querySelector('[data-fab-console-row]');
    assert.ok(row, 'the sidebar keeps a Console row');
    row.click(); await tick(3);
    assert.equal(d.bottom, 'console');
    assert.equal(d.consoleOpen, true, 'consoleOpen reads the panel');
    assert.equal(d.open, false, 'on a phone the sidebar makes way');
    const panel = host.querySelector('[data-fab-bottom]');
    assert.ok(panel && !panel.closest('[data-fab-viewport]'), 'the panel is its own surface, outside the sidebar');
    assert.ok(panel.querySelector('#__fab-console-panel, [x-ref="consoleHost"]'), 'and holds the console');
    assert.match(panel.className, /bottom-0/);
    d.toggle(); await tick(3);
    assert.equal(d.open, true);
    assert.equal(d.bottom, '', 'opening the sidebar on a phone puts the panel away');
  } finally { host.remove(); }
});

test('on a wide screen the panel spans the width under an open sidebar, which ends at its top edge and drops its footer', async () => {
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
    assert.equal(drawer.style.getPropertyValue('--fab-floor'), '50%', 'following the splitter');
    assert.match(host.querySelector('[data-fab-footer]').className, /sm:hidden/, 'and its footer hides');
    assert.equal(d.yShown, 0, 'and the launcher stays put');
    d.toggleConsole(); await tick(2);
    assert.equal(d.bottom, '', 'the row puts it away again');
    assert.doesNotMatch(drawer.className, /sm:bottom-/, 'and the sidebar runs full height again');
    assert.doesNotMatch(host.querySelector('[data-fab-footer]').className, /sm:hidden/, 'with its footer back');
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
    d.closeBottom(); await tick(2);
    assert.equal(d.yShown, 0);
  } finally { host.remove(); }
});

test('the panel opens at its default height for the width, and keeps a height the reader set', async () => {
  const { d, host } = await mountFab();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openBottom('console'); await tick(3);
    assert.equal(d.bottomPct, 38, 'a phone keeps 38%');
    assert.equal(host.querySelector('[data-fab-bottom]').style.height, '38%');
    d.closeBottom(); await tick(2);
    let restore = wide(true);
    d.openBottom('console'); await tick(3);
    assert.equal(d.bottomPct, 28, 'a wide screen opens lower');
    d.closeBottom(); await tick(2);
    window.localStorage.setItem('wt:fab-bottom-height:wide', '50');
    d.openBottom('console'); await tick(3);
    assert.equal(d.bottomPct, 50, 'a height kept in this browser wins');
    restore();
    assert.ok(host.querySelector('[data-fab-bottom-splitter]'), 'the panel carries a drag-splitter');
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
    d.closeBottom(); await tick(2);
    assert.equal(window.Peek.enabled, false, 'putting the panel away ends Peek');
    assert.equal(d.peekHosted, false);
    await d.openPeek(); await tick(3);
    window.Peek.disable(); await tick(2);
    assert.equal(d.bottom, '', 'and Peek ending on its own puts the panel away');
  } finally { if (window.Peek?.enabled) window.Peek.disable(); host.remove(); }
});

test('the sidebar\'s footer has a button for each of Console, Probe and Comment, and the Probe tab is always in the panel', async () => {
  const restore = wide(true);
  const { d, host } = await mountFab();
  try {
    d.toggle(); await tick(3);
    const foot = host.querySelector('[data-fab-footer]');
    assert.ok(foot, 'the footer is there');
    for (const sel of ['[data-fab-console-row]', '[data-fab-footer-probe]', '[data-fab-footer-comment]'])
      assert.ok(foot.querySelector(sel), sel + ' is in the footer');
    foot.querySelector('[data-fab-footer-comment]').click(); await tick(3);
    assert.equal(d.bottom, 'comment', 'Comment opens its tab');
    foot.querySelector('[data-fab-footer-comment]').click(); await tick(2);
    assert.equal(d.bottom, '', 'a second tap puts the panel away');
    d.noteLoaded = true; d.notesList = [{ text: 'a' }, { text: 'b' }]; await tick(2);
    const count = foot.querySelector('[data-fab-footer-comment-count]');
    assert.equal(count.textContent, '2', 'the Comment button counts the page\'s comments');
    d.openBottom('console'); await tick(3);
    const tab = host.querySelector('[data-fab-bottom-probe]');
    assert.ok(tab && tab.style.display !== 'none', 'the Probe tab shows with no probe armed');
  } finally { restore(); host.remove(); }
});

test('leaving the Probe tab turns the probe off, unless its trace is held', async () => {
  const { d, host } = await mountFab();
  let offs = 0;
  const off = d.probeOff;
  d.probeOff = function () { offs++; this.probeArmed = false; };
  try {
    d.probeArmed = true; d.openBottom('probe'); await tick(2);
    d.openBottom('console'); await tick(2);
    assert.equal(offs, 1, 'tabbing away turns it off');
    d.probeArmed = true; d.probeHeld = true; d.openBottom('probe'); await tick(2);
    d.closeBottom(); await tick(2);
    assert.equal(offs, 1, 'a held trace stays on');
  } finally { d.probeOff = off; d.probeArmed = false; d.probeHeld = false; host.remove(); }
});
