// fab-radial.test.mjs — what a tap and a long press on the FAB open, and where
// a drag can take the reader without a release.
//
// A tap opens the SIDEBAR at once (the owner, 2026-12-18: "a single short tap
// would bring up the sidebar as it used to"), and a tap on an open sidebar or
// floor panel closes it. A LONG PRESS (or a right-click) opens the RING: small
// circles round the disc, each pointing where its surface appears: from the
// bottom end, the floor panel, Paste, Note and the arrow pad at the top end
// (the owner, 2026-12-08 20:42Z). In a walkthrough's dock the ring is a fan
// above the launcher, with an X in the pad's place that ends the walkthrough.
// A drag against the bottom or right edge opens nothing: the doink retired
// with the standing footer (inquiry floor-footer-xquzyv). The corners keep
// their meanings. kits/fab-ring.js, openRadial, radialItems and tap.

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

const fab = (await import('node:fs')).readFileSync(new URL('../../lib/alpineComponents/fab.js', import.meta.url), 'utf8');
const longPress = async (d, x = 970, y = 710) => {
  d.onDown(ev('pointerdown', x, y));
  await wait(d.LONG_PRESS + 40);
  d.onUp(ev('pointerup', x, y));
  await tick(2);
};

test('a tap opens the sidebar at once, with no wait and no ring', async () => {
  const { d, host } = await mountFab();
  const ring = count(d, 'openRadial');
  try {
    tapAt(d); await tick(2);
    assert.equal(d.open, true, 'the sidebar opens on the release');
    assert.equal(d.radial, false);
    assert.equal(ring.n, 0, 'and the ring never opens');
    assert.doesNotMatch(disc(host).className, /scale-\[0\.92\]/, 'the disc lets go at once');
    tapAt(d); await tick(2);
    assert.equal(d.open, false, 'a second tap closes it: a tap toggles the sidebar');
  } finally { ring.restore(); if (d.open) d.close(); host.remove(); }
});

test('the meanings that come before the sidebar run at once: the pad, the floor panel, an open ring, the walkthrough choice', async () => {
  const { d, host } = await mountFab();
  try {
    d.raisePad(); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.padOn, false, 'the pad comes down');
    assert.equal(d.open, false, 'and nothing else');
    d.openFloor('new'); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.bottom, '', 'the floor panel goes');
    assert.equal(d.open, false);
    d.openRadial(); await tick(2);
    tapAt(d); await tick(2);
    assert.equal(d.radial, false, 'an open ring goes');
    assert.equal(d.open, false);
    d.walkChoice = true;
    tapAt(d); await tick(2);
    assert.equal(d.walkChoice, false, 'an open walkthrough choice goes');
    assert.equal(d.open, false);
    tapAt(d); await tick(2);
    assert.equal(d.open, true, 'with all of that away, the tap opens the sidebar');
  } finally { if (d.open) d.close(); host.remove(); }
});

test('a long press opens the ring, the press cue closing in as it waits, and the release is not a tap', async () => {
  const { d, host } = await mountFab();
  try {
    d.onDown(ev('pointerdown', 970, 710)); await tick(2);
    const cue = host.querySelector('[data-fab-press-cue]');
    assert.ok(cue, 'the press cue is drawn');
    assert.equal(d.lpCue, true);
    assert.match(cue.className, /opacity-100/, 'and shown while the press is held');
    assert.equal(d.radial, false, 'the ring waits for the hold');
    await wait(d.LONG_PRESS + 40); await tick(2);
    assert.equal(d.radial, true, 'the hold opens the ring');
    assert.equal(d.lpCue, false);
    assert.match(cue.className, /opacity-0/, 'and the cue goes as the ring comes');
    d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, true, 'the release leaves the ring up');
    assert.equal(d.open, false, 'and opens no sidebar');
    d.radialOutside();
    assert.equal(d.radial, true, 'the click behind the release is no dismissal, however long the hold');
  } finally { d.closeRadial(); host.remove(); }
});

