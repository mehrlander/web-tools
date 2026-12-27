// lib/kits/look.js through a frame: a walkthrough that runs in a page which
// shows another page in a same-origin frame, as the Web Tools app shows an app
// view (app → toss-render → the page). The failing case, from the owner's
// iPhone on 2026-12-10: a walkthrough of budget-drs opened at the app's
// address said "Not on this page: biennium-switch", because only the app's
// own document was searched.
//
// What is pinned here: the anchor is found in the framed document, one frame
// or two deep; the dock stays in the top window; the ring is placed over the
// frame by the frame's offset; a tap in the framed document completes the
// step; a frame drawn small (a thumbnail) is not searched; and a missed
// anchor is looked for again when the page or a frame changes, not only on
// the watch's timer. Geometry beyond one offset is a browser's to show.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { lookPage, equip, runKit, KIT, card, said, loaded, wait } from './look-realm.mjs';

const realm = (body = '<main><iframe id="view"></iframe></main>') => lookPage(body, { at: 'https://localhost/app/?app=budget-drs' });

// Fill a frame's document and give its realm the stand-ins.
function fill(frame, html) {
  equip(frame.contentWindow);
  frame.contentDocument.body.innerHTML = html;
  return frame.contentDocument;
}

const rect = (o) => function () {
  const r = { left: o.left, top: o.top, width: o.width, height: o.height, right: o.left + o.width, bottom: o.top + o.height };
  return { ...r, x: r.left, y: r.top, toJSON() { return r; } };
};

test('an anchor in the framed page is found, and the dock stays in the top window', async () => {
  const w = realm();
  const d = fill(w.document.getElementById('view'), '<button data-at="biennium-switch">2025-27</button>');
  w.Look.start([{ at: 'biennium-switch', say: 'Biennium switch' }], { wait: 100 });
  await wait(80);
  assert.equal(said(w), 'Biennium switch', 'landed rather than "Not on this page"');
  assert.equal(w.document.querySelector('[data-look="halo"]').style.display, 'block');
  assert.equal(d.querySelector('[data-look]'), null, 'nothing of the walkthrough is drawn in the frame');
  assert.equal(w.Look.find('biennium-switch'), d.querySelector('[data-at="biennium-switch"]'));
});

test('a frame inside the frame is searched too, as toss-render frames the page in the app', async () => {
  const w = realm();
  const toss = fill(w.document.getElementById('view'), '<iframe id="frame"></iframe>');
  const page = fill(toss.getElementById('frame'), '<p data-at="bill-pane">detail</p>');
  w.Look.start([{ at: 'bill-pane', say: 'Bill detail' }], { wait: 100 });
  await wait(80);
  assert.equal(said(w), 'Bill detail');
  assert.equal(w.Look.find('bill-pane'), page.querySelector('[data-at="bill-pane"]'));
  assert.equal(w.Look.find('text:detail'), page.querySelector('p'), 'text: anchors reach it as well');
  assert.equal(w.Look.find('css:p[data-at]'), page.querySelector('p'), 'and css: anchors');
});

test('the top document is asked first', () => {
  const w = realm('<p data-at="x" id="top">top</p><iframe id="view"></iframe>');
  fill(w.document.getElementById('view'), '<p data-at="x">framed</p>');
  assert.equal(w.Look.find('x'), w.document.getElementById('top'));
});

test('the ring is placed over the frame, by the frame\'s offset', async () => {
  const w = realm();
  const f = w.document.getElementById('view');
  f.getBoundingClientRect = rect({ left: 0, top: 100, width: 1024, height: 600 });
  const d = fill(f, '<button data-at="workbook-open">Workbook</button>');
  d.querySelector('button').getBoundingClientRect = rect({ left: 10, top: 20, width: 50, height: 10 });
  w.Look.start([{ at: 'workbook-open', say: 'Workbook' }], { wait: 100 });
  await wait(120);
  const halo = w.document.querySelector('[data-look="halo"]');
  assert.equal(halo.style.top, '116px', 'the frame\'s 100 px, the target\'s 20, less the 4 px pad');
  assert.equal(halo.style.left, '6px');
});

