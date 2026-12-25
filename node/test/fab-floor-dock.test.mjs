// The floor panel's header and dock: a pill pulled down into the body docks
// its subject as a column beside the track, the docked page's own element
// moving off the track and back; a pill tap puts the track on its page at
// once, not by a smooth scroll; the ring reads again on a tap.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
window.GH = fakeGH().GH;
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/watch-feed.js', 'lib/kits/repo-sessions-cache.js', 'lib/kits/lists.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
  ...['threads', 'matters', 'standing', 'prompts', 'finds', 'questions'].map(k => `lib/alpineComponents/floor-${k}.js`),
]);

const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  // No network: every subject's reader is a no-op here.
  for (const k of ['loadPages', 'loadFloorThreads', 'loadStanding', 'loadRecent', 'loadFloorFinds', 'loadFloorBranches']) d[k] = async () => {};
  return { host, d };
};
const pointer = (type, y, x = 100) => {
  const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: 1 });
  return e;
};
const keysOn = (el) => [...el.querySelectorAll(':scope > [data-fab-floor-page]')].map(k => k.dataset.fabFloorPage);

test('a pill pulled down into the body docks its page beside the track, and the undock puts it back in order', async () => {
  const { host, d } = await mount();
  try {
    try { window.localStorage.clear(); } catch (e) {}
    d.openFloor('new'); await tick(4);
    const head = host.querySelector('[data-fab-bottom-head]');
    head.getBoundingClientRect = () => ({ top: 500, bottom: 522, left: 0, right: 400, width: 400, height: 22 });
    const track = host.querySelector('[data-fab-floor-track]');
    const dockHost = host.querySelector('[data-fab-floor-dock-host]');
    const branches = head.querySelector('[data-floor-key="branches"]');
    const branchesPage = host.querySelector('[data-fab-floor-page="branches"]');
    branchesPage.dataset.marker = 'same-element';
    // Pulled down but released on the header: no dock, and the cue goes.
    branches.dispatchEvent(pointer('pointerdown', 510));
    branches.dispatchEvent(pointer('pointermove', 518));
    await tick(2);
    assert.equal(d.floorDockDrag?.key, 'branches', 'the drag carries the pill');
    assert.equal(d.floorDockDrag.over, false);
    assert.ok(host.querySelector('[data-fab-floor-dock-zone]'), 'the body is drawn as the drop zone');
    assert.equal(d.floorDragging, false, 'a pill pulled down is not a resize');
    branches.dispatchEvent(pointer('pointerup', 518)); await tick(2);
    assert.equal(d.floorDock, '');
    assert.equal(d.floorDockDrag, null);
    // Pulled down into the body and released: docked.
    branches.dispatchEvent(pointer('pointerdown', 510));
    branches.dispatchEvent(pointer('pointermove', 530));
    branches.dispatchEvent(pointer('pointermove', 700));
    assert.equal(d.floorDockDrag.over, true);
    branches.dispatchEvent(pointer('pointerup', 700));
    branches.click(); await tick(4);
    assert.equal(d.bottom, 'new', 'the click the drag ends with does not switch views');
    assert.equal(d.floorDock, 'branches');
    assert.equal(window.localStorage.getItem('fab-floor-dock'), 'branches', 'kept in this browser');
    assert.deepEqual(keysOn(dockHost), ['branches'], 'the page moved into the column');
    assert.equal(dockHost.firstElementChild.dataset.marker, 'same-element', 'the same element, not a copy');
    assert.ok(!keysOn(track).includes('branches'), 'and off the track');
    assert.deepEqual([...d._floorKeys()], keysOn(track), 'the strip reads the track it has');
    assert.equal(host.querySelector('[data-fab-floor-dock-label]').textContent, 'index.html', 'the docked page pill\'s column is named for the page, as its pill is');
    assert.match(branches.getAttribute('class'), /ring-blue-200/, 'the docked pill is marked');
    // Docking the page in view puts the track on its neighbour.
    d.floorDockSet('new'); await tick(4);
    assert.equal(d.floorDock, 'new');
    assert.notEqual(d.bottom, 'new');
    assert.deepEqual(keysOn(dockHost), ['new'], 'one page docks at a time');
    assert.equal(keysOn(track).indexOf('branches'), d.FLOOR_SUBJECTS.filter(k => k !== 'new').indexOf('branches'), 'branches went back in order');
    // A tap on the docked page's pill brings it back to the track.
    d.openFloor('new'); await tick(4);
    assert.equal(d.floorDock, '');
    assert.deepEqual(keysOn(track), [...d.FLOOR_SUBJECTS], 'every page on the track, in order');
    assert.equal(window.localStorage.getItem('fab-floor-dock'), null);
    // The column's undock.
    d.floorDockSet('threads'); await tick(4);
    host.querySelector('[data-fab-floor-undock]').click(); await tick(4);
    assert.equal(d.floorDock, '');
    assert.deepEqual(keysOn(track), [...d.FLOOR_SUBJECTS]);
  } finally { try { window.localStorage.clear(); } catch (e) {} host.remove(); }
});

