// fab-pad.test.mjs — the FAB's arrow pad: four chevrons round the launcher,
// raised by the menu's Place row or a drag into the bottom-left corner, whose
// presses reach the page in view as keydown and keyup, and which a tap on the
// launcher takes off. Also where the launcher stands while Peek's panel is up.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab() {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { d: Alpine.$data(host.firstElementChild), host };
}
const ev = (type, x, y) => ({ type, button: 0, pointerId: 1, clientX: x, clientY: y, currentTarget: { setPointerCapture() {} } });
const wait = (ms) => new Promise(r => window.setTimeout(r, ms));

test('a drag into the bottom-left corner puts the arrow pad round the launcher there, and a tap takes it off', async () => {
  const { d, host } = await mountFab();
  const wrap = host.querySelector('[data-fab-wrap]');
  const W = window.innerWidth;
  try {
    d.x = -100; d.y = -200;
    d.onDown(ev('pointerdown', 950, 500));
    d.onMove(ev('pointermove', 10, 600));
    assert.equal(d.padAim, false, 'against the left edge alone, nothing is aimed');
    d.onMove(ev('pointermove', 10, 800));
    assert.equal(d.padAim, true, 'against the left edge and the bottom, the pad is aimed');
    assert.equal(d.tuckAim, false);
    d.onUp(ev('pointerup', 10, 800)); await tick(2);
    assert.equal(d.padOn, true);
    assert.equal(d.tuckNow, false, 'which is not a tuck');
    assert.equal(d.open, false, 'and the drawer does not open behind it');
    assert.deepEqual([d.x, d.y], [-(W - d.HOME - 56) + 46, d.HOME - 46], 'the launcher stays in that corner, in far enough for its chevrons');
    assert.doesNotMatch(wrap.className, /(^|\s)hidden(\s|$)/, 'the launcher is still the launcher');
    const pad = wrap.querySelector('[data-fab-pad]');
    assert.ok(pad, 'the chevrons ride inside the launcher, so a drag carries them');
    assert.deepEqual([...pad.querySelectorAll('[data-pad-key]')].map(b => b.dataset.padKey).sort(),
      ['ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowUp'], 'four of them');
    d.onDown(ev('pointerdown', 100, 700));
    d.onUp(ev('pointerup', 100, 700)); await tick(2);
    assert.equal(d.padOn, false, 'a tap on the launcher takes the pad off');
    assert.equal(d.open, false, 'rather than opening the drawer');
    assert.deepEqual([d.x, d.y], [-(W - d.HOME - 56) + 46, d.HOME - 46], 'where it stands');
  } finally { host.remove(); }
});

test('with the pad up, the launcher drags inside room for its chevrons, and the corners do nothing', async () => {
  const { d, host } = await mountFab();
  try {
    d.raisePad();
    assert.deepEqual([d.x, d.y], [d.HOME - 46, d.HOME - 46], 'raised at rest, it steps in from its home for its chevrons\' 46px');
    d.onDown(ev('pointerdown', 900, 700));
    d.onMove(ev('pointermove', 1100, 900));
    assert.deepEqual([d.x, d.y], [d.HOME - 46, d.HOME - 46], 'the drag stops its chevrons\' 46px short of the edges');
    assert.equal(d.tuckAim, false, 'and the corner is not aimed');
    d.onUp(ev('pointerup', 1100, 900)); await tick(2);
    assert.equal(d.tuckNow, false);
    assert.equal(d.padOn, true, 'a drag is not a tap');
    d.lowerPad();
  } finally { host.remove(); }
});

test('the ring\'s pad circle raises the pad, and a tap on the launcher takes it off again', async () => {
  const { d, host } = await mountFab();
  try {
    d.openRadial(); await tick(2);
    const btn = host.querySelector('[data-fab-radial-item="pad"]');
    assert.equal(btn.getAttribute('aria-label'), 'Arrow pad');
    assert.equal(btn.getAttribute('aria-pressed'), 'false');
    btn.click(); await tick(2);
    assert.equal(d.radial, false, 'the circle puts the ring away');
    assert.equal(d.padOn, true);
    d.tap(null); await tick(2);
    assert.equal(d.padOn, false, 'a tap on the launcher takes the pad off');
    assert.equal(d.radial, false, 'without opening the ring');
  } finally { host.remove(); }
});