test('a tap in the framed page completes the step', async () => {
  const w = realm();
  const d = fill(w.document.getElementById('view'), '<button data-at="find-pill">find</button><p data-at="b">b</p>');
  w.Look.start([{ at: 'find-pill', tap: true, say: 'Open the filter' }, { at: 'b', say: 'then' }], { wait: 100 });
  await wait(80);
  assert.equal(card(w).querySelector('[aria-label="Next"]'), null, 'not yet: the step waits for the tap');
  d.querySelector('button').click();
  await wait(30);
  assert.ok(card(w).querySelector('[aria-label="Next"]'), 'the tap reached the walkthrough from the frame');
});

test('a frame drawn small beside the window is not searched', async () => {
  const w = realm();
  const f = w.document.getElementById('view');
  f.getBoundingClientRect = rect({ left: 0, top: 0, width: 160, height: 120 });
  fill(f, '<p data-at="thumb">preview</p>');
  assert.equal(w.Look.find('thumb'), null);
});

test('a hidden frame is not searched', () => {
  const w = realm('<iframe id="view" hidden></iframe>');
  fill(w.document.getElementById('view'), '<p data-at="x">x</p>');
  assert.equal(w.Look.find('x'), null);
});

// ── a miss is looked for again when the page changes ───────────────────────

test('an anchor drawn late in the frame is landed on', async () => {
  const w = realm();
  const d = fill(w.document.getElementById('view'), '<main></main>');
  w.Look.start([{ at: 'bill-row', say: 'A bill row' }], { wait: 60 });
  await wait(150);
  assert.equal(said(w), 'Looking for the bill row…', 'searching, not yet failed');
  d.querySelector('main').innerHTML = '<p data-at="bill-row">ESSB 5167</p>';
  await wait(450);
  assert.equal(said(w), 'A bill row');
});

test('a frame that arrives after the miss is searched once it does', async () => {
  const w = realm('<main></main>');
  w.Look.start([{ at: 'biennium-switch', say: 'found in the new frame' }], { wait: 60 });
  await wait(150);
  assert.match(said(w), /^Looking for /);
  const f = w.document.createElement('iframe');
  w.document.querySelector('main').append(f);
  fill(f, '<button data-at="biennium-switch">2025-27</button>');
  await wait(450);
  assert.equal(said(w), 'found in the new frame');
});

// Holds back the watch's timed check (WATCH_EVERY, 300 ms), so only a cue can
// find the anchor. Returns the checks it held.
function cuesOnly(w) {
  const held = [], later = w.setTimeout;
  w.setTimeout = (fn, ms, ...a) => ms === 300 ? (held.push(fn), 0) : later(fn, ms, ...a);
  return held;
}

test('a change is a cue: the look comes without waiting for the timed check', async () => {
  const w = realm(), untimed = cuesOnly(w);
  const d = fill(w.document.getElementById('view'), '<main></main>');
  w.Look.start([{ at: 'late', say: 'cued' }], { wait: 60 });
  await wait(150);
  assert.match(said(w), /^Looking for /);
  d.querySelector('main').innerHTML = '<p data-at="late">here</p>';
  await wait(400);
  assert.equal(said(w), 'cued');
  assert.ok(untimed.length, 'no timed check ran');
});

test('a frame that arrives is a cue too, and its later changes are heard', async () => {
  const w = realm('<main></main>'), untimed = cuesOnly(w);
  w.Look.start([{ at: 'bill-pane', say: 'heard' }], { wait: 60 });
  await wait(150);
  const f = w.document.createElement('iframe');
  w.document.querySelector('main').append(f);
  const d = fill(f, '<main></main>');
  await wait(300);
  assert.match(said(w), /^Looking for /, 'the frame came, the anchor not yet');
  d.querySelector('main').innerHTML = '<p data-at="bill-pane">detail</p>';
  await wait(400);
  assert.equal(said(w), 'heard');
  assert.ok(untimed.length, 'no timed check ran');
});

