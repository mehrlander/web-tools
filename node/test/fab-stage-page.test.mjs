// The floor panel's Stage page: the app's staged set (Alpine.store('browser')
// .stage, the array the Stage view's bench reads) grouped as the bench groups
// it (a card per repo@ref, then local items with a note under its subject),
// as rows that open to show the item, with a remove on each, a bar that
// copies the set as one block, copies a stage link, opens the Stage view and
// clears, and the bench's declared inboxes, each aiming the bench. A drop on the
// launcher opens the page on what landed (showStaged). Off the app, where
// nothing stages, the page says where the stage is. The app's half of the
// drop is shell-intake.test.mjs's.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
// Objects made in the jsdom window, compared as plain data.
const plain = (o) => JSON.parse(JSON.stringify(o));

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const doc = window.document;
const Alpine = await startAlpine(window, [
  'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/swipe-deck.js', 'lib/kits/repo-address.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
  'lib/alpineComponents/drag-splitter.js', 'lib/alpineComponents/drop-zone.js', 'lib/alpineComponents/stage.js',
]);
const { StageIntake, StageLink } = window;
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
    assert.match(away.getAttribute('href'), /\/web-tools\/app\/\?view=stage$/);
    assert.equal(host.querySelector('[data-fab-stage-bar]'), null, 'no bar where nothing stages');
  } finally { host.remove(); }
});