// Peek docks a panel along the bottom or the top of the page; along the
// bottom, the launcher stands on its top edge rather than over its corner.
test('the launcher stands on Peek\'s panel while it is docked at the bottom', async () => {
  const { d, host } = await mountFab();
  const root = doc.documentElement;
  const panel = doc.createElement('div');
  panel.setAttribute('data-peek-panel', '');
  panel.getBoundingClientRect = () => ({ top: 500, height: 300, width: 390, bottom: 800 });
  doc.body.append(panel);
  const wait2 = () => new Promise(r => window.setTimeout(r, 20));
  try {
    root.setAttribute('data-peek-open', 'bottom'); await wait2(); await tick(2);
    assert.equal(d.peekLift, 312, 'the panel\'s height and a gap');
    assert.match(host.querySelector('[data-fab-wrap]').getAttribute('style'), new RegExp('translate\\(0px,' + (d.HOME - 312) + 'px\\)'), 'a launcher at home rises to the panel\'s edge');
    d.y = -400; await tick(2);
    assert.match(host.querySelector('[data-fab-wrap]').getAttribute('style'), /translate\(0px,-400px\)/, 'one already above it stays put');
    d.y = 0;
    root.setAttribute('data-peek-open', 'top'); await wait2(); await tick(2);
    assert.equal(d.peekLift, 0, 'docked at the top, the launcher keeps its place');
    root.removeAttribute('data-peek-open'); await wait2(); await tick(2);
    assert.equal(d.peekLift, 0);
  } finally { host.remove(); panel.remove(); root.removeAttribute('data-peek-open'); }
});

// A key made by script has no default, so what it can do is what the page's
// own listeners do with it; an up or down nobody takes falls back to a scroll.
test('a press reaches the focused element as keydown and keyup, and repeats while held', async () => {
  const { d, host } = await mountFab();
  const list = doc.createElement('div');
  list.tabIndex = 0;
  doc.body.append(list);
  const seen = [];
  list.addEventListener('keydown', e => { seen.push('down:' + e.key); if (e.key === 'ArrowRight') e.preventDefault(); });
  list.addEventListener('keyup', e => seen.push('up:' + e.key));
  try {
    list.focus();
    assert.equal(d.padKey('ArrowRight'), true, 'a key the page takes is reported taken');
    assert.deepEqual(seen, ['down:ArrowRight', 'up:ArrowRight']);
    let scrolled = 0;
    const se = doc.scrollingElement || doc.documentElement;
    const was = se.scrollBy;
    se.scrollBy = (o) => { scrolled += o.top; };
    try {
      assert.equal(d.padKey('ArrowDown'), false, 'a key nobody takes is not');
      assert.equal(scrolled, 40, 'and an untaken down scrolls a line');
      d.padKey('ArrowLeft');
      assert.equal(scrolled, 40, 'a sideways key nobody takes does nothing');
    } finally { se.scrollBy = was; }
    seen.length = 0;
    d.padPress('ArrowRight');
    await wait(600);
    d.padRelease();
    const n = seen.filter(s => s === 'down:ArrowRight').length;
    assert.ok(n >= 3, 'held, it repeats: ' + n);
    await wait(150);
    assert.equal(seen.filter(s => s === 'down:ArrowRight').length, n, 'released, it stops');
    assert.equal(d.padHeld, '');
  } finally { host.remove(); list.remove(); }
});

test('a press aimed from inside the FAB goes to the page instead', async () => {
  const { d, host } = await mountFab();
  const seen = [];
  const onKey = e => seen.push(e.target === doc.body ? 'body' : 'other');
  doc.addEventListener('keydown', onKey);
  try {
    host.querySelector('[data-fab-wrap] [role=button]').focus();
    d.padKey('ArrowUp');
    assert.deepEqual(seen, ['body'], 'the launcher holding focus does not swallow the key');
  } finally { doc.removeEventListener('keydown', onKey); host.remove(); }
});

