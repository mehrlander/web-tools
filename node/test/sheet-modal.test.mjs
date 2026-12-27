// alpineComponents/sheet-modal.js — logic-level tests with real Alpine under
// jsdom, per the recipe in docs/environment/testing.md (now packaged as the
// bootstrap). The slot deliberately carries an EAGERLY-evaluated binding
// (x-text reading component scope): a slot-handling regression that orphans
// the slotted nodes throws at startup, which lazy @click-only slots miss.
// Not covered here (needs real pixels/gestures): drag physics, CSS visuals.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, startAlpine, tick, repoRoot } from './bootstrap.mjs';

const { window, setMedia, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="host" x-data="sheetModal({ title: 'Editor', openOn: 'open-editor' })">
      <p id="slot-content" x-text="isDesktop ? 'desktop' : 'mobile'"></p>
      <button id="closer" @click="close()"></button>
    </div>
  </body></html>`,
});

const slotBefore = window.document.getElementById('slot-content');
const Alpine = await startAlpine(window, ['lib/alpineComponents/sheet-modal.js']);
const host = window.document.getElementById('host');
const data = Alpine.$data(host);
const panel = () => host.querySelector('.sheet-modal-panel');
const H = window.innerHeight; // jsdom default 768
// The state a case starts from, whatever the one before it left.
const be = async ({ desktop = false, shown = false }) => {
  setMedia(desktop);
  await tick();
  data[shown ? 'open' : 'close']();
  await tick();
};

test('mounts with zero startup warnings/errors despite the eager slot binding', () => {
  assert.deepEqual(problems, []);
});

test('chrome is assembled around the slot: scrim, panel, header, body', () => {
  assert.ok(host.querySelector('.sheet-modal-scrim'));
  assert.ok(panel());
  assert.equal(panel().querySelector('h2').textContent, 'Editor');
  assert.ok(host.querySelector('[data-sheet-body] #slot-content'),
    'slot content lives inside the scrollable body');
  new window.Function(readFileSync(path.join(repoRoot, 'lib/alpineComponents/sheet-modal.js'), 'utf8'))();
  assert.equal(window.document.querySelectorAll('#sheet-modal-css').length, 1, 'style tag injected once, however often the file loads');
});

test('slot nodes are MOVED, not rebuilt — node identity survives init()', () => {
  // Compared outside assert.equal: on a mismatch it formats both jsdom nodes
  // for the diff and runs the process out of memory before a test is named.
  assert.ok(window.document.getElementById('slot-content') === slotBefore, 'the node in the panel is the one the page wrote');
});

test('slot bindings resolve against component scope', () => {
  assert.equal(slotBefore.textContent, 'mobile'); // matchMedia starts false
});

test('mobile: starts parked offscreen; open() snaps to the first snap point', async () => {
  assert.equal(data.isDesktop, false);
  assert.equal(panel().style.transform, 'translateY(100%)');
  data.open();
  await tick();
  assert.equal(data.shown, true);
  // snaps default [0.5, 0.92] → first snap sits at h * (1 - 0.5)
  assert.equal(panel().style.transform, `translateY(${H * 0.5}px)`);
});

test('mobile: close() animates fully offscreen', async () => {
  await be({ shown: true });
  data.close();
  await tick();
  assert.equal(data.shown, false);
  assert.equal(panel().style.transform, `translateY(${H}px)`);
});

test('the openOn window event opens it', async () => {
  await be({});
  window.dispatchEvent(new window.CustomEvent('open-editor'));
  await tick();
  assert.equal(data.shown, true);
});

test('a slotted @click can reach close()', async () => {
  await be({ shown: true });
  window.document.getElementById('closer').click();
  await tick();
  assert.equal(data.shown, false);
});

test('breakpoint flip to desktop re-presents in place', async () => {
  await be({ shown: true });
  setMedia(true); // cross 640px while open
  await tick();
  assert.equal(data.isDesktop, true);
  assert.equal(slotBefore.textContent, 'desktop', 'slot binding tracked the flip');
  assert.equal(panel().style.transform, '', 'desktop centers via CSS, JS transform cleared');
});

test('desktop: scrim + panel ride the shown class branches', async () => {
  await be({ desktop: true, shown: true });
  const scrim = host.querySelector('.sheet-modal-scrim');
  assert.ok(data.shown);
  assert.ok(!scrim.className.includes('pointer-events-none'));
  assert.ok(panel().className.includes('scale-100'));
  data.close();
  await tick();
  assert.ok(scrim.className.includes('pointer-events-none'));
  assert.ok(panel().className.includes('scale-95'));
});

test('flip back to mobile while closed parks the panel offscreen again', async () => {
  await be({ desktop: true });
  setMedia(false);
  await tick();
  assert.equal(data.isDesktop, false);
  assert.equal(panel().style.transform, 'translateY(100%)');
});

test('mobile: a breakpoint flip away and back while open keeps the remembered snap', async () => {
  await be({ shown: true });
  data.snapTo(1);
  setMedia(true);
  setMedia(false); // back to a sheet, still shown
  await tick();
  assert.equal(data.shown, true);
  assert.equal(data.snapIdx, 1);
  assert.equal(panel().style.transform, `translateY(${H * (1 - 0.92)}px)`,
    're-presented at the remembered snap, not parked and not the first snap');
  data.close();
  await tick();
});

test('Escape closes only while shown', async () => {
  await be({ shown: true });
  const escape = async () => { window.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' })); await tick(); };
  await escape();
  assert.equal(data.shown, false);
  panel().style.transform = 'translateY(1px)';
  await escape();
  assert.equal(panel().style.transform, 'translateY(1px)', 'a closed sheet is not animated shut again');
});

test('no warnings or errors accumulated across the whole run', () => {
  assert.deepEqual(problems, []);
});