test('the walkthrough\'s own redraws are not cues, and a stopped walkthrough stops watching', async () => {
  const w = realm('<main></main>'), lines = [], MO = w.MutationObserver;
  let watching = 0;
  w.MutationObserver = class extends MO {
    observe(...a) { watching++; super.observe(...a); }
    disconnect() { watching--; super.disconnect(); }
  };
  w.console.info = (...a) => lines.push(a.join(' '));
  const untimed = cuesOnly(w), late = () => { w.document.querySelector('main').innerHTML = '<p data-at="late">here</p>'; };
  w.Look.start([{ at: 'late', say: 'late' }], { wait: 60 });
  await wait(150);
  card(w).append(w.document.createElement('i'));
  await wait(400);
  late();
  await wait(400);
  assert.match(lines.join('\n'), /on check 1;/, 'the page was looked at once, for its own change');
  assert.ok(untimed.length, 'no timed check ran');
  w.document.querySelector('main').innerHTML = '';
  w.Look.start([{ at: 'late', say: 'late' }], { wait: 60 });
  await wait(150);
  assert.equal(watching, 1);
  w.Look.stop();
  assert.equal(watching, 0, 'the page is no longer observed');
  late();
  await wait(400);
  assert.equal(card(w), null, 'nothing came back after the stop');
});

// ── a stop on another app view is routed in place ──────────────────────────

test('a stop at another app address is offered to the app, whether or not the path names index.html', async () => {
  const steps = encodeURIComponent(JSON.stringify([
    { at: 'app/?app=budget-drs!a', say: 'one' }, { at: 'app/?app=news!b', say: 'two' }]));
  const w = lookPage('<p data-at="a">a</p><p data-at="b">b</p>', { at: 'https://localhost/app/index.html?app=budget-drs', hash: 'steps=' + steps });
  await loaded(w);
  await wait(60);
  assert.equal(said(w), 'one');
  let went = '', offered = '';
  w.Look.leave = (href) => { went = href; };
  w.addEventListener('look:route', (e) => { offered = e.detail.href; e.preventDefault(); w.history.pushState(null, '', e.detail.href); });
  card(w).querySelector('[aria-label="Next"]').click();
  await wait(60);
  assert.equal(went, '', 'not reloaded');
  assert.equal(new URL(offered).search, '?app=news');
  assert.equal(said(w), 'two');
});

// ── saving one ─────────────────────────────────────────────────────────────

test('look-link.py save takes an app view\'s anchors on trust, since they are in the page it frames', () => {
  const steps = JSON.stringify([{ at: 'biennium-switch', say: 'The switch' }]);
  const save = (page) => spawnSync('python3', [path.join(repoRoot, 'python/look-link.py'), 'save', '-', '--page', page,
    '--session', 'abcdef12', '--dry-run'], { cwd: repoRoot, input: steps, encoding: 'utf8' });
  const app = save('app/?app=budget-drs#view=session&tab=bills');
  assert.equal(app.status, 0, app.stderr);
  assert.match(app.stderr, /targets rendered content, so its anchor is unchecked here/);
  const shell = save('app/?view=map');
  assert.equal(shell.status, 2, 'the app\'s own views are still checked');
  assert.match(shell.stderr, /'biennium-switch' is not an anchor on app\/\?view=map/);
});

// ── one dock per walkthrough ───────────────────────────────────────────────
//
// The app, the toss-render shell it frames and the framed page can each hold
// a kit; on the owner's iPhone all three ran the walkthrough and drew three
// docks (2026-12-10). The outermost kit runs it alone.

