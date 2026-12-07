// fab-radial.test.mjs — what a tap on the FAB opens, and where a drag can
// take the reader without a release.
//
// A tap opens the RING: small circles round the disc, each pointing where its
// surface appears (the sidebar right, the floor panel below, the arrow pad top
// left, the probe left and a little above, Hide toward the bottom-right
// corner). A second tap opens the sidebar, and a tap closes an open sidebar or
// floor panel. A drag that enters the bottom zone toggles the floor panel and
// one that enters the right zone toggles the sidebar, at the moment of entry;
// a release inside a zone that fired slides the launcher back. The corners
// keep their meanings. fab.js, openRadial, tap and _bopTrack.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/claude-mark.js', 'lib/kits/assistant-mark.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

async function mountFab() {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  // jsdom lays nothing out, so the disc's box is the one the launcher's
  // translate puts it at: 56px, 62px in from the bottom-right corner at home.
  host.querySelector('[data-fab-wrap]').getBoundingClientRect = () => {
    const left = window.innerWidth - 118 + d.x, top = window.innerHeight - 118 + d.yShown;
    return { left, top, width: 56, height: 56, right: left + 56, bottom: top + 56 };
  };
  return { d, host };
}
const ev = (type, x, y) => ({ type, button: 0, pointerId: 1, clientX: x, clientY: y, currentTarget: { setPointerCapture() {} } });
const wait = (ms) => new Promise(r => window.setTimeout(r, ms));
const item = (host, key) => host.querySelector(`[data-fab-radial-item="${key}"]`);

test('a tap opens the ring, a second tap opens the sidebar, and an open sidebar closes on one', async () => {
  const { d, host } = await mountFab();
  try {
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, true, 'the first tap opens the ring');
    assert.equal(d.open, false, 'and not the sidebar');
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, false, 'the second tap puts the ring away');
    assert.equal(d.open, true, 'and opens the sidebar');
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.open, false, 'with the sidebar open, one tap closes it');
    assert.equal(d.radial, false, 'without raising the ring');
  } finally { host.remove(); }
});

test('the circles point where their surfaces appear', async () => {
  const { d, host } = await mountFab();
  try {
    d.openRadial(); await tick(2);
    const at = Object.fromEntries(d.radialItems.map(r => [r.key, r]));
    assert.equal(Object.keys(at).join(), 'sidebar,hide,floor,peek,probe,pad', 'six built-in circles');
    assert.ok(at.peek.dx < 0 && at.peek.dy > 0, 'Peek bottom left');
    assert.ok(at.sidebar.dx > 0 && at.sidebar.dy === 0, 'the sidebar to the right');
    assert.ok(at.floor.dy > 0 && at.floor.dx === 0, 'the floor panel below');
    assert.ok(at.hide.dx > 0 && at.hide.dy > 0, 'Hide toward the bottom-right corner');
    assert.ok(at.pad.dx < 0 && at.pad.dy < 0, 'the arrow pad top left');
    assert.ok(at.probe.dx < 0 && at.probe.dy < 0 && Math.abs(at.probe.dx) > Math.abs(at.probe.dy), 'the probe left and a little above');
    for (const r of d.radialItems) assert.ok(item(host, r.key), r.key + ' is drawn');
    // No two circles closer than their 40px size, so none covers another.
    const all = d.radialItems;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
      assert.ok(Math.hypot(all[i].dx - all[j].dx, all[i].dy - all[j].dy) >= 40, `${all[i].key} and ${all[j].key} overlap`);
  } finally { d.closeRadial(); host.remove(); }
});

