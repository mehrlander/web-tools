// fab-radial.test.mjs — what a tap on the FAB opens, and where a drag can
// take the reader without a release.
//
// A tap opens the RING: small circles round the disc, each pointing where its
// surface appears: from the bottom end, the floor panel, Paste, Note and the
// arrow pad at the top end (the owner, 2026-12-08 20:42Z). A second tap opens the sidebar, and a tap closes an open sidebar or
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
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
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
    // The owner trimmed the ring on 2026-12-07 (no Sidebar, no Hide) and on
    // 2026-12-08 20:42Z set its four: floor panel at the bottom, Paste and
    // Note in the centre, the arrow pad at the top; the probe left it.
    assert.equal(Object.keys(at).join(), 'floor,paste,note,pad', 'four built-in circles');
    // Owner, 2026-12-07: "focused top and left", then smaller circles, closer
    // and spread wider. No circle reaches past the disc's right or bottom: the
    // first circle (the floor panel) sits flush with the disc's bottom (28 = 13 + a circle's
    // half 15), the pad's flush with its right.
    const half = d.RADIAL_HALF;
    for (const r of d.radialItems) assert.ok(r.dx + half <= 28 && r.dy + half <= 28, r.key + ' stays within the disc\'s right and bottom');
    assert.ok(at.floor.dx < 0 && at.floor.dy + half === 28, 'the floor panel left, flush with the disc\'s bottom');
    assert.ok(at.paste.deg < at.note.deg && at.note.deg < at.pad.deg, 'Paste, then Note, then the pad, up the arc');
    assert.ok(at.pad.dy < 0 && at.pad.dx + half === 28, 'the arrow pad above, flush with the disc\'s right');
    const degs = d.radialItems.map(r => r.deg), steps = degs.slice(1).map((g, i) => g - degs[i]);
    assert.ok(steps.every(s => Math.abs(s - steps[0]) < 1e-9), 'evenly spaced');
    for (const r of d.radialItems) assert.ok(item(host, r.key), r.key + ' is drawn');
    // No two circles closer than their 30px size, so none covers another.
    const all = d.radialItems;
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++)
      assert.ok(Math.hypot(all[i].dx - all[j].dx, all[i].dy - all[j].dy) >= 2 * half, `${all[i].key} and ${all[j].key} overlap`);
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
        assert.ok(Math.hypot(all[i].dx - all[j].dx, all[i].dy - all[j].dy) >= 2 * d.RADIAL_HALF,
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
      assert.ok(cx + c.dx + d.RADIAL_HALF <= window.innerWidth && cx + c.dx - d.RADIAL_HALF >= 0, c.key + ' fits across');
      assert.ok(cy + c.dy + d.RADIAL_HALF <= window.innerHeight && cy + c.dy - d.RADIAL_HALF >= 0, c.key + ' fits down');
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
    assert.deepEqual([d.x, d.y], [d.HOME, d.HOME], 'flush in the corner, the ring opens into the page and the disc stays');
    d.closeRadial(); await tick(2);
    // Against the top-left of the window the circles have no room, so it steps in.
    const left = -(window.innerWidth - d.HOME - 56), top = -(window.innerHeight - d.HOME - 56);
    d.x = left; d.y = top;
    d.openRadial(); await tick(2);
    fits();
    assert.ok(d.x > left && d.y > top, 'flush at the top left, it moved in to make room');
    d.closeRadial(); await tick(2);
    assert.deepEqual([d.x, d.y], [left, top], 'and slides back where it was');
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
    assert.equal(item(host, 'sidebar'), null, 'no Sidebar circle');
    d.tap(null); await tick(2);
    assert.equal(d.radial, false);
    assert.equal(d.open, true, 'a second tap on the disc opens the sidebar');
    d.close(); await tick(2);
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'peek'), null, 'no Peek circle: the panel\'s footer offers it');
    assert.equal(item(host, 'probe'), null, 'and no probe circle: the footer offers that too');
    // The probe's way in is the footer's Probe button now, so press that one.
    d.openFloor('new'); await tick(2);
    let probed = 0; const wasProbe = d.openProbe; d.openProbe = () => { probed++; };
    host.querySelector('[data-fab-bottom-probe]').click(); await tick(2);
    d.openProbe = wasProbe;
    assert.equal(probed, 1, 'the footer\'s Probe button arms the probe');
    d.closeFloor(); d.closeRadial(); await tick(2);
    d.openRadial(); await tick(2);
    // The floor panel's circle opens the panel on the view shown last, New
    // when none has shown, and puts an open panel away.
    d.bottomLast = '';
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.radial, false, 'the floor circle puts the ring away');
    assert.equal(d.bottom, 'new', 'and opens the panel on New when no view has shown');
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'floor').getAttribute('aria-pressed'), 'true', 'pressed while the panel is up');
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, '', 'pressed again, it puts the panel away');
    d.openFloor('calls'); await tick(2); d.closeFloor(); await tick(2);
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'floor').getAttribute('aria-pressed'), 'false');
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, 'calls', 'and opens on the view shown last');
    d.closeFloor(); await tick(2);
    d.openRadial(); await tick(2);
    item(host, 'note').click(); await tick(2);
    assert.equal(d.radial, false, 'a circle puts the ring away');
    assert.equal(d.bottom, 'notes', 'the Note circle opens the page note');
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'note').getAttribute('aria-pressed'), 'true', 'and shows it up');
    d.closeRadial(); d.closeFloor(); await tick(2);
    let pasted = 0; const was = d.pasteToStage; d.pasteToStage = () => { pasted++; };
    d.openRadial(); await tick(2);
    item(host, 'paste').click(); await tick(2);
    d.pasteToStage = was;
    assert.equal(pasted, 1, 'the Paste circle puts the clipboard on the Stage');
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
    // The launcher's home is HOME px off the bottom; the zone is the 16px band
    // the disc enters past 16px from the edge. 62 was the home these
    // pointer heights were first measured at.
    const k = 62 - d.HOME;
    d.onMove(ev('pointermove', 600, 790 - k));
    assert.equal(d.bopAim, '', 'just outside the zone, nothing');
    d.onMove(ev('pointermove', 600, 800 - k));
    assert.equal(d.bopAim, 'bottom', 'inside the band, short of the edge itself');
    assert.equal(d.bottom, 'new', 'the floor panel opens on entry, with no dwell and no release');
    d.onMove(ev('pointermove', 600, 900 - k));
    assert.equal(d.bottom, 'new', 'pushing on to the edge does not fire again');
    d.onUp(ev('pointerup', 600, 900 - k)); await wait(5);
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
    assert.equal(d.bottom, 'new');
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