// A walkthrough's dock keeps a slot for the launcher (kits/look.js); the
// launcher stands in it, opens the sidebar on a tap and the ring on a long
// press as anywhere, and a drag out of it ends the walkthrough and leaves the
// launcher where it was dropped.
test('the launcher stands in a walkthrough\'s slot, and a drag out of it ends the walkthrough', async () => {
  const { d, host } = await mountFab();
  const root = doc.documentElement;
  const slot = doc.createElement('div');
  slot.setAttribute('data-look-fab-slot', '');
  let at = { left: 120, top: 700 };
  slot.getBoundingClientRect = () => ({ left: at.left, top: at.top, width: 44, height: 40 });
  doc.body.append(slot);
  const was = window.Look;
  let stopped = 0;
  window.Look = { stop: () => { stopped++; slot.remove(); root.removeAttribute('data-look-open'); } };
  const wrap = host.querySelector('[data-fab-wrap]');
  wrap.getBoundingClientRect = () => d.docked ? { left: d.lookSlot.left, top: d.lookSlot.top } : { left: window.innerWidth - d.HOME - 56 + d.x, top: window.innerHeight - d.HOME - 56 + d.yShown };
  const frames = (n) => new Promise(r => { let i = 0; const f = () => (++i >= n ? r() : window.requestAnimationFrame(f)); window.requestAnimationFrame(f); });
  try {
    d.x = -50; d.y = -60;
    root.setAttribute('data-look-open', ''); await tick(2); await frames(3);
    assert.equal(d.docked, true, 'the launcher takes the slot');
    assert.match(wrap.getAttribute('style'), /left:122px;top:700px/, 'its glyph centred on the slot');
    assert.ok(root.style.getPropertyValue('--look-dock-edge'), 'and the dock wears the launcher\'s edge');
    assert.match(host.querySelector('[data-fab-wrap] > [role=button]').className, /!border-transparent/, 'while the launcher shows only its glyph');
    at = { left: 140, top: 650 }; await frames(3);
    assert.match(wrap.getAttribute('style'), /left:142px;top:650px/, 'and follows the dock');
    d.onDown(ev('pointerdown', 162, 670));
    assert.equal(d.docked, true, 'a press alone leaves the launcher in the slot');
    d.onUp(ev('pointerup', 162, 670)); await tick(2);
    assert.equal(d.open, true, 'a tap opens the sidebar, as anywhere');
    assert.equal(d.radial, false);
    assert.equal(d.docked, true, 'and the launcher stays in the slot');
    d.close(); await tick(2);
    d.onDown(ev('pointerdown', 162, 670));
    await new Promise(r => window.setTimeout(r, d.LONG_PRESS + 50));
    assert.equal(d._lpFired, true, 'a long press fires');
    assert.equal(d.radial, true, 'and opens the ring');
    assert.equal(d.docked, true, 'with the launcher still in the dock');
    d.onUp(ev('pointercancel', 162, 670)); await tick(2);
    assert.equal(d.docked, true, 'and a cancelled release leaves it there');
    assert.equal(d.open, false, 'the release is not a tap');
    d.closeRadial();
    d.close(); await tick(2);
    d.onDown(ev('pointerdown', 162, 670));
    d.onMove(ev('pointermove', 294, 392));
    d.onUp(ev('pointerup', 294, 392)); await tick(2);
    assert.equal(stopped, 1, 'a drag out of the slot ends the walkthrough');
    assert.equal(d.docked, false);
    assert.deepEqual([d.x, d.y], [142 - 8 + 132 - (window.innerWidth - d.HOME - 56), 650 - 8 - 278 - (window.innerHeight - d.HOME - 56)], 'and the launcher stays where it was dropped, its glyph where the drag took it');
    assert.equal(root.style.getPropertyValue('--look-dock-edge'), '', 'the dock gives the edge back');
    // A walkthrough that ends on its own sends the launcher back.
    doc.body.append(slot); at = { left: 120, top: 700 };
    d.x = -50; d.y = -60;
    root.setAttribute('data-look-open', ''); await tick(2); await frames(3);
    assert.equal(d.docked, true);
    root.removeAttribute('data-look-open'); await tick(2); await frames(2);
    assert.equal(d.docked, false);
    assert.deepEqual([d.x, d.y], [-50, -60], 'back to where it stood before the walkthrough');
  } finally { window.Look = was; slot.remove(); root.removeAttribute('data-look-open'); host.remove(); }
});

