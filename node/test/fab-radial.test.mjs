// fab-radial.test.mjs — what a tap on the FAB opens, and where a drag can
// take the reader without a release.
//
// A tap opens the RING: small circles round the disc, each pointing where its
// surface appears: from the bottom end, the floor panel, Paste, Note and the
// arrow pad at the top end (the owner, 2026-12-08 20:42Z). Two quick taps
// open the sidebar whatever else is up (the owner, 2026-12-10), and a single
// tap closes an open sidebar or floor panel. The ring and the sidebar's close
// wait DOUBLE_TAP_MS for a second tap, so a pair never flashes either. A drag against the bottom or right edge opens nothing: the
// doink retired with the standing footer (inquiry floor-footer-xquzyv). The
// corners keep their meanings. fab.js, openRadial and tap.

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

const tapAt = (d, x = 970, y = 710) => { d.onDown(ev('pointerdown', x, y)); d.onUp(ev('pointerup', x, y)); };
const disc = (host) => host.querySelector('[data-fab-wrap] > [role=button]');
const count = (d, name) => { const was = d[name]; const c = { n: 0 }; d[name] = function (...a) { c.n++; return was.apply(this, a); }; c.restore = () => { d[name] = was; }; return c; };

test('a single tap opens the ring only once the double-tap window has passed, the disc held pressed meanwhile', async () => {
  const { d, host } = await mountFab();
  try {
    tapAt(d); await tick(2);
    assert.equal(d.radial, false, 'the ring waits');
    assert.equal(d.tapWait, true, 'while the tap waits for a second one');
    assert.match(disc(host).className, /scale-\[0\.92\]/, 'and the disc keeps its pressed look');
    await wait(d.DOUBLE_TAP_MS / 2); await tick(1);
    assert.equal(d.radial, false, 'still waiting halfway through the window');
    await wait(d.DOUBLE_TAP_MS / 2 + 30); await tick(2);
    assert.equal(d.radial, true, 'the ring opens once the window has passed');
    assert.equal(d.tapWait, false);
    assert.doesNotMatch(disc(host).className, /scale-\[0\.92\]/, 'and the disc lets go');
    assert.equal(d.open, false, 'and not the sidebar');
  } finally { d.closeRadial(); host.remove(); }
});

test('a double tap opens the sidebar with the ring never opened', async () => {
  const { d, host } = await mountFab();
  const ring = count(d, 'openRadial');
  try {
    tapAt(d); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.open, true, 'the pair opens the sidebar');
    assert.equal(d.tapWait, false, 'and ends the wait');
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(ring.n, 0, 'the ring never opened, not even after the window');
    assert.equal(d.radial, false);
  } finally { ring.restore(); if (d.open) d.close(); host.remove(); }
});

test('a press begun inside the window and released after it is still the second tap', async () => {
  // Taps measured on the owner's phone ran 59 to 732ms from press to release.
  const { d, host } = await mountFab();
  const ring = count(d, 'openRadial');
  try {
    tapAt(d); await tick(1);
    await wait(d.DOUBLE_TAP_MS - 150);
    d.onDown(ev('pointerdown', 970, 710));
    await wait(300);
    assert.equal(ring.n, 0, 'the press holds the wait open past the window');
    d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.open, true, 'the release makes the pair');
    assert.equal(ring.n, 0);
  } finally { ring.restore(); if (d.open) d.close(); host.remove(); }
});

test('a drag or a long press begun inside the window drops the waiting ring', async () => {
  const { d, host } = await mountFab();
  const ring = count(d, 'openRadial');
  try {
    tapAt(d); await tick(1);
    d.onDown(ev('pointerdown', 970, 710));
    d.onMove(ev('pointermove', 900, 650));
    d.onUp(ev('pointerup', 900, 650));
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(ring.n, 0, 'the drag drops it, as a drag folded the ring of old');
    assert.equal(d.tapWait, false);
    assert.equal(d.open, false, 'and opens nothing');
    d._tapAt = 0;
    tapAt(d); await tick(1);
    d.onDown(ev('pointerdown', 970, 710));
    await wait(d.LONG_PRESS + 50);
    assert.equal(d._lpFired, true, 'the long press fires as it always has');
    d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(ring.n, 0, 'and drops the waiting ring');
    assert.equal(d.tapWait, false);
    assert.equal(d.open, false);
    d.longPress();
  } finally { ring.restore(); host.remove(); }
});