test('in the app the Stage page lists the staged set, opens an item, removes and clears', async () => {
  const clips = [], reads = [], toasts = [];
  window.GH ||= fakeGH().GH;
  let staged = 0;
  window.StageIntake = { keyOf };
  window.StageLink = { fmtItem: keyOf, mintWithLocals: async (items, base) => base + '#stage=' + items.length };
  window.__app = { goStage: () => { staged++; }, estateRepos: [{ repo: 'mehrlander/web-tools-private' }],
    estateConfigs: { 'mehrlander/web-tools-private': { inbox: 'inbox' } } };
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { clips.push(t); } } });
  const { host, d } = await mount();
  try {
    d._stageGh = (repo, ref) => ({ get: async (path) => { reads.push([repo, ref, path]); return { text: 'the FAB doc' }; } });
    Alpine.store('browser').stage = [NOTE, PIC, REF];
    d.showStaged([NOTE]);
    await until(() => host.querySelectorAll('[data-fab-staged]').length === 3);
    assert.equal(d.bottom, 'stage');
    const page = host.querySelector('[data-fab-floor-page="stage"]');
    // The bench's grouping: refs by repo@ref first, then the local card.
    assert.deepEqual([...page.querySelectorAll('[data-fab-stage-group]')].map(g => g.dataset.fabStageGroup), ['mehrlander/web-tools', 'local']);
    const byKey = Object.fromEntries([...page.querySelectorAll('[data-fab-staged]')].map(r => [r.dataset.fabStaged, r]));
    const rows = [byKey['local:1'], byKey['local:2'], byKey['mehrlander/web-tools:docs/fab.md']];
    assert.deepEqual([...page.querySelectorAll('[data-fab-staged]')].map(r => r.dataset.fabStaged), ['mehrlander/web-tools:docs/fab.md', 'local:1', 'local:2']);
    // Actions are icons named by a title-tip, never a word beside the icon.
    for (const b of page.querySelectorAll('[data-fab-stage-bar] button')) {
      assert.equal(b.textContent.trim(), '', 'an icon-only action');
      assert.ok(b.getAttribute('data-title-tip') && b.getAttribute('aria-label'), 'named by a tip and a label');
    }
    assert.equal(page.querySelectorAll('[title]').length, 0, 'no native title tooltips');
    assert.equal(host.querySelector('[data-fab-stage-count]').textContent, '3', 'the pill counts the set');
    // The one item that landed opens on arrival, its text inline.
    assert.equal(d.stageOpen, 'local:1');
    const preview = () => page.querySelector('[data-fab-stage-preview]');
    assert.equal(preview().dataset.fabStagePreview, 'local:1', 'one preview, of the item that landed');
    assert.equal(preview().querySelector('[data-fab-staged-text]').textContent, '# Notes\nline two');
    assert.equal(rows[0].querySelector('[data-fab-staged-text]'), null, 'the row keeps its shape: no body opens inside it');
    assert.equal(rows[1].querySelector('[data-fab-staged-copy]').style.display, 'none', 'a binary has no text to copy');
    // A repo file's row opens it in the page area above, by its kind
    // (FLOOR_HOMES), and rings it here; the panel shows no preview of it.
    const above = [];
    d.openRecentRow = async (r) => { above.push(r); };
    assert.equal(rows[2].querySelector('[data-fab-staged-home]').textContent, 'doc');
    rows[2].querySelector('[data-fab-staged-toggle]').click();
    await until(() => above.length === 1);
    assert.deepEqual(plain(above[0]), { key: 'stage:mehrlander/web-tools:docs/fab.md', repo: 'mehrlander/web-tools', branch: '', path: 'docs/fab.md' });
    assert.equal(d.stageOpen, '', 'no preview of a file shown above');
    assert.deepEqual(reads, [], 'nothing read for it here');
    // A file that did not read has no text to copy: the reason is said, not
    // copied as the file's own words, and the file is asked for again.
    const staged1 = d.floorStaged.find(r => r.key === 'mehrlander/web-tools:docs/fab.md'), stageGh = d._stageGh, clipped = clips.length;
    const refusing = fakeGH({ files: { 'docs/fab.md': 403 } });
    d._stageGh = (repo) => new refusing.GH({ repo });
    Alpine.store('toast', (icon, said) => toasts.push(said));
    await d.stageCopy(staged1);
    assert.equal(clips.length, clipped, 'nothing was copied');
    assert.match(toasts.pop(), /^Could not read .*docs\/fab\.md: GitHub Error 403/);
    await d.stageCopyAll();
    assert.match(clips.pop(), /=== mehrlander\/web-tools:docs\/fab\.md ===\n\/\/ Could not read .*: GitHub Error 403[^\n]*$/, 'under its own header, as the Stage view writes it');
    assert.deepEqual(toasts.splice(0), ['Copied 2 files as text', 'Could not be read: fab.md']);
    d.stageToggle(staged1);
    await until(() => /Could not read .*403/.test(preview().textContent), 'the reason in the preview');
    d.stageToggle(staged1);
    d._stageGh = stageGh;
    await d._stageRead(staged1);
    assert.deepEqual(reads, [['mehrlander/web-tools', '', 'docs/fab.md']]);
    assert.match(rows[2].querySelector('[data-fab-staged-gh]').getAttribute('href'), /^https:\/\/github\.com\/mehrlander\/web-tools\/blob\/[^/]+\/docs\/fab\.md$/);
    assert.equal(rows[0].querySelector('[data-fab-staged-gh]').style.display, 'none', 'a local item has no GitHub home');
    // The bar: the set as one block, in the bench's format, and a link.
    page.querySelector('[data-fab-stage-do="copy"]').click();
    await until(() => clips.length === 1);
    assert.equal(clips[0], '// === (local) notes.md ===\n# Notes\nline two\n\n// === (local) shot.png ===\n// (binary, ' + d.fmtB(2048) + ', staged for copy)\n\n// === mehrlander/web-tools:docs/fab.md ===\nthe FAB doc');
    assert.equal(reads.length, 1, 'a file already read is not read again');
    page.querySelector('[data-fab-stage-do="link"]').click();
    await until(() => clips.length === 2);
    assert.match(clips[1], /#stage=2$/, 'the binary is left out of the link');
    // The Stage view, the bench, on the same set: a card that leads the page
    // as it does off the app, labeled, outside the bar of icons.
    const toView = page.querySelector('[data-fab-stage-do="view"]');
    assert.equal(toView.textContent.trim(), 'Stage view');
    assert.equal(toView.closest('[data-fab-stage-bar]'), null, 'not one of the bar\'s icons');
    assert.ok(toView.compareDocumentPosition(page.querySelector('[data-fab-stage-bar]')) & window.Node.DOCUMENT_POSITION_FOLLOWING, 'above the bar');
    toView.click();
    assert.equal(staged, 1, 'Stage view opens the app\'s Stage');
    // A declared inbox sends from here: the first tap arms it, the second
    // sends the set in one commit, each file read in full first.
    const inbox = page.querySelector('[data-fab-stage-inbox="mehrlander/web-tools-private:inbox"]');
    assert.ok(inbox, 'the estate repo\'s declared inbox is offered');
    const commits = [];
    const FakeGH = { toBase64: (x) => 'b64:' + (typeof x === 'string' ? x : 'bytes') };
    d._stageGh = (repo, ref) => ({ constructor: FakeGH,
      getRaw: async (path) => ({ content: 'raw:' + repo + ':' + path }),
      get: async () => ({ text: 'the FAB doc' }),
      commitFiles: async (files, opts) => { commits.push({ repo, ref, files, opts }); return { sha: 'abcdef1234' }; } });
    inbox.click();
    await tick(2);
    assert.equal(d.stageArmed, 'mehrlander/web-tools-private:inbox', 'armed by the first tap');
    assert.equal(commits.length, 0, 'nothing sent on one tap');
    inbox.click();
    await until(() => commits.length === 1 && !d.stageSending);
    assert.equal(commits[0].repo, 'mehrlander/web-tools-private');
    assert.deepEqual(plain(commits[0].files.map(f => f.path)), ['inbox/notes.md', 'inbox/shot.png', 'inbox/docs/fab.md']);
    assert.match(commits[0].opts.message, /^Add 3 files to mehrlander\/web-tools-private:inbox via Web Tools\n\n- inbox\/notes\.md/);
    assert.match(d.stageSendNote, /^3 of 3 sent to mehrlander\/web-tools-private:inbox in abcdef1$/);
    assert.equal(staged, 1, 'the bench was not opened');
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
    assert.notEqual(page.querySelector('[data-fab-stage-empty]').style.display, 'none', 'an empty stage says so');
    assert.equal(page.querySelector('[data-fab-stage-preview]'), null, 'no preview of a cleared set');
  } finally {
    delete window.StageIntake; delete window.StageLink; delete window.__app;
    Alpine.store('browser').stage = [];
    host.remove();
  }
});