// A frame with a kit of its own, in its own realm.
function kitIn(frame, html) {
  const d = fill(frame, html);
  runKit(frame.contentWindow);
  return d;
}
const docks = (w) => {
  const all = [];
  const visit = (win) => {
    all.push(...win.document.querySelectorAll('[data-look="dock"]'));
    for (let k = 0; k < win.frames.length; k++) visit(win.frames[k]);
  };
  visit(w);
  return all;
};

test('a kit in a frame stands down while the kit above it runs the walkthrough', async () => {
  const w = realm();
  const toss = kitIn(w.document.getElementById('view'), '<iframe id="frame"></iframe>');
  const page = kitIn(toss.getElementById('frame'), '<button data-at="biennium-switch">2025-27</button>');
  const steps = [{ at: 'biennium-switch', say: 'Biennium switch' }];
  assert.equal(w.Look.start(steps, { wait: 60 }), true);
  assert.equal(toss.defaultView.Look.start(steps, { wait: 60 }), false, 'the shell\'s kit stands down');
  assert.equal(page.defaultView.Look.start(steps, { wait: 60 }), false, 'and so does the page\'s, two frames down');
  await wait(120);
  assert.equal(docks(w).length, 1, 'one dock');
  assert.equal(docks(w)[0].ownerDocument, w.document, 'and it is the top window\'s');
  assert.equal(said(w), 'Biennium switch', 'which found the anchor in the page');
  assert.equal(w.Look.active(), true);
  assert.equal(page.defaultView.Look.active(), false);
});

test('a kit that starts above a running one takes the walkthrough over', async () => {
  const w = realm();
  const toss = kitIn(w.document.getElementById('view'), '<iframe id="frame"></iframe>');
  const page = kitIn(toss.getElementById('frame'), '<button data-at="biennium-switch">2025-27</button>');
  const steps = [{ at: 'biennium-switch', say: 'Biennium switch' }];
  assert.equal(page.defaultView.Look.start(steps, { wait: 60 }), true, 'the page\'s kit came first');
  await wait(60);
  assert.equal(docks(w).length, 1);
  w.Look.start(steps, { wait: 60 });
  await wait(120);
  assert.equal(docks(w).length, 1, 'still one dock');
  assert.equal(docks(w)[0].ownerDocument, w.document, 'now the top window\'s');
  assert.equal(page.defaultView.Look.active(), false, 'the page\'s kit stopped');
});

test('a framed kit with no running kit above it runs the walkthrough itself', async () => {
  const w = realm();
  const page = kitIn(w.document.getElementById('view'), '<button data-at="x">x</button>');
  assert.equal(page.defaultView.Look.start([{ at: 'x', say: 'in the frame' }], { wait: 60 }), true,
    'a toss whose shell loaded the kit but runs no walkthrough leaves it to the page');
  await wait(80);
  assert.equal(docks(w).length, 1);
  assert.equal(docks(w)[0].ownerDocument, page);
});

test('an older kit in a frame that starts a walkthrough anyway is stopped by the running one above', async () => {
  // The toss-render shell boots main's kit whatever ?use= says. An older kit
  // has no stand-down and no active(); simulated here by taking both out.
  const OLD = KIT.replace('if (ancestorRunning()) {', 'if (false) {').replace('go, active,', 'go,');
  assert.notEqual(OLD, KIT);
  const w = realm();
  const f = w.document.getElementById('view');
  const d = fill(f, '<button data-at="biennium-switch">2025-27</button>');
  const fw = f.contentWindow;
  runKit(fw, OLD);
  assert.equal(typeof fw.Look.active, 'undefined', 'an older kit');
  const steps = [{ at: 'biennium-switch', say: 'Biennium switch' }];
  w.Look.start(steps, { wait: 60 });
  await wait(100);
  assert.equal(fw.Look.start(steps, { wait: 60 }), true, 'it starts, knowing no better');
  await wait(100);
  assert.ok(d.querySelector('[data-look="dock"]'), 'and draws its dock');
  await wait(700);
  assert.equal(docks(w).length, 1, 'until the kit above stops it');
  assert.equal(docks(w)[0].ownerDocument, w.document);
});