test('an open sidebar closes on a single tap after the window, and a pair leaves it open without a flicker', async () => {
  const { d, host } = await mountFab();
  try {
    d.toggle(); await tick(2);
    const shut = count(d, 'toggle');
    tapAt(d); await tick(2);
    assert.equal(d.open, true, 'the close waits');
    assert.equal(d.tapWait, true);
    tapAt(d); await tick(2);
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(d.open, true, 'the pair leaves the sidebar open');
    assert.equal(shut.n, 0, 'and it never closed in between');
    shut.restore();
    d._tapAt = 0;
    tapAt(d); await tick(2);
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(d.open, false, 'a single tap closes it once the window has passed');
    assert.equal(d.radial, false, 'without raising the ring');
  } finally { if (d.open) d.close(); host.remove(); }
});

test('the meanings a second tap does not undo run at once: the pad, the floor panel, an open ring', async () => {
  const { d, host } = await mountFab();
  try {
    d.raisePad(); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.padOn, false, 'the pad comes down at once');
    assert.equal(d.tapWait, false, 'with no wait');
    d._tapAt = 0;
    d.openFloor('new'); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.bottom, '', 'the floor panel goes at once');
    assert.equal(d.tapWait, false);
    d._tapAt = 0;
    d.openRadial(); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.radial, false, 'an open ring goes at once');
    assert.equal(d.tapWait, false);
  } finally { d._tapAt = 0; host.remove(); }
});

// TWO QUICK TAPS OPEN THE DRAWER, WHATEVER ELSE IS UP (the owner,
// 2026-12-10: "a simpler rule of quick taps open it regardless of other
// patterns"). The rule reads the time of the last tap and nothing else, so
// each state the launcher can be in is set up here and the same pair of taps,
// at fixed times, has to end with the drawer open and nothing the first tap
// raised left half-open.
test('two taps inside DOUBLE_TAP_MS open the drawer from every state, and the first tap\'s effect does not linger', async () => {
  const { d, host } = await mountFab();
  const W = d.DOUBLE_TAP_MS;
  const reset = async () => {
    if (d.open) d.close();
    d.closeRadial(); d.closeFloor(); d.walkChoice = false;
    if (d.padOn) d.lowerPad();
    d._tapAt = 0;
    await tick(2);
  };
  const states = {
    'at rest, the footer standing': () => {},
    'the ring up': () => d.openRadial(),
    'the floor panel up': () => d.openFloor('new'),
    'the arrow pad up': () => d.raisePad(),
    'the drawer already open': () => d.toggle(),
    'the walkthrough choice up': () => { d.walkChoice = true; },
  };
  try {
    for (const [name, set] of Object.entries(states)) {
      await reset();
      set(); await tick(2);
      let t = 10000;
      d.tap(null, t); await tick(1);
      d.tap(null, t + W); await tick(2);
      assert.equal(d.open, true, name + ': the pair opens the drawer');
      assert.equal(d.radial, false, name + ': no ring left up');
      assert.equal(d.walkChoice, false, name + ': no choice left up');
    }
    // The window's edge: a tap one millisecond past it is a single tap.
    await reset();
    d.tap(null, 20000); d.tap(null, 20000 + W + 1); await tick(2);
    assert.equal(d.open, false, 'past the window the second tap is a tap of its own');
    assert.equal(d.radial, false, 'and puts away the ring the first one raised');
    // A third quick tap starts a new pair rather than closing what the pair opened.
    await reset();
    d.tap(null, 30000); d.tap(null, 30100); d.tap(null, 30200); await tick(2);
    assert.equal(d.tapWait, true, 'the third tap is a single tap: the drawer\'s close waits');
    d.tap(null, 30300); await tick(2);
    assert.equal(d.tapWait, false, 'and a fourth makes the second pair');
    await wait(W + 30); await tick(2);
    assert.equal(d.open, true, 'so the drawer stays open');
  } finally { await reset(); d._tapSettle(); host.remove(); }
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
    d.tapKey(); await tick(2);
    assert.equal(d.radial, true, 'the keyboard opens the ring at once');
    assert.equal(item(host, 'sidebar'), null, 'no Sidebar circle');
    d.tap(null); await tick(2);
    assert.equal(d.radial, false);
    assert.equal(d.open, true, 'a second quick tap on the disc opens the sidebar');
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
    // The floor panel's circle opens the panel on the view shown last, the
    // page pill's when none has shown, and puts an open panel away.
    d.bottomLast = '';
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.radial, false, 'the floor circle puts the ring away');
    assert.equal(d.bottom, 'branches', 'and opens the panel on the page pill\'s page when no view has shown');
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'floor').getAttribute('aria-pressed'), 'true', 'pressed while the panel is up');
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, '', 'pressed again, it puts the panel away');
    d.openFloor('branches'); await tick(2); d.closeFloor(); await tick(2);
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'floor').getAttribute('aria-pressed'), 'false');
    item(host, 'floor').click(); await tick(2);
    assert.equal(d.bottom, 'branches', 'and opens on the view shown last');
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
    await wait(d.DOUBLE_TAP_MS + 20);
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await tick(2);
    assert.equal(d.open, true, 'two presses of Space are the two taps');
  } finally { host.remove(); }
});