test('LONG_PRESS clears the slowest measured tap, and the press cue lands as it fires', () => {
  // Taps measured on the owner's phone ran 59 to 732ms from press to release.
  const d = { LONG_PRESS: 0 };
  const m = fab.match(/LONG_PRESS: (\d+),/);
  d.LONG_PRESS = Number(m[1]);
  assert.ok(d.LONG_PRESS > 732, 'above the slowest measured tap');
  const cue = fab.slice(fab.indexOf('data-fab-press-cue'), fab.indexOf('</span>', fab.indexOf('data-fab-press-cue')));
  const delay = Number(cue.match(/delay-\[(\d+)ms\]/)[1]), dur = Number(cue.match(/duration-\[(\d+)ms\]/)[1]);
  assert.equal(delay + dur, d.LONG_PRESS, 'the cue\'s delay and duration sum to the threshold');
  assert.ok(delay >= 150, 'and an ordinary quick tap never shows it');
  assert.match(fab, /select-none \[-webkit-touch-callout:none\]/, 'a held press selects no text and raises no callout');
});

test('a drag cancels the long press, and opens nothing', async () => {
  const { d, host } = await mountFab();
  try {
    d.onDown(ev('pointerdown', 970, 710));
    d.onMove(ev('pointermove', 900, 650));
    assert.equal(d.lpCue, false, 'the cue goes as the drag starts');
    await wait(d.LONG_PRESS + 40);
    d.onUp(ev('pointerup', 900, 650)); await tick(2);
    assert.equal(d.radial, false);
    assert.equal(d.open, false);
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

// The standing footer and the open floor panel stand along the window's foot
// (launchLift); the ring at home keeps its circles above them, stepping the
// launcher up as it opens and back as it closes (2026-12-20, web-tools#2283:
// at home the lowest circle covered the footer's tab pills).
test('at home over the footer or the open floor panel, the ring steps up clear of it and back', async () => {
  const { d, host } = await mountFab();
  // The disc where the lift really puts it (HOME in from the corner, raised
  // by --fab-bottom), and a page that
  // declares a header switch, whose circle is the ring's lowest.
  host.querySelector('[data-fab-wrap]').getBoundingClientRect = () => {
    const left = window.innerWidth - d.HOME - 56 + d.x, top = window.innerHeight - d.HOME - 56 - d.launchLift + d.yShown;
    return { left, top, width: 56, height: 56, right: left + 56, bottom: top + 56 };
  };
  d._headerToggle = () => ({ key: 'header', on: true, set() {} });
  const lowest = () => {
    const r = host.querySelector('[data-fab-wrap]').getBoundingClientRect();
    return r.top + 28 + Math.max(...d.radialItems.map(c => c.dy)) + d.RADIAL_HALF;
  };
  try {
    window.innerWidth = 390; window.innerHeight = 844;
    for (const [label, set] of [['the standing footer', () => { d.footerLift = 30; }], ['the open floor panel', () => { d.bottom = 'matters'; d.bottomPct = 38; }]]) {
      d.x = 0; d.y = 0; set();
      const edge = window.innerHeight - d.launchLift;
      d.openRadial(); await tick(2);
      assert.ok(lowest() <= edge - 6, `${label}: the lowest circle ends ${Math.round(lowest())}px down, above its edge at ${edge}px`);
      assert.ok(d.y < 0, `${label}: the launcher stepped up to make room`);
      d.closeRadial(); await tick(2);
      assert.deepEqual([d.x, d.y], [0, 0], `${label}: it steps back to its home on closing`);
      d.footerLift = 0; d.bottom = '';
    }
  } finally { window.innerWidth = 1024; window.innerHeight = 768; d.footerLift = 0; d.bottom = ''; host.remove(); }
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
    d.longPress(); await tick(2);
    assert.equal(d.radial, true, 'the long press opens the ring');
    assert.equal(item(host, 'sidebar'), null, 'no Sidebar circle');
    d.tap(null); await tick(2);
    assert.equal(d.radial, false, 'a tap on the disc puts it away');
    assert.equal(d.open, false);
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

test('the keyboard reaches both: Enter or Space is the tap, Shift+F10 the ring, Escape puts it away', async () => {
  const { d, host } = await mountFab();
  try {
    const disc = host.querySelector('[data-fab-wrap] > [role=button]');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await tick(2);
    assert.equal(d.open, true, 'Enter opens the sidebar');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    await tick(2);
    assert.equal(d.open, false, 'and Space closes it');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'F10', shiftKey: true, bubbles: true }));
    await tick(2);
    assert.equal(d.radial, true, 'Shift+F10 opens the ring');
    assert.equal(disc.getAttribute('aria-expanded'), 'true');
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick(2);
    assert.equal(d.radial, false);
    await wait(420);
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
    await tick(2);
    assert.equal(d.radial, true, 'and so does the context-menu key');
    await wait(420);
    disc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ContextMenu', bubbles: true }));
    await tick(2);
    assert.equal(d.radial, false, 'which puts it away again, as a second right-click does');
  } finally { d.closeRadial(); host.remove(); }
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

test('a tap after a long press puts the ring away rather than opening the sidebar', async () => {
  const { d, host } = await mountFab();
  try {
    await longPress(d);
    assert.equal(d.radial, true);
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.radial, false, 'the tap puts the ring away');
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
    assert.equal(d.open, false, 'or the sidebar');
    d.onDown(ev('pointerdown', 970, 710)); d.onUp(ev('pointerup', 970, 710)); await tick(2);
    assert.equal(d.open, true, 'a later tap opens the sidebar');
  } finally { if (d.open) d.close(); host.remove(); }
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
// unless the drop opened something. kits/fab-ring.js, _radialRecede and _radialReturn.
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

// ── THE RING GROWS UNDER A HELD DRAG (the owner, 2026-12-20) ─────────────
// After the long press fires, travel up from the press grows the circles and
// travel down shrinks them; past 44px each circle carries its label in a
// column beside the disc, the largest at the top of the travel. kits/fab-ring.js,
// ringGrow, ringRate, ringArc, ringColumn, _ringDrag.

const R = window.FabRing;
const boxes = (items, half) => items.map(i => ({ l: i.dx - (i.l ?? half), r: i.dx + (i.r ?? half), t: i.dy - half, b: i.dy + half }));
const overlap = (a, b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

test('ringGrow: two stages, circles from 30px to 56px, linear and never smaller', () => {
  assert.deepEqual({ ...R.ringGrow(0) }, { g: 0, stage: 0, half: 15 });
  assert.equal(R.ringGrow(-3).half, 15, 'below the travel stays at 30px');
  assert.equal(R.ringGrow(0.49).stage, 0);
  assert.equal(R.ringGrow(0.5).half, 22, 'the ring stage ends at 44px');
  assert.equal(R.ringGrow(0.5).stage, 1);
  assert.equal(R.ringGrow(1).stage, 1, 'no third stage');
  assert.equal(R.ringGrow(1).half, 28, 'the top of the travel is the largest column');
  assert.equal(R.ringGrow(7).g, 1);
  let last = 15;
  for (let g = 0; g <= 1.0001; g += 0.01) {
    const h = R.ringGrow(g).half;
    assert.ok(h >= last && h - last <= 1, `grows monotonically without a step (g ${g.toFixed(2)})`);
    last = h;
  }
});

test('ringRate: 320px for the whole range, about 2.5 times the old 160px per stage, shortened to the window', () => {
  assert.equal(R.RING_TRAVEL, 320);
  assert.deepEqual([...R.RING_STAGES], [0.5]);
  assert.ok(R.RING_SLACK > 3 && R.RING_SLACK <= 4, 'jitter of 3px is slack, little more');
  // Each stage: before, 0.4 and 0.4 of 160px (64px each); now 0.5 of 320px.
  assert.equal(R.RING_STAGES[0] * R.RING_TRAVEL / (0.4 * 160), 2.5);
  assert.equal((1 - R.RING_STAGES[0]) * R.RING_TRAVEL / (0.4 * 160), 2.5);
  assert.deepEqual({ ...R.ringRate(790, 0, 844) }, { up: 320, down: 320 }, 'room for the whole travel');
  const near = R.ringRate(100, 0, 844);
  assert.equal(100 - near.up, R.RING_EDGE, 'near the top the largest ring is reached at RING_EDGE from the window\'s top');
  const half = R.ringRate(100, 0.5, 844);
  assert.equal(100 - 0.5 * half.up, R.RING_EDGE, 'from a grown ring, the rest of the range');
  const low = R.ringRate(800, 0.5, 844);
  assert.equal(800 + 0.5 * low.down, 844 - R.RING_EDGE, 'and down to the smallest before the bottom');
  assert.equal(R.ringRate(5, 0, 844).up, R.RING_ROOM, 'never less than RING_ROOM, at the very top');
});

test('ringArc: the original arc at 30px, pushed out so larger circles keep apart', () => {
  const t = Math.asin(13 / 56) * 180 / Math.PI;
  const a = R.ringArc(15);
  assert.equal(a.r, 56);
  assert.ok(Math.abs(a.from - (180 - t)) < 1e-9 && Math.abs(a.step - (90 + 2 * t) / 3) < 1e-9);
  for (const half of [15, 18, 22]) {
    const { r, from, step } = R.ringArc(half);
    const at = [0, 1, 2, 3].map(i => R.radialOffset(from + i * step, r));
    for (let i = 1; i < 4; i++) assert.ok(Math.hypot(at[i].dx - at[i - 1].dx, at[i].dy - at[i - 1].dy) >= 2 * half + 3, `half ${half}: neighbours keep apart`);
    assert.ok(at[0].dy + half <= 28 && at[3].dx + half <= 28, `half ${half}: nothing past the disc's right or bottom`);
  }
});

test('ringColumn: labelled circles keep apart and clear of the disc, on either side, up or down', () => {
  for (const n of [4, 6, 8]) for (const half of [22, 28]) for (const right of [false, true]) for (const down of [false, true]) {
    const at = R.ringColumn(n, half, { right, down });
    const items = at.map(p => ({ ...p, l: right ? half : half + 8 + R.RING_LABEL_MAX, r: right ? half + 8 + R.RING_LABEL_MAX : half }));
    const b = boxes(items, half);
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) assert.ok(!overlap(b[i], b[j]), `n ${n} half ${half}: ${i} and ${j} collide`);
      assert.ok(!overlap(b[i], { l: -28, r: 28, t: -28, b: 28 }), `n ${n}: ${i} sits on the disc`);
      assert.ok(right ? at[i].dx > 0 : at[i].dx < 0, 'the column stands on its side');
    }
    const ys = at.map(p => p.dy);
    assert.ok(ys.every((y, i) => !i || y > ys[i - 1]), 'reading order runs top to bottom');
    assert.equal(down ? ys[0] - half : ys[n - 1] + half, down ? -28 : 28, 'the near end meets the disc\'s edge');
  }
});

const hold = async (d, x = 970, y = 710) => { d.onDown(ev('pointerdown', x, y)); await wait(d.LONG_PRESS + 40); await tick(2); };
const store = () => window.localStorage.getItem('fab:ring');

test('a held drag up grows the ring through its stages; down shrinks it; the release keeps it and remembers it', async () => {
  window.localStorage.removeItem('fab:ring');
  window.innerWidth = 390; window.innerHeight = 844;
  const { d, host } = await mountFab();
  try {
    await hold(d);
    assert.equal(d.radial, true);
    d.onMove(ev('pointermove', 970, 707));
    d.onMove(ev('pointermove', 970, 713));
    assert.equal(d.ringG, 0, '3px of jitter is slack');
    d.onMove(ev('pointermove', 970, 710 - 4));
    assert.ok(d.ringG > 0, 'the drag responds from its first pixels');
    d.onMove(ev('pointermove', 970, 710 - 40));
    assert.equal(d.ringStage, 0);
    assert.equal(d.ringG, 40 / 320, '320px for the whole range');
    assert.ok(d.ringHalf > 15, 'the circles grow');
    assert.deepEqual([d.x, d.y], [0, 0], 'and the disc does not follow the press');
    d.onMove(ev('pointermove', 970, 710 - 150)); await tick(2);
    assert.equal(d.ringStage, 0, 'still the ring at 150px');
    d.onMove(ev('pointermove', 970, 710 - 170)); await tick(2);
    assert.equal(d.ringStage, 1, 'past 44px, the labelled column');
    assert.ok(d.radialItems.every(r => r.l > r.r), 'labels on the left, toward the page, at home in the bottom right');
    assert.equal(host.querySelector('[data-fab-radial-label]').textContent, d.radialItems[0].label);
    d.onMove(ev('pointermove', 970, 710 - 400)); await tick(2);
    assert.equal(d.ringG, 1);
    assert.equal(d.ringStage, 1, 'the top of the travel is the largest column');
    assert.equal(d.ringHalf, 28);
    assert.equal(host.querySelector('[data-fab-ring-veil]'), null, 'no veil');
    d.onMove(ev('pointermove', 970, 710 - 200)); await tick(2);
    assert.ok(d.ringHalf < 28, 'back down shrinks it');
    d.onUp(ev('pointerup', 970, 710 - 200)); await tick(2);
    assert.equal(d.radial, true, 'the release keeps the ring');
    assert.equal(d.ringStage, 1, 'at its size');
    assert.equal(Number(store()), 0.625, 'and remembers it');
    d.closeRadial();
    await longPress(d);
    assert.equal(d.ringStage, 1, 'a plain long press opens at the remembered size');
    assert.equal(Number(store()), 0.625, 'and does not reset it');
    d.closeRadial();
    d.onContextMenu(); await tick(2);
    assert.equal(d.ringStage, 1, 'so does the right-click');
    d.closeRadial();
    await hold(d);
    d.onMove(ev('pointermove', 970, 710 + 300));
    assert.equal(d.ringHalf, 15, 'never below 30px');
    d.onUp(ev('pointerup', 970, 710 + 300));
    assert.equal(store(), null, 'the bottom of the travel forgets the size');
  } finally { d.closeRadial(); window.localStorage.removeItem('fab:ring'); window.innerWidth = 1024; window.innerHeight = 768; host.remove(); }
});

test('grown in the top left, the column opens right and down and the launcher steps in only as far as needed', async () => {
  window.localStorage.setItem('fab:ring', '0.6');
  window.innerWidth = 390; window.innerHeight = 844;
  const { d, host } = await mountFab();
  try {
    const left = -(window.innerWidth - d.HOME - 56), top = -(window.innerHeight - d.HOME - 56);
    d.x = left; d.y = top;
    d.openRadial(); await tick(2);
    assert.equal(d.ringStage, 1);
    assert.equal(d.ringRight, true);
    assert.equal(d.ringDown, true);
    const r = host.querySelector('[data-fab-wrap]').getBoundingClientRect(), cx = r.left + 28, cy = r.top + 28;
    for (const c of d.radialItems) {
      assert.ok(cx + c.dx - c.l >= 0 && cx + c.dx + c.r <= window.innerWidth, c.key + ' fits across');
      assert.ok(cy + c.dy - d.ringHalf >= 0 && cy + c.dy + d.ringHalf <= window.innerHeight, c.key + ' fits down');
    }
    d.closeRadial(); await tick(2);
    assert.deepEqual([d.x, d.y], [left, top], 'and slides back where it was');
  } finally { window.localStorage.removeItem('fab:ring'); window.innerWidth = 1024; window.innerHeight = 768; host.remove(); }
});