test('a note sits under the item it is about, as on the bench', async () => {
  window.StageIntake = { keyOf };
  window.StageLink = { fmtItem: keyOf, mintWithLocals: async () => '' };
  window.__app = { goStage: () => {} };
  const { host, d } = await mount();
  try {
    const ABOUT = { local: true, id: 3, name: 'shot.png.note.md', isText: true, text: 'why', size: 3, noteFor: 'local:2' };
    Alpine.store('browser').stage = [ABOUT, NOTE, PIC];
    d.openFloor('stage');
    await until(() => host.querySelectorAll('[data-fab-staged]').length === 3);
    assert.deepEqual([...host.querySelectorAll('[data-fab-stage-group="local"] [data-fab-staged]')].map(r => r.dataset.fabStaged), ['local:1', 'local:2', 'local:3']);
    const noted = (k) => host.querySelector('[data-fab-staged="' + k + '"] [data-fab-staged-noted]').style.display !== 'none';
    assert.deepEqual(['local:1', 'local:2'].map(noted), [false, true], 'the item a note is about carries the filled bubble');
  } finally {
    delete window.StageIntake; delete window.StageLink; delete window.__app;
    Alpine.store('browser').stage = [];
    host.remove();
  }
});

test('the panel and the Stage view copy one set as the same block', async () => {
  const clips = [];
  Object.assign(window, { StageIntake, StageLink });
  window.__app = { estateRepos: [], estateConfigs: {} };
  Object.defineProperty(window.navigator, 'clipboard', { configurable: true, value: { writeText: async (t) => { clips.push(t); } } });
  window.io = { copy: async (t) => { clips.push(t); return true; } };
  const { host, d } = await mount();
  if (!Alpine.store('toast')) Alpine.store('toast', () => {});
  const bench = doc.createElement('div');
  bench.innerHTML = '<div x-data="stager()"></div>';
  try {
    Alpine.store('browser').stage = [NOTE, PIC, REF, { repo: 'a/b', ref: 'main', path: 'gone.md' }];
    doc.body.appendChild(bench);
    Alpine.initTree(bench);
    const b = Alpine.$data(bench.firstElementChild);
    const get = async (path) => { if (path === 'gone.md') throw new Error('404'); return { text: 'def f():\n    return 1' }; };
    b.srcGh = d._stageGh = () => ({ get });
    b._cache = {};
    await b.ensureBundle();
    await b.copyBundle();
    await d.stageCopyAll();
    assert.equal(clips.length, 2);
    assert.equal(clips[0], clips[1]);
    assert.match(clips[0], /\n    return 1/, 'with the file\'s own indentation');
  } finally { bench.remove(); host.remove(); Alpine.store('browser').stage = []; delete window.__app; }
});