test('a pill tap lands the track at once, and the ring is the refresh', async () => {
  const { host, d } = await mount();
  try {
    d.openFloor('new'); await tick(4);
    const track = host.querySelector('[data-fab-floor-track]');
    const asked = [];
    track.scrollTo = (o) => asked.push(o.behavior);
    track.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 300, right: 400, bottom: 300 });
    [...track.children].forEach((k, i) => { k.getBoundingClientRect = () => ({ left: i * 400, top: 0, width: 400, height: 300, right: (i + 1) * 400, bottom: 300 }); });
    d.openFloor('threads'); await tick(6);
    assert.ok(asked.length, 'the pill moves the track');
    assert.ok(asked.every(behavior => behavior === 'instant'), 'initial jump retries and the pill both avoid smooth travel');
    assert.ok(!host.querySelector('[data-fab-bottom-head] .ph-arrow-clockwise'), 'no refresh button on the header');
    let reads = 0;
    // Threads keeps its read in its own component (floor-threads.js).
    Alpine.$data(host.querySelector('[data-fab-floor-part="threads"]')).loadFloorThreads = async (force) => { if (force) reads++; };
    host.querySelector('[data-fab-recent-ring]').click(); await tick(2);
    assert.equal(reads, 1, 'a tap on the ring reads the page in view again');
    assert.equal(d.bottom, 'threads', 'and does not close the panel');
  } finally { host.remove(); }
});

// A page docked before a reload is on screen with no pill tapped, so what it
// reads on coming into view is read there too. With no token each says so,
// which is the first thing its read finds.
for (const key of ['matters', 'threads', 'standing', 'prompts']) {
  test(`${key}: docked, the page reads as the panel opens, and as it is docked`, async () => {
    window.localStorage.setItem('fab-floor-dock', key);
    const { host, d } = await mount();
    d._savedToken = () => '';
    const dock = () => host.querySelector('[data-fab-floor-dock-host]'), says = () => /Save a GitHub token to read the/.test(dock()?.textContent || '');
    try {
      d.openFloor('branches');
      await until(says, 'the docked page to read');
      assert.deepEqual(keysOn(dock()), [key]);
      assert.equal(d.bottom, 'branches');
    } finally { host.remove(); window.localStorage.clear(); await tick(2); }
    const live = await mount();
    live.d._savedToken = () => '';
    try {
      live.d.openFloor('branches'); await tick(4);
      live.d.floorDockSet(key);
      await until(() => /Save a GitHub token to read the/.test(live.host.querySelector('[data-fab-floor-dock-host]').textContent), 'the page to read as it is docked');
    } finally { live.host.remove(); window.localStorage.clear(); await tick(2); }
  });
}

test('a matter opened from the docked Matters page shows, and goes with the dock', async () => {
  window.localStorage.setItem('fab-floor-dock', 'matters');
  const { host, d } = await mount();
  d._savedToken = () => '';
  try {
    d.openFloor('branches');
    await until(() => window.document.querySelector('[data-fab-matter-overlay]'), 'the docked Matters page');
    const over = window.document.querySelector('[data-fab-matter-overlay]'), shows = () => over.style.display !== 'none';
    assert.equal(shows(), false);
    Alpine.$data(over).floorMatter = 'aaaa1111-one';
    await until(shows, 'the matter over the view, its row tapped in the dock');
    d.floorUndock();
    await until(() => !shows(), 'the matter to close, its page out of view');
  } finally { host.remove(); window.localStorage.clear(); await tick(2); }
});
