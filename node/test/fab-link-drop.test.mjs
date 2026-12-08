// fab-link-drop.test.mjs — the FAB as a drop target for a link (the inquiry
// app-link-drop-jur75f in web-tools-private, question 6 (A)). The app
// announces a link drag with 'web-tools:link-drag' (app/index.html,
// noteLinkDrag); the launcher lights while one is in flight, and grows while
// the pointer is over it. The drop itself is the app's: shell-intake.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

test('a link drag in the app lights the launcher, and the pointer over it marks it', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active } }));
  const launcher = () => host.querySelector('[role="button"][aria-label]');
  try {
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'at rest it is no drop target');
    announce(true); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    assert.match(launcher().className, /ring-\[var\(--color-info\)\]/);
    assert.equal(launcher().getAttribute('aria-label'), 'Drop a link to open it in Web Tools');
    assert.ok(launcher().querySelector('i.ph-arrow-square-in'), 'the import glyph replaces the mark');
    launcher().dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'over');
    assert.match(launcher().className, /scale-110/);
    launcher().dispatchEvent(new window.Event('dragleave', { bubbles: true })); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    announce(false); await tick(2);
    assert.equal(launcher().getAttribute('data-link-drop'), null, 'the cue ends with the drag');
    assert.doesNotMatch(launcher().className, /color-info/);
  } finally { host.remove(); }
});

test('a dragenter with no link drag in flight leaves the launcher alone', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const l = host.querySelector('[role="button"][aria-label]');
    l.dispatchEvent(new window.Event('dragenter', { bubbles: true })); await tick(2);
    assert.equal(l.getAttribute('data-link-drop'), null);
  } finally { host.remove(); }
});

// The drop wheel (the owner, 2026-12-08): over the launcher a link drag opens
// three segments, each a drop target marked data-fab-drop for the app's drop
// (app/index.html, fabDropChoice), lit while the pointer is over it. A hint
// says where to drop while the wheel is shut, and stands down while a page
// zone takes the drag (quiet).
//
// x-show defers each show and hide to an animation frame, which jsdom runs as
// a timer, so on a loaded machine (a CI shard) a count of zero-delay ticks
// can pass before it lands. Each visibility check therefore waits for its
// condition (until), then asserts it.
test('the launcher opens a drop wheel whose segments light under the pointer', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const announce = (active, quiet = false) => window.dispatchEvent(new window.CustomEvent('web-tools:link-drag', { detail: { active, quiet } }));
  const launcher = () => host.querySelector('[role="button"][aria-label]');
  const seg = (k) => host.querySelector(`[data-fab-drop-wheel] [data-fab-drop="${k}"]`);
  const shown = (el) => !!el && el.style.display !== 'none';
  const hint = () => host.querySelector('[data-fab-drop-hint]');
  try {
    assert.ok(host.querySelector('[data-fab-wrap]').getAttribute('data-drop-reach') === '124', 'the wrapper declares the wheel\'s reach for the dock bands');
    announce(true);
    await until(() => launcher().getAttribute('data-fab-drop') === 'open' && shown(hint()));
    assert.equal(launcher().getAttribute('data-fab-drop'), 'open', 'the launcher itself opens here');
    assert.ok(shown(hint()), 'the hint shows while the wheel is shut');
    assert.equal(hint().textContent.trim(), 'Drop on the button');
    assert.ok(!shown(seg('stage')), 'the wheel is shut until the pointer reaches the launcher');
    announce(true, true);
    await until(() => !shown(hint()));
    assert.ok(!shown(hint()), 'the hint stands down over a page zone that takes the drag');
    announce(true, false);
    await until(() => shown(hint()));
    launcher().dispatchEvent(new window.Event('dragenter', { bubbles: true, cancelable: true }));
    await until(() => ['open', 'stage', 'tab'].every(k => shown(seg(k))) && !shown(hint()));
    assert.deepEqual(['open', 'stage', 'tab'].map(k => shown(seg(k))), [true, true, true], 'three segments');
    assert.deepEqual(['open', 'stage', 'tab'].map(k => seg(k).textContent.trim()), ['Open here', 'Stage', 'New tab']);
    assert.ok(!shown(hint()), 'the hint gives way to the wheel');
    assert.match(seg('open').className, /bg-info/, 'over the launcher, Open here is lit');
    seg('tab').dispatchEvent(new window.Event('dragover', { bubbles: true, cancelable: true }));
    await until(() => /bg-info/.test(seg('tab').className));
    assert.match(seg('tab').className, /bg-info/);
    assert.doesNotMatch(seg('open').className, /bg-info/, 'one segment lit at a time');
    const back = host.querySelector('[data-fab-drop-wheel] > [data-fab-drop=""]');
    back.dispatchEvent(new window.Event('dragover', { bubbles: true, cancelable: true }));
    await until(() => !host.querySelector('[data-fab-drop-wheel] [data-fab-drop].bg-info'));
    assert.equal(host.querySelectorAll('[data-fab-drop-wheel] [data-fab-drop].bg-info').length, 0, 'between segments nothing is lit');
    // Moving between the wheel's own parts keeps it open; leaving shuts it.
    const leave = (to) => { const e = new window.Event('dragleave', { bubbles: true }); Object.defineProperty(e, 'relatedTarget', { value: to }); seg('stage').dispatchEvent(e); };
    // An absence to hold: give a deferred hide longer than a frame to land.
    leave(launcher()); await new Promise(r => setTimeout(r, 100));
    assert.ok(shown(seg('stage')));
    leave(doc.body);
    await until(() => !shown(seg('stage')));
    assert.ok(!shown(seg('stage')), 'the wheel shuts as the pointer leaves it');
    assert.equal(launcher().getAttribute('data-link-drop'), 'lit');
    announce(false);
    await until(() => launcher().getAttribute('data-fab-drop') === null);
    assert.equal(launcher().getAttribute('data-fab-drop'), null);
  } finally { host.remove(); }
});

test('the wheel opens into the page, away from the nearer edges', async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  try {
    const c = Alpine.$data(host.querySelector('[data-fab-wrap]'));
    const at = (dir) => { c.dropDir = dir; return Object.fromEntries(c.dropSegments.map(g => [g.key, [Math.sign(g.dx) || 0, Math.sign(g.dy) || 0]])); };
    assert.deepEqual(at({ x: -1, y: -1 }), { stage: [-1, 0], open: [-1, -1], tab: [0, -1] }, 'from bottom right: left, up-left, up');
    assert.deepEqual(at({ x: 1, y: 1 }), { stage: [1, 0], open: [1, 1], tab: [0, 1] }, 'from top left: right, down-right, down');
    assert.deepEqual(at({ x: 1, y: -1 }), { stage: [1, 0], open: [1, -1], tab: [0, -1] }, 'from bottom left');
  } finally { host.remove(); }
});
