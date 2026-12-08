// The floor panel's Stage page: the app's staged set (Alpine.store('browser')
// .stage, the array the Stage view's bench reads) as rows that open to show
// the item, with a remove on each and a bar that copies the set as one block,
// copies a stage link, opens the Stage view and clears. A drop on the
// launcher opens the page on what landed (showStaged). Off the app, where
// nothing stages, the page says where the stage is. The app's half of the
// drop is shell-intake.test.mjs's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);
if (!Alpine.store('browser')) Alpine.store('browser', { stage: [], gh: null });

const keyOf = (it) => it.local ? 'local:' + it.id : it.repo + (it.ref ? '@' + it.ref : '') + ':' + it.path;
const NOTE = { local: true, id: 1, name: 'notes.md', path: 'notes.md', isText: true, text: '# Notes\nline two', size: 17 };
const PIC = { local: true, id: 2, name: 'shot.png', path: 'shot.png', isText: false, size: 2048 };
const REF = { repo: 'mehrlander/web-tools', ref: '', path: 'docs/fab.md' };

const mount = async () => {
  const host = doc.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="app/index.html"></div>';
  doc.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.querySelector('[data-fab-wrap]')) };
};

test('off the app the Stage page points at the app\'s Stage view', async () => {
  const { host, d } = await mount();
  try {
    assert.ok(window.FabParts.floorViews.some(v => v.key === 'stage' && v.label === 'Stage'), 'a floor view');
    d.openFloor('stage');
    await until(() => !!host.querySelector('[data-fab-stage-away]'));
    const away = host.querySelector('[data-fab-stage-away]');
    assert.notEqual(away.style.display, 'none');
    assert.match(away.querySelector('a').getAttribute('href'), /\/web-tools\/app\/\?view=stage$/);
    assert.equal(host.querySelector('[data-fab-stage-bar]'), null, 'no bar where nothing stages');
  } finally { host.remove(); }
});

test('in the app the Stage page lists the staged set, opens an item, removes and clears', async () => {
  const clips = [], reads = [];
  let staged = 0;
  window.StageIntake = { keyOf };
  window.StageLink = { fmtItem: keyOf, mintWithLocals: async (items, base) => base + '#stage=' + items.length };
  window.__app = { goStage: () => { staged++; } };
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { clips.push(t); } } });
  const { host, d } = await mount();
  try {
    d._stageGh = (repo, ref) => ({ get: async (path) => { reads.push([repo, ref, path]); return { text: 'the FAB doc' }; } });
    Alpine.store('browser').stage = [NOTE, PIC, REF];
    d.showStaged([NOTE]);
    await until(() => host.querySelectorAll('[data-fab-staged]').length === 3);
    assert.equal(d.bottom, 'stage');
    const page = host.querySelector('[data-fab-floor-page="stage"]');
    const rows = [...page.querySelectorAll('[data-fab-staged]')];
    assert.deepEqual(rows.map(r => r.dataset.fabStaged), ['local:1', 'local:2', 'mehrlander/web-tools:docs/fab.md']);
    assert.equal(host.querySelector('[data-fab-stage-count]').textContent, '3', 'the pill counts the set');
    // The one item that landed opens on arrival, its text inline.
    assert.equal(d.stageOpen, 'local:1');
    assert.notEqual(rows[0].querySelector('[data-fab-staged-body]').style.display, 'none');
    assert.equal(rows[0].querySelector('[data-fab-staged-text]').textContent, '# Notes\nline two');
    assert.equal(rows[1].querySelector('[data-fab-staged-copy]').style.display, 'none', 'a binary has no text to copy');
    // A repo file is read when its row opens, once.
    rows[2].querySelector('[data-fab-staged-toggle]').click();
    await until(() => rows[2].querySelector('[data-fab-staged-text]').textContent === 'the FAB doc');
    assert.deepEqual(reads, [['mehrlander/web-tools', '', 'docs/fab.md']]);
    assert.match(rows[2].querySelector('[data-fab-staged-body] a').getAttribute('href'), /^https:\/\/github\.com\/mehrlander\/web-tools\/blob\/[^/]+\/docs\/fab\.md$/);
    // The bar: the set as one block, in the bench's format, and a link.
    page.querySelector('[data-fab-stage-do="copy"]').click();
    await until(() => clips.length === 1);
    assert.equal(clips[0], '// === (local) notes.md ===\n# Notes\nline two\n\n// === (local) shot.png ===\n// (binary, ' + d.fmtB(2048) + ', staged for copy)\n\n// === mehrlander/web-tools:docs/fab.md ===\nthe FAB doc');
    assert.equal(reads.length, 1, 'a file already read is not read again');
    page.querySelector('[data-fab-stage-do="link"]').click();
    await until(() => clips.length === 2);
    assert.match(clips[1], /#stage=2$/, 'the binary is left out of the link');
    page.querySelector('[data-fab-stage-do="view"]').click();
    assert.equal(staged, 1, 'Stage view opens the app\'s Stage');
    // Remove one, then clear.
    rows[1].querySelector('[data-fab-staged-remove]').click();
    await until(() => host.querySelectorAll('[data-fab-staged]').length === 2);
    assert.deepEqual(Alpine.store('browser').stage.map(keyOf), ['local:1', 'mehrlander/web-tools:docs/fab.md']);
    page.querySelector('[data-fab-stage-do="clear"]').click();
    await until(() => !host.querySelectorAll('[data-fab-staged]').length);
    assert.equal(Alpine.store('browser').stage.length, 0);
    // The rows leave in the effect that empties the set, but x-show reveals
    // the empty note an animation frame later (a jsdom timer), so the poll
    // above can return between the two. Wait for the note, then assert it.
    await until(() => page.querySelector('[data-fab-stage-empty]').style.display !== 'none', 'the empty-stage note');
    assert.notEqual(page.querySelector('[data-fab-stage-empty]').style.display, 'none', 'an empty stage says how to fill it');
  } finally {
    delete window.StageIntake; delete window.StageLink; delete window.__app;
    Alpine.store('browser').stage = [];
    host.remove();
  }
});