test('a page\'s circles, one or two, keep clear of the built-in ones', async () => {
  const { d, host } = await mountFab();
  const row = (labels) => ({ label: 'Dock', place: 'radial', run() {}, buttons: labels.map(label => ({ label, run() {} })) });
  try {
    for (const labels of [['Dock below'], ['Dock beside', 'Dock below']]) {
      d.pageMenu = [row(labels)];
      const all = d.radialItems;
      assert.equal(all.filter(r => r.row).length, labels.length);
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
        assert.ok(Math.hypot(all[i].dx - all[j].dx, all[i].dy - all[j].dy) >= 40,
          `${labels.length} page circle(s): ${all[i].key} and ${all[j].key} overlap`);
    }
  } finally { d.pageMenu = []; host.remove(); }
});

test('at home the ring fits with no slide; dragged against the corner, the launcher steps in and back', async () => {
  const { d, host } = await mountFab();
  const fits = () => {
    const r = host.querySelector('[data-fab-wrap]').getBoundingClientRect();
    const cx = r.left + 28, cy = r.top + 28;
    for (const c of d.radialItems) {
      assert.ok(cx + c.dx + 20 <= window.innerWidth && cx + c.dx - 20 >= 0, c.key + ' fits across');
      assert.ok(cy + c.dy + 20 <= window.innerHeight && cy + c.dy - 20 >= 0, c.key + ' fits down');
    }
  };
  try {
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      window.innerWidth = w; window.innerHeight = h;
      d.x = 0; d.y = 0;
      d.openRadial(); await tick(2);
      assert.deepEqual([d.x, d.y], [0, 0], `at home, ${w}x${h}, the disc does not move`);
      fits();
      d.closeRadial(); await tick(2);
    }
    window.innerWidth = 1024; window.innerHeight = 768;
    d.x = d.HOME; d.y = d.HOME;
    d.openRadial(); await tick(2);
    fits();
    assert.ok(d.x < d.HOME && d.y < d.HOME, 'flush in the corner, it moved in to make room');
    d.closeRadial(); await tick(2);
    assert.deepEqual([d.x, d.y], [d.HOME, d.HOME], 'and slides back where it was');
  } finally { window.innerWidth = 1024; window.innerHeight = 768; host.remove(); }
});

test('a drag that begins with the ring up puts it away and keeps its place', async () => {
  const { d, host } = await mountFab();
  try {
    d.openRadial(); await tick(2);
    const x0 = d.x, y0 = d.y;
    d.onDown(ev('pointerdown', 900, 650));
    d.onMove(ev('pointermove', 850, 600));
    assert.equal(d.radial, false);
    d.onUp(ev('pointerup', 850, 600)); await tick(2);
    assert.deepEqual([d.x, d.y], [x0 - 50, y0 - 50], 'the drag owns the place, so nothing slides back');
  } finally { host.remove(); }
});

test('a circle runs its surface and puts the ring away', async () => {
  const { d, host } = await mountFab();
  try {
    d.openRadial(); await tick(2);
    item(host, 'sidebar').click(); await tick(2);
    assert.equal(d.radial, false);
    assert.equal(d.open, true, 'the sidebar circle opens the sidebar');
    d.close(); await tick(2);
    d.openRadial(); await tick(2);
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, 'calls', 'the floor circle opens the floor panel');
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'floor').getAttribute('aria-pressed'), 'true', 'and shows it up');
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, '', 'pressed again, it puts the panel away');
  } finally { host.remove(); }
});

test('the keyboard reaches the ring: Enter on the disc opens it, Escape closes it', async () => {
  const { d, host } = await mountFab();
  try {
    const disc = host.querySelector('[data-fab-wrap] > [role=button]');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick(2);
    assert.equal(d.radial, true);
    assert.equal(disc.getAttribute('aria-expanded'), 'true');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick(2);
    assert.equal(d.radial, false);
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await tick(2);
    assert.equal(d.open, true, 'two presses of Space are the two taps');
  } finally { host.remove(); }
});