// In the dock the ring is a fan above the launcher, 10 to 2 o'clock, and the
// arrow pad's circle is an X that ends the walkthrough (the owner, 2026-12-18).
test('in a walkthrough\'s dock the long press opens a fan above the launcher, with an X that ends the walkthrough', async () => {
  const { d, host } = await mountFab();
  const root = doc.documentElement;
  const slot = doc.createElement('div');
  slot.setAttribute('data-look-fab-slot', '');
  let at = { left: 180, top: 700 };
  slot.getBoundingClientRect = () => ({ left: at.left, top: at.top, width: 44, height: 40 });
  doc.body.append(slot);
  const was = window.Look;
  let stopped = 0;
  window.Look = { stop: () => { stopped++; slot.remove(); root.removeAttribute('data-look-open'); } };
  const wrap = host.querySelector('[data-fab-wrap]');
  wrap.getBoundingClientRect = () => d.docked
    ? { left: d.lookSlot.left, top: d.lookSlot.top, width: 40, height: 40 }
    : { left: window.innerWidth - d.HOME - 56 + d.x, top: window.innerHeight - d.HOME - 56 + d.yShown, width: 56, height: 56 };
  const frames = (n) => new Promise(r => { let i = 0; const f = () => (++i >= n ? r() : window.requestAnimationFrame(f)); window.requestAnimationFrame(f); });
  try {
    d.x = -50; d.y = -60;
    root.setAttribute('data-look-open', ''); await tick(2); await frames(3);
    assert.equal(d.docked, true);
    d.onDown(ev('pointerdown', 202, 720));
    await new Promise(r => window.setTimeout(r, d.LONG_PRESS + 50));
    d.onUp(ev('pointerup', 202, 720)); await tick(2);
    assert.equal(d.radial, true, 'the long press opens the ring in the dock');
    const items = d.radialItems, keys = items.map(r => r.key);
    assert.equal(keys.join(), 'floor,paste,note,exit', 'floor, Paste, Note, and the X in the pad\'s place');
    assert.ok(!keys.includes('pad'), 'no arrow pad: the walkthrough has its own arrows');
    for (const r of items) assert.ok(r.dy < 0, r.key + ' sits above the launcher');
    const degs = items.map(r => r.deg);
    assert.equal(Math.round((degs[0] + degs.at(-1)) / 2), 270, 'the fan is centred straight up');
    assert.ok(Math.abs(degs[0] - 210) <= 1 && Math.abs(degs.at(-1) - 330) <= 1, 'from 10 to 2 o\'clock');
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++)
      assert.ok(Math.hypot(items[i].dx - items[j].dx, items[i].dy - items[j].dy) >= 2 * d.RADIAL_HALF, `${items[i].key} and ${items[j].key} overlap`);
    assert.equal(d.radialShift.dx + ',' + d.radialShift.dy, '0,0', 'with room on both sides and no dock measured, no shift');
    // Over a measured dock bar the fan lifts until its lowest circles clear it.
    d.closeRadial();
    d._lastDock = { left: 100, top: 698, width: 200, height: 70 };
    d.openRadial(); await tick(2);
    const cy = d.lookSlot.top + 20, low = Math.max(...d.radialItems.map(r => r.dy));
    assert.ok(d.radialShift.dy < 0, 'the fan lifts off the dock bar');
    assert.ok(cy + low + d.radialShift.dy + d.RADIAL_HALF <= 698 - 6, 'and its lowest circle clears the bar by 6px');
    const x = host.querySelector('[data-fab-radial-item="exit"]');
    assert.ok(x && x.querySelector('.ph-x'), 'the X is drawn');
    assert.equal(x.getAttribute('aria-label'), 'End the walkthrough');
    x.click(); await tick(2); await frames(2);
    assert.equal(stopped, 1, 'the X ends the walkthrough, as the drag out does');
    assert.equal(d.radial, false, 'and puts the ring away');
    assert.equal(d.docked, false);
    assert.deepEqual([d.x, d.y], [-50, -60], 'the launcher goes back where it stood before the walkthrough');
    // More circles widen the fan rather than crowd it; near a side it shifts.
    doc.body.append(slot); at = { left: 4, top: 700 };
    root.setAttribute('data-look-open', ''); await tick(2); await frames(3);
    d.pageMenu = [{ label: 'One', place: 'radial', run() {} }, { label: 'Two', place: 'radial', run() {} }];
    d.readPageMenu = () => {};
    d.openRadial(); await tick(2);
    const wide = d.radialItems;
    assert.equal(wide.length, 6);
    assert.equal(wide.at(-1).key, 'exit', 'the X keeps the right end');
    for (let i = 0; i < wide.length; i++) for (let j = i + 1; j < wide.length; j++)
      assert.ok(Math.hypot(wide[i].dx - wide[j].dx, wide[i].dy - wide[j].dy) >= 2 * d.RADIAL_HALF, `${wide[i].key} and ${wide[j].key} overlap`);
    assert.ok(d.radialShift.dx > 0, 'against the left edge the fan shifts in');
    const cx = d.lookSlot.left + 20;
    for (const r of wide) assert.ok(cx + r.dx + d.radialShift.dx - d.RADIAL_HALF >= 6, r.key + ' clears the left edge');
    // Grown by a held drag (ringGrow), the fan's circles scale the same way
    // and the X keeps its end; labelled, it heads the column; at the top of
    // the travel it is a button in the grid.
    d.ringG = 0.35; d._ringPlace();
    const big = d.radialItems;
    assert.ok(d.ringHalf > d.RADIAL_HALF, 'the fan grows');
    assert.equal(big.at(-1).key, 'exit', 'and keeps its X at the right end');
    for (let i = 0; i < big.length; i++) for (let j = i + 1; j < big.length; j++)
      assert.ok(Math.hypot(big[i].dx - big[j].dx, big[i].dy - big[j].dy) >= 2 * d.ringHalf, `grown, ${big[i].key} and ${big[j].key} overlap`);
    for (const r of big) assert.ok(cx + r.dx + d.radialShift.dx - d.ringHalf >= 6, r.key + ' grown, clears the left edge');
    d.ringG = 0.6; d._ringPlace();
    assert.equal(d.radialItems[0].key, 'exit', 'labelled, the X heads the column');
    d.ringG = 1; d._ringPlace();
    assert.ok(d.radialItems.some(r => r.key === 'exit'), 'and stays in the grid');
    d.ringG = 0;
    d.closeRadial();
    // Dragged near the top, the fan opens downward.
    at = { left: 180, top: 10 }; await frames(3);
    d.pageMenu = [];
    d.openRadial(); await tick(2);
    assert.equal(d.radialFanDown, true);
    for (const r of d.radialItems) assert.ok(r.dy > 0, r.key + ' opens below a dock at the top');
    d.closeRadial();
  } finally { window.Look = was; slot.remove(); root.removeAttribute('data-look-open'); host.remove(); }
});