// Owner, 2026-12-07, on a budget-drs branch hosted in the app: the launcher
// came up blue and turned yellow only after a double tap, and "the wheel
// should be yellow also".
test('off the default branch the ring circles wear the warning tint, as the launcher does', async () => {
  const { d, host } = await mountFab();
  try {
    d.openRadial(); await tick(2);
    assert.match(item(host, 'paste').className, /border-primary/, 'on the default branch, the primary tint');
    d.closeRadial(); await tick(2);
    d.viaToss = true; d.ref = 'claude/backup-revenue-wcr'; d.defaultBranch = 'main';
    assert.equal(d.offRef, true);
    d.openRadial(); await tick(2);
    assert.match(item(host, 'paste').className, /border-warning\/70/, 'off it, the warning tint');
    assert.match(item(host, 'paste').className, /bg-\[color-mix\(in_oklab,var\(--color-warning\)_22%/, "filled as the disc is, not white");
    assert.doesNotMatch(item(host, 'paste').className, /border-primary/);
  } finally { d.closeRadial(); host.remove(); }
});

test('a hosted view announced from a frame, or a frame that loads, is read at once, not on the sidebar\'s opening', async () => {
  const { d, host } = await mountFab();
  const frameLayer = { repo: 'mehrlander/budget-drs', ref: 'claude/backup-revenue-wcr', path: 'app/index.html' };
  const realRead = d.readLayers;
  try {
    d.viaToss = false;
    let reads = 0;
    d.readLayers = () => { reads++; return [{ repo: d.shellRepo || '', ref: 'main', path: d.shellPath || '', role: 'shell' }, frameLayer]; };
    window.__tossSubject = null;
    window.dispatchEvent(new window.CustomEvent('toss-subject')); await tick(2);
    assert.ok(reads >= 1, 'the announcement read the layers');
    assert.equal(d.repo, 'mehrlander/budget-drs', 'and pointed the launcher at the hosted view');
    assert.equal(d.offRef, true, 'whose branch is off its default');
    assert.equal(d.open, false, 'with the sidebar still shut');
    const before = reads;
    const f = window.document.createElement('iframe');
    window.document.body.append(f);
    f.dispatchEvent(new window.Event('load')); await tick(2);
    assert.ok(reads > before, 'an iframe that loads is read too');
    f.remove();
  } finally { d.readLayers = realRead; host.remove(); }
});

// THE RING RECEDES FOR A LINK DRAG (the owner, 2026-12-08 20:50Z): the
// circles fold in when a drag sends the launcher to the centre, so only the
// drop ears show, and come back once the drag ends and the launcher is home,
// unless the drop opened something. fab.js, _radialRecede and _radialReturn.
test('a link drag folds the open ring in, and the ring comes back when the drag ends', async () => {
  const { d, host } = await mountFab();
  const drag = (active) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  try {
    d.openRadial(); await tick(2);
    drag(true); await tick(2);
    assert.equal(d.linkDrop, true);
    assert.equal(d.radial, false, 'the ring recedes as the drag starts');
    assert.equal(d.radialBloom, false, 'by its own close');
    drag(false); await tick(2);
    assert.equal(d.radial, false, 'not back while the launcher is still gliding home');
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, true, 'back once the launcher is home');
    d.closeRadial(); await tick(2);
    // No ring before the drag, no ring after it.
    drag(true); await tick(2); drag(false);
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, false, 'a ring that was not out does not appear');
  } finally { d.closeRadial(); host.remove(); }
});

test('a drop that opens something keeps the ring away', async () => {
  const { d, host } = await mountFab();
  const drag = (active) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  try {
    // A drop on one of the launcher's targets: the app takes the link there.
    d.openRadial(); await tick(2);
    drag(true); await tick(2);
    d.dropAim = 'open';
    drag(false);
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, false, 'a drop on the launcher\'s Open ear keeps the ring away');
    // The reception card.
    d.openRadial(); await tick(2);
    drag(true); await tick(2); drag(false);
    d.receiveDrop({ uri: 'https://example.com/', text: '' });
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, false, 'the reception card is up, so the ring stays away');
    d.dropCardClose(); d.closeFloor(); await tick(2);
    // A surface the drop opened.
    d.openRadial(); await tick(2);
    drag(true); await tick(2); drag(false);
    d.openFloor('new');
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, false, 'the floor panel opened, so the ring stays away');
    d.closeFloor(); await tick(2);
    // The reader opened the ring again during the glide: one ring, theirs.
    d.openRadial(); await tick(2);
    drag(true); await tick(2); drag(false);
    d.openRadial(); d.closeRadial(); await tick(2);
    await wait(d.RADIAL_RETURN_MS + 60); await tick(2);
    assert.equal(d.radial, false, 'the reader closed it, so it stays closed');
  } finally { d.dropCard = null; d.closeRadial(); host.remove(); }
});