test('a row the page places on the ring leaves the long-press menu and becomes circles', async () => {
  let docked = '';
  window.__ringMenu = [
    { label: 'Header', icon: 'ph-layout', run() {} },
    { label: 'Dock', place: 'radial', run: () => { docked = 'front'; },
      buttons: [{ label: 'Dock below', icon: 'ph-square-split-vertical', run: () => { docked = 'below'; } }] },
  ];
  const page = doc.createElement('div');
  page.innerHTML = '<div x-data="{ get menu() { return window.__ringMenu; } }"></div>';
  doc.body.appendChild(page);
  Alpine.initTree(page);
  await tick(2);
  const { d, host } = await mountFab();
  try {
    d.openFabMenu(); await tick(2);
    assert.equal(d.menuRows.map(m => m.label).join(), 'Header', 'the menu keeps the Header row only');
    d.fabMenu = false;
    d.openRadial(); await tick(2);
    const c = item(host, 'page:Dock below');
    assert.ok(c, 'the Dock row\'s button is a circle');
    c.click(); await tick(2);
    assert.equal(docked, 'below');
  } finally { host.remove(); page.remove(); }
});

// From x -400, y -300 a press at (600, 450) puts the disc's translate at
// (clientX - 1000, clientY - 750). The zones start BOP_ZONE short of the
// drag's limit (HOME, 62), so at translate 46: clientY 796 for the bottom,
// clientX 1046 for the right.
test('entering the bottom zone opens the floor panel at once, short of the edge, and the release slides back', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 600, 790));
    assert.equal(d.bopAim, '', 'just outside the zone, nothing');
    d.onMove(ev('pointermove', 600, 800));
    assert.equal(d.bopAim, 'bottom', 'inside the band, short of the edge itself');
    assert.equal(d.bottom, 'calls', 'the floor panel opens on entry, with no dwell and no release');
    d.onMove(ev('pointermove', 600, 900));
    assert.equal(d.bottom, 'calls', 'pushing on to the edge does not fire again');
    d.onUp(ev('pointerup', 600, 900)); await wait(5);
    assert.deepEqual([d.x, d.y], [-400, -300], 'the launcher does not stay at the edge');
    assert.equal(d.radial, false, 'and the release is not a tap');
  } finally { d.closeFloor(); host.remove(); }
});

test('entering a zone again while its surface is up puts it away', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 1050, 450));
    assert.equal(d.bopAim, 'right');
    assert.equal(d.open, true, 'the right zone opens the sidebar');
    d.onMove(ev('pointermove', 900, 450));
    assert.equal(d.bopAim, '');
    d.onMove(ev('pointermove', 1050, 450));
    assert.equal(d.open, false, 'back in the zone, the sidebar closes');
    d.onMove(ev('pointermove', 600, 450));
    d.onMove(ev('pointermove', 600, 800));
    assert.equal(d.bottom, 'calls');
    d.onMove(ev('pointermove', 600, 600));
    d.onMove(ev('pointermove', 600, 800));
    assert.equal(d.bottom, '', 'and the bottom zone closes the floor panel the same way');
    d.onMove(ev('pointermove', 600, 450));
    d.onUp(ev('pointerup', 600, 450)); await wait(5);
    assert.deepEqual([d.x, d.y], [-400, -300], 'released away from the zones, it stays where it was dropped');
  } finally { host.remove(); }
});

test('a drag that starts inside a zone does not fire it', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = 50;
    d.onDown(ev('pointerdown', 600, 770));
    assert.equal(d.bopAim, 'bottom', 'the press finds the disc in the zone');
    d.onMove(ev('pointermove', 590, 772));
    assert.equal(d.bottom, '', 'which is not an entry');
    d.onUp(ev('pointerup', 590, 772)); await wait(5);
  } finally { host.remove(); }
});

test('a tap closes an open floor panel, as it closes the sidebar', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('front'); await tick(2);
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.bottom, '', 'the tap puts the floor panel away');
    assert.equal(d.radial, false, 'without raising the ring');
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, true, 'the next tap raises it');
  } finally { d.closeRadial(); host.remove(); }
});