test('a row the page places on the ring becomes circles, and a row without the place shows nowhere', async () => {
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
    d.openRadial(); await tick(2);
    assert.equal(item(host, 'page:Header'), null, 'a row with no place has no circle');
    const c = item(host, 'page:Dock below');
    assert.ok(c, 'the Dock row\'s button is a circle');
    c.click(); await tick(2);
    assert.equal(docked, 'below');
  } finally { host.remove(); page.remove(); }
});

test('a second tap after the double-tap window puts the ring away rather than opening the sidebar', async () => {
  const { d, host } = await mountFab();
  try {
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(d.radial, true);
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, false, 'the late tap puts the ring away');
    assert.equal(d.open, false, 'and leaves the sidebar shut');
  } finally { host.remove(); }
});

test('a drag along the bottom and right edges opens nothing: the doink is retired', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 600, 800));
    d.onMove(ev('pointermove', 1050, 450));
    assert.equal(d.bottom, '', 'the bottom edge does not open the floor panel');
    assert.equal(d.open, false, 'the right edge does not open the sidebar');
    d.onUp(ev('pointerup', 1050, 450)); await wait(5);
    assert.notDeepEqual([d.x, d.y], [-400, -300], 'the launcher stays where it was dropped');
  } finally { host.remove(); }
});

test('a tap closes an open floor panel, as it closes the sidebar', async () => {
  const { d, host } = await mountFab();
  try {
    d.openFloor('front'); await tick(2);
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.bottom, '', 'the tap puts the floor panel away');
    assert.equal(d.radial, false, 'without raising the ring');
    d._tapAt -= d.DOUBLE_TAP_MS + 50;
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    await wait(d.DOUBLE_TAP_MS + 30); await tick(2);
    assert.equal(d.radial, true, 'a later tap raises it');
  } finally { d.closeRadial(); host.remove(); }
});

test('the corners keep their meanings', async () => {
  const { d, host } = await mountFab();
  try {
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 1100, 900));
    assert.equal(d.tuckAim, true, 'the corner aims the tuck, as before');
    assert.equal(d.bottom, '');
    assert.equal(d.open, false);
    d.onUp(ev('pointerup', 1100, 900)); await tick(2);
    assert.equal(d.tuckNow, true, 'and the release hides the launcher');
    d.untuck();
    d.x = -400; d.y = -300;
    d.onDown(ev('pointerdown', 600, 450));
    d.onMove(ev('pointermove', 0, 900));
    assert.equal(d.padAim, true);
    d.onUp(ev('pointerup', 0, 900)); await tick(2);
    assert.equal(d.padOn, true, 'which still raises the pad');
    d.lowerPad();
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