test('a slot announcement finds a later or replaced toss subject and releases it when the walk ends', async () => {
  const { d, host } = await mountFab();
  const frames = [];
  const was = window.__tossFrame;
  const subject = (left) => {
    const frame = doc.createElement('iframe');
    doc.body.append(frame);
    frames.push(frame);
    frame.getBoundingClientRect = () => ({ left: 10, top: 20 });
    const child = frame.contentDocument;
    child.body.innerHTML = '<div data-look="dock"><div data-look-fab-slot></div></div>';
    child.querySelector('[data-look-fab-slot]').getBoundingClientRect = () => ({ left, top: 600, width: 28, height: 28 });
    child.documentElement.setAttribute('data-look-open', '');
    window.__tossFrame = frame;
    return child;
  };
  const announce = () => window.dispatchEvent(new window.CustomEvent('look:slot'));
  try {
    const first = subject(100);
    announce(); await tick(3);
    assert.equal(d._lookDoc, first, 'the host reads a subject created after its observers');
    assert.equal(d.docked, true);
    assert.deepEqual({ ...d.lookSlot }, { left: 104, top: 614 }, 'the frame offset is included');

    const second = subject(200);
    announce(); await tick(3);
    assert.equal(d._lookDoc, second, 'the announcement reads the replacement document');
    assert.deepEqual({ ...d.lookSlot }, { left: 204, top: 614 });

    second.documentElement.removeAttribute('data-look-open');
    announce(); await tick(3);
    assert.equal(d._lookDoc, null);
    assert.equal(d.docked, false, 'ending the subject walk returns the launcher');

    host.remove(); await tick(3);
    let reads = 0;
    d.tuckDocs = () => { reads++; return []; };
    announce();
    assert.equal(reads, 0, 'destroy removes the host-window listener');
  } finally {
    host.remove();
    window.__tossFrame = was;
    frames.forEach(frame => frame.remove());
  }
});

test('a launcher joining a focused note leaves the editor visible, focused and selected', async () => {
  const { d, host } = await mountFab();
  const panel = doc.createElement('div');
  panel.dataset.look = 'dock';
  panel.innerHTML = '<div data-look-fab-slot></div><textarea>Keep writing this note</textarea>';
  doc.body.append(panel);
  const field = panel.querySelector('textarea');
  const slot = panel.querySelector('[data-look-fab-slot]');
  slot.getBoundingClientRect = () => ({ left: 100, top: 600, width: 28, height: 28 });
  let entryReads = 0, morphs = 0;
  panel.getAnimations = () => { entryReads++; return [{ finished: new Promise(() => {}) }]; };
  d._morph = () => { morphs++; };
  try {
    field.focus();
    field.setSelectionRange(5, 12);
    d._lookDoc = doc;
    const joining = d._dockInto(doc);
    assert.equal(panel.style.visibility, '', 'the editor is never hidden while attaching');
    await joining;
    assert.equal(d.docked, true, 'the launcher still takes its place');
    assert.equal(entryReads, 0, 'attachment does not wait on entry animation while typing');
    assert.equal(morphs, 0, 'attachment does not hide the editor behind a morph');
    assert.equal(doc.activeElement, field);
    assert.equal(panel.querySelector('textarea'), field, 'the editor DOM is retained');
    assert.equal(field.value, 'Keep writing this note');
    assert.deepEqual([field.selectionStart, field.selectionEnd], [5, 12]);
  } finally {
    d._lookWatch(null);
    host.remove(); panel.remove();
  }
});