test('the corners keep their meanings', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 1100, 900));
    assert.equal(d.bopAim, '', 'in the bottom-right corner, no zone is entered');
    assert.equal(d.tuckAim, true, 'the corner aims the tuck, as before');
    assert.equal(d.bottom, '');
    assert.equal(d.open, false);
    d.onUp(ev('pointerup', 1100, 900)); await tick(2);
    assert.equal(d.tuckNow, true, 'and the release hides the launcher');
    d.untuck();
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 0, 900));
    assert.equal(d.bopAim, '', 'nor in the bottom-left one');
    assert.equal(d.padAim, true);
    d.onUp(ev('pointerup', 0, 900)); await tick(2);
    assert.equal(d.padOn, true, 'which still raises the pad');
    d.lowerPad();
  } finally { host.remove(); }
});

test('the edge glows show only while the ring is up or a drag is under way', async () => {
  const { d, host } = await mountFab();
  const glows = () => doc.querySelector('[data-fab-glows]');
  try {
    await tick(2);
    assert.equal(glows().style.display, 'none', 'at rest, no chrome');
    d.openRadial(); await tick(2); await wait(200);
    assert.notEqual(glows().style.display, 'none', 'with the ring up, a light cue');
    d.closeRadial(); await tick(2); await wait(200);
    assert.equal(glows().style.display, 'none');
  } finally { host.remove(); }
});

test('the radial companion dock opens with the ring, flips opposite the disc, and dismisses on click', async () => {
  const { d, host } = await mountFab();
  const dock = () => doc.querySelector('[data-fab-radial-dock]');
  const link = (k) => dock()?.querySelector(`[data-fab-radial-link="${k}"]`);
  try {
    await tick(2);
    assert.ok(dock(), 'the companion dock mounts via teleport');
    assert.equal(dock().style.display, 'none', 'at rest, the companion dock stays hidden');

    d.openRadial(); await tick(2); await wait(200);
    assert.notEqual(dock().style.display, 'none', 'opening the ring shows the companion dock');
    assert.ok(dock().className.includes('left-3'), 'with the FAB on the right, the dock anchors bottom-left');

    const wt = link('web-tools');
    assert.equal(wt.getAttribute('href'), d.homeUrl);
    assert.equal(wt.getAttribute('target'), null, 'Web Tools Home stays in the current tab');
    assert.ok(wt.querySelector('svg'), 'Web Tools anchor carries its SVG mark');

    for (const [key, href] of [
      ['claude', 'https://claude.ai/code'],
      ['codex', 'https://chatgpt.com/codex'],
      ['gemini', 'https://gemini.google.com'],
    ]) {
      const a = link(key);
      assert.ok(a, `${key} link is rendered`);
      assert.equal(a.getAttribute('href'), href);
      assert.equal(a.getAttribute('target'), '_blank', `${key} opens in a new tab`);
      assert.ok(a.querySelector('svg'), `${key} anchor carries its SVG mark`);
    }
    assert.ok(link('claude').innerHTML.includes(window.claudeMark.PATH),
      'Claude link renders via assistantMark/claudeMark');

    // Dragging the disc past the viewport midpoint flips the companion dock to the right corner.
    d.x = -Math.round(window.innerWidth * 0.7);
    await tick(2);
    assert.equal(d.menuLeft, true);
    assert.ok(dock().className.includes('right-3'), 'with the FAB on the left, the dock flips bottom-right');

    // Docked walkthrough mode hides the companion dock even if radial were set.
    d.lookSlot = { left: 20, top: 20 };
    await tick(2); await wait(200);
    assert.equal(dock().style.display, 'none', 'docked walkthrough hides the companion dock');
    d.lookSlot = null;
    await tick(2); await wait(200);

    link('claude').addEventListener('click', e => e.preventDefault());
    link('claude').click(); await tick(2);
    assert.equal(d.radial, false, 'clicking a companion dock link closes the ring');
  } finally { host.remove(); }
});
