// alpineComponents/stage.js — logic-level tests for the stager: the estate-
// level picker roots (pickerRoots), the grab flow, the inline reader, the
// folding of dropped local files into the one stage (a local item beside refs,
// both flowing through the one send/save/mint, with save naming its target
// repo), and the Diff lens's A/B auto-pairing, diff dump, and review-prompts
// copy. Driven directly against a fake browser store; no network, no real
// files, no picker pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sourceAndRemote, githubOver, scratchRepo } from './scratch-git.mjs';
import { makeWindow, startAlpine, loadKit, mount, tick, until, deckGeometry, withBase64, GH_BASE64, repoRoot } from './bootstrap.mjs';
import { STAGE_FILES, openStageParts } from './stage-source.mjs';

const calls = [];
const noRepo = async () => { throw Object.assign(new Error('GitHub Error 404'), { status: 404 }); };
let githubReq = noRepo;

// A GH stand-in: srcGh builds `new base.constructor(...)`, so the methods must
// live on the class. copyTo (refs), save/saveBytes (local bytes), get (reads).
class FakeGH {
  // The deposit reaches the encoder through the class, as gh-api.js's static
  // GH.toBase64, so the fake carries the real one.
  static toBase64 = GH_BASE64.toBase64;
  constructor(conf = {}) { this.token = conf.token || ''; this.repo = conf.repo || ''; this.ref = 'main'; }
  async get(path) {
    // One repo that always 404s, so a failing read has a fixture: the reader
    // has to open on it rather than refuse, or its position counter lies.
    if (this.repo === 'me/missing' || path === '.web-tools.json') throw Object.assign(new Error('404'), { status: 404 });
    return { text: 'CONTENT ' + this.repo + ':' + path, sha: 'x' };
  }
  async recentFiles() {
    if (this.repo === 'me/open') return [
      { path: 'lib/new.js', date: '2026-07-18T10:00:00Z', sha: 'a' },
      { path: 'old.md', date: '2026-07-16T10:00:00Z', sha: 'b' },
    ];
    if (this.repo === 'me/fav') return [{ path: 'docs/mid.md', date: '2026-07-17T10:00:00Z', sha: 'c' }];
    return [];
  }
  async copyTo(dest, paths) { calls.push({ kind: 'copyTo', from: this.repo, dest, paths }); return paths.map(p => ({ path: p, status: 'ok' })); }
  // The deposit reads every source, then writes once. getRaw hands back base64
  // so the commit body can be decoded and checked byte for byte.
  async getRaw(path) {
    calls.push({ kind: 'getRaw', repo: this.repo, ref: this.ref, path });
    if (this.repo === 'me/missing') throw Object.assign(new Error('404'), { status: 404 });
    return { content: btoa('CONTENT ' + this.repo + ':' + path), sha: 'x' };
  }
  async commitFiles(files, opts = {}) {
    calls.push({ kind: 'commitFiles', repo: this.repo, ref: this.ref, files, opts, message: opts.message });
    return { sha: 'c0ffee1234', branch: opts.branch || this.ref || 'main', tree: opts.expectedTree || 't', files: files.length, alreadyApplied: !!opts.alreadyApplied };
  }
  async createPull(opts = {}) {
    calls.push({ kind: 'createPull', repo: this.repo, ...opts });
    return { number: 42, url: 'https://github.com/' + this.repo + '/pull/42', html_url: 'https://github.com/' + this.repo + '/pull/42', alreadyExists: !!opts.alreadyExists };
  }
  // The Git Data API, over whatever repository the test in hand has set up.
  async req(path, opts) { return githubReq(path, opts); }
  async save(path, value, msg) { calls.push({ kind: 'save', repo: this.repo, ref: this.ref, path, value, msg }); return { content: { sha: 'x' } }; }
  async saveBytes(path, bytes, msg) { calls.push({ kind: 'saveBytes', repo: this.repo, ref: this.ref, path, bytes, msg }); return { content: { sha: 'x' } }; }
}

const fakeCommitFiles = FakeGH.prototype.commitFiles;

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="st" x-data="stager()"></div>
  </body></html>`,
});
// The page's GH class carries gh-api.js's base64, which the #gz= codec under
// pasted-file links encodes through. The Stage builds no client from it here.
window.GH = withBase64(class {});
// The reader is a swipe-deck takeover now, and the deck pages by scrolling a
// track it measures. jsdom has neither layout nor scrollTo, so give it the
// shared shim: with clientWidth falling back to 1, a slide index and a pixel
// offset coincide and go(2) lands on slide 2, which is what a logic test needs.
deckGeometry(window);
// jsdom has no object URLs, and the paste bar's image pill makes one per image.
// The set is what is live, so a test can see a closed bar revoke its own.
const liveUrls = new Set();
let urlSeq = 0;
window.URL.createObjectURL = () => { const u = 'blob:test/' + ++urlSeq; liveUrls.add(u); return u; };
window.URL.revokeObjectURL = (u) => { liveUrls.delete(u); };

// alpine-bundle.js defines the browser store; the stager composes dropZone and
// pathPicker, and its inline reader mounts a viewer, so all three must be
// registered before it mounts. kits/text-diff.js is the Diff lens's engine,
// shared with pages/diff-tool.html: it attaches window.textDiff, which the
// stager's diffLines requires.
const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  // The param read and the address grammar, ahead of the components: read
  // delegates source choice to one and parseItem the grammar to the other, and
  // the pre-build boots both in this position for the same reason.
  'lib/kits/url-params.js',
  'lib/kits/repo-address.js',
  // The #gz= codec. The Stage fetches it at the point of use with gh.load,
  // which this harness does not have, so it is here instead.
  'lib/kits/gz-payload.js',
  // The errands kit: the stage lists, grades and closes errands through it.
  // The app loads every kit before any component, so this mirrors the
  // page's own order rather than adding a dependency the page lacks.
  'lib/kits/errands.js',
  'lib/kits/surface.js',
  'lib/kits/text-diff.js',
  'lib/kits/git-change.js',
  // The reader's shell, and the channel it tells the sidebar what it is
  // showing on. stage.js gh.loads both on demand in a browser; here they are
  // present up front, since there is no loader in this realm.
  'lib/kits/swipe-deck.js',
  'lib/kits/subject-channel.js',
  // The real one-commit write, on window.GH's prototype for the tests that run it.
  'lib/gh-transfer.js',
  'lib/alpineComponents/drop-zone.js',
  'lib/alpineComponents/path-picker.js',
  'lib/alpineComponents/viewer.js',
  'lib/alpineComponents/drag-splitter.js',
  ...STAGE_FILES,
]);

const data = Alpine.$data(window.document.getElementById('st'));
await openStageParts(data);
const store = Alpine.store('browser');
store.gh = new FakeGH({ token: 't', repo: 'me/open' });
const plain_ = (v) => JSON.parse(JSON.stringify(v));
// The reader is a deck mounted on document.body, so it outlives a store reset
// and would be seeked rather than reopened by the next test's view(). Close it
// first, which is also what a reader does between two readings; the transform
// takeover is the same kit and gets the same treatment.
const reset = () => {
  // The comparison covers the reader, so it comes down first: dropping a parent
  // out from under a child leaves the child stacked on nothing.
  if (data._cmpDeck) { data._cmpDeck.drop(); data._cmpDeck = null; }
  if (data._rDeck) { data._rDeck.drop(); data._rDeck = null; }
  if (data._tfDeck) { data._tfDeck.drop?.(); data._tfDeck = null; }
  data._rNotes = {};
  // The conversion cache is keyed by source text now rather than cleared on a
  // new bar, so a fresh stage in a test has to say so itself.
  data._mdText = null;
  store.stage = []; store.stageFocus = ''; store.stageOffers = []; data.reader = null;
  data.diffA = 0; data.diffB = 0; data._diffTouched = false; data.diffRows = null;
  data.gitChangeVerified = 'idle'; data.gitChangeVerificationError = '';
  data.gitChangeApplyArmed = false; data.gitChangeApplying = false;
  data.gitChangeApplyStatus = ''; data.gitChangeApplyError = '';
  data.gitChangeCommitResult = null; data.gitChangePrCreated = null;
  data.gitChangeLinkError = '';
  calls.length = 0;
};

// THE REAL srcGh, HELD SO A STUB CAN BE PUT BACK. Three tests below swap in a
// save-only GH, and `delete data.srcGh` does NOT restore the method: the
// component is a plain object whose srcGh is an own property, so the assignment
// overwrote the original and the delete removes what Alpine's reactive proxy
// then re-reads as the stub. Every later test that deposits was therefore
// sending through a GH with no commitFiles, failing as "gh-transfer.js
// unavailable" whenever one was added after them. Restore, never delete.
const realSrcGh = data.srcGh;

// navigator.clipboard isn't polyfilled by makeWindow (see its header note).
// Component code runs in the jsdom window realm (new window.Function(src)()),
// so its bare `navigator` is window.navigator, not Node's globalThis.navigator
// — stub it there so copyDiff/copyPrompt are exercisable without a real clipboard.
const clipWrites = [];
const io = { copy: async (t) => { clipWrites.push(t); return true; }, save: (data, name, type) => { saved.push({ data, name, type }); } };
const saved = [];
window.io = io;
// The bundle's copy, which every control calls, into whatever window.io a case sets.
window.copy.text = (t) => window.io.copy(t);

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
  assert.ok(data.description.length > 0);
});

// ---- the estate-level picker roots --------------------------------------

test('pickerRoots: open repo, then quick links, then targets, deduped', () => {
  store.repo = 'me/open';
  store.config = { stage: { targets: ['me/dest:pkg', 'me/open:vendor', 'other/lib@dev:src'] } };
  window.__app = { estateRepos: [{ repo: 'me/fav' }, { repo: 'me/open' }] };
  assert.deepEqual(plain_(data.pickerRoots()), [
    { repo: 'me/open', ref: '' },
    { repo: 'me/fav', ref: '' },
    { repo: 'me/dest', ref: '' },
    { repo: 'other/lib', ref: 'dev' },
  ]);
  delete window.__app;
});

test('pickerRoots without shell or targets is just the open repo', () => {
  store.repo = 'me/open';
  store.config = null;
  assert.deepEqual(plain_(data.pickerRoots()), [{ repo: 'me/open', ref: '' }]);
});

// ---- declared destinations -----------------------------------------------
// The pills are the DECLARED boxes, against a picker that lists every folder
// that exists. Only what a manifest says is for receiving appears, so a repo
// with no pill is visibly undeclared rather than quietly defaulting to its
// root.

test('destPills: the repo box, then each project box, deduped and labelled', () => {
  store.repo = 'me/open';
  store.config = { inbox: 'chron/dump', projects: [{ path: 'projects/wps', inbox: 'projects/wps/dump' }] };
  window.__app = {
    estateRepos: [{ repo: 'me/fav' }],
    estateConfigs: {
      'me/fav': { inbox: '@drops:incoming', projects: [{ path: 'projects/x' }] },
      // The open repo's cache entry is deliberately stale: the live config
      // above must win, the same rule repoProjects follows.
      'me/open': { inbox: 'stale/box' },
    },
    repoProjects: (repo, cfg) => (cfg.projects || []).map(p => ({
      label: p.path.split('/').pop(),
      inbox: p.inbox ? window.RepoAddress.parseBox(p.inbox, repo) : null,
    })),
  };
  assert.deepEqual(plain_(data.destPills), [
    { label: 'open', kind: 'repo', spec: 'me/open:chron/dump', dir: 'chron/dump' },
    { label: 'wps', kind: 'project', spec: 'me/open:projects/wps/dump', dir: 'projects/wps/dump' },
    { label: 'fav', kind: 'repo', spec: 'me/fav@drops:incoming', dir: 'incoming' },
  ], 'a project that declares no inbox contributes no pill');
  delete window.__app;
});

test('destPills is empty when nothing is declared, and never guesses a root', () => {
  store.repo = 'me/open';
  store.config = { projects: [{ path: 'projects/wps' }] };
  window.__app = { estateRepos: [], estateConfigs: { 'me/open': {} }, repoProjects: () => [] };
  assert.deepEqual(plain_(data.destPills), []);
  delete window.__app;
});

test('aim sets the destination and the picker label together', () => {
  // Against the MOUNTED picker, not a stubbed $refs: the x-ref sits on the
  // picker's own x-data root, so the stager's $refs never held it and a stub
  // here passed while the real label stayed empty.
  store.repo = 'me/open';
  const picker = data.$root.querySelector('[x-ref="destPicker"]')?.__pathPicker;
  assert.ok(picker, 'the destination picker is mounted');
  picker.label = 'stale';
  data.aim('me/open:chron/dump');
  assert.equal(data.destSpec, 'me/open:chron/dump');
  assert.equal(picker.label, 'me/open:chron/dump',
    'the picker commits its own label, so destSpec alone would name one place while the send went to another');
});

// ---- grabbing from a repo, reading inline -----------------------------

test('grab stages the picked ref once, deduped by key', () => {
  reset();
  data.grab({ repo: 'me/a', ref: '', path: 'lib/x.js' });
  data.grab({ repo: 'me/a', ref: '', path: 'lib/x.js' });
  data.grab({ repo: 'me/b', ref: 'dev', path: 'y.md' });
  assert.deepEqual(plain_(data.refItems), [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { repo: 'me/b', ref: 'dev', path: 'y.md' },
  ]);
});

// The reader is a swipe-deck takeover, one slide per staged item, each slide
// mounting its own viewer. `data-reader-slide` carries the index, so a test can
// read the viewer for the position it means rather than the only one there used
// to be. `reader.note` still says why a position rendered nothing.
const readerViewer = (i) => window.document
  .querySelector(`[data-reader-slide="${i ?? data.reader.i}"]`)?.__viewer;

// The deck builds a slide from its scroll handler, on a real animation frame,
// and the slide then resolves its content asynchronously. `tick` only turns the
// microtask queue, so it lands before the frame and sees an empty slide.
const shown = async () => {
  await tick();
  await new Promise(r => window.requestAnimationFrame(r));
  await tick();
};

test('view loads a ref into the inline reader, not the shared activeFile', async () => {
  reset();
  store.activeFile = null;
  // The reader is a position in the stage, so the row it opens from is staged.
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await data.view({ repo: 'me/a', ref: '', path: 'lib/x.js' });
  await shown();
  assert.equal(data.reader.name, 'lib/x.js');
  assert.equal(data.reader.i, 0, 'and it knows where it is');
  assert.equal(store.activeFile, null, 'stage reader never routes through Files');
  const vwr = readerViewer();
  assert.equal(vwr.file, 'lib/x.js');
  assert.match(vwr.content, /CONTENT me\/a:lib\/x.js/);
  assert.ok(vwr.fileUrls.some(u => /github\.com\/me\/a\/blob/.test(u.u)),
    'the origin gives the reader its GitHub link');
});

// The reader used to be a dead end: one file, and the only way to the next
// staged one was close, find the row, open again. It carries an index now, so
// the staged set is walkable. Every position opens, including the ones with
// nothing to render, which is what keeps the counter honest.
test('the reader walks the staged set, and every position opens', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'one.js' },
    { local: true, id: 91, name: 'bin.png', path: 'bin.png', size: 9, isText: false },
    { repo: 'me/a', ref: '', path: 'three.js' },
  ];
  await data.view({ repo: 'me/a', ref: '', path: 'one.js' });
  await shown();
  assert.equal(data.reader.i, 0);
  assert.equal(data.reader.note, '', 'a text file renders');

  // A binary local file is a position like any other: it opens with a note
  // instead of a viewer, so stepping past it never skips or dead-ends.
  await data.readerStep(1);
  await shown();
  assert.equal(data.reader.i, 1);
  assert.match(data.reader.note, /Binary/);
  assert.equal(data.reader.name, 'bin.png');

  await data.readerStep(1);
  await shown();
  assert.equal(data.reader.i, 2);
  assert.equal(data.reader.note, '');

  // The ends hold.
  await data.readerStep(1);
  assert.equal(data.reader.i, 2, 'past the last is a no-op');
  await data.readerStep(-1); await data.readerStep(-1); await data.readerStep(-1);
  await shown();
  assert.equal(data.reader.i, 0, 'before the first is a no-op');
});

test('the reader lists the staged set, each item named and placed', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: 'main', path: 'one.js' },
    { local: true, id: 92, name: 'note.md', path: 'note.md', size: 2, isText: true, text: 'hi' },
  ];
  await data.view({ repo: 'me/a', ref: 'main', path: 'one.js' });
  await shown();
  const mark = data._rDeck.el.querySelector('.sd-header').children[1];
  assert.equal(mark.tagName, 'BUTTON', 'a list behind the mark makes it a button');
  mark.click();
  await shown();
  const listed = [...data._rDeck.el.querySelector('.sd-index').children];
  assert.equal(listed.length, 2, 'one row per staged item');
  assert.match(listed[0].textContent, /one\.js/);
  assert.match(listed[0].textContent, /me\/a@main/,
    'placed as well as named, since two staged items can share a path');
  assert.match(listed[1].textContent, /local/);
  mark.click();
  await shown();
});

test('a fetch that fails still opens, as a note rather than a closed modal', async () => {
  reset();
  store.stage = [{ repo: 'me/missing', ref: '', path: 'gone.js' }];
  await data.view({ repo: 'me/missing', ref: '', path: 'gone.js' });
  await shown();
  assert.ok(data.reader, 'the modal is open');
  assert.match(data.reader.note, /Could not load it/);
});

test('view shows a local text item inline', async () => {
  reset();
  const loc = { local: true, id: 90, name: 'n.txt', path: 'n.txt', size: 2, isText: true, text: 'hi' };
  store.stage = [loc];
  await data.view(loc);
  await shown();
  assert.equal(data.reader.name, 'n.txt');
  const vwr = readerViewer();
  assert.equal(vwr.file, 'n.txt');
  assert.equal(vwr.content, 'hi');
  assert.equal(vwr.origin?.local, true);
  assert.equal(vwr.fileUrls.length, 0, 'a local-only item has no GitHub home, so no repo links');
});

// ---- folding dropped local files into the stage -------------------------

test('a dropped file becomes a local stage item holding its bytes', () => {
  reset();
  data.onDropped({ file: {}, name: 'logo.png', size: 3, type: 'image/png', bytes: new Uint8Array([1, 2, 3]), buf: new ArrayBuffer(3) });
  assert.equal(data.localItems.length, 1);
  assert.equal(data.refItems.length, 0);
  const it = data.localItems[0];
  assert.equal(it.local, true);
  assert.equal(it.name, 'logo.png');
  assert.equal(it.isText, false);
  assert.equal(it.bytes[0], 1);
});

// A DROPPED TEXT FILE IS TEXT. Every file intake arrives as bytes, and the
// item was stamped binary on that basis, so a dropped .md read as "Not
// text" while the same characters pasted opened rendered. The decision is a
// strict UTF-8 decode, so it holds for any text extension, not a list of them.
test('a dropped markdown file is held as text, not as bytes', () => {
  reset();
  const md = '# Notes\n\nA paragraph.\n';
  const bytes = new TextEncoder().encode(md);
  data.onDropped({ file: {}, name: 'notes.md', size: bytes.length, type: 'text/markdown', bytes, buf: bytes.buffer });
  assert.equal(data.localItems.length, 1);
  const it = data.localItems[0];
  assert.equal(it.isText, true, 'it decodes as UTF-8, so it is text');
  assert.equal(it.text, md);
});

// End to end, which is the report this fixes: drop the file, open the row,
// and get the file rather than a note about it. The pane's own mode is
// READ_MODE's (markdown renders, raw one tap away); what is asserted here is
// that the viewer is driven at all.
test('a dropped markdown file reads rather than reporting itself binary', async () => {
  reset();
  const md = '# Notes\n\nA paragraph.\n';
  const bytes = new TextEncoder().encode(md);
  data.onDropped({ file: {}, name: 'notes.md', size: bytes.length, type: 'text/markdown', bytes, buf: bytes.buffer });
  await data.view(data.localItems[0]);
  await shown();
  assert.equal(data.reader.note, '', 'no "Binary … staged for copy, not reader" note');
  assert.equal(readerViewer().content, md);
});

// The one form a file can arrive in with no `bytes` beside it. Reading the
// buffer here is what keeps the two intake shapes on one answer.
test('a dropped text file with only a buffer still decodes', () => {
  reset();
  const bytes = new TextEncoder().encode('name,qty\na,1\n');
  data.onDropped({ file: {}, name: 'rows.csv', size: bytes.length, type: 'text/csv', buf: bytes.buffer });
  assert.equal(data.localItems[0].isText, true);
  assert.equal(data.localItems[0].text, 'name,qty\na,1\n');
});

// The two ways bytes stay bytes: a type the viewer renders from a data: URI
// (the .png above), and anything that fails the decode.
test('bytes that are not UTF-8 stay bytes', () => {
  reset();
  data.onDropped({ file: {}, name: 'archive.zip', size: 4, type: '',
                   bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0xff]), buf: new ArrayBuffer(4) });
  assert.equal(data.localItems[0].isText, false);
});

test('an svg keeps its bytes, so it still reads as an image', () => {
  reset();
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  data.onDropped({ file: {}, name: 'mark.svg', size: svg.length, type: 'image/svg+xml', bytes: svg, buf: svg.buffer });
  assert.equal(data.localItems[0].isText, false, 'the viewer renders it from its own bytes');
});

test('pasted text that reads as refs stages those refs, not a text file', () => {
  reset();
  data.onDropped({ text: 'me/a:lib/x.js\nme/b@dev:docs/y.md', size: 30, type: 'text/plain' });
  assert.equal(data.localItems.length, 0);
  assert.deepEqual(plain_(data.refItems), [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { repo: 'me/b', ref: 'dev', path: 'docs/y.md' },
  ]);
});

test('pasted prose is held as a local text item', () => {
  reset();
  data.onDropped({ text: 'just some notes, not a ref', size: 26, type: 'text/plain' });
  assert.equal(data.localItems.length, 1);
  assert.equal(data.localItems[0].isText, true);
  assert.equal(data.localItems[0].text, 'just some notes, not a ref');
  assert.match(data.localItems[0].name, /^\d{4}-\d{2}-\d{2}-paste\.txt$/);
});

// ---- intake without the view --------------------------------------------
// The fold lives on window.StageIntake rather than inside the component, which
// is what lets a host stage a drop before the bench has ever mounted: the app
// shell takes a drop on any view and calls these. Nothing here touches a
// component method, which is the point of the tests.

const textFile = (name, text, type = '') => {
  const bytes = new TextEncoder().encode(text);
  return { name, type, size: bytes.length, arrayBuffer: async () => bytes.buffer };
};
const dropOf = ({ types = [], files = [], text = '' }) => ({ types, files, getData: () => text });

test('takeDrop stages a dropped file and reports what it added', async () => {
  reset();
  const added = await window.StageIntake.takeDrop(
    dropOf({ types: ['Files'], files: [textFile('notes.md', '# Hi\n', 'text/markdown')] }));
  assert.equal(added.length, 1, 'the caller learns what landed, so it can open it');
  assert.equal(added[0].name, 'notes.md');
  assert.equal(added[0].isText, true);
  assert.equal(store.stage.length, 1, 'and it landed on the one stage');
});

test('takeDrop with no files falls to the dragged text, refs and all', async () => {
  reset();
  const added = await window.StageIntake.takeDrop(
    dropOf({ types: ['text/plain'], text: 'me/a:lib/x.js' }));
  assert.equal(added.length, 1);
  assert.deepEqual(plain_(data.refItems), [{ repo: 'me/a', ref: '', path: 'lib/x.js' }]);
});

// The id counter is module-scope for this: two creators (the bench's drop-zone
// and the app-wide drop) minting from per-mount counters would collide, and
// `local:<id>` is the key dedupe and the reader address by.
test('every local item takes its own key', () => {
  reset();
  const a = window.StageIntake.take({ text: 'one' })[0];
  const b = window.StageIntake.take({ text: 'two' })[0];
  assert.notEqual(window.StageIntake.keyOf(a), window.StageIntake.keyOf(b));
});

// focus is a REQUEST, not a selection: a host stages from another view, names
// the item, and the bench opens on it whenever it gets there.
test('focus names an item and the stage opens its reader, then forgets it', async () => {
  reset();
  const it = window.StageIntake.take({ text: 'just some prose' })[0];
  window.StageIntake.focus(it);
  assert.equal(store.stageFocus, 'local:' + it.id);
  await tick(5);
  assert.equal(store.stageFocus, '', 'reading the request clears it, so a later mount does not reopen');
  assert.ok(data.reader, 'the reader opened');
  assert.equal(data.reader.name, it.name);
});

test('a comparison arriving while Stage is hidden waits until Stage is shown', async () => {
  reset();
  const ref = { repo: 'me/a', ref: 'revision', path: 'Forms.psm1', correspondenceText: 'one\n' };
  const local = window.StageIntake.textItem('Forms.psm1', 'one\r\n');
  local.correspondenceFor = data.itemKey(ref);
  window.__app = Alpine.reactive({ view: 'search' });
  store.stage = [ref, local];
  store.stageCompare = { a: data.itemKey(ref), b: data.itemKey(local) };
  await tick(5);
  assert.deepEqual(plain_(store.stageCompare), { a: data.itemKey(ref), b: data.itemKey(local) });
  assert.equal(data.reader, null, 'a hidden Stage does not open a reader behind Files');
  window.__app.view = 'stage';
  data.focusFromStore(); // the shell-view watcher does this on the real app mount
  await shown();
  assert.equal(store.stageCompare, null, 'the visible Stage consumes the request');
  assert.ok(data._cmpDeck, 'the comparison is open');
  assert.equal(data.diffStat, 'identical');
  delete window.__app;
  reset();
});

test('a drop on the view itself opens one file, and stays out of the way for a batch', async () => {
  reset();
  await data.onPageDrop({ dataTransfer: dropOf({ types: ['Files'], files: [textFile('one.md', '# One\n')] }) });
  await tick(4);
  assert.equal(data.reader?.name, 'one.md');

  reset();
  await data.onPageDrop({ dataTransfer: dropOf({ types: ['Files'],
    files: [textFile('a.md', 'a'), textFile('b.md', 'b')] }) });
  await tick(4);
  assert.equal(data.reader, null, 'two arrivals stay listed rather than opening one of them');
  assert.equal(data.localItems.length, 2);
});

// ---- every flavor a paste carried ---------------------------------------
// One copy out of a spreadsheet puts three things on the clipboard at once.
// The handler used to read one and return, so which one you got depended on
// where the caret was: the page took the image, a form field took the text,
// and neither could reach the other. The fixture is a real PI 01304 range.

const TSV = [
  '\tJUL\tAUG\tSEPT',
  'AA\tSalaries\t $186,927 \t $186,927 ',
  'BA\tSocial Security (OASI)\t $9,448 \t $9,448 ',
].join('\n');
const HTML = '<table><tr><td>Salaries</td><td>186,927</td></tr></table>';

// A DataTransfer stand-in: jsdom's ClipboardEvent carries none, and what is
// under test is the reading, not the platform's construction of it.
const fakeCd = ({ types = [], data = {}, files = [] }) => ({
  types, files,
  getData: (t) => data[t] || '',
});
const fakeFile = (name, type, size) => ({ name, type, size, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });

// The paste fold is window.StageIntake's, and the host reads its own event
// target: these drive the intake directly, the way the shell does. The
// `editable` flag is what a form-field target means to it.
const paste = async (cd, target) => {
  data.offers = [];
  const t = target || { tagName: 'DIV' };
  const editable = /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || '') || !!t.isContentEditable;
  const r = await window.StageIntake.takePaste(cd, { editable });
  await tick(2);
  return r;
};

test('a spreadsheet paste stages one flavor and lists all three', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html', 'Files'],
    data: { 'text/plain': TSV, 'text/html': HTML },
    files: [fakeFile('image.png', 'image/png', 4096)],
  }));
  assert.equal(data.localItems.length, 1, 'one flavor is staged, not three');
  assert.match(data.localItems[0].name, /\.png$/, 'the image, which is what this handler always took');
  assert.deepEqual(plain_(data.offers.map(o => data.flavorLabel(o)).sort()), ['html', 'png', 'tsv'],
    'the bar says what the copy held, which is all of it');
  const ticked = data.offers.filter(o => data.flavorStaged(o)).map(o => data.flavorLabel(o));
  assert.deepEqual(plain_(ticked), ['png'],
    'and marks the one it took, so the bar is a choice rather than an add list');
});

test('a text/plain grid is named .tsv, so it opens as a table', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': TSV } }));
  assert.match(data.localItems[0].name, /\.tsv$/);
  assert.equal(data.offers.length, 1, 'one flavor is still worth naming: it is what the copy held');
  assert.equal(data.flavorStaged(data.offers[0]), true, 'and it is on the stage');
});

// ---- what a paste is NAMED is what it routes to ----------------------------
//
// READ_MODE keys on the extension, so nameForText is the routing decision and
// these are mode tests wearing a naming test's clothes. Measured before the
// change (node/render/scenarios/paste-kinds-probe.mjs): a CSV and a rows
// function both fell through to .txt.

const CSV = 'code,label,jul,aug\nAA,Salaries,186927,186927\nBA,Social Security,9448,9448';

test('a pasted CSV is named .csv, so it opens as a table like its TSV twin', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': CSV } }));
  assert.match(data.localItems[0].name, /\.csv$/);
});

test('a quoted comma is a value, not a field separator', () => {
  const csv = 'code,label,jul\nAA,"Social Security, OASI",9448\nBA,"Salaries, all",186927';
  assert.equal(window.StageIntake.delimiterOf(csv), ',',
    'counting quoted commas would make the field counts disagree and lose the grid');
});

test('an escaped doubled quote does not reopen the field', () => {
  const csv = 'a,b\n"he said ""hi, there""",2\n"plain",3';
  assert.equal(window.StageIntake.delimiterOf(csv), ',');
});

test('tab wins over comma, so a TSV carrying prose commas stays a TSV', () => {
  const tsv = 'code\tlabel\nAA\tSalaries, all funds\nBA\tSocial Security, OASI';
  assert.equal(window.StageIntake.delimiterOf(tsv), '\t');
});

test('prose with commas is not a grid', () => {
  assert.equal(window.StageIntake.delimiterOf('one, two, three\nand a second line'), '',
    'the counts differ, so it is prose');
});

test('a rows function is named .js, since pasting one is how work resumes', async () => {
  reset();
  const fn = 'rows => rows.filter(r => r.jul > 10000)';
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': fn } }));
  assert.match(data.localItems[0].name, /\.js$/);
});

test('isRowsFn takes the shapes the workbench accepts, and not bare JavaScript', () => {
  const yes = ['rows => rows', '(rows) => rows.map(r => r)', '(rows, meta) => rows',
               'function (rows) { return rows }', 'function tidy(rows) { return rows }',
               'async function (rows) { return rows }'];
  const no = ['x => x * 2', 'function add(a, b) { return a + b }',
              'const rows = 1', 'rowsPerPage => 10'];
  for (const src of yes) assert.equal(window.StageIntake.isRowsFn(src), true, src);
  for (const src of no) assert.equal(window.StageIntake.isRowsFn(src), false, src);
});

test('a multi-line function body is a function, not a comma grid', async () => {
  reset();
  const fn = 'rows => rows.map(r => ({\n  code: r.code,\n  jul: r.jul,\n}))';
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': fn } }));
  assert.match(data.localItems[0].name, /\.js$/,
    'the grid test runs after this one precisely so this cannot be renamed .csv');
});

// ---- .json is a parse, not a first character -------------------------------
//
// Reported 2026-08-24: a PowerShell script pasted into the stage was named
// .json on the strength of its opening `[`, and READ_MODE sent it to the tree
// view, which shows nothing for text that will not parse. The extension is the
// routing decision, so a wrong one here does not merely mislabel the paste, it
// hides it.

const PS_SCRIPT = `[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Path,
    [switch]$Force
)

$ErrorActionPreference = 'Stop'
Get-ChildItem -Path $Path | Where-Object { $_.Length -gt 1kb }`;

const extOf = (text) => window.StageIntake.nameForText(text).split('.').pop();

test('a pasted PowerShell script is not JSON, whatever its first character', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': PS_SCRIPT } }));
  const name = data.localItems[0].name;
  assert.doesNotMatch(name, /\.json$/, 'the reported bug: `[CmdletBinding()]` opened with a bracket');
  assert.match(name, /\.ps1$/, 'and it is named for what it is, not left as .txt');
});

test('a bare script block is not JSON either', () => {
  assert.equal(extOf('{\n    param($x)\n    Write-Host $x\n}'), 'ps1',
    'the other half of /^[{[]/, and the same misread');
});

test('JSON that parses is still named .json', () => {
  assert.equal(extOf('{"a": 1, "b": [2, 3]}'), 'json');
  assert.equal(extOf('[{"a": 1}, {"a": 2}]'), 'json');
  assert.equal(extOf('\n\n  [1, 2, 3]  \n'), 'json', 'surrounding whitespace is not content');
});

test('a scalar parses but is not what pasting JSON means', () => {
  assert.equal(window.StageIntake.isJson('42'), false);
  assert.equal(window.StageIntake.isJson('"a string"'), false);
  assert.equal(window.StageIntake.isJson('{ not json'), false, 'nor is a truncated object');
});

test('a commented PowerShell script is not markdown', () => {
  const src = `# Build the report and drop it on disk.
function New-Report {
    param([string]$Out)
    Get-Process | Select-Object Name, CPU | Export-Csv -Path $Out -NoTypeInformation
}`;
  assert.equal(extOf(src), 'ps1',
    'a leading `# comment` reads as an H1 to the markdown pattern, so ps1 runs first');
});

test('prose that names one cmdlet is prose, and a fenced example is markdown', () => {
  const doc = `# Cleaning up the share

Run Get-ChildItem against the archive and see what is left.`;
  assert.equal(extOf(doc), 'md', 'one signal is a mention, not a script');
  const withFence = doc + '\n\n```\nGet-ChildItem -Path C:\\x | Where-Object { $_.Length -gt 0 }\n```\n';
  assert.equal(extOf(withFence), 'md',
    'a fence is exact markdown and is not PowerShell at all, so it settles the tie');
});

test('isPowerShell wants two distinct signals, and counts each one once', () => {
  assert.equal(window.StageIntake.isPowerShell('Get-ChildItem and Set-Location and New-Item'), false,
    'three cmdlets are one signal: the cmdlet signal');
  assert.equal(window.StageIntake.isPowerShell('$rows = Import-Csv .\\in.csv\n$rows | Where-Object { $_.Amount -gt 0 }'), true,
    'a cmdlet, $_, and a word operator');
});

test('a CSV is still a CSV, and prose is still prose', () => {
  assert.equal(extOf(CSV), 'csv', 'the PowerShell test sits ahead of the grid test and must not eat one');
  assert.equal(extOf('Just a couple of sentences.\nWith a second line.'), 'txt');
});

// ---- a guessed extension looks guessed --------------------------------------
//
// A sniff will always be wrong sometimes, and the pencil has always been the
// correction. What was missing is any sign that a correction was wanted: a name
// the sniff invented read exactly like one a file or a clipboard MIME type
// stated, so nobody had reason to reach for the rename. `sniffed` is that
// distinction, set at the one intake that guesses and drawn on the row as a
// dimmed, dotted extension.

test('a pasted plain-text item is marked as guessed', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': PS_SCRIPT } }));
  assert.equal(data.localItems[0].sniffed, true);
});

test('a name the platform stated is not a guess', async () => {
  reset();
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': HTML } }));
  assert.equal(data.localItems[0].sniffed, false,
    'text/html is named from the clipboard MIME type, which is a declaration');
  reset();
  window.StageIntake.take({ text: 'anything at all', name: 'given.md', size: 15 });
  assert.equal(data.localItems[0].sniffed, false,
    'and so is a #gz= payload, which carries the name it was minted with');
});

test('a dropped file keeps its own name and is never marked', async () => {
  reset();
  await window.StageIntake.takeFile(fakeFile('script.ps1', 'text/plain', 3));
  assert.ok(!data.localItems[0].sniffed, 'the person who saved it named it');
});

test('nameParts splits at the last dot, never at the slash', () => {
  // plain_ because the component builds its array in the jsdom realm, so the
  // prototype differs and a strict deep-equal reads that as a mismatch.
  const parts = (it) => plain_(data.nameParts(it));
  assert.deepEqual(parts({ name: '2026-08-24-paste.ps1' }), ['2026-08-24-paste', '.ps1']);
  assert.deepEqual(parts({ name: 'docs/note.md' }), ['docs/note', '.md']);
  assert.deepEqual(parts({ name: 'README' }), ['README', ''],
    'no dot means no marker to draw');
  assert.deepEqual(parts({ path: 'a.b', name: 'c.d' }), ['a', '.b'],
    'path wins, which is the field the row reads');
});

test('the row draws a guessed extension differently from a stated one', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': PS_SCRIPT } }));
  window.StageIntake.take({ text: '<h1>hi</h1>', size: 11, name: '2026-08-24-paste.html' });
  await tick(3);
  // The tail span is the extension; the marker is its class, so this is the
  // gate on the pixels rather than on the flag the pixels are drawn from.
  const tails = [...window.document.getElementById('st').querySelectorAll('span')]
    .filter(s => /^\.(ps1|html)$/.test(s.textContent || ''));
  const cls = Object.fromEntries(tails.map(s => [s.textContent, s.className]));
  assert.match(cls['.ps1'], /decoration-dotted/, 'the sniffed one is drawn as a guess');
  assert.doesNotMatch(cls['.html'], /decoration-dotted/, 'the stated one is drawn plain');
});

test('a rename clears the guess, since the name is then authored', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': PS_SCRIPT } }));
  assert.equal(data.localItems[0].sniffed, true);
  data.startRename(data.localItems[0]);
  data.renameDraft = 'deploy.ps1';
  data.commitRename();
  assert.equal(data.localItems[0].sniffed, false,
    'leaving it on would tell a reader their own correction was still a sniff');
});

test('a JSON array of records opens as a table; any other JSON stays a tree', () => {
  const rowsJson = JSON.stringify([{ a: 1, b: 2 }, { a: 3, b: 4 }]);
  const bundle = JSON.stringify({ fn: 'H4sI', data: 'H4sI' });
  const m = (content) => window.ViewRegistry.READ_MODE({ ext: 'json', content });
  assert.equal(m(rowsJson), 'table');
  assert.equal(m(bundle), 'tree', 'a workbench bundle is an object, not rows');
  assert.equal(m('[1,2,3]'), 'tree', 'scalars have no columns to lay out');
  assert.equal(m('[]'), 'tree', 'an empty array has nothing to show as a table');
  assert.equal(m('{ not json'), 'tree', 'invalid JSON is not where a parse error is reported');
});

// ---- the transform door: what the workbench could take ---------------------
//
// Recognition rides the NAME the intake already chose, so these lean on the
// naming tests above rather than re-sniffing. The pixels and the mount live in
// node/render/scenarios/stage-transform-chip.mjs, which is where a missing
// Tabulator shows up (the tool's table hook returns silently without it).

const BUNDLE = JSON.stringify({ fn: 'H4sIAAAA', data: 'H4sIAAAB', meta: { combine: true } });

const kindOfPaste = (text) => {
  reset();
  window.StageIntake.take({ text, size: text.length });
  return window.StageIntake.transformKindOf(data.localItems[0]);
};

test('a workbench bundle is recognized exactly, by the key that defines one', () => {
  assert.equal(kindOfPaste(BUNDLE), 'bundle');
  assert.equal(kindOfPaste(JSON.stringify({ fn_tidy: 'H4sI', data_tidy: 'H4sI' })), 'bundle',
    'a multi-tab bundle names its functions fn_<tab>');
  assert.equal(kindOfPaste(JSON.stringify({ fn: 42 })), '',
    'the key has to hold a source string, not merely exist');
  assert.equal(kindOfPaste(JSON.stringify({ name: 'x', size: 2 })), '',
    'an ordinary JSON object is not a bundle');
});

test('rows are recognized in all three shapes the workbench eats', () => {
  assert.equal(kindOfPaste('a,b\n1,2\n3,4'), 'rows', 'CSV');
  assert.equal(kindOfPaste('a\tb\n1\t2\n3\t4'), 'rows', 'TSV');
  assert.equal(kindOfPaste(JSON.stringify([{ a: 1 }, { a: 2 }])), 'rows', 'a JSON row array');
});

test('a dropped workbook is offered to the workbench, and other bytes are not', () => {
  const drop = (name) => {
    reset();
    data.onDropped({ file: {}, name, size: 4, type: '',
                     bytes: Uint8Array.from([0x50, 0x4b, 0x03, 0x04]), buf: new ArrayBuffer(4) });
    return window.StageIntake.transformKindOf(data.localItems[0]);
  };
  assert.equal(drop('budget.xlsx'), 'workbook');
  assert.equal(drop('macros.XLSM'), 'workbook', 'the extension is read case-blind');
  assert.equal(drop('archive.zip'), '', 'a ZIP is not a workbook because it is a ZIP');
  assert.equal(drop('legacy.xls'), '', 'the binary format is not one the reader opens');
  assert.equal(data.transformables[0]?.label, undefined, 'and the chip row offers nothing for it');
  drop('budget.xlsx');
  assert.equal(data.transformables[0]?.label, 'a workbook', 'the chip row names what it would open');
});

test('a rows function is a transform, and other JavaScript is not', () => {
  assert.equal(kindOfPaste('rows => rows.filter(r => r.a)'), 'fn');
  assert.equal(kindOfPaste('function tidy(rows) { return rows }'), 'fn');
});

test('a pasted bundle opens in the tool, since reading it shows gzip strings', async (t) => {
  reset();
  let opened = null;
  const real = data.openTransform.bind(data);
  t.after(() => { data.openTransform = real; });
  data.openTransform = async (it) => { opened = it; };
  window.StageIntake.take({ text: BUNDLE, size: BUNDLE.length });
  window.StageIntake.focus(data.localItems[0]);
  await tick(3);
  assert.ok(opened, 'focus routed it to the workbench');
  assert.match(opened.name, /\.json$/);
  assert.equal(data.reader, null, 'and did not also open the reader on it');
});

test('every other arrival still opens on its own content', async (t) => {
  reset();
  let opened = null;
  const real = data.openTransform.bind(data);
  t.after(() => { data.openTransform = real; });
  data.openTransform = async (it) => { opened = it; };
  const csv = 'a,b\n1,2\n3,4';
  window.StageIntake.take({ text: csv, size: csv.length });
  window.StageIntake.focus(data.localItems[0]);
  await tick(3);
  assert.equal(opened, null, 'rows are worth looking at, so the reader is the right first look');
  assert.ok(data.reader, 'the reader opened instead');
});

test('prose, markdown and an empty stage offer nothing', () => {
  assert.equal(kindOfPaste('# A note\n\nJust some prose.'), '');
  assert.equal(kindOfPaste('one, two, three\nand a second line'), '');
  reset();
  assert.deepEqual(plain_(data.transformables), []);
});

test('a ref is never transform-shaped, since it has no text to hand over', () => {
  reset();
  window.StageIntake.take({ text: 'me/a:data/rows.csv', size: 18 });
  assert.equal(data.refItems.length, 1, 'it staged as a ref, not a local file');
  assert.deepEqual(plain_(data.transformables), [],
    'the chip hands over held text, and a ref holds none until it is fetched');
});

test('the chip row names one item per qualifying local, and skips the rest', () => {
  reset();
  for (const t of ['a,b\n1,2\n3,4', 'rows => rows', '# just a note']) {
    window.StageIntake.take({ text: t, size: t.length });
  }
  const chips = data.transformables;
  assert.equal(chips.length, 2, 'the note is not offered');
  assert.deepEqual(plain_(chips.map(c => c.label).sort()), ['a transform', 'rows']);
  assert.ok(chips.every(c => c.key && c.title.includes(c.item.name)),
    'each chip carries a stable key and says what it would open');
});

// ── What can be read out of markup ─────────────────────────────────────────
//
// One derivation, and the reason there is only one: a copy off a web page puts
// every link's LABEL in text/plain and every link's ADDRESS in text/html, so
// both were stageable and neither answered "just give me the links". A links
// extractor answered it for a day, as a csv and then as a markdown list, and
// went: converting the markup carries every link as `[text](url)` already, in
// its own context, so the reduction was a second reader of html earning its
// keep by being shorter and nothing else.

const IN = () => window.StageIntake;

const PAGE = `<p>Read <a href="https://example.com/a">the first</a> and
  <a href="/docs/b">a relative one</a>, skip <a href="#top">this anchor</a>
  and <a href="javascript:void(0)">this handler</a>, mail
  <a href="mailto:x@y.z">someone</a>.</p>`;

test('a derivation is named for its source, and always carries its tag', () => {
  assert.equal(IN().derivedName('2026-08-28-paste.html', 'markdown'), '2026-08-28-paste-markdown.md');
  assert.equal(IN().derivedName('noext', 'markdown'), 'noext-markdown.md');
  assert.notEqual(IN().derivedName('2026-08-28-paste.md', 'markdown'), '2026-08-28-paste.md',
    'a plain-text paste opening with a heading is already named .md, and two items '
    + 'under one name is worse than a long one');
});

test('a conversion opens raw, where every other markdown in the app renders', () => {
  assert.equal(IN().opensRaw('2026-08-28-paste-markdown.md'), true,
    'a conversion is a payload to copy, so its question is what it IS');
  assert.equal(IN().opensRaw('README.md'), false,
    'and a document is a document: READ_MODE still sends that to preview');
  assert.equal(IN().opensRaw('notes-markdown.txt'), false);
});

test('only markup is a source, since text is already what it is', () => {
  assert.equal(IN().isMarkup('page.html'), true);
  assert.equal(IN().isMarkup('feed.xml'), true);
  assert.equal(IN().isMarkup('notes.md'), false);
  assert.equal(IN().isMarkup('rows.csv'), false);
});

// ---- the preview, which is the house hover card ----------------------------
//
// kits/source-peek.js draws it; what this component owns is the KEY on each pill
// and the bytes behind it. The card itself (its look, its dwell, where it lands)
// is the kit's and is tested there.

// What seedPeeks hands the card: the [key, text, kind] of each.
const peeks = () => {
  const seeded = [];
  window.SourcePeek = { addr: () => '', seed: (...row) => seeded.push(row) };
  try { data.seedPeeks(); } finally { delete window.SourcePeek; }
  return seeded;
};

test('a text flavor carries its own name as the key, and its bytes behind it', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': 'the first a relative one someone', 'text/html': PAGE },
  }));
  const html = data.offers.find(o => data.flavorLabel(o) === 'html');
  assert.equal(data.peekKey(html), html.name,
    'the key is the file name, so the card head says what it is without an address');
  assert.equal(peeks().find(r => r[0] === html.name)[1], PAGE,
    'and the bytes are handed over, so a key that is not an address never reaches the network');
});

test('a conversion previews as source, not as the markdown its name implies', async () => {
  reset();
  stubTurndown();
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  await data.runAction(data.offers.find(o => data.flavorLabel(o) === 'html'),
                       { id: 'markdown', label: 'Markdown' });
  await tick(3);
  const seeded = peeks();
  const md = seeded.find(r => /-markdown\.md$/.test(r[0]));
  assert.deepEqual(plain_(md && md[2]), 'source',
    'the card previews what the reader is about to see, and a conversion opens raw');
  assert.equal(seeded.find(r => /-paste\.html$/.test(r[0]))[2], undefined,
    'a flavor the clipboard carried keeps the rendition its extension picks');
});

test('an image carries no peek, since the card reads text', async () => {
  reset();
  await paste(fakeCd({ types: ['Files'], files: [fakeFile('image.png', 'image/png', 4096)] }));
  assert.equal(data.peekKey(data.offers[0]), '');
  assert.equal(peeks().length, 0);
});

test('an image pill shows its image instead, and closing the bar lets the URL go', async () => {
  reset();
  await paste(fakeCd({ types: ['Files', 'text/plain'], data: { 'text/plain': 'hello there' },
                       files: [fakeFile('image.png', 'image/png', 4096)] }));
  const img = data.offers.find(o => o.type === 'image/png');
  const url = data.flavorThumb(img);
  assert.match(url, /^blob:/);
  assert.equal(data.flavorThumb(img), url, 'one URL per image, however often the pill draws');
  assert.equal(data.flavorThumb(data.offers.find(o => o.type === 'text/plain')), '', 'a text flavor has no picture');
  await tick(2);
  assert.ok([...window.document.querySelectorAll('#st img')].some(i => i.getAttribute('src') === url),
    'and the pill draws it');
  // A decoded flavor carries no File; its picture is the staged item's bytes.
  data.landDerived({ name: 'decoded.png', b64: { bytes: new Uint8Array([1, 2, 3]), mime: 'image/png' }, tag: 'base64' });
  const decoded = data.flavorThumb(data.offers.find(o => o.name === 'decoded.png'));
  assert.match(decoded, /^blob:/);
  data.dismissOffers();
  assert.ok(!liveUrls.has(url) && !liveUrls.has(decoded), 'closing the bar revokes both');
});

test('a local row peeks from its name: text as text, a bitmap as its picture, other binaries not at all', async () => {
  reset();
  const seeded = [];
  window.SourcePeek = { addr: () => '', seed: (k, text, kind) => seeded.push([k, text, kind]) };
  const IN = window.StageIntake;
  IN.take({ text: 'a staged note', name: 'note.md', size: 13 });
  IN.take({ bytes: new Uint8Array([1, 2, 3]), name: 'shot.png', size: 3, type: 'image/png' });
  IN.take({ bytes: new Uint8Array([4, 5]), name: 'book.pdf', size: 2, type: 'application/pdf' });
  const by = (n) => data.localItems.find(it => (it.path || it.name) === n);

  assert.equal(data.localPeek(by('note.md')), 'note.md');
  assert.deepEqual(seeded.find(r => r[0] === 'note.md'), ['note.md', 'a staged note', undefined],
    'a text row seeds its own text, so the card never fetches');

  assert.equal(data.localPeek(by('shot.png')), 'shot.png');
  const shot = seeded.find(r => r[0] === 'shot.png');
  assert.equal(shot[2], 'image');
  assert.match(shot[1], /^blob:/);
  data.localPeek(by('shot.png'));
  assert.equal(seeded.filter(r => r[0] === 'shot.png').map(r => r[1]).filter((u, i, a) => a.indexOf(u) === i).length, 1,
    'one URL per image, however often the row draws');

  assert.equal(data.localPeek(by('book.pdf')), null, 'a binary the card cannot draw carries no peek');

  await tick(2);
  assert.ok(window.document.querySelector('#st [data-peek="shot.png"]'), 'the row\'s name carries the peek');

  data.rm(by('shot.png'));
  data.localPeek(by('note.md'));
  assert.ok(data.localPeek(by('note.md')) && !liveUrls.has(shot[1]), 'a removed image lets its URL go');
});

// ---- the pill's menu -------------------------------------------------------
//
// The pill is the SUBJECT and its menu the verbs. Markdown had a pill of its own
// for a day, which put a derivation beside the formats it is made from and could
// hold only the one conversion anybody had asked for.

const stubTurndown = () => {
  const seen = [];
  window.TurndownService = class {
    constructor(opts) { seen.push(opts); }
    use() {}
    turndown(html) { return 'MD<' + String(html).length + '>'; }
  };
  window.turndownPluginGfm = { gfm: {} };
  return seen;
};

const ids = (fl) => plain_(data.flavorActions(fl).map(a => a.id));
const flavor = (label) => data.offers.find(o => data.flavorLabel(o) === label);

test('a text flavor offers copy and base64; markup adds markdown', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': 'plain words here', 'text/html': PAGE },
  }));
  assert.deepEqual(ids(flavor('txt')), ['copy', 'base64'],
    'text is already what it is, so converting it to markdown is not an offer');
  assert.deepEqual(ids(flavor('html')), ['copy', 'markdown', 'base64']);
});

test('an image offers only base64, which is the one thing bytes can answer', async () => {
  reset();
  await paste(fakeCd({ types: ['Files'], files: [fakeFile('image.png', 'image/png', 4096)] }));
  assert.deepEqual(ids(data.offers[0]), ['base64']);
});

test('base64 is offered back only where it decodes to text', async () => {
  reset();
  const b64 = window.btoa('a document that was encoded on the way here');
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': b64 } }));
  assert.ok(ids(data.offers[0]).includes('unbase64'),
    'looksBase64 runs the decode it is deciding about, so the item always works');
});

test('prose is not base64, however long it runs', () => {
  const IN = window.StageIntake;
  assert.equal(IN.looksBase64('deadbeef'), false, 'under the floor, and a hex word qualifies on arithmetic alone');
  assert.equal(IN.looksBase64('one, two, three and a fourth thing'), false, 'the alphabet rules out spaces');
  assert.equal(IN.looksBase64('QUJDRA'), false, 'a length that is not a multiple of four is not padded base64');
  assert.equal(IN.looksBase64(window.btoa('sixteen or more characters here')), true);
});

test('base64 round-trips text past the byte range btoa refuses', () => {
  const IN = window.StageIntake;
  const text = 'a smart quote \u2019 and an accent \u00e9 with enough length to pass the floor';
  assert.equal(IN.base64Info(IN.b64OfText(text)).text, text,
    'btoa alone throws on either of those, which is what the utf-8 sandwich is for');
});

// ---- what a decode LANDS as, which is not always text ----------------------

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
                            0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1]);

test('bytes are named by their first four, and unknown binary is refused', () => {
  const IN = window.StageIntake;
  const b64 = IN.b64OfBytes(PNG);
  assert.equal(IN.base64Info(b64).ext, 'png');
  assert.equal(IN.base64Info(b64).text, null, 'a png is not text, however it arrived');
  const junk = IN.b64OfBytes(new Uint8Array([0xde, 0xad, 0xbe, 0xef, 0, 1, 2, 3,
                                             4, 5, 6, 7, 8, 9, 10, 11]));
  assert.equal(IN.base64Info(junk), null,
    '"here are some bytes" is not an answer the menu was asked for');
});

test('a data: URI is read, and its own media type beats the sniff', () => {
  const IN = window.StageIntake;
  const png = 'data:image/png;base64,' + IN.b64OfBytes(PNG);
  assert.equal(IN.base64Info(png).ext, 'png');
  assert.equal(IN.base64Info(png).mime, 'image/png');
  const webp = IN.base64Info('data:image/webp;base64,' + IN.b64OfBytes(PNG));
  assert.deepEqual([webp.ext, webp.mime], ['webp', 'image/webp'], 'the encoder said webp, whatever the first bytes say');
  const svg = 'data:image/svg+xml;base64,' + IN.b64OfText('<svg xmlns="http://www.w3.org/2000/svg"/>');
  assert.equal(IN.base64Info(svg).ext, 'xml',
    'text wins where the bytes are text: the decode reads as markup and is named for it');
});

test('the decode of a data: URI lands as a staged file, not as mojibake', async () => {
  reset();
  const uri = 'data:image/png;base64,' + window.StageIntake.b64OfBytes(PNG);
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': uri } }));
  await data.runAction(data.offers[0], { id: 'unbase64', label: 'Decoded' });
  await tick(3);
  const made = data.localItems.find(it => /-decoded\.png$/.test(it.name));
  assert.ok(made, 'named for its flavor and for what the bytes turned out to be');
  assert.equal(made.isText, false, 'a png stays bytes');
  assert.equal(made.bytes.length, PNG.length);
});

test('to base64 stages a .txt named for its flavor, and back again sniffs what it was', async () => {
  reset();
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  const html = data.offers[0];
  await data.runAction(html, { id: 'base64', label: 'Base64' });
  await tick(3);
  const enc = data.localItems.find(it => /-base64\.txt$/.test(it.name));
  assert.ok(enc, 'named for its source, so the pair reads as a pair');
  assert.equal(Buffer.from(enc.text, 'base64').toString(), PAGE, 'and it is the flavor, encoded');

  // Now the inverse, from a paste of that encoding.
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': enc.text } }));
  await data.runAction(data.offers[0], { id: 'unbase64', label: 'Decoded' });
  await tick(3);
  const dec = data.localItems.find(it => /-decoded\./.test(it.name));
  assert.ok(dec, 'the decode lands');
  assert.equal(dec.text, PAGE);
  assert.match(dec.name, /-decoded\.xml$/,
    'named by what the bytes turned out to be, not by the .txt they arrived as. A bare '
    + 'fragment sniffs as xml rather than html, which wants a doctype or an <html>; both '
    + 'are markup, so the markdown action is offered either way');
});

test('copy hands the flavor to the house clipboard helper, and says which', async (t) => {
  reset();
  const copied = [];
  const said = [];
  const realToast = Alpine.store('toast');
  const realIo = window.io;
  t.after(() => { window.io = realIo; Alpine.store('toast', realToast); });
  window.io = { copy: async (t) => { copied.push(t); return true; } };
  Alpine.store('toast', (kind, msg) => said.push(msg));
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  await data.runAction(data.offers[0], { id: 'copy', label: 'Copy' });
  assert.deepEqual(plain_(copied), [PAGE]);
  assert.match(said[0] || '', /^Copied .*\.html$/);
  assert.equal(data.localItems.length, 1, 'copying stages nothing: it is the one verb with no file');
});

test('the markdown action converts once and stages the result under its own name', async () => {
  reset();
  const opts = stubTurndown();
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  const html = data.offers[0];
  await data.runAction(html, { id: 'markdown', label: 'Markdown' });
  await tick(3);
  assert.equal(opts.length, 1);
  assert.equal(opts[0].headingStyle, 'atx');
  const made = data.localItems.find(it => /-markdown\.md$/.test(it.name));
  assert.ok(made, 'staged under the name derivedName mints');
  assert.equal(data.reader, null,
    'and the reader does NOT open: the ask was for this version, not for a look at it');
  const pill = data.offers.find(o => o.name === made.name);
  assert.ok(pill, 'the bar says what the paste has produced, not only what the clipboard held');
  assert.equal(data.flavorStaged(pill), true, 'ticked, since it is on the stage');
  assert.deepEqual(ids(pill), ['copy', 'base64'],
    'and it is composable: the markdown has its own copy without a trip through the list');
});

test('nothing is loaded or converted until the action is chosen', async (t) => {
  reset();
  delete window.TurndownService;
  let loads = 0;
  const realDeps = data.loadMarkdownDeps;
  t.after(() => { data.loadMarkdownDeps = realDeps; });
  data.loadMarkdownDeps = async () => { loads++; };
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  assert.ok(ids(data.offers[0]).includes('markdown'), 'the menu draws from the flavor alone');
  assert.equal(loads, 0);
  assert.equal(data._mdText, null, 'and 31 KB is not fetched to fill it in');
  assert.equal(data.localItems.length, 1, 'nor is anything converted');
});

test('a converter that will not load is reported, not swallowed', async (t) => {
  reset();
  delete window.TurndownService;
  const said = [];
  const realToast = Alpine.store('toast');
  const realDeps = data.loadMarkdownDeps.bind(data);
  t.after(() => { data.loadMarkdownDeps = realDeps; Alpine.store('toast', realToast); });
  Alpine.store('toast', (kind, msg) => said.push(msg));
  // A load that resolves without the global arriving, which is what a blocked
  // host or a bad pin actually looks like: the script tag settles and the
  // window is still missing what it was fetched for. mdOf's own guard catches
  // that, and runAction turns it into the menu item's name plus the reason.
  data.loadMarkdownDeps = async () => {};
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  await data.runAction(data.offers[0], { id: 'markdown', label: 'Markdown' });
  assert.equal(data.localItems.length, 1, 'nothing half-made is staged');
  assert.match(said[0] || '', /^Markdown: the markdown converter is not loaded/);
  assert.equal(data.mdBusy, false, 'and the pill stops spinning');
});

test('a second paste under the same sniffed name is converted again', async () => {
  reset();
  stubTurndown();
  const OTHER = PAGE + '<p>and a second document entirely</p>';
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': PAGE } }));
  const { name } = data.offers[0], first = await data.mdFor(data.offers[0]);
  store.stage = []; data.offers = [];
  await paste(fakeCd({ types: ['text/html'], data: { 'text/html': OTHER } }));
  assert.equal(data.offers[0].name, name);
  const second = await data.mdFor(data.offers[0]);
  assert.notEqual(second, first,
    'two pastes on one day carry the same sniffed name, so a name-keyed cache '
    + 'would hand the second the first one\'s markdown');
});

const markdownAction = () => data._rActions(0).find(a => a.icon === 'ph-markdown-logo');

test('the reader\'s header converts a staged file, however it arrived', async () => {
  reset();
  stubTurndown();
  IN().take({ text: PAGE, name: 'page.html' });
  await data.readerAt(0);
  await shown();
  await markdownAction().onClick();
  assert.equal(data.localItems.at(-1).name, 'page-markdown.md',
    'the bar is about the paste; a dropped or fetched file keeps its route through the reader');
  assert.match(data.localItems.at(-1).text, /^MD</);
});

test('a ref is never a source, since it has no text until it is fetched', () => {
  reset();
  IN().take({ text: 'me/a:docs/page.html', size: 18 });
  assert.equal(data.refItems.length, 1);
  assert.equal(markdownAction(), undefined);
  store.stage = [{ ...store.stage[0], local: true, isText: true, name: 'page.html', text: PAGE }];
  assert.ok(markdownAction(), 'the same page held as text has one');
});

test('prose with a stray tab is not a grid', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': 'a note\twith a tab\nand a second line' } }));
  assert.match(data.localItems[0].name, /\.txt$/, 'the tab counts differ, so it is text');
});

test('tapping an unticked flavor stages it, and the chip ticks', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }));
  assert.equal(data.localItems.length, 1);
  const html = data.offers.find(o => data.flavorLabel(o) === 'html');
  await data.toggleFlavor(html);
  assert.equal(data.localItems.length, 2);
  assert.equal(data.flavorStaged(html), true, 'the chip is read off the stage, so it follows on its own');
  assert.equal(data.localItems.find(it => /\.html$/.test(it.name)).text, HTML,
    'the html flavor is staged as html, not sniffed from its first characters');
});

test('tapping a ticked flavor takes it off, which is how you choose the other one', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }));
  const tsv = data.offers.find(o => data.flavorLabel(o) === 'tsv');
  await data.toggleFlavor(data.offers.find(o => data.flavorLabel(o) === 'html'));
  await data.toggleFlavor(tsv);
  assert.deepEqual(plain_(data.localItems.map(it => it.name.split('.').pop())), ['html'],
    'the html instead of the text, which used to mean staging both and hunting one down');
  assert.equal(data.offers.length, 2, 'both stay on the bar: the paste still carried them');
  assert.equal(data.flavorStaged(tsv), false);
});

test('a paste into a form field keeps its native paste, and offers the rest', async () => {
  reset();
  await paste(fakeCd({
    types: ['text/plain', 'text/html', 'Files'],
    data: { 'text/plain': TSV, 'text/html': HTML },
    files: [fakeFile('image.png', 'image/png', 4096)],
  }), { tagName: 'INPUT' });
  assert.equal(data.localItems.length, 0, 'the field pastes its own text; nothing is stolen');
  assert.deepEqual(plain_(data.offers.map(o => data.flavorLabel(o)).sort()), ['html', 'png', 'tsv'],
    'what a text field cannot hold is offered, and what it took is still named');
  assert.equal(data.offers.every(o => !data.flavorStaged(o)), true,
    'nothing is ticked, because the field took the text and the stage took nothing');
});

test('ref lines still stage as refs, through the flavor path', async () => {
  reset();
  await paste(fakeCd({ types: ['text/plain'], data: { 'text/plain': 'me/a:lib/x.js\nme/b@dev:docs/y.md' } }));
  assert.equal(data.refItems.length, 2);
  assert.equal(data.localItems.length, 0);
});

test('the same paste twice is quiet, because the chips just show as ticked', async () => {
  reset();
  const cd = fakeCd({ types: ['text/plain', 'text/html'], data: { 'text/plain': TSV, 'text/html': HTML } });
  await paste(cd);
  await data.toggleFlavor(data.offers.find(o => data.flavorLabel(o) === 'html'));
  await paste(cd);
  assert.equal(data.offers.every(o => data.flavorStaged(o)), true,
    'the bar says both are on the stage rather than going blank, which read as "nothing here"');
  assert.equal(data.localItems.length, 2, 'and the text already staged is not staged a second time');
});

// ---- the paste fold is the intake's, so it works with no bench mounted ----
//
// The point of the move (2026-08-18): a paste on any view has to reach the
// stage, and the bench mounts on the first visit to the Stage. These drive
// window.StageIntake directly rather than the component, which is what a host
// on another view can actually call.

test('takePaste reports what landed and what the paste also carried', async () => {
  reset();
  const r = await window.StageIntake.takePaste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }));
  assert.equal(r.added.length, 1, 'the primary flavor lands');
  assert.match(r.added[0].name, /\.tsv$/);
  assert.equal(r.offers.length, 2, 'and the caller learns everything the copy held');
  assert.deepEqual(plain_(r.offers.map(o => o.name.split('.').pop()).sort()), ['html', 'tsv'],
    'a flavor is named on the way out, not by the bench');
});

test('the offers a paste leaves ride the store, so a bench that mounts later finds them', async () => {
  reset();
  await window.StageIntake.takePaste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }));
  assert.equal(store.stageOffers.length, 2, 'the store holds the bar, not the component');
  assert.equal(data.offers.length, 2, 'and the component reads it through');
  data.dismissOffers();
  assert.equal(store.stageOffers.length, 0, 'clearing the bar clears the store');
});

test('a paste into a field stages nothing, and says so rather than silently taking', async () => {
  reset();
  const r = await window.StageIntake.takePaste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }), { editable: true });
  assert.equal(r.added.length, 0, 'the field keeps its own paste');
  assert.equal(r.native, true, 'and the caller is told to leave the event alone');
  assert.equal(r.offers.length, 2, 'the bar still says what the copy held');
  assert.equal(r.offers.some(o => /\.html$/.test(o.name)), true, 'including what the field could not hold');
});

test('offer: false reads the clipboard without touching the bar', async () => {
  reset();
  store.stageOffers = [];
  const r = await window.StageIntake.takePaste(fakeCd({
    types: ['text/plain', 'text/html'],
    data: { 'text/plain': TSV, 'text/html': HTML },
  }), { offer: false });
  assert.equal(r.offers.length, 2, 'the caller still learns what was carried');
  assert.equal(store.stageOffers.length, 0, 'but nothing was written where a bar would draw it');
});

test('an empty clipboard folds to nothing rather than staging a blank', async () => {
  reset();
  const r = await window.StageIntake.takePaste(fakeCd({ types: [], data: {} }));
  assert.equal(r.added.length, 0);
  assert.equal(r.offers.length, 0);
  assert.equal(store.stage.length, 0);
});

test('takeFlavor stages one flavor under its own name, refs included', async () => {
  reset();
  await window.StageIntake.takeFlavor({ kind: 'text', type: 'text/html', text: HTML, size: HTML.length, name: 'x.html' });
  assert.match(data.localItems[0].name, /\.html$/, 'a named flavor keeps its name');
  reset();
  await window.StageIntake.takeFlavor({ kind: 'text', type: 'text/plain', text: 'me/a:lib/x.js', size: 13 });
  assert.equal(data.refItems.length, 1, 'plain text still parses as refs');
});

// ---- a pasted image is a file, not an unviewable binary -----------------

test('a local image reads from its own bytes, with no repo behind it', async () => {
  reset();
  // An SVG, as the bytes a paste or a drop hands over. A bitmap opens in the
  // image editor instead (see the editor's tests below); an SVG is markup and
  // reads in the viewer.
  const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>');
  store.stage = [{ local: true, id: 210, name: 'image.svg', path: 'image.svg', size: svg.length, type: 'image/svg+xml', isText: false, bytes: svg }];
  await data.view(data.localItems[0]);
  await shown();
  assert.equal(data.reader.note, '', 'an image is not refused as a binary');
  const vwr = readerViewer();
  assert.match(vwr.content, /^data:image\/svg\+xml;base64,/, 'the bytes ride as a data URI, the one form a repo-less file can supply');
  data.reader = null;
});

test('the data URI keys on the extension, so a rename changes what it renders as', () => {
  const bytes = Uint8Array.from([1, 2, 3]);
  assert.match(data.dataUri({ name: 'a.png', bytes }), /^data:image\/png;/);
  assert.match(data.dataUri({ name: 'a.svg', bytes }), /^data:image\/svg\+xml;/);
  // A workbook carried a data URI from 2026-08-15, when the viewer gained a
  // mode that can draw one. This assertion read the other way until then, which
  // is the point of keying on `mimeFor`: the set that reads here is the set
  // the viewer can render, and it moves when that does.
  assert.match(data.dataUri({ name: 'a.xlsx', bytes }), /^data:application\/vnd\.openxml/);
  assert.equal(data.dataUri({ name: 'a.zip', bytes }), '', 'a binary the viewer cannot render still says so');
  assert.equal(data.dataUri({ name: 'a.png' }), '', 'no bytes, no URI');
});

test('a binary with no mode to draw it is still refused, and says which', async () => {
  reset();
  store.stage = [{ local: true, id: 211, name: 'bundle.zip', path: 'bundle.zip', size: 2048, type: '', isText: false, bytes: Uint8Array.from([1, 2]) }];
  await data.view(data.localItems[0]);
  await shown();
  assert.match(data.reader.note, /^Binary/);
  data.reader = null;
});

test('a dropped workbook reads rather than being refused', async () => {
  // The case the refusal above used to cover. A .xlsx reaching the stage as
  // local bytes now goes to the viewer, which is what makes naming a paste
  // `.xlsx` do something.
  reset();
  store.stage = [{ local: true, id: 212, name: 'book.xlsx', path: 'book.xlsx', size: 2048, type: '', isText: false, bytes: Uint8Array.from([1, 2]) }];
  await data.view(data.localItems[0]);
  await shown();
  assert.equal(data.reader.note, '', 'not refused as a binary');
  assert.match(readerViewer().content, /^data:application\/vnd\.openxml/);
  data.reader = null;
});

// ---- renaming a local item ----------------------------------------------
// The name a paste gets is sniffed, so the rename is what makes a wrong sniff
// correctable. It has to reach the deposit, since that is the field's real
// consumer, and it has to stay off ref items, whose path is their identity.

test('a rename reaches both fields a local item is read through', () => {
  reset();
  const it = { local: true, id: 200, name: '2026-08-14-paste.txt', path: '2026-08-14-paste.txt', size: 4, isText: true, text: '# hi' };
  store.stage = [it];
  data.startRename(data.localItems[0]);
  assert.equal(data.renameId, 200);
  assert.equal(data.renameDraft, '2026-08-14-paste.txt', 'the draft opens on the current name');
  data.renameDraft = 'notes.md';
  data.commitRename();
  assert.equal(data.localItems[0].name, 'notes.md');
  assert.equal(data.localItems[0].path, 'notes.md', 'the reader and diff labels read path');
  assert.equal(data.renameId, null);
});

test('a renamed local file deposits under its new name', async () => {
  reset();
  calls.length = 0;
  store.stage = [{ local: true, id: 201, name: '2026-08-14-paste.txt', path: '2026-08-14-paste.txt', size: 4, isText: true, text: '# hi' }];
  data.startRename(data.localItems[0]);
  data.renameDraft = 'docs/notes.md';
  data.commitRename();
  data.destSpec = 'me/dest:pkg';
  await data.send();               // arm
  await data.send();               // deposit
  const commit = calls.find(c => c.kind === 'commitFiles');
  assert.equal(commit.files[0].path, 'pkg/docs/notes.md', 'a slash in the name is a subpath under the destination');
});

test('a name that cleans to nothing leaves the item alone, and so does Escape', () => {
  reset();
  store.stage = [{ local: true, id: 202, name: 'n.txt', path: 'n.txt', size: 2, isText: true, text: 'hi' }];
  data.startRename(data.localItems[0]);
  data.renameDraft = '  /../  ';
  data.commitRename();
  assert.equal(data.localItems[0].name, 'n.txt', 'nothing usable was typed');

  data.startRename(data.localItems[0]);
  data.renameDraft = 'other.txt';
  data.cancelRename();
  assert.equal(data.localItems[0].name, 'n.txt', 'Escape drops the draft');
  assert.equal(data.renameId, null);
});

test('commit is idempotent, since Enter commits and the blur behind it fires too', () => {
  reset();
  store.stage = [{ local: true, id: 203, name: 'n.txt', path: 'n.txt', size: 2, isText: true, text: 'hi' }];
  data.startRename(data.localItems[0]);
  data.renameDraft = 'first.txt';
  data.commitRename();
  data.commitRename();             // the blur
  assert.equal(data.localItems[0].name, 'first.txt');
  assert.equal(data.localItems.length, 1);
});

test('a ref item cannot be renamed: its path is where it came from', () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  data.startRename(data.refItems[0]);
  assert.equal(data.renameId, null, 'the row offers no rename, and the call refuses one');
  assert.equal(data.refItems[0].path, 'lib/x.js');
});

test('renaming under an open reader re-labels it', async () => {
  reset();
  const it = { local: true, id: 204, name: 'n.txt', path: 'n.txt', size: 2, isText: true, text: 'hi' };
  store.stage = [it];
  await data.view(data.localItems[0]);
  await shown();
  assert.equal(data.reader.name, 'n.txt');
  data.startRename(data.localItems[0]);
  data.renameDraft = 'renamed.md';
  data.commitRename();
  assert.equal(data.reader.name, 'renamed.md');
  data.reader = null;
});

test('groups covers only refs; local items render on their own', () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'x.js' },
    { local: true, id: 91, name: 'n.txt', path: 'n.txt', size: 2, isText: true, text: 'hi' },
  ];
  assert.equal(data.groups.length, 1);
  assert.equal(data.groups[0].key, 'me/a');
  assert.equal(data.localItems.length, 1);
});

// ---- one deposit: refs via copyTo, local bytes via saveBytes/save --------

test('a deposit is ONE commit, refs and pasted files together', async () => {
  reset();
  calls.length = 0;
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 92, name: 'a.bin', path: 'a.bin', size: 2, isText: false, bytes: new Uint8Array([9, 9]) },
    { local: true, id: 93, name: 'note.txt', path: 'note.txt', size: 2, isText: true, text: 'yo' },
  ];
  data.destSpec = 'me/dest:pkg';

  await data.send();               // first tap arms
  assert.equal(calls.length, 0, 'arming writes nothing');
  await data.send();               // second tap deposits

  const commits = calls.filter(c => c.kind === 'commitFiles');
  assert.equal(commits.length, 1, 'three files, one commit');
  assert.equal(commits[0].repo, 'me/dest');
  assert.deepEqual(plain_(commits[0].files.map(f => f.path)),
    ['pkg/lib/x.js', 'pkg/a.bin', 'pkg/note.txt'],
    'refs keep their full path under the dir, locals their basename');
  assert.equal(atob(commits[0].files[2].content), 'yo', 'text rides as base64');
  assert.deepEqual([...atob(commits[0].files[1].content)].map(c => c.charCodeAt(0)), [9, 9],
    'bytes ride byte-exact');
  assert.ok(!calls.some(c => c.kind === 'save' || c.kind === 'saveBytes' || c.kind === 'copyTo'),
    'the per-file write paths are not used, which is what made a deposit N commits');
});

test('two refs of one repo stay separate groups, and each file is read at its own ref', async () => {
  reset();
  calls.length = 0;
  store.stage = [
    { repo: 'me/a', ref: 'main', path: 'x.md' },
    { repo: 'me/a', ref: 'dev', path: 'y.md' },
  ];
  assert.deepEqual(plain_(data.groups.map(g => g.key)), ['me/a@main', 'me/a@dev']);
  data.destSpec = 'me/dest:pkg';
  await data.send();               // arm
  await data.send();               // deposit
  const reads = calls.filter(c => c.kind === 'getRaw').map(c => c.ref + ':' + c.path);
  assert.deepEqual(reads.sort(), ['dev:y.md', 'main:x.md']);
});

test('a real deposit preserves empty repository, text and binary files beside nonempty files', async () => {
  reset();
  const previousGh = store.gh;
  const requests = [];
  // Exercise the transfer implementation, not FakeGH.commitFiles: the fake
  // accepted empty content even when the real writer rejected the deposit.
  class TransferGH extends FakeGH {
    async req(requestPath, opts = {}) {
      const body = opts.body ? JSON.parse(opts.body) : null;
      requests.push({ repo: this.repo, path: requestPath, method: opts.method || 'GET', body });
      if (this.repo === 'me/missing') throw Object.assign(new Error('404'), { status: 404 });
      if (requestPath.startsWith('contents/')) {
        const file = requestPath.slice('contents/'.length).split('?')[0];
        if (file === 'empty.txt') return { content: '', size: 0, sha: 'empty-source' };
        if (file === 'readme.txt') return { content: btoa('source text'), size: 11, sha: 'full-source' };
      }
      if (requestPath === 'git/blobs') {
        return { sha: 'blob-' + requests.filter(r => r.path === 'git/blobs').length };
      }
      if (requestPath === 'git/ref/heads/topic') return { object: { sha: 'head' } };
      if (requestPath === 'git/commits/head') return { tree: { sha: 'base-tree' } };
      if (requestPath === 'git/trees') return { sha: 'new-tree' };
      if (requestPath === 'git/commits') return { sha: 'c0ffee1234' };
      if (requestPath === 'git/refs/heads/topic' && opts.method === 'PATCH') return {};
      throw new Error('Unexpected transfer request: ' + requestPath);
    }
  }
  const { RealGH } = await import('./bootstrap.mjs');
  Object.assign(TransferGH, { path: RealGH.path, found: RealGH.found });
  Object.assign(TransferGH.prototype, { bytes: RealGH.prototype.bytes, readRef() { return this.ref; } });
  new Function('window', readFileSync(path.join(repoRoot, 'lib/gh-transfer.js'), 'utf8'))({ GH: TransferGH });
  try {
    store.gh = new TransferGH({ token: 't', repo: 'me/open' });
    store.stage = [
      { repo: 'me/a', ref: '', path: 'empty.txt' },
      { repo: 'me/a', ref: '', path: 'readme.txt' },
      { repo: 'me/missing', ref: '', path: 'gone.txt' },
      { local: true, id: 9401, name: 'local.txt', path: 'local.txt', size: 0, isText: true, text: '' },
      { local: true, id: 9402, name: 'local.bin', path: 'local.bin', size: 0, isText: false, bytes: new Uint8Array(0) },
      { local: true, id: 9403, name: 'note.txt', path: 'note.txt', size: 2, isText: true, text: 'yo' },
    ];
    data.destSpec = 'me/dest@topic:pkg';
    data.sendArmed = false;
    await data.send();
    assert.equal(requests.length, 0, 'the first tap only arms the deposit');
    await data.send();

    const blobs = requests.filter(r => r.path === 'git/blobs');
    assert.deepEqual(blobs.map(r => r.body), [
      { content: '', encoding: 'base64' },
      { content: btoa('source text'), encoding: 'base64' },
      { content: '', encoding: 'base64' },
      { content: '', encoding: 'base64' },
      { content: btoa('yo'), encoding: 'base64' },
    ], 'each readable file uploads its exact bytes, including all three empty files');
    const trees = requests.filter(r => r.path === 'git/trees');
    assert.equal(trees.length, 1);
    assert.deepEqual(trees[0].body, {
      base_tree: 'base-tree',
      tree: ['empty.txt', 'readme.txt', 'local.txt', 'local.bin', 'note.txt'].map((name, i) => ({
        path: 'pkg/' + name, mode: '100644', type: 'blob', sha: 'blob-' + (i + 1),
      })),
    }, 'the empty files stay in the destination tree while the unreadable source stays out');
    assert.equal(requests.filter(r => r.path === 'git/commits').length, 1, 'the five files share one commit');
    assert.equal(requests.filter(r => r.method === 'PATCH').length, 1, 'the destination branch advances once');
    assert.ok(requests.filter(r => r.method === 'POST' || r.method === 'PATCH').every(r => r.repo === 'me/dest'));
    assert.equal(data.sendStatus, '5/6 copied to me/dest:pkg in c0ffee1; not read: pkg/gone.txt');
  } finally {
    store.gh = previousGh;
    data.sendArmed = false;
  }
});

test('a source read that fails is reported and left out, and the rest still commit', async () => {
  reset();
  calls.length = 0;
  store.stage = [
    { repo: 'me/missing', ref: '', path: 'gone.js' },
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
  ];
  data.destSpec = 'me/dest:pkg';
  await data.send();
  await data.send();
  const commit = calls.find(c => c.kind === 'commitFiles');
  assert.deepEqual(plain_(commit.files.map(f => f.path)), ['pkg/lib/x.js'],
    'the unreadable file is out of the tree, not committed empty');
  assert.match(data.sendStatus, /^1\/2 copied/, 'the count is what landed, not what was staged');
});

test('nothing readable means no commit at all', async () => {
  reset();
  calls.length = 0;
  store.stage = [{ repo: 'me/missing', ref: '', path: 'gone.js' }];
  data.destSpec = 'me/dest:pkg';
  await data.send();
  await data.send();
  assert.ok(!calls.some(c => c.kind === 'commitFiles'), 'an empty tree is not a commit');
});

test('the commit message names the deposit and lists what is in it', async () => {
  reset();
  calls.length = 0;
  store.stage = [
    { local: true, id: 97, name: 'one.txt', path: 'one.txt', size: 1, isText: true, text: 'a' },
    { local: true, id: 98, name: 'two.txt', path: 'two.txt', size: 1, isText: true, text: 'b' },
  ];
  data.destSpec = 'me/dest:pkg';
  await data.send();
  await data.send();
  const msg = calls.find(c => c.kind === 'commitFiles').message;
  assert.equal(msg.split('\n')[0], 'Add 2 files to me/dest:pkg via Web Tools',
    'the trailer marks a write a person made by tapping, not the crawl');
  assert.match(msg, /- pkg\/one\.txt\n- pkg\/two\.txt/, 'the paths the per-file messages used to carry');
});

test('a long deposit caps the message body rather than writing a line per file', () => {
  const files = Array.from({ length: 25 }, (_, i) => ({ path: 'p/f' + i + '.txt' }));
  const msg = data.depositMessage(files, { repo: 'me/dest', dir: 'p' });
  const lines = msg.trim().split('\n');
  assert.equal(lines[0], 'Add 25 files to me/dest:p via Web Tools');
  assert.equal(lines.filter(l => l.startsWith('- ')).length, 21, '20 paths plus the tail');
  assert.equal(lines.at(-1), '- …and 5 more');
});

test('an empty dir deposits local files at the repo root', async () => {
  reset();
  calls.length = 0;
  store.stage = [{ local: true, id: 94, name: 'top.txt', path: 'top.txt', size: 1, isText: true, text: 'x' }];
  data.destSpec = 'me/dest';
  await data.send();               // arm
  await data.send();               // deposit
  const commit = calls.find(c => c.kind === 'commitFiles');
  assert.equal(commit.files[0].path, 'top.txt', 'no dir prefix at root');
});

test('a local-only stage still mints: the text rides the fragment, gzipped', async () => {
  reset();
  clipWrites.length = 0;
  store.stage = [{ local: true, id: 95, name: 'draft.html', path: 'draft.html',
                   size: 20, isText: true, text: '<!doctype html><p>hi' }];
  data.linkCopied = false;
  await data.copyLink();
  assert.equal(data.linkCopied, true, 'a paste is shareable, not a dead end');
  const url = clipWrites[0];
  assert.match(url, /#gz=/, 'no empty #stage= key when there are no refs');
  const back = await window.StageLink.decodeLocals(window.StageLink.parseLink(url).gz);
  assert.deepEqual(plain_(back), [{ name: 'draft.html', text: '<!doctype html><p>hi' }]);
});

// The precondition the app's boot route depends on. A link that is nothing but
// a paste resolves to ZERO items synchronously, because gzip decoding is async,
// so a route keying on items alone would send such a link to the estate while
// its file appeared in a view the reader was not looking at. The boot keys on
// the payload being PRESENT instead; this holds `read` to giving it that.
test('a gz-only link reads as no items, a live payload and its dest', async () => {
  const loc = {
    hash: '#gz=' + 'H4sIAAAA' + '&dest=' + encodeURIComponent('me/private@main:in/box'),
    search: '',
  };
  const link = window.StageLink.read(loc);
  assert.equal(link.items.length, 0, 'a paste has no refs to resolve');
  assert.ok(link.gz && link.gz.length, 'the payload survives the read, undecoded');
  assert.equal(link.dest, 'me/private@main:in/box', 'and the destination rides with it');
});

test('a local BINARY still cannot ride, and the refusal says which', async (t) => {
  reset();
  store.stage = [{ local: true, id: 96, name: 'a.bin', path: 'a.bin', size: 2,
                   isText: false, bytes: new Uint8Array([1, 2]) }];
  const said = [], realToast = Alpine.store('toast');
  t.after(() => Alpine.store('toast', realToast));
  Alpine.store('toast', (kind, msg) => said.push(msg));
  data.linkCopied = false;
  await data.copyLink();
  assert.equal(data.linkCopied, false);
  assert.match(said[0], /a local binary can't ride a link/);
});

test('refs and pasted text ride one link together', async () => {
  reset();
  clipWrites.length = 0;
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 97, name: 'note.md', path: 'note.md', size: 5, isText: true, text: '# hi' },
  ];
  await data.copyLink();
  const link = window.StageLink.parseLink(clipWrites[0]);
  assert.deepEqual(plain_(link.items), [{ repo: 'me/a', ref: '', path: 'lib/x.js' }]);
  const back = await window.StageLink.decodeLocals(link.gz);
  assert.deepEqual(plain_(back), [{ name: 'note.md', text: '# hi' }]);
});

test('a paste past the link budget reports the overflow instead of minting', async () => {
  // Incompressible by construction: a seeded LCG over a wide alphabet, so the
  // test measures the BUDGET rather than gzip's appetite for repetition. (A
  // first cut used i % 97, which gzip crushed to well under the cap.)
  // Park-Miller, because the obvious LCG is a trap in JS: seed * 1103515245
  // exceeds 2^53, so the sequence degenerates and gzip found 10:1 on it. This
  // multiplier keeps every product inside safe-integer range, and the result
  // actually resists compression, which is what the budget assertion needs.
  let seed = 12345;
  const noise = Array.from({ length: 40000 }, () => {
    seed = (seed * 48271) % 2147483647;
    return String.fromCharCode(33 + (seed % 94));
  }).join('');
  const big = [{ local: true, isText: true, name: 'big.txt', text: noise }];
  await assert.rejects(() => window.StageLink.encodeLocals(big), (e) => {
    assert.equal(e.overflow, true);
    assert.match(e.message, /over the \d+K a link can carry/);
    return true;
  });
});

test('loadRecent merges root repos newest-first, tagging each file with its repo', async () => {
  reset();
  store.repo = 'me/open';
  store.config = null;
  window.__app = { estateRepos: [{ repo: 'me/fav' }] };
  await data.loadRecent(true);
  delete window.__app;
  assert.deepEqual(plain_(data.recent.map(r => [r.repo, r.path])), [
    ['me/open', 'lib/new.js'],
    ['me/fav', 'docs/mid.md'],
    ['me/open', 'old.md'],
  ]);
});

test('toggleFile stages a file and unstages it on the second tap', () => {
  reset();
  const it = { repo: 'me/open', path: 'lib/new.js', date: '2026-07-18T10:00:00Z' };
  assert.equal(data.pathStaged(it), false);
  data.toggleFile(it);
  assert.deepEqual(plain_(data.refItems), [{ repo: 'me/open', ref: '', path: 'lib/new.js' }]);
  assert.equal(data.pathStaged(it), true);
  data.toggleFile(it);
  assert.equal(data.refItems.length, 0);
});

// ── Add: three panes ───────────────────────────────────────────────────────
// Browse, Recent, and Search share one corpus and one outcome but are not one
// question. They were briefly folded into a single query box; that put recent
// files in the same list as the repos you navigate, which reads as neither a
// place list nor an event list. Each pane now owns its own state and reads
// none of the others', and these hold that separation, plus the one thing the
// one-box build got right: Browse and Search share a tree cache.

test('Browse lists repos, then descends; never a recent file', async () => {
  reset();
  store.repo = 'me/open';
  store.config = null;
  window.__app = { estateRepos: [{ repo: 'me/fav' }] };
  await data.loadRecent(true);
  data.addTab = 'browse';
  data.addScope = null;

  const roots = plain_(data.addRows());
  assert.deepEqual(roots.map(r => r.repo), ['me/open', 'me/fav']);
  assert.equal(roots.every(r => r.kind === 'repo'), true,
    'no recent files mixed into the navigation list');

  data.trees = { 'me/open': { paths: ['lib/a.js', 'lib/deep/b.js', 'README.md'], truncated: false } };
  await data.enter('me/open', '', '');
  assert.deepEqual(plain_(data.addRows()).map(r => [r.kind, r.label]),
    [['dir', 'lib'], ['file', 'README.md']], 'folders before files');
  // One recursive read answers every level, so descending costs no more calls.
  await data.enter('me/open', '', 'lib');
  assert.deepEqual(plain_(data.addRows()).map(r => [r.kind, r.label]),
    [['dir', 'deep'], ['file', 'a.js']]);
  data.addUp(-1);
  assert.equal(data.addScope, null, 'the house crumb returns to the roots');

  data.trees = {}; data.addTab = 'recent';
  delete window.__app;
});

test('Recent lists the sweep and nothing else, filtered by its own badges', async () => {
  reset();
  store.repo = 'me/open';
  store.config = null;
  window.__app = { estateRepos: [{ repo: 'me/fav' }] };
  await data.loadRecent(true);
  data.addTab = 'recent';
  data.pillSel = '';

  const rows = plain_(data.addRows());
  assert.equal(rows.every(r => r.kind === 'file'), true, 'no repos to enter in here');
  assert.deepEqual(rows.map(r => r.path), ['lib/new.js', 'docs/mid.md', 'old.md']);

  assert.deepEqual(plain_(data.repoPills()), [{ repo: 'me/open', n: 2 }, { repo: 'me/fav', n: 1 }]);
  data.togglePill('me/fav');
  assert.deepEqual(plain_(data.addRows()).map(r => r.repo), ['me/fav'], 'single-select');
  data.togglePill('me/open');
  assert.deepEqual(plain_(data.addRows()).map(r => r.repo), ['me/open', 'me/open'], 'switches');
  data.togglePill('me/open');
  assert.equal(data.addRows().length, 3, 'tapping the selected badge returns to all');

  delete window.__app;
});

test('Search matches filename-contains across the trees, basename first', async () => {
  reset();
  data.addTab = 'search';
  data.trees = {
    'me/open': { paths: ['lib/x-alpha-y.js', 'docs/notes.md', 'src/alpha.js'], truncated: false },
  };
  store.repo = 'me/open';
  store.config = null;

  data.addQ = 'x';
  assert.equal(data.addRows().length, 0, 'under two characters, nothing is attempted');
  assert.match(data.addEmpty, /two characters/);

  data.addQ = 'alpha';
  assert.deepEqual(plain_(data.addRows()).map(r => r.path), ['src/alpha.js', 'lib/x-alpha-y.js'],
    'the basename-prefix hit outranks the one that merely contains it');
  assert.equal(data.addRows().every(r => r.kind === 'file'), true, 'files only');

  data.addQ = 'zzzzz';
  assert.equal(data.addEmpty, 'No matching files.');

  data.addQ = ''; data.trees = {}; data.addTab = 'recent';
});

test('a leading @ is eaten, not matched', () => {
  reset();
  data.addTab = 'search';
  data.trees = { 'me/open': { paths: ['lib/alpha.js'], truncated: false } };
  store.repo = 'me/open';
  store.config = null;
  // '@' is the sigil mention.js needs mid-prose; this field is already a path
  // finder, so matching it literally only ever produced an empty list.
  data.addQ = '@alpha';
  assert.equal(data.addQuery, 'alpha');
  assert.deepEqual(plain_(data.addRows()).map(r => r.path), ['lib/alpha.js']);
  data.addQ = ''; data.trees = {}; data.addTab = 'recent';
});

test('Browse and Search share one tree cache, so neither refetches the other\'s', async () => {
  reset();
  store.repo = 'me/open';
  store.config = null;
  window.__app = { estateRepos: [{ repo: 'me/fav' }] };
  data.trees = {};
  let reads = 0;
  githubReq = async () => { reads++; return { tree: [{ type: 'blob', path: 'a.js' }] }; };

  // Joined, not deep-equal: the array is built in the jsdom realm, so its
  // prototype is not this one's and deepStrictEqual fails on identity.
  assert.equal(data.addUnread().join(','), 'me/open,me/fav', 'nothing read yet');
  // Browsing one repo pays for it...
  await data.enter('me/open', '', '');
  assert.equal(data.addUnread().join(','), 'me/fav', 'and Search now owes only the rest');
  // ...and tapping Search reads what is left, not what is already in hand.
  await data.loadAllTrees();
  assert.equal(data.addUnread().join(','), '');
  await data.enter('me/fav', '', '');
  await data.loadAllTrees();
  assert.equal(reads, 2, 'one read for each repo, whichever pane asked first');

  githubReq = noRepo;
  data.addScope = null; data.trees = {}; data.addTab = 'recent';
  delete window.__app;
});

test('a repo whose tree could not be read says so, and is read again', async () => {
  reset();
  store.repo = 'me/open';
  store.config = null;
  window.__app = { estateRepos: [{ repo: 'me/fav' }] };
  data.trees = {}; data.addTab = 'browse';
  const failing = (status, message) => async () => { throw Object.assign(new Error(message), { status }); };
  try {
    githubReq = failing(0, 'Load failed');
    await data.enter('me/open', '', '');
    assert.equal(data.addEmpty, '', 'not "This folder is empty."');
    assert.equal(data.addErr, 'Could not read me/open: GitHub did not answer');
    data.addTab = 'search'; data.addQ = 'alpha';
    await data.loadAllTrees();
    assert.equal(data.addEmpty, '', 'not "No matching files."');
    assert.equal(data.addErr, 'Could not read me/open: GitHub did not answer\nCould not read me/fav: GitHub did not answer');

    githubReq = async () => ({ tree: [{ type: 'blob', path: 'lib/alpha.js' }] });
    await data.loadAllTrees();
    assert.equal(data.addErr, '');
    assert.equal(data.addRows().length, 2, 'both are read on the next try');

    // A repo with no commits answers 409, and that one is empty.
    data.trees = {}; data.addTab = 'browse';
    githubReq = failing(409, 'Git Repository is empty.');
    await data.enter('me/open', '', '');
    assert.equal(data.addErr, '');
    assert.equal(data.addEmpty, 'This folder is empty.');
  } finally {
    githubReq = noRepo;
    data.addQ = ''; data.addScope = null; data.trees = {}; data.treeErrs = {}; data.addTab = 'recent';
    delete window.__app;
  }
});

test('diffLines marks adds and dels around a trimmed common middle', () => {
  const rows = data.diffLines('a\nb\nc\nd', 'a\nB\nc\nd');
  assert.deepEqual(plain_(rows), [
    { t: 'ctx', line: 'a' },
    { t: 'del', line: 'b' },
    { t: 'add', line: 'B' },
    { t: 'ctx', line: 'c' },
    { t: 'ctx', line: 'd' },
  ]);
});

test('diffLines on identical text is all context', () => {
  const rows = data.diffLines('x\ny', 'x\ny');
  assert.ok(rows.every(r => r.t === 'ctx'));
  assert.equal(rows.length, 2);
});

test('runDiff resolves a local text item against a ref item', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 97, name: 'pasted.txt', path: 'pasted.txt', size: 4, isText: true, text: 'CONTENT me/a:lib/x.js\nextra' },
  ];
  data.diffA = 0; data.diffB = 1;
  await data.runDiff();
  assert.ok(data.diffRows, 'diff produced');
  assert.deepEqual(plain_(data.diffRows.filter(r => r.t !== 'ctx')), [{ t: 'add', line: 'extra' }]);
  assert.equal(data.diffStat, '+1 \u22120');
});

test('a staged file is compared, copied and prompted with its own indentation', async () => {
  reset();
  const text = 'def f():\n    if x:\n        return 1\n';
  const get = FakeGH.prototype.get;
  FakeGH.prototype.get = async () => ({ text });
  try {
    store.stage = [
      { repo: 'me/indent', ref: '', path: 'f.py' },
      { local: true, id: 610, name: 'f.py', isText: true, text },
      { local: true, id: 611, name: 'shot.png', isText: false, size: 2048 },
    ];
    data.diffA = 0; data.diffB = 1;
    await data.runDiff();
    assert.equal(data.diffStat, 'identical', 'before the bundle is built');
    await data.rebuild();
    await data.runDiff();
    assert.equal(data.diffStat, 'identical', 'and from its cache');
    assert.equal(data.bundleText, '// === me/indent:f.py ===\n' + text + '\n\n// === (local) f.py ===\n' + text
      + '\n\n// === (local) shot.png ===\n// (binary, ' + data.fmtSize(2048) + ', staged for copy)');
    clipWrites.length = 0;
    await data.copyPrompt('Check.', 0);
    assert.ok(clipWrites[0].includes(text), 'the review prompt carries the file as it is');
  } finally { FakeGH.prototype.get = get; }
});

test('a file that failed to load is not compared as if its error were its text', async () => {
  reset();
  store.stage = [
    { repo: 'me/missing', ref: '', path: 'a.md' },
    { local: true, id: 612, name: 'b.md', isText: true, text: 'b' },
  ];
  await data.ensureBundle();
  assert.match(data.bundleText, /^\/\/ === me\/missing:a\.md ===\n\/\/ Could not read me\/missing:a\.md: GitHub has no such file/);
  data.diffA = 0; data.diffB = 1;
  await data.runDiff();
  assert.equal(data.diffRows, null);
});

test('correspondence diff folds line endings for PowerShell and XAML display but keeps both raw texts', async () => {
  for (const [path, repository, submitted] of [
    ['Modules/Forms/Forms.psm1', 'function F {\n  1\n}\n', 'function F {\r\n  1\r\n}\r\n'],
    ['Forms/Bookmarks/Bookmarks.xaml', '<Window>\r\n  <TextBlock />\r\n</Window>\r\n', '<Window>\r  <TextBlock />\r</Window>\r'],
  ]) {
    reset();
    clipWrites.length = 0;
    const ref = { repo: 'me/a', ref: 'revision', path, correspondenceText: repository };
    const local = { local: true, id: 601, name: path.split('/').pop(), isText: true,
      text: submitted, correspondenceFor: data.itemKey(ref) };
    store.stage = [ref, local];
    data.diffA = 0; data.diffB = 1;
    await data.runDiff();
    assert.equal(data.diffStat, 'identical', path);
    assert.ok(data.diffRows.every(row => row.t === 'ctx'), path);
    assert.equal(data._diffTextA, repository, path);
    assert.equal(data._diffTextB, submitted, path);
    assert.equal(local.text, submitted, path);
    await data.copyPrompt('Check content.', 0);
    assert.ok(clipWrites[0].includes(submitted), 'review prompt retains raw ' + path);
    assert.equal(data.diffRows.map(row => row.line).join('\n'), repository.replace(/\r\n?/g, '\n'), path);
    assert.ok(!data.diffDump.includes('\r'), 'copyable displayed diff is normalized for ' + path);
  }
  reset();
  const ref = { repo: 'me/a', ref: 'revision', path: 'unrelated.ps1', correspondenceText: 'a\nb\n' };
  store.stage = [ref, { local: true, id: 602, name: 'other.ps1', isText: true, text: 'a\r\nb\r\n' }];
  data.diffA = 0; data.diffB = 1;
  await data.runDiff();
  assert.notEqual(data.diffStat, 'identical', 'ordinary Stage pairs still show raw line-ending differences');
});

test('diffHandoff builds the Diff page address from the staged pair', () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { repo: 'me/b', ref: 'feat/y', path: 'docs/z.md' },
  ];
  data.diffA = 0; data.diffB = 1;
  const u = new URL(data.diffHandoff);
  assert.match(u.pathname, /\/pages\/diff-tool\.html$/, 'points at the Diff page, which lives under pages/');
  assert.equal(u.searchParams.get('a'), 'me/a:lib/x.js');
  assert.equal(u.searchParams.get('b'), 'me/b@feat/y:docs/z.md');

  // Each side is the staged address, nothing more. The per-side ref override
  // is gone: the version diff (one path, two refs) belongs on the Diff page,
  // which takes an owner/repo[@ref]:path per side and browses for it, and this
  // handoff is how a staged pair gets there.
});

test('diffHandoff hides when either side is a local file', () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 98, name: 'pasted.txt', path: 'pasted.txt', size: 4, isText: true, text: 'hi' },
    { repo: 'me/b', ref: '', path: 'lib/x.js' },
  ];
  data.diffA = 0; data.diffB = 1;
  assert.equal(data.diffHandoff, '', 'a dropped file has no address to hand over');
  data.diffB = 2;
  assert.ok(data.diffHandoff, 'two repo items are handoffable');
});

test('whereFrom reads as repo short name, then the folder', () => {
  assert.equal(data.whereFrom({ repo: 'me/open', path: 'lib/alpineComponents/x.js' }), 'open · lib/alpineComponents');
  assert.equal(data.whereFrom({ repo: 'me/open', path: 'README.md' }), 'open');
});

// ---- Diff lens: A/B auto-pairing, dump, and the review-prompts copy -----

// The pair is where you are and what is next to it. min(i, n-2) is what keeps
// it valid at the end, so a diff is always available with two or more staged
// and the last position compares the last two rather than offering nothing.
test('the reader toggles into a diff over that pair, and back to the file', async () => {
  reset();
  store.stage = [
    { local: true, id: 401, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\ntwo\n' },
    { local: true, id: 402, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'one\nTWO\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.ok(data._rDeck, 'the reader is open');
  assert.equal(data._cmpDeck, null, 'and no comparison over it');

  await data.openCompare();
  await shown();
  assert.ok(data._cmpDeck, 'the comparison is a second deck, one level down');
  assert.ok(data._rDeck, 'and the reader is still open underneath it');
  assert.equal(data.diffA, 0);
  assert.equal(data.diffB, 1, 'the pair came from the position, not a select');
  assert.ok(data.diffRows, 'and it ran on the way in');
  assert.match(data.readerPairLabel(), /a\.md .* b\.md/);

  // THE WHOLE REASON THIS IS A LEVEL. Dismissing used to take the reader out of
  // the file as well, because the comparison shared the file's overlay and the
  // header's ✕ was the only obvious way out of it.
  data._cmpDeck.close();
  await shown();
  assert.equal(data._cmpDeck, null, 'backing out leaves the comparison');
  assert.ok(data._rDeck, 'and lands on the file, not outside it');
  assert.equal(data.reader.name, 'a.md');
  data.reader = null;
});

test('two taps open one comparison, not two stacked on each other', async () => {
  reset();
  store.stage = [
    { local: true, id: 441, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 442, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  // THE LAZY-LOAD PATH IS THE WHOLE TEST. With the kit already present
  // openCompare never awaits and runs to completion synchronously, so a second
  // call sees the handle and returns: the race cannot happen and a test written
  // against that realm passes whether the guard is there or not. So put the
  // page that fetches the kit back: swipeDeck missing, gh.load supplying it.
  const deck = window.swipeDeck;
  const stack = deck.stack;
  const before = stack.length;
  delete window.swipeDeck;
  const gh = window.gh;
  window.gh = { load: async () => { await new Promise(r => setTimeout(r, 10)); window.swipeDeck = deck; } };
  try {
    // Both fired before either resolves, which is what a double tap is.
    await Promise.all([data.openCompare(), data.openCompare()]);
    await shown();
    assert.equal(stack.length, before + 1, 'one level down, not two');
    data._cmpDeck.close();
    await shown();
    assert.equal(stack.length, before, 'and one back out returns to the file');
  } finally {
    window.swipeDeck = deck;
    if (gh === undefined) delete window.gh; else window.gh = gh;
  }
  data.reader = null;
});

test('backing out of the comparison lands where the walk got to', async () => {
  reset();
  store.stage = [
    { local: true, id: 411, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 412, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
    { local: true, id: 413, name: 'c.md', path: 'c.md', size: 6, isText: true, text: 'three\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();

  // Walk the comparisons, then leave. The kit's default would return the reader
  // to where they ENTERED; here parent and child index the same set, so the
  // walk has to carry.
  data._cmpDeck.deck.go(2);
  await shown();
  data._cmpDeck.close();
  await shown();
  assert.ok(data._rDeck, 'still reading');
  assert.equal(data.reader.name, 'c.md', 'on the file the comparison walked to');
  data.reader = null;
});

// ── The three views ─────────────────────────────────────────────────────────
//
// One alignment read three ways. The ops are diffed once and each view renders
// from them, which is what makes switching free and what makes the three agree.

const threeUp = async (view) => {
  reset();
  store.stage = [
    { local: true, id: 701, name: 'a.md', path: 'a.md', size: 0, isText: true,
      text: 'keep one\nthe quick brown fox\nkeep two\ndropped\n' },
    { local: true, id: 702, name: 'b.md', path: 'b.md', size: 0, isText: true,
      text: 'keep one\nthe quick red fox\nkeep two\n' },
  ];
  await shown();
  data.cmpView = view;
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();
  const el = data._cmpDeck.deck.track.children[0];
  return { el, text: el.textContent.replace(/\s+/g, ' ').trim() };
};

test('the picker offers three views and switching rebuilds without re-diffing', async () => {
  const { el } = await threeUp('unified');
  const tabs = [...el.querySelectorAll('[role="tab"]')].map(b => b.textContent.trim());
  assert.deepEqual(tabs, ['Unified', 'Split', 'Patch']);
  const ops = data._diffOps;
  assert.doesNotMatch(el.textContent, /@@ /);
  data.setCmpView('patch');
  await shown();
  assert.match(data._cmpDeck.deck.track.children[0].textContent, /@@ /, 'the slide is the patch now');
  data.reader = null;
});

test('unified is one column of tagged lines', async () => {
  const { text } = await threeUp('unified');
  assert.match(text, /- the quick brown fox/);
  assert.match(text, /\+ the quick red fox/);
  assert.match(text, /- dropped/);
  data.reader = null;
});

test('split pairs a changed line into one row, and marks the words inside it', async () => {
  const { el } = await threeUp('split');
  const grid = [...el.querySelectorAll('div')].find(d => d.className.includes('grid-cols-['));
  assert.ok(grid, 'a two-column grid is drawn');
  // Two cells per row, so the sides cannot slide out of step.
  assert.equal(grid.children.length % 2, 0);
  // The changed line is ONE row: its delete and its insert sit side by side.
  const cells = [...grid.children].map(c => c.textContent);
  const left = cells.findIndex(t => t.includes('brown'));
  assert.ok(left >= 0 && left % 2 === 0, 'the old line is on the left');
  assert.match(cells[left + 1], /red/, 'and its replacement is beside it, not below');
  // Word marks: only the word that moved is wrapped, not the whole line.
  const marks = [...grid.querySelectorAll('span')].filter(sp => sp.className.includes('bg-'));
  const marked = marks.map(m => m.textContent);
  assert.ok(marked.includes('brown'), 'the removed word is marked');
  assert.ok(marked.includes('red'), 'and the added one');
  assert.ok(!marked.includes('quick'), 'what did not move is left alone');
  data.reader = null;
});

test('a line with no counterpart leaves the other side blank rather than pairing', async () => {
  const { el } = await threeUp('split');
  const grid = [...el.querySelectorAll('div')].find(d => d.className.includes('grid-cols-['));
  const cells = [...grid.children];
  const at = cells.findIndex(c => c.textContent.includes('dropped'));
  assert.ok(at >= 0 && at % 2 === 0);
  assert.equal(cells[at + 1].textContent.trim(), '', 'nothing invented on the right');
  data.reader = null;
});

test('patch is a real unified diff, with hunk headers and file lines', async () => {
  const { text } = await threeUp('patch');
  assert.match(text, /--- a\/a\.md/);
  assert.match(text, /\+\+\+ b\/b\.md/);
  assert.match(text, /@@ -\d+,\d+ \+\d+,\d+ @@/);
  data.reader = null;
});

test('patch context is a control, and only Patch shows it', async () => {
  const { el } = await threeUp('patch');
  const labels = [...el.querySelectorAll('button')].map(b => b.textContent.trim());
  assert.ok(labels.includes('0') && labels.includes('3') && labels.includes('8') && labels.includes('all'),
    'the four steps are offered');

  // Tighter context drops the unchanged lines further from a change.
  data.setCmpContext(0);
  await shown();
  const at0 = data._cmpDeck.deck.track.children[0].textContent;
  data.setCmpContext(999);
  await shown();
  const atAll = data._cmpDeck.deck.track.children[0].textContent;
  assert.ok(atAll.length > at0.length, 'all-context carries more than none');
  assert.match(at0, /@@ /, 'and both are still real patches');
  assert.match(atAll, /@@ /);

  // The copy follows the control, so what you hand over is what you read.
  clipWrites.length = 0;
  await data.copyDiff();
  data.setCmpContext(0);
  await shown();
  await data.copyDiff();
  const [all, none] = clipWrites;
  assert.match(all, /^ keep one$/m);
  assert.doesNotMatch(none, /^ keep/m);

  data.setCmpView('unified');
  await shown();
  const unified = data._cmpDeck.deck.track.children[0].textContent;
  assert.doesNotMatch(unified, /Context/, 'no context control where it would change nothing');
  data.setCmpContext(3);
  data.reader = null;
});

test('copy hands over the patch in Patch view, and the tagged block otherwise', async () => {
  await threeUp('patch');
  clipWrites.length = 0;
  await data.copyDiff();
  assert.match(clipWrites.at(-1), /^--- a\/a\.md\n\+\+\+ b\/b\.md\n@@ /,
    'the real patch, which is the reason that view exists');

  data.setCmpView('unified');
  await shown();
  clipWrites.length = 0;
  await data.copyDiff();
  assert.match(clipWrites.at(-1), /^--- A: /, 'and the labeled block elsewhere');
  assert.doesNotMatch(clipWrites.at(-1), /@@ /);
  data.reader = null;
});

test('identical sides say so in Patch rather than drawing an empty box', async () => {
  reset();
  const same = 'one\ntwo\n';
  store.stage = [
    { local: true, id: 711, name: 'x.md', path: 'x.md', size: 0, isText: true, text: same },
    { local: true, id: 712, name: 'y.md', path: 'y.md', size: 0, isText: true, text: same },
  ];
  await shown();
  data.cmpView = 'patch';
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();
  assert.equal(data.diffPatch, '', 'no hunks to emit');
  assert.match(data._cmpDeck.deck.track.children[0].textContent, /identical/);
  data.reader = null;
});

test('closing the reader takes the comparison with it', async () => {
  reset();
  store.stage = [
    { local: true, id: 421, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 422, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();
  assert.ok(data._cmpDeck);

  data._rDeck.close();
  await shown();
  assert.equal(data._cmpDeck, null, 'no comparison left stranded over a closed reader');
  assert.equal(data._rDeck, null);
  assert.equal(data.reader, null);
});

test('the reader offers one way in, and no partner button for coming back', async () => {
  reset();
  store.stage = [
    { local: true, id: 431, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 432, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  const titles = data._rActions(0).map(a => a.title);
  assert.equal(titles.filter(t => /^Compare /.test(t)).length, 1);
  assert.equal(titles.filter(t => /^Back to/.test(t)).length, 0,
    'the way out of a level is the header chevron the kit draws');
  data.reader = null;
});

// THE THREE-SLIDE CASE, which two staged items cannot reach: readerPair
// clamps at the end, so with two everything pairs 0,1 and three concurrent
// builders agree by accident. With three they disagree, and the shared
// diffA/diffB/diffRows fields used to let the last builder win.
test('each diff slide holds its own pair, and the copy follows the reader', async () => {
  reset();
  store.stage = [
    { local: true, id: 541, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 542, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
    { local: true, id: 543, name: 'c.md', path: 'c.md', size: 6, isText: true, text: 'three\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  data.cmpView = 'unified';   // this test is about the PAIR, not the rendering
  await data.openCompare();
  await shown();

  const slides = () => [...data._cmpDeck.deck.track.children]
    .map(el => el.textContent.replace(/\s+/g, ' ').trim());

  // What the reader is on, and what every control outside the slide reads.
  assert.equal(data.diffA, 0);
  assert.equal(data.diffB, 1, 'the neighbour builders no longer win the pair');
  assert.match(data.diffDump, /--- A: \(local\) a\.md\n\+\+\+ B: \(local\) b\.md/,
    'so a copy names the pair the reader is looking at');

  // And the neighbour drew ITS pair, with its own rows rather than none or
  // someone else's under its heading.
  assert.match(slides()[1], /b\.md.*c\.md/, 'the bar names this slide\'s own pair');
  assert.match(slides()[1], /- two/, 'the neighbour ran its own compare');
  assert.match(slides()[1], /\+ three/);
  assert.doesNotMatch(slides()[1], /\+ two/, "and not the first pair's rows under its own name");

  // Stepping re-aims the controls, not only the rows. The slide is already
  // built, so nothing re-renders and only the publish can do this.
  data._cmpDeck.deck.go(1);
  await shown();
  assert.equal(data.diffA, 1);
  assert.equal(data.diffB, 2);
  assert.match(data.diffDump, /--- A: \(local\) b\.md\n\+\+\+ B: \(local\) c\.md/);
  data.reader = null;
});

// ── The compare picker ──────────────────────────────────────────────────────
//
// A is where you are; B is what you picked, and the neighbour when you have not.
// The positional rule this replaces could only express ADJACENT pairs, so on a
// stage of five "the first against the last" had no way to be said.

test('A is the file you are on, at every position including the last', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'x.js' },
    { repo: 'me/b', ref: '', path: 'y.js' },
    { repo: 'me/c', ref: '', path: 'z.js' },
  ];
  await tick();
  data.reader = { i: 0, name: 'x.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '0,1');
  data.reader = { i: 1, name: 'y.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '1,2');
  // The old rule slid the pair back to 1,2 here, so side A was the file BEFORE
  // the one on screen. A stays put now and B falls back to the previous file.
  data.reader = { i: 2, name: 'z.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '2,1');
  data.reader = null;
});

test('one staged item still pairs with nothing', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'x.js' }];
  await tick();
  data.reader = { i: 0, name: 'x.js', mode: 'file' };
  assert.equal(data.readerPair(), null);
  data.reader = null;
});

test('a pick reaches a file the adjacent rule never could', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'first.js' },
    { repo: 'me/b', ref: '', path: 'mid1.js' },
    { repo: 'me/c', ref: '', path: 'mid2.js' },
    { repo: 'me/d', ref: '', path: 'last.js' },
  ];
  await tick();
  data.reader = { i: 0, name: 'first.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '0,1', 'the default is still the neighbour');

  data.compareKey = data.itemKey(data.items[3]);
  assert.equal(data.readerPair().join(','), '0,3', 'the first against the last');
  assert.match(data.readerPairLabel(), /first\.js .+ last\.js/);
  data.compareKey = '';
  data.reader = null;
});

test('the pick follows the reader: A moves, B stays where it was pinned', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'x.js' },
    { repo: 'me/b', ref: '', path: 'y.js' },
    { repo: 'me/c', ref: '', path: 'z.js' },
  ];
  await tick();
  data.compareKey = data.itemKey(data.items[2]);
  data.reader = { i: 0, name: 'x.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '0,2');
  data.reader = { i: 1, name: 'y.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '1,2');
  // Standing on the pinned file is not a comparison, so the neighbour returns.
  data.reader = { i: 2, name: 'z.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '2,1');
  data.compareKey = '';
  data.reader = null;
});

test('the pick is held by key, so a reorder does not re-aim it', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'x.js' },
    { repo: 'me/b', ref: '', path: 'y.js' },
    { repo: 'me/c', ref: '', path: 'z.js' },
  ];
  await tick();
  data.compareKey = data.itemKey(data.items[2]);   // z.js
  data.reader = { i: 0, name: 'x.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '0,2');

  // z.js is now at index 1. An index-held pick would silently point at y.js.
  store.stage = [store.stage[0], store.stage[2], store.stage[1]];
  await tick();
  assert.equal(data.readerPair().join(','), '0,1');
  assert.equal(data.itemName(data.readerPair()[1]), 'z.js', 'still the file that was chosen');
  data.compareKey = '';
  data.reader = null;
});

test('a pick whose file leaves the stage is forgotten, not left dangling', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'x.js' },
    { repo: 'me/b', ref: '', path: 'y.js' },
    { repo: 'me/c', ref: '', path: 'z.js' },
  ];
  await tick();
  data.compareKey = data.itemKey(data.items[2]);
  data.reader = { i: 0, name: 'x.js', mode: 'file' };
  assert.equal(data.readerPair().join(','), '0,2');

  store.stage = store.stage.slice(0, 2);
  await tick();
  assert.equal(data.compareKey, '', 'the key goes, so the picker shows no choice');
  assert.equal(data.readerPair().join(','), '0,1', 'and the default takes over');
  data.reader = null;
});

test('the picker lists every other staged file, with where each came from', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: 'main', path: 'lib/dup.js' },
    { repo: 'me/b', ref: '', path: 'other/dup.js' },
    { local: true, id: 601, name: 'note.md', path: 'note.md', size: 4, isText: true, text: 'hi\n' },
  ];
  await tick();
  data.reader = { i: 0, name: 'lib/dup.js', mode: 'file' };
  const opts = plain_(data.compareOptions());
  assert.equal(opts.length, 2, 'the file you are on is not offered against itself');
  // Two staged files can share a NAME, so the origin is what tells them apart.
  assert.deepEqual(opts.map(o => o.label), ['dup.js', 'note.md']);
  assert.deepEqual(opts.map(o => o.note), ['me/b', 'local']);
  data.reader = null;
});

test('compareWith sets and clears the pick, and rebuilds the open deck', async () => {
  reset();
  store.stage = [
    { local: true, id: 611, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 612, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
    { local: true, id: 613, name: 'c.md', path: 'c.md', size: 6, isText: true, text: 'three\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();
  assert.equal(data.diffB, 1, 'opens on the neighbour');

  data.compareOpen = true;
  data.compareWith(data.itemKey(data.items[2]));
  await shown();
  assert.equal(data.compareOpen, false, 'choosing closes the list');
  assert.equal(data.diffB, 2, 'and the published pair follows the pick');
  assert.match(data.diffDump, /--- A: \(local\) a\.md\n\+\+\+ B: \(local\) c\.md/);
  assert.match(data.diffDump, /\+ three/, 'the rows are the picked pair\'s');

  data.compareWith('');
  await shown();
  assert.equal(data.diffB, 1, 'and clearing returns to the neighbour');
  data.reader = null;
});

test('closing the reader forgets the pick, since it was a reading choice', async () => {
  reset();
  store.stage = [
    { local: true, id: 621, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 622, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
    { local: true, id: 623, name: 'c.md', path: 'c.md', size: 6, isText: true, text: 'three\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  data.compareWith(data.itemKey(data.items[2]));
  await shown();
  assert.equal(data.compareIndex(), 2);

  data._rDeck.close();
  await shown();
  assert.equal(data.compareKey, '');
});

test('staging while reading keeps the pick, since that is not the reader leaving', async () => {
  reset();
  store.stage = [
    { local: true, id: 631, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\n' },
    { local: true, id: 632, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'two\n' },
    { local: true, id: 633, name: 'c.md', path: 'c.md', size: 6, isText: true, text: 'three\n' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  data.compareWith(data.itemKey(data.items[2]));
  await shown();

  // A drop goes through _rDrop and a rebuild, which must not be read as an exit.
  window.StageIntake.take({ text: 'arrived while reading' });
  await shown();
  assert.equal(data.itemName(data.compareIndex()), 'c.md', 'still comparing against what was chosen');
  data.reader = null;
});

// ── The subject channel: what the sidebar is told ───────────────────────────
//
// The reader covers the screen, and the FAB sidebar floats on top of it still
// aimed at whatever it was aimed at before. Announcing is what closes that gap:
// the drawer's Render tab names the staged file being READ, roots its path
// picker at that repo and ref, aims its github menu at that blob, and reads
// that ref's guide. The channel itself (which windows hear it, what is put
// back on the way out) belongs to kits/subject-channel.js and is tested there;
// what these hold is the stage's half of the contract.

const said = () => window.__tossSubject;

test('the reader says which staged file is on screen, and keeps saying it', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: 'dev', path: 'lib/x.js' },
    { repo: 'me/b', ref: '', path: 'docs/z.md' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(said().path, 'lib/x.js', 'on open, the file it opened on');
  assert.equal(said().repo, 'me/a');
  assert.equal(said().ref, 'dev', 'at the ref the item was staged from');
  assert.equal(said().route, 'stage',
    'route is what tells the sidebar this file is in a document, not a frame');
  assert.equal(said().via, undefined,
    'and the stage does not guess what app it is inside; the fab fills that in');

  data.readerStep(1);
  await shown();
  assert.equal(said().path, 'docs/z.md', 'and it follows the reader');
  assert.equal(said().ref, 'main', 'a staged item with no ref reads at the default');
  data.reader = null;
});

// The one field a deck announces and the stage does not, and the reason is not
// tidiness: `base` is what raises the drawer's compare bar, whose pick travels
// back on __compareRef for the CARDS to read. This reader owns its comparison
// and reads no such global, so a base would hang a second compare control in
// the drawer that changes nothing on screen.
test('the stage announces no base, since it owns its own comparison', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { repo: 'me/a', ref: 'dev', path: 'lib/x.js' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(said().base, undefined);
  assert.equal(said().baseName, undefined);

  await data.openCompare();
  await shown();
  assert.equal(said().base, undefined, 'not even with a comparison actually open');
  assert.equal(said().path, 'lib/x.js', 'which announces side A, the position');
  data.reader = null;
});

test('a local item says so rather than staying silent', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 701, name: 'pasted.txt', path: 'pasted.txt', size: 2, isText: true, text: 'hi\n' },
  ];
  await shown();
  await data.view(data.items[1]);
  await shown();
  // The drawer's own branch for this folds away the ref bar and the path
  // picker and names what is being read. Silence would instead leave it
  // describing the app, so stepping off a repo file onto a pasted one
  // would watch the sidebar keep naming the file just left.
  assert.equal(said().local, true);
  assert.equal(said().label, 'pasted.txt');
  assert.equal(said().repo, undefined, 'a paste has no address to offer');
  assert.equal(said().route, 'stage');
  data.reader = null;
});

test('leaving puts back the subject that was there before', async () => {
  reset();
  // The app can itself be running inside a toss, so the global is borrowed.
  const held = { repo: 'me/tools', ref: 'main', path: 'pages/app.html' };
  window.__tossSubject = held;
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(said().path, 'lib/x.js');

  data._rDeck.close();
  await shown();
  assert.equal(window.__tossSubject, held, 'returned, not cleared');
  window.__tossSubject = null;
  data.reader = null;
});

// The claim behind ONE CHANNEL FOR THE READER'S WHOLE LIFE. A deck rebuilt
// around a changed set fires the same onClose the reader's own ✕ does, and a
// channel closed and reopened there would snapshot its own announcement as the
// thing to put back: leaving would then restore the file you were reading.
test('staging while reading does not hand the subject back to itself', async () => {
  reset();
  const held = { repo: 'me/tools', ref: 'main', path: 'pages/app.html' };
  window.__tossSubject = held;
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();
  const chan = data._rChan;

  window.StageIntake.take({ text: 'arrived while reading' });
  await shown();
  assert.equal(data._rChan, chan, 'the same channel spans the rebuild');
  assert.equal(said().path, 'lib/x.js', 'still naming what is on screen');

  data._rDeck.close();
  await shown();
  assert.equal(window.__tossSubject, held, 'and the page gets its own subject back');
  window.__tossSubject = null;
  data.reader = null;
});

test('the comparison walk keeps the sidebar following side A', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'one.md' },
    { repo: 'me/a', ref: '', path: 'two.md' },
    { repo: 'me/a', ref: '', path: 'three.md' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  await data.openCompare();
  await shown();
  assert.equal(said().path, 'one.md');
  data._cmpDeck.deck.go(2);
  await shown();
  assert.equal(said().path, 'three.md', 'the comparison walks the same set one lens down');
  data.reader = null;
});

// THE DOOR TO THE SIDEBAR IS GONE here too (2026-10-21), as from
// kits/file-deck.js: the reader still announces, so the floating button's
// sidebar opens on the file being read.
test('no door to the sidebar on the reader header, and it still announces', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(data._rActions(0).find(a => a.icon === 'ph-sidebar-simple'), undefined,
    'the header carries the file\'s controls and nothing else');
  assert.equal(said()?.path, 'lib/x.js', 'and the sidebar is still aimed at the file');
  data.reader = null;
});

// ── Re-addressing, rather than being navigated away from ────────────────────
//
// The sidebar's ref bar renders a file at another ref by LEAVING for the
// renderer, which over a hand-assembled set would drop all of it. The stage
// answers in its own verb instead: stage that version and read it.

test('the ref bar stages the version it names and lands the reader on it', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();

  assert.equal(window.__deckNavigate({ repo: 'me/a', ref: 'dev', path: 'lib/x.js' }), true,
    'handled here, so the fab does not navigate');
  await shown();
  assert.equal(data.items.length, 2, 'the other version joined the set');
  assert.equal(data.items[1].ref, 'dev');
  assert.equal(data.reader.i, 1, 'and the reader is on it');
  assert.equal(said().ref, 'dev', 'which the sidebar hears');
  // Nothing was removed, so what was being read is one swipe away and a
  // comparison of the two is one tap away.
  assert.equal(data.items[0].ref, '');
  data.reader = null;
});

test('asking twice seeks rather than staging a duplicate', async () => {
  reset();
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { repo: 'me/a', ref: 'dev', path: 'lib/x.js' },
  ];
  await shown();
  await data.view(data.items[0]);
  await shown();
  window.__deckNavigate({ repo: 'me/a', ref: 'dev', path: 'lib/x.js' });
  await shown();
  assert.equal(data.items.length, 2, 'grab dedupes by key');
  assert.equal(data.reader.i, 1, 'and the reader still lands on it');
  data.reader = null;
});

test('a spec with no address is refused, so the fab makes the trip itself', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(window.__deckNavigate(null), false);
  assert.equal(window.__deckNavigate({ path: 'lib/x.js' }), false, 'a path with no repo is not an address');
  assert.equal(data.items.length, 1, 'and nothing was staged on the way');
  data.reader = null;
});

test('the handle is put back when the reader leaves', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'lib/x.js' }];
  await shown();
  await data.view(data.items[0]);
  await shown();
  assert.equal(typeof window.__deckNavigate, 'function');
  data._rDeck.close();
  await shown();
  assert.equal(window.__deckNavigate, null, 'a closed reader cannot show anything');
  data.reader = null;
});

test('no intake takes a position any more: everything appends', async () => {
  reset();
  window.StageIntake.take({ text: 'first' });
  window.StageIntake.take({ text: 'second' });
  assert.deepEqual(plain_(data.items.map(it => it.text)), ['first', 'second']);
});

test('diffLabel names the item\'s own ref, or "default"', () => {
  assert.equal(data.diffLabel({ repo: 'me/a', ref: 'dev', path: 'x.js' }), 'me/a@dev:x.js');
  assert.equal(data.diffLabel({ repo: 'me/a', ref: '', path: 'x.js' }), 'me/a@default:x.js');
  assert.equal(data.diffLabel({ local: true, name: 'pasted.txt' }), '(local) pasted.txt');
});

// No control constructs a pair. The Diff lens's selects and "ref" boxes read
// as "type two refs to build one"; the boxes are gone, the selects are gone,
// and the two ways a pair arises are the reader's position (above) and a
// staged address. Nothing types a ref anywhere.
test('nothing in the stage asks for a ref to be typed', async () => {
  assert.equal('diffARef' in data, false);
  assert.equal('diffBRef' in data, false);
  assert.equal('outTab' in data, false, 'and no lens strip picks between them');
  // Every field the stage draws, the closed panels' included.
  reset();
  store.stage = [{ repo: 'me/a', ref: 'main', path: 'x.js' }, { repo: 'me/a', ref: 'dev', path: 'x.js' }];
  await data.view(data.items[0]);
  await shown();
  const within = (el) => [...el.querySelectorAll('input:not([type=checkbox]), select'),
    ...[...el.querySelectorAll('template')].flatMap(t => within(t.content))];
  const fields = [data.$root, data._rDeck.el].flatMap(within);
  assert.ok(fields.length > 3);
  const about = (el) => [...el.attributes].map(a => a.value).join(' ');
  assert.deepEqual(fields.map(about).filter(s => /\brefs?\b|Ref\b|branch/i.test(s)), []);
});

test('a version diff is two staged addresses, not a typed ref', () => {
  reset();
  // What the ref boxes were for, said the way the stage already says it: the
  // same path twice at two refs are two different addresses, so both stage.
  store.stage = [
    { repo: 'me/a', ref: 'main', path: 'x.js' },
    { repo: 'me/a', ref: 'dev', path: 'x.js' },
  ];
  assert.equal(data.items.length, 2, 'the same path at two refs is two items');
  data.diffA = 0; data.diffB = 1;
  assert.equal(new URL(data.diffHandoff).searchParams.get('a'), 'me/a@main:x.js');
  assert.equal(new URL(data.diffHandoff).searchParams.get('b'), 'me/a@dev:x.js');
});

test('diffDump renders a labeled header over the tagged rows', () => {
  reset();
  data.diffRows = [{ t: 'ctx', line: 'a' }, { t: 'del', line: 'b' }, { t: 'add', line: 'B' }];
  store.stage = [{ repo: 'me/a', ref: 'main', path: 'x.js' }, { repo: 'me/a', ref: 'dev', path: 'x.js' }];
  data.diffA = 0; data.diffB = 1;
  assert.equal(data.diffDump,
    '--- A: me/a@main:x.js\n+++ B: me/a@dev:x.js\n\n  a\n- b\n+ B');
});

test('diffPrompts is the fixed general-review list, label + ask', () => {
  const prompts = data.diffPrompts;
  assert.ok(prompts.length >= 5);
  assert.ok(prompts.every(p => p.label && p.ask));
  assert.ok(prompts.some(p => p.label === 'Tighten it'));
});

test('copyDiff copies the diff dump and flips diffCopied', async () => {
  reset();
  clipWrites.length = 0;
  data.diffRows = [{ t: 'add', line: 'x' }];
  store.stage = [{ repo: 'me/a', ref: '', path: 'f.js' }, { repo: 'me/b', ref: '', path: 'f.js' }];
  data.diffA = 0; data.diffB = 1;
  await data.copyDiff();
  assert.equal(clipWrites.length, 1);
  assert.match(clipWrites[0], /^--- A: me\/a@default:f.js/);
  assert.equal(data.diffCopied, true);
});

test('invalidateDiff drops a shown diff so a stale copy can\'t mismatch the selection', () => {
  reset();
  data.diffRows = [{ t: 'add', line: 'x' }];
  data._diffTextA = 'old A'; data._diffTextB = 'old B'; data.diffStat = '+1 −0';
  data.invalidateDiff();
  assert.equal(data.diffRows, null, 'rows cleared');
  assert.equal(data._diffTextA, '', 'stored A text cleared');
  assert.equal(data._diffTextB, '', 'stored B text cleared');
  assert.equal(data.diffStat, '', 'stat cleared');
});

test('removing a staged item clamps an out-of-range pair and clears the stale diff', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: '', path: 'x.js' }, { repo: 'me/b', ref: '', path: 'y.js' }];
  await tick();
  data.diffA = 0; data.diffB = 1;
  data.diffRows = [{ t: 'ctx', line: 'z' }];
  store.stage = [{ repo: 'me/a', ref: '', path: 'x.js' }];  // drop the B item
  await tick();
  assert.equal(data.diffB, 0, 'B clamped back into range');
  assert.equal(data.diffRows, null, 'the stale diff was dropped');
});

// ---- link commentary: prompts= carries bespoke review asks ---------------

test('mint round-trips refs and prompts; parse stays refs-only', () => {
  const StageLink = window.StageLink;
  const refs = [{ repo: 'me/a', ref: 'dev', path: 'x.md' }];
  const prompts = [{ label: 'Check the FTE count', ask: 'Did the FTE number stay consistent A to B?' }];
  const url = StageLink.mint(refs, 'https://h/p', prompts);
  assert.match(url, /#stage=me\/a@dev:x\.md&prompts=/);
  const link = StageLink.parseLink(url);
  assert.deepEqual(plain_(link.items), refs);
  assert.deepEqual(plain_(link.prompts), prompts);
  assert.deepEqual(plain_(StageLink.parse(url)), refs, 'bare parse ignores prompts');
});

test('mint omits the prompts param when there is no commentary', () => {
  const url = window.StageLink.mint([{ repo: 'me/a', ref: '', path: 'x' }], 'https://h/p');
  assert.ok(!url.includes('&prompts='), 'no empty prompts param');
});

test('mint/parseLink round-trip the diff mode, and legacy array opts still work', () => {
  const StageLink = window.StageLink;
  const refs = [{ repo: 'me/a', ref: '', path: 'x' }];
  const url = StageLink.mint(refs, 'https://h/p', { mode: 'diff' });
  assert.match(url, /&mode=diff$/);
  assert.equal(StageLink.parseLink(url).mode, 'diff');
  assert.equal(StageLink.parseLink(StageLink.mint(refs, 'https://h/p')).mode, '', 'no mode by default');
  // legacy signature: third arg is a bare prompts array
  const legacy = StageLink.mint(refs, 'https://h/p', [{ label: 'x', ask: 'y' }]);
  assert.match(legacy, /&prompts=/);
  assert.ok(!legacy.includes('&mode='), 'array opts carry no mode');
});

test('StageLink.read: hash wins, query is the fallback (tossed / deep-link form)', () => {
  const StageLink = window.StageLink;
  const spec = 'me/a@main:x.md;me/a@dev:x.md';
  const enc = StageLink.encodePrompts([{ label: 'x', ask: 'y' }]);
  // hash form
  let r = StageLink.read({ hash: '#stage=' + spec + '&mode=diff', search: '' });
  assert.equal(plain_(r.items).length, 2);
  assert.equal(r.mode, 'diff');
  // query fallback when the hash carries no stage
  r = StageLink.read({ hash: '', search: '?view=stage&stage=' + spec + '&prompts=' + enc + '&mode=diff' });
  assert.equal(plain_(r.items).length, 2);
  assert.equal(r.mode, 'diff');
  assert.deepEqual(plain_(r.prompts), [{ label: 'x', ask: 'y' }]);
  // hash wins when both are present
  r = StageLink.read({ hash: '#stage=me/z@main:only.md', search: '?stage=' + spec });
  assert.equal(plain_(r.items).length, 1);
  assert.equal(plain_(r.items)[0].repo, 'me/z');
});

test('StageLink.read: an empty #stage= falls back to a populated ?stage=', () => {
  // The 2026-08-02 decision that moved read() onto lib/kits/url-params.js: absent
  // and empty are both misses, so a truncated link that kept the fragment key
  // but lost its value takes the query instead of staging nothing. The three
  // keys still travel together: prompts and mode come from the query source
  // with the stage, never mixed across sources.
  const StageLink = window.StageLink;
  const enc = StageLink.encodePrompts([{ label: 'q', ask: 'from query' }]);
  const r = StageLink.read({ hash: '#stage=', search: '?stage=me/q@main:b.md&prompts=' + enc + '&mode=diff' });
  assert.equal(plain_(r.items).length, 1);
  assert.equal(plain_(r.items)[0].path, 'b.md');
  assert.equal(r.mode, 'diff');
  assert.deepEqual(plain_(r.prompts), [{ label: 'q', ask: 'from query' }]);
  // A fragment stage never picks up stray query prompts: same-source rule.
  const mixed = StageLink.read({ hash: '#stage=me/z@main:only.md', search: '?prompts=' + enc });
  assert.equal(plain_(mixed.items).length, 1);
  assert.deepEqual(plain_(mixed.prompts), [], 'fragment source does not borrow query prompts');
});

test('decodePrompts drops malformed entries and bad payloads', () => {
  const StageLink = window.StageLink;
  assert.deepEqual(plain_(StageLink.decodePrompts('')), []);
  assert.deepEqual(plain_(StageLink.decodePrompts('not-base64-@@@')), []);
  const enc = StageLink.encodePrompts([{ label: 'ok', ask: 'a' }, { label: '', ask: 'no label' }, { label: 'no ask' }]);
  assert.deepEqual(plain_(StageLink.decodePrompts(enc)), [{ label: 'ok', ask: 'a' }], 'only complete {label,ask} survive');
});

// ── A read link hands over a file to copy ──────────────────────────────────
//
// `mode=read` is the handoff of something to READ, usually a script carried
// whole in `#gz=`: it opens on the file rather than on Out, and the reader's
// Copy gives the text back exactly as it was carried.

test('mint/parseLink round-trip the read mode, and an unknown mode is dropped', () => {
  const StageLink = window.StageLink;
  const refs = [{ repo: 'me/a', ref: '', path: 'x.ps1' }];
  const url = StageLink.mint(refs, 'https://h/p', { mode: 'read' });
  assert.match(url, /&mode=read$/);
  assert.equal(StageLink.parseLink(url).mode, 'read');
  assert.equal(StageLink.parseLink('#stage=me/a:x.ps1&mode=play').mode, '',
    'a mode the grammar does not name is ignored rather than trusted');
  assert.ok(!StageLink.mint(refs, 'https://h/p', { mode: 'play' }).includes('&mode='));
  assert.deepEqual(plain_(StageLink.MODES), ['diff', 'read']);
});

// A link opens its reader once: closed, it stays shut when the set grows.
const staysShut = async () => {
  data._rDeck.close();
  await shown();
  assert.equal(data._rDeck, null);
  store.stage = [...store.stage, { local: true, id: 399, name: 'later.md', isText: true, text: 'x' }];
  await shown();
  assert.equal(data._rDeck, null, 'the link opened its reader a second time');
};

test('a read-mode link opens the reader on its first file, once', async () => {
  reset();
  // Flush the emptied stage first: the opener watches the item COUNT, and a
  // test before this one can leave one item staged, so emptying and staging
  // one in the same tick reads as no change and never fires.
  await shown();
  data.linkMode = 'read';
  data._autoDiffed = false;
  store.stage = [
    { local: true, id: 311, name: 'Do-Thing.ps1', path: 'Do-Thing.ps1', size: 9, isText: true, text: 'Write-Host 1\n' },
  ];
  await shown();
  assert.ok(data._rDeck, 'the reader opens without a tap');
  assert.equal(data.reader.i, 0, 'on the first file');
  assert.equal(data._cmpDeck, null, 'and compares nothing, since one file is not a pair');
  await staysShut();
  data.linkMode = '';
  data.reader = null;
});

test('the reader copies the file it was given, not the text it shows', async (t) => {
  reset();
  const copied = [];
  const said = [];
  const realToast = Alpine.store('toast');
  const realIo = window.io;
  t.after(() => { window.io = realIo; Alpine.store('toast', realToast); });
  window.io = { copy: async (t) => { copied.push(t); return true; } };
  Alpine.store('toast', (kind, msg) => said.push(msg));
  // Four-space indentation is what the screen halves (fmt), so it is the case
  // where copying the viewer's content would have changed the script.
  const text = "if ($x) {\n    Write-Host '    four spaces inside'\n}\n";
  store.stage = [{ local: true, id: 312, name: 'Indent.ps1', path: 'Indent.ps1', size: text.length, isText: true, text }];
  await data.readerAt(0);
  await shown();
  assert.notEqual(readerViewer(0).content, text, 'the screen shows its own spacing');
  const copy = data._rActions(0).find(a => a.icon === 'ph-copy');
  assert.ok(copy, 'the header offers Copy');
  await copy.onClick();
  assert.deepEqual(plain_(copied), [text], 'and Copy hands back the file byte for byte');
  assert.match(said[0] || '', /^Copied Indent\.ps1$/);
});

test('stage-link mints a #gz= read link the stage decodes, and refuses what will not ride', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'stage-link-'));
  const cli = path.join(repoRoot, 'node', 'stage-link.mjs');
  const run = (...args) => execFileSync(process.execPath, [cli, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  try {
    const a = path.join(dir, 'Do-Thing.ps1');
    const b = path.join(dir, 'Notes.md');
    writeFileSync(a, '﻿$x = 1\r\n    Write-Host $x\r\n');
    writeFileSync(b, '# Notes\n');
    const url = run(a, b);
    assert.ok(url.startsWith('https://mehrlander.github.io/web-tools/app/#gz='));
    const lk = window.StageLink.parseLink(url.slice(url.indexOf('#')));
    assert.equal(lk.mode, 'read');
    const items = await window.StageLink.decodeLocals(lk.gz);
    assert.deepEqual(plain_(items), [
      { name: 'Do-Thing.ps1', text: '$x = 1\r\n    Write-Host $x\r\n' },
      { name: 'Notes.md', text: '# Notes\n' },
    ], 'named by file, the BOM dropped and every other byte kept, CRLF included');
    assert.match(run(a, b, '--diff'), /&mode=diff$/);
    assert.throws(() => run(a, '--diff'), /needs two files/);
    const bin = path.join(dir, 'latin.ps1');
    writeFileSync(bin, Buffer.from([0x63, 0x61, 0x66, 0xe9]));
    assert.throws(() => run(bin), /is not UTF-8 text/);
    const big = path.join(dir, 'big.txt');
    writeFileSync(big, Array.from({ length: 4000 }, () => createHash('sha256').update(String(Math.random())).digest('hex')).join('\n'));
    assert.throws(() => run(big), /over the 24K a link can carry/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a diff-mode link opens the reader on its diff, once', async () => {
  reset();
  data.reader = null;
  data.linkMode = 'diff';
  data._autoDiffed = false;
  store.stage = [
    { local: true, id: 301, name: 'a.md', path: 'a.md', size: 4, isText: true, text: 'one\ntwo\n' },
    { local: true, id: 302, name: 'b.md', path: 'b.md', size: 4, isText: true, text: 'one\nTWO\nthree\n' },
  ];
  await shown();
  // The link's intent is "look at this comparison", so it puts the reader in
  // front of one rather than selecting a control on the page.
  assert.ok(data._rDeck, 'the reader opens');
  assert.ok(data._cmpDeck, 'with the comparison drilled over it');
  assert.ok(data.diffRows, 'and it ran without a click');
  await staysShut();
  data.linkMode = '';
  data.reader = null;
});

// ── The link carries the reading, not just the refs ────────────────────────
//
// A `mode=diff` link used to reopen the recipient on the DEFAULT pair in the
// DEFAULT view, so a link sent while looking at "first against last, as a
// patch" showed them "first against second, split". The refs were right and the
// thing being pointed at was not.

test('mint round-trips the compare pick and the view', () => {
  const refs = [{ repo: 'me/a', ref: 'main', path: 'first.md' },
                { repo: 'me/a', ref: 'main', path: 'last.md' }];
  const url = window.StageLink.mint(refs, 'https://h/app/',
    { mode: 'diff', cmp: 'me/a@main:last.md', view: 'patch' });
  // The address stays readable: a person can see what it points at.
  assert.match(url, /&cmp=me\/a@main:last\.md/);
  assert.match(url, /&view=patch/);
  const back = window.StageLink.parseLink(url.split('#')[1]);
  assert.equal(back.cmp, 'me/a@main:last.md');
  assert.equal(back.view, 'patch');
  assert.equal(back.mode, 'diff');
});

test('a local pick cannot ride, since its key is an in-page id', () => {
  const refs = [{ repo: 'me/a', ref: '', path: 'x.md' }];
  assert.doesNotMatch(window.StageLink.mint(refs, '', { cmp: 'local:7' }), /cmp=/);
});

test('a view the picker does not offer is refused rather than carried', () => {
  const refs = [{ repo: 'me/a', ref: '', path: 'x.md' }];
  assert.doesNotMatch(window.StageLink.mint(refs, '', { view: 'wat' }), /view=/);
  assert.equal(window.StageLink.parseLink('#stage=me/a:x.md&view=wat').view, '');
});

test('the grammar and the picker read one list, so neither can grow alone', () => {
  reset();
  assert.deepEqual(plain_(data.cmpViews.map(v => v.key)), plain_(window.StageLink.VIEWS));
});

test('read takes the reading from the query too, when a context ate the hash', () => {
  const r = window.StageLink.read({
    hash: '',
    search: '?stage=me/a@main:first.md,last.md&mode=diff&cmp=me/a@main:last.md&view=split',
  });
  assert.equal(r.items.length, 2);
  assert.equal(r.cmp, 'me/a@main:last.md');
  assert.equal(r.view, 'split');
});

// The stage as a link opens it: a second one on the page, read from the address.
async function openedAt(t, address) {
  const { pathname, search, hash } = window.location;
  window.history.replaceState(null, '', pathname + address);
  t.after(() => window.history.replaceState(null, '', pathname + search + hash));
  const at = await mount(window, 'stager()');
  t.after(at.done);
  return at.data;
}

test('an opening link applies its view at once and its pick when the item lands', async (t) => {
  reset();
  const at = await openedAt(t, '#stage=me/a:first.md,me/a:last.md&cmp=me/a:last.md&view=patch');
  assert.equal(at.cmpView, 'patch', 'the view needs no set to resolve against');
  assert.equal(at.compareKey, '', 'and the pick waits for its item');

  store.stage = [{ repo: 'me/a', ref: '', path: 'first.md' },
                 { repo: 'me/a', ref: '', path: 'last.md' }];
  await tick(2);
  assert.equal(at.compareKey, 'me/a:last.md', 'taken once the item is staged');
  assert.equal(at._linkCmp, '', 'and forgotten, so a later removal falls back');
});

test('a pick naming something the link did not carry never resolves', async () => {
  reset();
  data._linkCmp = 'me/a:absent.md';
  store.stage = [{ repo: 'me/a', ref: '', path: 'first.md' },
                 { repo: 'me/a', ref: '', path: 'last.md' }];
  await tick(2);
  assert.equal(data.compareKey, '', 'no pick');
  data.reader = { i: 0, name: 'first.md' };
  assert.equal(data.readerPair().join(','), '0,1', 'so the neighbour default stands');
  data.reader = null;
  data._linkCmp = '';
});

test('copyLink carries the reading back out', async () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: 'main', path: 'first.md' },
                 { repo: 'me/a', ref: 'main', path: 'mid.md' },
                 { repo: 'me/a', ref: 'main', path: 'last.md' }];
  await tick(2);
  data.cmpView = 'patch';
  clipWrites.length = 0;
  await data.copyLink();
  assert.doesNotMatch(clipWrites.at(-1), /mode=/, 'nothing has been compared yet');
  // The second file against the last, and the reader closed again.
  await data.readerAt(1, 'diff');
  await until(() => data._cmpDeck?.deck.active() === 1, 'the comparison opened on the second file');
  data.compareWith(data.itemKey(data.items[2]));
  await until(() => data._cmpDiffs[1]?.rows, 'the comparison');
  data._cmpDrop(); data._rDrop();
  await data.copyLink();
  const url = clipWrites.at(-1);
  assert.match(url, /#stage=me\/a@main:mid\.md,last\.md,first\.md&mode=diff/, 'the pair leads, since a diff link opens on the first file');
  assert.match(url, /&cmp=me\/a@main:last\.md/);
  assert.match(url, /&view=patch/);
});

test('diffPrompts shows link-carried bespoke asks first, then the fixed set', () => {
  reset();
  data.linkPrompts = [{ label: 'Fund split', ask: 'Verify 70/30.' }];
  const prompts = data.diffPrompts;
  assert.equal(prompts[0].label, 'Fund split');
  assert.equal(prompts[0].bespoke, true);
  assert.ok(prompts.some(p => p.label === 'Tighten it' && p.bespoke === false), 'fixed set still present');
  assert.equal(prompts.length, 1 + 6);
  data.linkPrompts = [];
});

test('copyLink carries the bespoke prompts back into the minted link', async () => {
  reset();
  clipWrites.length = 0;
  store.stage = [{ repo: 'me/a', ref: '', path: 'x.md' }];
  data.linkPrompts = [{ label: 'Tone', ask: 'Did the tone drift?' }];
  await data.copyLink();
  assert.equal(clipWrites.length, 1);
  assert.match(clipWrites[0], /&prompts=/);
  assert.deepEqual(plain_(window.StageLink.parseLink(clipWrites[0]).prompts), plain_(data.linkPrompts));
  data.linkPrompts = [];
});

test('copyPrompt assembles both texts, the diff, and the specific ask', async () => {
  reset();
  clipWrites.length = 0;
  store.stage = [
    { repo: 'me/a', ref: '', path: 'lib/x.js' },
    { local: true, id: 201, name: 'pasted.txt', path: 'pasted.txt', size: 4, isText: true, text: 'CONTENT me/a:lib/x.js\nextra' },
  ];
  data.diffA = 0; data.diffB = 1;
  await data.runDiff();
  await data.copyPrompt('Make it more succinct.', 0);
  assert.equal(clipWrites.length, 1);
  const t = clipWrites[0];
  assert.match(t, /A \(me\/a@default:lib\/x\.js\):\nCONTENT me\/a:lib\/x\.js/);
  assert.match(t, /B \(\(local\) pasted\.txt\):\nCONTENT me\/a:lib\/x\.js\nextra/);
  assert.match(t, /DIFF:\n--- A:/);
  assert.match(t, /REVIEW REQUEST: Make it more succinct\.$/);
  assert.equal(data.promptCopiedIdx, 0);
});

test('pasted text is named by what it is, so the extension is not a lie', () => {
  reset();
  const nameOf = (text) => {
    reset();
    data.onDropped({ text, size: text.length, type: 'text/plain' });
    return data.localItems[0].name;
  };
  assert.match(nameOf('<!doctype html><html><body>hi</body></html>'), /-paste\.html$/);
  assert.match(nameOf('{"a":1}'), /-paste\.json$/);
  assert.match(nameOf('# Title\n\nbody'), /-paste\.md$/);
  assert.match(nameOf('just prose'), /-paste\.txt$/);
});

test('a dest-carrying send lands local files ON the named branch', async () => {
  reset();
  calls.length = 0;
  store.stage = [{ local: true, id: 95, name: 'drop.html', path: 'drop.html', size: 2, isText: true, text: '<p>x' }];
  // The shape the branch page's add-file plus mints: repo@branch:dir.
  data.destSpec = 'me/dest@claude/some-branch:dump';
  await data.send();               // arm
  await data.send();               // deposit
  const commit = calls.find(c => c.kind === 'commitFiles');
  assert.equal(commit.repo, 'me/dest');
  assert.equal(commit.ref, 'claude/some-branch', 'the commit lands on the branch, not the default');
  assert.equal(commit.files[0].path, 'dump/drop.html');
});

test('parseDest reads a slashed branch out of owner/repo@ref:dir', () => {
  const d = data.parseDest('mehrlander/web-tools@claude/app-scripts-staged-files-yhwb4b:dump');
  assert.deepEqual(plain_(d), { repo: 'mehrlander/web-tools', ref: 'claude/app-scripts-staged-files-yhwb4b', dir: 'dump' });
});

test('a dest= key aims the stage, from the fragment or the query', async (t) => {
  const SL = window.StageLink;
  const dest = 'mehrlander/web-tools@claude/some-branch:dump';
  // Fragment form, beside a staged set.
  const fromHash = SL.parseLink('#stage=me/a:x.js&dest=' + encodeURIComponent(dest));
  assert.equal(fromHash.dest, dest);
  assert.equal(fromHash.items.length, 1, 'dest does not disturb the item list');
  // Query-only form: what the branch page's add-file plus mints
  // (?view=stage&dest=…), which carries no staged set at all.
  const fromQuery = SL.read({ hash: '', search: '?view=stage&dest=' + encodeURIComponent(dest) });
  assert.equal(fromQuery.dest, dest);
  assert.equal(fromQuery.items.length, 0);
  // Absent is empty, never undefined: the caller assigns it to a text field.
  assert.equal(SL.parseLink('#stage=me/a:x.js').dest, '');
  for (const address of ['#stage=me/a:x.js&dest=', '?view=stage&dest='])
    assert.equal((await openedAt(t, address + encodeURIComponent(dest))).destSpec, dest);
});

test('the destination trigger splits repo from its scope, and the folder never truncates away', () => {
  // The picker is shared, so its label has to survive three shapes: a full
  // deposit address, a plain path (file mode), and a deep path that is not an
  // address at all. Only the first splits.
  const pk = [...window.document.querySelectorAll('[x-data^="pathPicker"]')]
    .map(e => window.Alpine.$data(e)).find(Boolean);
  pk.label = 'mehrlander/web-tools@claude/long-branch-name:dump';
  assert.deepEqual(plain_(pk.labelParts),
    { main: 'mehrlander/web-tools', ref: '@claude/long-branch-name', dir: ':dump' });
  pk.label = 'pages/foo.html';
  assert.deepEqual(plain_(pk.labelParts), { main: 'pages/foo.html', ref: '', dir: '' });
  pk.label = 'lib/alpineComponents/fab.js';
  assert.deepEqual(plain_(pk.labelParts), { main: 'lib/alpineComponents/fab.js', ref: '', dir: '' });
});

// ── Dictation: the stage's third intake ────────────────────────────────────
// The composition rules belong to kits/dictate.js and are tested there. What
// is here is what the stager owes the kit: it holds no buffer of its own, the
// keyboard and the microphone are one toggle over one text, and whichever mode
// is open when Stage is tapped is the one that reaches the file.
class FakeSR {
  constructor() { FakeSR.last = this; }
  start() {}
  stop() { this.onend && this.onend(); }
  say(t, final) {
    this.onresult({ resultIndex: 0,
      results: [Object.assign([{ transcript: t }], { isFinal: !!final })] });
  }
}

// The kit is normally fetched on the first tap; hand it over directly, since
// the point here is the component's use of it and not the load.
window.SpeechRecognition = FakeSR;
loadKit('dictate.js', { window });

test('dictation stages a file that exists nowhere, breaks and all', async () => {
  reset();
  assert.equal(data.dictAvail, true, 'the button is offered once a recognizer exists');

  await data.dictStart();
  assert.equal(data.dictOpen, true);
  FakeSR.last.say('a file that exists nowhere yet', true);
  await tick();
  assert.equal(data.dictText, 'a file that exists nowhere yet.',
    'the component mirrors the kit rather than keeping its own buffer');

  data.dictStage();
  assert.equal(data.dictOpen, false, 'staging closes the bar');
  assert.equal(store.stage.length, 1);
  assert.equal(store.stage[0].local, true);
  assert.equal(store.stage[0].text, 'a file that exists nowhere yet.');
  assert.match(store.stage[0].name, /\.(txt|md)$/, 'and it is named for what it is');
});

test('the pencil is a mode switch over one text, and the typed version wins', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('spoken first', true);
  FakeSR.last.say('and still being heard', false);
  await tick();

  // Opening stops the engine, since dictating into a focused textarea is two
  // writers on one buffer, and takes the hypothesis with it: it is part of
  // what is being edited.
  data.dictEditOpen();
  assert.equal(data.dictEdit, true);
  assert.equal(data.dictOn, false, 'the engine is stopped, not left running behind the keyboard');
  assert.equal(data.dictBreakable, false,
    'and Breaks goes inert as the keyboard opens, not once it closes: staging from '
    + 'here writes through the setter that clears the record either way');
  assert.equal(data.dictDraft, 'spoken first. and still being heard.',
    'the draft opens on everything that was on screen, interim included');

  // The Breaks toggle goes inert once typing has replaced the pause record,
  // and says so rather than silently doing nothing.
  data.dictDraft = 'typed over the top';
  data.dictEditClose();
  await tick();
  assert.equal(data.dictEdit, false);
  assert.equal(data.dictText, 'typed over the top', 'no period is added to what was typed');
  assert.equal(data.dictBreakable, false, 'and the pause record is gone with it');

  data.dictStage();
  assert.equal(store.stage[0].text, 'typed over the top');
});

test('staging from inside the keyboard takes the textarea, not the stale buffer', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the dictated version', true);
  await tick();
  data.dictEditOpen();
  data.dictDraft = 'the corrected version';
  data.dictStage();                    // straight from edit mode, no close first
  assert.equal(store.stage[0].text, 'the corrected version');
  assert.equal(data.dictEdit, false, 'and the bar resets, keyboard mode included');
  assert.equal(data.dictDraft, '');
});

test('cancel discards, since the buffer is one utterance and staging is one tap', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('never mind', true);
  await tick();
  data.dictCancel();
  assert.equal(data.dictOpen, false);
  assert.equal(data.dictText, '');
  assert.equal(store.stage.length, 0, 'nothing reached the stage');
});

test('the pad shows three marks and a shift, and a shifted mark drops it', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  assert.deepEqual(plain_(data.dictMarks), ['.', ',', '?'],
    'the three ordinary-prose marks, period first');
  data.dictShift = true;
  assert.deepEqual(plain_(data.dictMarks), [';', '!', '¶'], 'the deliberate three');

  FakeSR.last.say('a line', true);
  await tick();
  data.dictMark('¶');
  assert.equal(data.dictShift, false, 'a shifted mark drops the shift, like a phone keyboard');
  assert.deepEqual(plain_(data.dictMarks), ['.', ',', '?']);
  assert.equal(data.dictText, 'a line.\n\n', 'and the break followed the period rather than replacing it');
  data.dictCancel();
});

test('a caret in a sentence gap turns the period key into the stitch', async () => {
  // The same swap the annotator's card makes, off the same kit verb: a pause
  // the reader did not mean as an ending writes a full stop and the engine
  // capitalizes behind it. One key, not three, because the aim is the caret
  // rather than a word and `,` and `?` must not move under the thumb.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('I went to the store', true);
  await tick();
  data._dict.text = 'I went to the store. And then I came back';
  assert.deepEqual(plain_(data.dictMarks), ['.', ',', '?'], 'at rest it is the marks');

  data._dict.caretAt(20);                 // the gap
  data.dictPaint();
  assert.equal(data.dictStitch, true);
  assert.deepEqual(plain_(data.dictMarks), ['stitch', ',', '?']);

  data.dictMark('stitch');
  assert.equal(data.dictText, 'I went to the store and then I came back',
    'one tap: the mark goes and the capital comes down with it');
  assert.deepEqual(plain_(data.dictMarks), ['.', ',', '?'], 'and the marks are back');
  data.dictCancel();
});

test('the pad face follows the caret, which nothing reactive otherwise tracks', async () => {
  // The range lives in the kit, so moving the caret assigns dictText the same
  // string and a reactive set to an equal value notifies nobody. dictPaint
  // bumps a counter the pad's getters read, which is why they can turn on
  // where the caret IS rather than only on what the buffer holds.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  data._dict.text = 'one sentence. Two sentences';
  const before = data.dictBeat;
  data._dict.caretAt(13);
  data.dictPaint();
  assert.ok(data.dictBeat > before, 'a caret move beats, though the text did not change');
  assert.equal(data.dictStitch, true);
  data.dictCancel();
});

test('the stage paints through the kit and its pad turns into casing keys', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the quick brown fox', true);
  await tick();

  const body = data._dictHost;
  assert.ok(body, 'the painter has a host, bound at x-init');
  assert.deepEqual([...body.childNodes].map(n => n.getAttribute('data-d')), ['text']);
  assert.match(body.getAttribute('style'), /-webkit-touch-callout:\s*none/,
    'and the browser is refused its own selection over it');

  data._dict.selectWordAt(6);            // "quick"
  data.dictPaint();
  assert.deepEqual([...body.childNodes].map(n => n.getAttribute('data-d')),
    ['text', 'sel', 'text'], 'the text box holds only text');
  // The handles live in the card, outside the scrolling box, so a ball above
  // the first line sits in the card's padding rather than being clipped.
  const layer = data.$refs.dictLayer;
  assert.deepEqual([...layer.querySelectorAll('[data-edge]')].map(n => n.getAttribute('data-edge')),
    ['start', 'end']);
  assert.ok(!body.querySelector('[data-edge]'));
  assert.equal(data.dictSel, true);
  assert.deepEqual(plain_(data.dictMarks), ['AB', 'ab', 'Ab'], 'the pad is casing now');

  data.dictMark('AB');
  assert.equal(data.dictText, 'the QUICK brown fox.');
  data.dictDrop();
  assert.equal(data.dictSel, false);
  // The plain marks: the buffer ends with a full stop and nothing follows it,
  // so there is no break to close and the stitch has nothing to offer. Taking a
  // trailing mark off is the backspace's job, which is exactly why the stitch
  // stopped answering for one (kits/dictate.js, stitchAim).
  assert.deepEqual(plain_(data.dictMarks), ['.', ',', '?'], 'and the marks came back');
  data.dictCancel();
});

test('an armed pin puts arrows where Stage was, and they walk that edge', async () => {
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the quick brown fox', true);
  await tick();
  data._dict.selectWordAt(6);            // "quick"
  data.dictPaint();
  assert.equal(data.dictArmed, null, 'a selection alone arms nothing');

  data.dictArmed = 'end';
  data.dictNudge(1);
  assert.deepEqual(plain_(data._dict.range), { start: 4, end: 10 });
  data.dictNudge(-1);
  assert.deepEqual(plain_(data._dict.range), { start: 4, end: 9 });

  // Nothing armed, nothing to move: the arrows are the armed state's controls
  // and a pair that needs a prior tap to mean anything is worse than none.
  data.dictArmed = null;
  data.dictNudge(1);
  assert.deepEqual(plain_(data._dict.range), { start: 4, end: 9 }, 'unchanged');
  data.dictCancel();
});

test('a tap on the blank canvas sends the caret to the end', async () => {
  // Same defect and same fix as the annotator's composer: the listeners are on
  // the SCROLL BOX, not on the painted span, because a span shrink-wraps to
  // its text and the canvas below the last line belongs to the box. jsdom has
  // no layout, so getClientRects is empty and hitsText answers false for every
  // point, which is the case under test.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the quick brown fox', true);
  await tick();
  data._dict.selectWordAt(6);            // "quick"
  data.dictArmed = 'start';
  data.dictPaint();
  assert.equal(data.dictSel, true);

  const surface = data._dictHost.parentElement;
  assert.ok(surface && surface !== data._dictHost, 'the box is not the span');
  const tap = new window.Event('pointerup', { bubbles: true });
  tap.clientX = 50; tap.clientY = 500;
  surface.dispatchEvent(tap);

  assert.equal(data._dict.range, null, 'the caret is past the last character');
  assert.equal(data.dictSel, false);
  assert.equal(data.dictArmed, null, 'and the armed pin was disarmed with it');
  assert.equal(data.dictText, 'the quick brown fox.', 'getting there wrote nothing');
  data.dictCancel();
});

test('three taps in a run take the whole buffer', async () => {
  // hitsText is stubbed: jsdom has no layout and would answer false for every
  // point, and its geometry is measured in dictate.test.mjs. Under test here
  // is the counting, and that a triple needs no point (the offset is resolved
  // after the count, so select-all does not depend on where the third landed).
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the quick brown fox', true);
  await tick();
  const real = window.Dictate.hitsText;
  window.Dictate.hitsText = () => true;
  try {
    const surface = data._dictHost.parentElement;
    const tap = () => {
      const e = new window.Event('pointerup', { bubbles: true });
      e.clientX = 20; e.clientY = 20;
      surface.dispatchEvent(e);
    };
    tap();
    assert.equal(data.dictSel, false, 'one tap with nothing live waits');
    tap(); tap();
    assert.deepEqual(plain_(data._dict.range), { start: 0, end: 20 },
      'the third takes everything, the pause period included');
    assert.equal(data.dictSel, true);
  } finally { window.Dictate.hitsText = real; }
  data.dictCancel();
});

test('the third tap counts even when it lands on the pin the second one painted', async () => {
  // The regression a real browser found and jsdom could not: a double tap
  // paints a handle AT the point tapped, so the third tap of a triple hits the
  // pin. A pin is not inside the scroll box, so a listener bound there never
  // saw it and the run stalled at two, which made select-all unreachable in
  // exactly the place it is used. The listener is on the layer now, and that
  // is what these three taps on a pin assert.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('the quick brown fox', true);
  await tick();
  data._dict.selectWordAt(6);            // "quick", so the handles exist
  data.dictPaint();

  const pin = data.$refs.dictLayer.querySelector('[data-edge="start"]');
  assert.ok(pin, 'a handle to tap');
  assert.ok(!data._dictHost.parentElement.contains(pin),
    'and it is outside the scroll box, which is the whole reason this needs the layer');

  for (let i = 0; i < 3; i++) {
    const e = new window.Event('pointerup', { bubbles: true });
    e.clientX = 20; e.clientY = 20;
    pin.dispatchEvent(e);
  }
  assert.deepEqual(plain_(data._dict.range), { start: 0, end: 20 },
    'three taps on the pin still take the whole buffer');
  data.dictCancel();
});

test('the keyboard mode does not wear a microphone', async () => {
  // Same defect and same pin as the annotator's composer. The class bindings
  // are read off the rendered buttons rather than the source, so a change to
  // either surface's markup has to keep this true.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  FakeSR.last.say('a line', true);
  await tick();

  const btns = [...data.$refs.dictLayer.querySelectorAll('button')];
  const mic = btns.find(b => b.querySelector('.ph-microphone'));
  assert.ok(mic, 'the mic is there while dictating');

  data.dictEditOpen();
  await tick();
  const exit = [...data.$refs.dictLayer.querySelectorAll('button')]
    .find(b => (b.textContent || '').includes('Done'));
  assert.ok(exit, 'the way out says Done');
  assert.ok(!exit.querySelector('.ph-microphone'),
    'and the way OUT of the keyboard is not a microphone');
  assert.ok(exit.querySelector('.ph-check'));
  assert.ok(!/btn-warning/.test(exit.className), 'nor amber, which is this UI live accent');
  // The mic holds its slot instead of vanishing, so nothing slides into it.
  const stillMic = [...data.$refs.dictLayer.querySelectorAll('button')]
    .find(b => b.querySelector('.ph-microphone'));
  assert.ok(stillMic, 'the mic is still rendered');
  assert.equal(stillMic.disabled, true, 'visibly off rather than absent');

  data.dictEditClose();
  await tick();
  assert.equal(data.dictEdit, false);
  data.dictCancel();
});

test('Done resumes dictation only if the keyboard interrupted it', async () => {
  // Same rule and same reason as the annotator's composer: the resume is
  // wanted, the switching ON is not.
  reset();
  window.SpeechRecognition = FakeSR;
  await data.dictStart();
  assert.equal(data.dictOn, true, 'the card opens listening');

  data.dictEditOpen();
  await tick();
  assert.equal(data.dictOn, false, 'the keyboard stops the engine');
  data.dictEditClose();
  await tick();
  assert.equal(data.dictOn, true, 'and Done puts it back');

  // Stopped first, then the keyboard: still stopped on the way out.
  data.dictToggle();
  await tick();
  assert.equal(data.dictOn, false);
  data.dictEditOpen();
  await tick();
  data.dictEditClose();
  await tick();
  assert.equal(data.dictOn, false,
    'Done does not switch the microphone on for a reader who had it off');
  data.dictCancel();
});

// ---- errands: what a session needs this browser for ---------------------
// One list for reads of your repos, code for you to run, and material only you
// have. Nothing runs on its own; each card is graded, and one button completes it.

test('askAge is coarse, and says nothing when the record carries no date', () => {
  assert.equal(data.askAge(''), '');
  assert.equal(data.askAge('not-a-date'), '', 'a guess would be worse than silence');
  assert.equal(data.askAge(new Date().toISOString()), 'today');
  assert.equal(data.askAge(new Date(Date.now() - 86400000 * 1).toISOString()), '1 day');
  assert.equal(data.askAge(new Date(Date.now() - 86400000 * 9).toISOString()), '9 days');
});

test('errandTaskUrl links the citation, and stays quiet without one', () => {
  assert.equal(data.errandTaskUrl({ for: 'example/notes:projects/wps/tracker/tasks/x.md' }),
    'https://github.com/example/notes/blob/HEAD/projects/wps/tracker/tasks/x.md');
  assert.equal(data.errandTaskUrl({ for: 'example/notes@main:t.md' }),
    'https://github.com/example/notes/blob/main/t.md');
  assert.equal(data.errandTaskUrl({}), '');
  assert.equal(data.errandTaskUrl({ for: 'nonsense' }), '');
});

// A registry's errands folder, plus the scripts run blocks name, for loadErrands.
function errandRegistry({ requests = {}, results = [], scripts = {} } = {}) {
  const saved = [];
  const gh = (repo) => ({
    async ls(dir) {
      if (dir === 'errands/requests') return Object.keys(requests).map(name => ({ name, type: 'file' }));
      if (dir === 'errands/results') return results.map(name => ({ name, type: 'file' }));
      throw new Error('404');
    },
    async get(p) {
      if (repo === 'mehrlander/web-tools' && p === 'bookmarklets/courier-stage.js') return { text: 'javascript:void 0\n' };
      if (repo + ':' + p in scripts) return { text: scripts[repo + ':' + p] };
      const v = p.startsWith('errands/requests/') ? requests[p.split('/').pop()] : undefined;
      if (v === undefined) throw new Error('404');
      return { text: typeof v === 'string' ? v : JSON.stringify(v) };
    },
    async save(path, body, msg) { saved.push({ path, body, msg }); return {}; },
  });
  return { gh, saved };
}

const PS_RUN = { script: 'me/tools@main:ps/list.ps1', method: 'ise-f5', venue: 'work-machine', outputType: 'json', outputSigned: true };

test('loadErrands reads the one folder, and drops what it cannot use', async (t) => {
  const reg = errandRegistry({
    requests: {
      'plain.json': { id: 'plain', note: 'the PowerShell files', dest: 'me/dest:dump' },
      'done.json': { id: 'done', note: 'already closed', dest: 'me/dest:d' },
      'bad.json': { id: 'bad', note: 'no destination' },
      'wrong-venue.json': { id: 'wrong-venue', note: 'n', dest: 'me/dest:d', run: { ...PS_RUN, venue: 'browser' } },
      'junk.json': '<<<not json>>>',
      'ask-old.json': { id: 'ask-old', kind: 'ask', note: 'an older ask', dest: 'me/dest:x', task: 'me/t:a.md' },
      'req-tree.json': { id: 'req-tree', kind: 'tree', repo: 'me/open', note: 'list it' },
      'ps.json': { id: 'ps', note: 'list the reports', dest: 'me/dest:d', purpose: 'get-data', run: PS_RUN },
    },
    results: ['done.json'],
    scripts: { 'me/tools:ps/list.ps1': '# @file ps/list.ps1\n$x = 1' },
  });
  window.__app = { REGISTRY_REPO: 'me/registry' };
  t.after(() => { data.srcGh = realSrcGh; delete window.__app; });
  data.srcGh = (repo) => reg.gh(repo);
  await data.loadErrands();
  assert.deepEqual(plain_(data.errands.map(e => e.id)).sort(), ['ask-old', 'plain', 'ps', 'req-tree'],
    'a closed errand, a malformed one, a run its method refuses and an unparsable file each drop their own row, not the panel');
  const ask = data.errands.find(e => e.id === 'ask-old');
  assert.equal(data.errandKind(ask), 'note', 'an old ask is the plain case');
  assert.equal(ask.src.res, 'errands/results');
  assert.equal(data.errandKind(data.errands.find(e => e.id === 'req-tree')), 'tree');
  const ps = data.errands.find(e => e.id === 'ps');
  assert.equal(data.errandKind(ps), 'ise-f5');
  assert.equal(ps.run.outputReturn, 'direct-to-clipboard', 'the card shows the value the registry filled');
  assert.equal(data.errandScriptPath(ps), 'ps/list.ps1');
  assert.equal(data.errandBody(data.errands.find(e => e.id === 'ask-old')), '', 'a one-line note is the title, printed once');
  assert.equal(data.errandBody({ title: 'Loaders', note: 'Loaders\nAEF05.ps1 is missing.' }), 'AEF05.ps1 is missing.');
  assert.equal(data.errandBody({ title: 'Set', note: 'Other text' }), 'Other text', 'an explicit title leaves the note whole');
  assert.equal(data.errandScriptUrl(ps), 'https://github.com/me/tools/blob/main/ps/list.ps1');
  for (let i = 0; i < 5; i++) await tick();
  assert.equal(ps.scriptText, '# @file ps/list.ps1\n$x = 1', 'the script bytes are on the card');
  assert.equal(data.pointer, 'javascript:void 0', 'the bookmarklet comes from the one copy in the repo');
});

test('a failed read of the errands is reported, and a missing folder is not', async () => {
  const errand = { 'a.json': { id: 'a', note: 'n', dest: 'me/dest:d' }, 'b.json': { id: 'b', note: 'n', dest: 'me/dest:d' } };
  const failing = (status) => Object.assign(new Error(status ? 'GitHub Error ' + status : 'Load failed'), { status });
  const load = async (fail) => {
    const reg = errandRegistry({ requests: errand, results: ['a.json'] });
    data.srcGh = (repo) => {
      const gh = reg.gh(repo);
      return { ...gh, ls: async (d) => { fail(d); return gh.ls(d); }, get: async (p) => { fail(p); return gh.get(p); } };
    };
    data.errands = [];
    await data.loadErrands();
    return data.errands.map(e => e.id).join(',');
  };
  window.__app = { REGISTRY_REPO: 'me/registry' };
  const when = (at, status) => (p) => { if (p === at) throw failing(status); };
  try {
    await load(when('errands/requests', 0));
    assert.equal(data.errandsErr, 'Load failed');
    assert.equal(await load(when('errands/results', 502)), '', 'a closed errand does not come back');
    assert.equal(data.errandsErr, 'GitHub Error 502');
    assert.equal(await load(when('errands/results', 404)), 'a,b');
    assert.equal(data.errandsErr, '');
    assert.equal(await load(when('errands/requests/b.json', 0)), '');
    assert.equal(data.errandsErr, 'Could not read b.json: GitHub did not answer');
  } finally {
    data.srcGh = realSrcGh; data.errands = []; data.errandsErr = '';
    delete window.__app;
  }
});

test('a pasted signed result is staged for its errand and graded there', async () => {
  reset();
  window.__app = { REGISTRY_REPO: 'me/registry' };
  const e = { ...window.Errands.normalize({ id: 'ps', note: 'n', dest: 'me/dest:d', run: PS_RUN, expect: { names: ['*.json'] } },
                                         { repo: 'me/registry', res: 'errands/results', name: 'ps.json' }),
              message: '', busy: false, armed: false, outcome: null };
  const other = { ...window.Errands.normalize({ id: 'other', note: 'n', dest: 'me/dest:d' }), busy: false };
  data.errands = [e, other];
  data.errandsOpen = true;
  store.stage = [window.StageIntake.textItem('notes.txt', 'unrelated')];
  window.StageIntake.take({ text: JSON.stringify({ envelope: 'errand-result/1', errand: 'ps', script: 'ps/list.ps1',
    ranAt: 'T', venue: 'work-machine', outputType: 'json', body: [{ n: 1 }] }) });
  await tick();
  const item = store.stage.find(it => it.errand === 'ps');
  assert.equal(item.name, 'ps.json', 'the body is staged under the errand\'s name');
  assert.equal(data.errandFocus, 'ps', 'the panel turns to the errand the envelope names');
  assert.equal(data.errandGrade(data.errands[0]).level, 'green', 'graded on its own file, not on the unrelated one');
  assert.equal(data.errandGrade(data.errands[1]).level, 'green', 'another errand still sees the untagged file');
  store.stage = [window.StageIntake.textItem('notes.txt', 'unrelated')];
  assert.equal(data.errandGrade(data.errands[0]).level, 'amber', 'without the envelope, the unrelated file misses *.json');
  delete window.__app;
  reset();
});

test('Copy script puts the errand id in, and the committed bytes stay generic', async () => {
  const e = { ...window.Errands.normalize({ id: 'ps', note: 'n', dest: 'me/dest:d', run: PS_RUN }),
              scriptText: '# @file ps/list.ps1\n$x = 1', copied: false };
  let copied = '';
  window.io = { copy: async (t) => { copied = t; return true; } };
  await data.copyErrandScript(e);
  window.io = io;
  assert.equal(copied, "# @file ps/list.ps1\n$ErrandId = 'ps'\n$x = 1");
  assert.equal(e.scriptText, '# @file ps/list.ps1\n$x = 1');
});

test('nothing runs on load: a read waits for Run, then its grade decides the button', async (t) => {
  const reg = errandRegistry({ requests: { 'r.json': { id: 'r', action: 'fetch', repo: 'me/open', paths: ['a.md', 'b.md'], note: 'read two' } } });
  window.__app = { REGISTRY_REPO: 'me/registry' };
  t.after(() => { window.GH = realGH; data.srcGh = realSrcGh; delete window.__app; });
  data.srcGh = (repo) => reg.gh(repo);
  await data.loadErrands();
  const e = data.errands[0];
  assert.equal(e.outcome, null, 'listing an errand reads nothing on its behalf');
  assert.equal(data.errandGrade(e), null);
  const realGH = window.GH;
  window.GH = class { async get(p) { if (p === 'b.md') throw new Error('404'); return { text: 'x', size: 1 }; } };
  await data.runErrand(e);
  assert.equal(data.errandGrade(e).level, 'amber', 'one of two files read is partial');
  window.GH = class { async get() { return { text: 'x', size: 1 }; } };
  await data.runErrand(e);
  assert.equal(data.errandGrade(e).level, 'green');
  assert.equal(data.errandOkLabel(e), 'OK, send it back');
  await data.completeErrand(e);
  assert.equal(reg.saved.length, 1);
  assert.equal(reg.saved[0].path, 'errands/results/r.json');
  assert.equal(reg.saved[0].body.data.ok, true, 'what was read goes back with the closing record');
  assert.equal(reg.saved[0].body.verdict.level, 'green');
});

test('a plain errand is graded against the bench, and a decline must say why', async (t) => {
  reset();
  const saved = [];
  window.__app = { REGISTRY_REPO: 'me/registry' };
  t.after(() => { data.srcGh = realSrcGh; delete window.__app; });
  data.srcGh = () => ({ async save(path, body, msg) { saved.push({ path, body, msg }); return {}; } });
  const e = { ...window.Errands.normalize({ id: 'h', note: 'scripts', dest: 'me/dest:d', expect: { names: ['*.ps1'] } },
                                         { repo: 'me/registry', res: 'errands/results', name: 'h.json' }),
              message: '  ', busy: false, armed: false, outcome: null };
  data.errands = [e];
  assert.equal(data.errandGrade(data.errands[0]).level, 'red', 'nothing staged yet');
  store.stage = [window.StageIntake.textItem('notes.txt', 'hello')];
  assert.equal(data.errandGrade(data.errands[0]).level, 'amber', 'a file, but not the kind asked for');
  store.stage = [window.StageIntake.textItem('Get-Thing.ps1', 'hello')];
  assert.equal(data.errandGrade(data.errands[0]).level, 'green');

  await data.closeErrand(data.errands[0], false);
  assert.deepEqual(saved, [], 'a decline is the valuable answer, so it must say why');
  data.errands[0].message = 'nothing references it, stop looking';
  await data.closeErrand(data.errands[0], false);
  assert.equal(saved[0].path, 'errands/results/h.json');
  assert.equal(saved[0].body.answered, false);
  assert.equal(saved[0].body.ok, true, 'a decline is a served request, not a failure');
  assert.deepEqual(plain_(data.errands), []);
  reset();
});

// ── The bench's Paste button, and what it says when it takes nothing ────────
//
// One question only: an empty clipboard must not be reported in the error
// colour. Tapping Paste before copying anything is the ordinary outcome, and
// red there reads as "this button is broken" rather than "there was nothing to
// take" (reported from a phone, 2026-08-19).
//
// The read is the real one: io.pasteItems is stubbed, and everything from
// takeClipboard down runs as it ships. That matters because pasteItems returns
// an empty list for BOTH a genuinely empty clipboard and a read the platform
// refused without throwing, which is why the message says what happened rather
// than guessing why.

const toastLog = [];
window.Alpine.store('toast', (icon, msg, cls = 'alert-info', ms = 3000) =>
  toastLog.push({ icon, msg, cls, ms }));

test('paste: an empty clipboard is information, not an error', async () => {
  toastLog.length = 0;
  window.io = { pasteItems: async () => [] };
  await data.pasteIn();
  assert.equal(toastLog.length, 1);
  assert.equal(toastLog[0].cls, 'alert-info');
  assert.doesNotMatch(toastLog[0].msg, /is empty/i,
    'the read cannot tell an empty clipboard from a refused one, so it must not claim either');
});

test('paste: a read that throws keeps the error colour', async () => {
  toastLog.length = 0;
  window.io = null;   // takeClipboard throws rather than lazily fetching the kit
  await data.pasteIn();
  assert.equal(toastLog.length, 1);
  assert.equal(toastLog[0].cls, 'alert-error',
    'a failure a fix could remove is what the error colour is for');
});

test('paste: something arriving is staged and reported as a success', async () => {
  toastLog.length = 0;
  store.stage = [];
  const CSV = 'code,jul\nAA,186927\nBA,9448';
  window.io = { pasteItems: async () => [{ kind: 'text', type: 'text/plain', text: CSV, size: CSV.length }] };
  await data.pasteIn();
  window.io = io;
  assert.equal(store.stage.length, 1);
  assert.match(toastLog[0].msg, /^Staged /);
});

// ── Standoff notes ──────────────────────────────────────────────────────────
// A comment about a staged file is a FILE: it lands beside its subject, named
// for it, carrying a pointer back. These hold the three things that makes true
// (the name, the document, the deposit) and the two bindings that keep the pair
// from coming apart (rename carries the note, removal takes it along).

const local = (id, name, text = 'hi') =>
  ({ local: true, id, name, path: name, size: text.length, isText: true, text });

test('a note is a staged file, named for its subject and pointing back at it', () => {
  reset();
  store.stage = [local(300, 'rates.json', '{"a":1}')];
  data.startNote(data.localItems[0]);
  assert.equal(data.noteId, 'local:300', 'the editor keys on the subject, not on an id');
  data.noteDraft = 'The OFM rate pull. The last two columns are unlabelled.';
  data.commitNote();

  assert.equal(store.stage.length, 2, 'the note is one more thing on the stage');
  const note = store.stage.find(it => it.noteFor);
  assert.equal(note.name, 'rates.json.note.md');
  assert.equal(note.path, 'rates.json.note.md', 'the deposit and the reader both read path');
  assert.equal(note.isText, true, 'a note rides a #gz= link like any other local text');
  assert.match(note.text, /^---\nabout: rates\.json\nadded: \d{4}-\d{2}-\d{2}\n---\n\n/);
  assert.match(note.text, /The OFM rate pull\./);
  assert.equal(data.noteId, null);
});

test('a note lands beside its subject at the destination', async () => {
  reset();
  calls.length = 0;
  store.stage = [local(301, 'rates.json', '{"a":1}')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'why this is here';
  data.commitNote();
  data.destSpec = 'me/dest:chron/dump';
  await data.send();               // arm
  await data.send();               // deposit
  const commit = calls.find(c => c.kind === 'commitFiles');
  // Spread into this realm's Array: the component builds its arrays inside the
  // jsdom window, and deepStrictEqual compares prototypes across realms.
  assert.deepEqual([...commit.files.map(f => f.path)].sort(),
    ['chron/dump/rates.json', 'chron/dump/rates.json.note.md'],
    'one commit, both files, the pair adjacent');
});

test('a subpath keeps the pair adjacent wherever the subject lands', async () => {
  reset();
  calls.length = 0;
  store.stage = [local(302, 'data/rates.json', '{"a":1}')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'why';
  data.commitNote();
  const note = store.stage.find(it => it.noteFor);
  assert.equal(note.name, 'data/rates.json.note.md');
  assert.match(note.text, /^---\nabout: rates\.json\n/,
    'about: is the BASENAME, since the note sits in the same folder as its subject');
});

test('renaming the subject carries its note, name and pointer both', () => {
  reset();
  store.stage = [local(303, '2026-09-13-paste.txt')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'a body worth keeping';
  data.commitNote();
  data.startRename(data.items.find(x => x.id === 303));
  data.renameDraft = 'notes.md';
  data.commitRename();

  const note = store.stage.find(it => it.noteFor);
  assert.equal(note.name, 'notes.md.note.md', 'a note under the old name points at nothing');
  assert.match(note.text, /^---\nabout: notes\.md\n/);
  assert.match(note.text, /a body worth keeping/, 'the rename rewrites the wrapper, not the prose');
  assert.equal(note.noteFor, 'local:303', 'the binding is the id, so a rename never breaks it');
});

test('removing the subject takes its note; removing the note leaves the subject', () => {
  reset();
  store.stage = [local(304, 'a.json'), local(305, 'b.json')];
  for (const id of [304, 305]) {
    data.startNote(data.items.find(x => x.id === id));
    data.noteDraft = 'note on ' + id;
    data.commitNote();
  }
  assert.equal(store.stage.length, 4);

  data.rm(store.stage.find(it => it.noteFor === 'local:304'));
  assert.equal(store.stage.length, 3, 'a note removes alone');
  assert.ok(store.stage.some(it => it.id === 304), 'and leaves its subject staged');

  data.rm(store.stage.find(it => it.id === 305));
  assert.equal(store.stage.length, 1, 'a subject takes its note with it');
  assert.equal(store.stage[0].id, 304, 'and nothing else');
});

test('re-opening a note edits the prose, and saving replaces rather than duplicating', () => {
  reset();
  store.stage = [local(306, 'a.json')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'first pass';
  data.commitNote();

  data.startNote(data.items.find(x => x.id === 306));
  assert.equal(data.noteDraft, 'first pass', 'the editor opens on the body, not the front matter');
  data.noteDraft = 'second pass';
  data.commitNote();

  const notes = store.stage.filter(it => it.noteFor);
  assert.equal(notes.length, 1, 'one subject, one note');
  assert.match(notes[0].text, /second pass/);
  assert.doesNotMatch(notes[0].text, /first pass/);
});

test('an emptied note removes the file rather than depositing an empty one', () => {
  reset();
  store.stage = [local(307, 'a.json')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'said something';
  data.commitNote();
  assert.equal(store.stage.length, 2);

  data.startNote(data.items.find(x => x.id === 307));
  data.noteDraft = '   ';
  data.commitNote();
  assert.equal(store.stage.length, 1, 'nothing to read is nothing to land');
});

test('commitNote is idempotent, and a note takes no note of its own', () => {
  reset();
  store.stage = [local(308, 'a.json')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'once';
  data.commitNote();
  data.commitNote();               // the second call finds nothing open
  assert.equal(store.stage.filter(it => it.noteFor).length, 1);

  data.startNote(store.stage.find(it => it.noteFor));
  assert.equal(data.noteId, null, 'the row offers no bubble, and the call refuses one');
});

test('a note about a ref carries the origin the deposit would otherwise lose', () => {
  reset();
  store.stage = [{ repo: 'me/a', ref: 'trunk', path: 'lib/x.js' }];
  data.startNote(data.refItems[0]);
  assert.equal(data.noteId, 'me/a@trunk:lib/x.js');
  data.noteDraft = 'the version we actually shipped';
  data.commitNote();

  const note = store.stage.find(it => it.noteFor);
  assert.equal(note.name, 'lib/x.js.note.md');
  assert.match(note.text, /^---\nabout: x\.js\n/);
  assert.match(note.text, /\nsource: me\/a@trunk:lib\/x\.js\n/,
    'a copied file lands under its own name and the commit keeps no record of where from');
});

test('a note sits directly under its subject in the staged list', () => {
  reset();
  store.stage = [local(309, 'a.json'), local(310, 'b.json')];
  data.startNote(data.items.find(x => x.id === 309));
  data.noteDraft = 'about a';
  data.commitNote();
  assert.deepEqual([...data.localItems.map(it => it.name)],
    ['a.json', 'a.json.note.md', 'b.json'],
    'the pair is the unit, wherever the intake appended it');
});

test('noteSubject survives a stage that no longer holds the subject', () => {
  reset();
  store.stage = [local(311, 'a.json')];
  data.startNote(data.localItems[0]);
  assert.equal(data.noteSubject.id, 311);
  store.stage = [];
  assert.equal(data.noteSubject, null, 'the panel draws nothing rather than a header about nothing');
  data.cancelNote();
});

// ── Git Change Handoff Tests ────────────────────────────────────────────────

// git-change.js unpacks with the page's pako where there is one.
window.pako = (await import('pako-git')).default;
// One package for each branch and draft setting, built once, with GitHub
// answering from the repository it was cut from.
const packages = new Map();
function makeTestGitChange({ branch = 'codex/test-change', draftPr = false } = {}) {
  const key = branch + draftPr;
  if (!packages.has(key)) {
    const { dir, git, commit } = scratchRepo({ files: { 'base.txt': 'base text\n' } });
    const baseSha = git('rev-parse', 'HEAD');
    if (branch !== 'main') git('checkout', '-qb', branch);
    const headSha = commit('Feature-subject', { 'feature.txt': 'feature content\n' });
    const expectedTree = git('rev-parse', 'HEAD^{tree}');
    const file = path.join(dir, 'payload.bundle');
    git('bundle', 'create', '-q', file, 'refs/heads/' + branch, '^' + baseSha);
    const bytes = readFileSync(file);
    const envelope = {
      schema: 'git-change/1',
      repository: 'mehrlander/web-tools',
      proposed_branch: branch,
      base: baseSha,
      source_head: headSha,
      expected_tree: expectedTree,
      commit: {
        subject: 'Feature subject',
        message: 'Feature subject\n\nFull details here.',
      },
      changed_files: [{ path: 'feature.txt', status: 'A' }],
      ...(draftPr ? { draft_pr: { base: 'main', title: 'Feature subject', draft: true } } : {}),
      payload: {
        format: 'git-bundle',
        encoding: 'base64',
        byte_count: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
        data: bytes.toString('base64'),
      },
    };
    packages.set(key, { dir, envelope, json: JSON.stringify(envelope, null, 2), baseSha, headSha, expectedTree, branch });
  }
  githubReq = githubOver(packages.get(key).dir);
  return packages.get(key);
}

test('StageIntake.isGitChange identifies git-change envelopes and rejects other text', () => {
  const { json } = makeTestGitChange();
  assert.equal(window.StageIntake.isGitChange(json), true);
  assert.equal(window.StageIntake.isGitChange('{"hello": "world"}'), false);
  assert.equal(window.StageIntake.isGitChange('not json at all'), false);
  assert.equal(window.StageIntake.isGitChange(null), false);
});

test('intake names and marks a git-change envelope when pasted or dropped', () => {
  reset();
  const { json } = makeTestGitChange();
  const added = window.StageIntake.take({ text: json });
  assert.equal(added.length, 1);
  assert.equal(added[0].isGitChange, true);
  assert.equal(added[0].name, 'test-change.git-change.json');
  assert.equal(window.StageIntake.extForText(json), 'git-change.json');
});

test('StageLink.decodeLocals unpacks git-change envelope from #gz= fragment', async () => {
  const { json } = makeTestGitChange();
  const gz = await window.StageLink.encodeLocals([{ local: true, isText: true, name: 'test.git-change.json', text: json }]);
  const decoded = await window.StageLink.decodeLocals(gz);
  assert.equal(decoded.length, 1);
  assert.equal(decoded[0].name, 'test.git-change.json');
  const item = window.StageIntake.textItem(decoded[0].name, decoded[0].text);
  assert.equal(item.isGitChange, true);
});

test('stager recognizes gitChangeItem and verifies SHA-256 integrity', async () => {
  reset();
  const { envelope, json } = makeTestGitChange();
  store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
  assert.notEqual(data.gitChangeItem, null);
  assert.equal(data.gitChangeEnv.proposed_branch, envelope.proposed_branch);
  assert.equal(data.gitChangeEnv.base, envelope.base);

  await data.verifyGitChange();
  assert.equal(data.gitChangeVerified, 'verified');

  // Tampered envelope
  const tampered = JSON.parse(json);
  tampered.payload.sha256 = '0000000000000000000000000000000000000000000000000000000000000000';
  store.stage = [window.StageIntake.textItem('bad.git-change.json', JSON.stringify(tampered))];
  await data.verifyGitChange();
  assert.equal(data.gitChangeVerified, 'mismatch');
});

test('stager two-step arm and manual CLI instructions generation', () => {
  reset();
  const { json } = makeTestGitChange();
  store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
  assert.equal(data.gitChangeApplyArmed, false);
  data.armGitChangeApply();
  assert.equal(data.gitChangeApplyArmed, true);
  data.disarmGitChangeApply();
  assert.equal(data.gitChangeApplyArmed, false);

  clipWrites.length = 0;
  data.copyGitChangeInstructions();
  assert.match(clipWrites[0], /git fetch test-change\.git-bundle refs\/heads\/codex\/test-change:codex\/test-change/);
});

test('copyGitChangeStageLink mints link when within budget', async () => {
  reset();
  const { json } = makeTestGitChange();
  store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
  clipWrites.length = 0;
  await data.copyGitChangeStageLink();
  assert.match(clipWrites[0], /#gz=/);
  assert.equal(data.gitChangeLinkCopied, true);
});

test('executeGitChangeApply commits changes to target branch and opens draft PR', async () => {
  reset();
  const { json, baseSha, headSha, expectedTree, branch } = makeTestGitChange({ draftPr: true });
  store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
  data.gitChangeCreateBranch = true;
  data.gitChangeOpenDraftPr = true;

  await data.executeGitChangeApply();

  const commitCall = calls.find(c => c.kind === 'commitFiles');
  assert.ok(commitCall, 'calls commitFiles');
  assert.equal(commitCall.opts.branch, branch);
  assert.equal(commitCall.opts.requireBaseCommit, baseSha);
  assert.equal(commitCall.opts.expectedTree, expectedTree);
  assert.equal(commitCall.opts.refuseDefaultBranch, true);
  assert.doesNotMatch(commitCall.message, /Codex/, 'the package\'s own message, crediting nobody it does not name');

  const prCall = calls.find(c => c.kind === 'createPull');
  assert.ok(prCall, 'calls createPull');
  assert.equal(prCall.head, branch);
  assert.equal(prCall.draft, true);

  assert.equal(data.gitChangeCommitResult.sha, 'c0ffee1234');
  assert.equal(data.gitChangePrCreated.number, 42);
});

test('a change that deletes, renames and moves files lands as the tree it was packaged from', async () => {
  const put = (dir, name, body) => { mkdirSync(path.dirname(path.join(dir, name)), { recursive: true }); writeFileSync(path.join(dir, name), body); };
  const { json, git, remote, branch, headTree } = sourceAndRemote({
    base: (dir) => {
      // Enough files that Git packs the changed folder as a delta of the base's.
      for (let i = 0; i < 150; i++) put(dir, 'file-' + i + '.txt', 'file ' + i + '\n');
      put(dir, 'gone.txt', 'gone\n');
      put(dir, 'old name.txt', 'renamed, not changed\n');
      put(dir, 'folder/one.txt', 'one\n');
      put(dir, 'folder/deep/two.txt', 'two\n');
      put(dir, 'swap', 'a file that becomes a folder\n');
      put(dir, 'lib/keep.js', 'keep\n');
      put(dir, 'lib/edit.js', 'before\n');
      put(dir, 'run.sh', 'echo\n');
    },
    head: (dir, git) => {
      git('rm', '-q', 'gone.txt');
      git('mv', 'old name.txt', 'new name.txt');
      git('mv', 'folder', 'moved');
      git('rm', '-q', 'swap');
      put(dir, 'swap/inner.txt', 'inside\n');
      put(dir, 'lib/edit.js', 'after\n');
      put(dir, 'empty.txt', '');
      chmodSync(path.join(dir, 'run.sh'), 0o755);
    },
  });
  const asked = [];
  githubReq = githubOver(remote, asked);
  FakeGH.prototype.commitFiles = window.GH.prototype.commitFiles;
  FakeGH.prototype.defaultBranch = async () => 'main';
  const ownCommitFiles = fakeCommitFiles;
  try {
    reset();
    store.gh = new FakeGH({ token: 't', repo: 'me/open' });
    store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
    data.gitChangeCreateBranch = true;
    data.gitChangeOpenDraftPr = false;
    await data.executeGitChangeApply();
    assert.equal(data.gitChangeApplyError, '');
    const at = (ref) => execFileSync('git', ['rev-parse', ref], { cwd: remote, encoding: 'utf8' }).trim();
    assert.equal(at('refs/heads/' + branch + '^{tree}'), headTree);
    const root = execFileSync('git', ['rev-parse', 'main^{tree}'], { cwd: remote, encoding: 'utf8' }).trim();
    assert.ok(asked.includes('GET git/blobs/' + root), 'the package holds its root folder as a delta of the base one');
    assert.equal(asked.filter(a => a === 'POST git/blobs').length, 3, 'only new content is uploaded, not a file that moved');
  } finally {
    FakeGH.prototype.commitFiles = ownCommitFiles;
    delete FakeGH.prototype.defaultBranch;
    githubReq = noRepo;
  }
});

test('executeGitChangeApply refuses default branch', async () => {
  reset();
  const { json } = makeTestGitChange({ branch: 'main' });
  store.stage = [window.StageIntake.textItem('main.git-change.json', json)];
  await data.executeGitChangeApply();
  assert.match(data.gitChangeApplyError, /Refusing to write directly to default branch/);
});

test('send() with git-change routes through arming and deposits via executeGitChangeApply', async () => {
  reset();
  const { json, baseSha, expectedTree, branch } = makeTestGitChange({ draftPr: true });
  store.stage = [window.StageIntake.textItem('change.git-change.json', json)];
  data.destSpec = 'mehrlander/web-tools@' + branch;
  data.gitChangeCreateBranch = true;
  data.gitChangeOpenDraftPr = true;

  assert.equal(data.sendArmed, false);
  assert.equal(data.sendLabel, 'Apply patch');

  // First tap arms
  await data.send();
  assert.equal(data.sendArmed, true);
  assert.equal(data.sendLabel, 'Apply to ' + branch + ' ?');

  // Second tap deposits
  await data.send();
  assert.equal(data.sendArmed, false);

  const commitCall = calls.find(c => c.kind === 'commitFiles');
  assert.ok(commitCall, 'calls commitFiles');
  assert.equal(commitCall.opts.branch, branch);
  assert.equal(commitCall.opts.requireBaseCommit, baseSha);
  assert.equal(commitCall.opts.expectedTree, expectedTree);

  const prCall = calls.find(c => c.kind === 'createPull');
  assert.ok(prCall, 'calls createPull');
  assert.equal(prCall.head, branch);
});

// ---- #take=: plain text from a sender that cannot gzip -------------------

test('parseLink reads a plain #take= and its optional name', () => {
  const { StageLink } = window;
  const lk = StageLink.parseLink('#name=' + encodeURIComponent('link.txt') + '&take=' + encodeURIComponent('https://example.com/a?b=1&c=2'));
  assert.equal(lk.take, 'https://example.com/a?b=1&c=2');
  assert.equal(lk.takeName, 'link.txt');
  assert.equal(StageLink.parseLink('#stage=me/r:a.md').take, '', 'no take by default');
  assert.equal(StageLink.parseLink('#take=a&b=c d').take, 'a&b=c d', 'take runs to the end, literal & and all');
  assert.equal(StageLink.parseLink('#take=x').takeName, '', 'no name by default');
  assert.equal(StageLink.parseLink('#take=%E0%A4%A').take, '', 'a malformed encoding is dropped, not thrown');
});

test('takeFromLink stages the text once, sniffed like a paste', () => {
  reset();
  const lk = window.StageLink.parseLink('#take=' + encodeURIComponent('# Heading\n\nbody'));
  const added = data.takeFromLink(lk);
  assert.equal(added.length, 1);
  assert.equal(store.stage.length, 1);
  assert.match(store.stage[0].name, /\.md$/);
  assert.equal(store.stage[0].sniffed, true);
  assert.equal(data.takeFromLink(lk).length, 0, 'a reload of the same link stages nothing new');
  assert.equal(store.stage.length, 1);
  reset();
  data.takeFromLink({ take: 'hello', takeName: 'note.txt' });
  assert.equal(store.stage[0].name, 'note.txt');
  assert.ok(!store.stage[0].sniffed);
  reset();
});

// ---- #gz= from an iPhone shortcut --------------------------------------------
//
// Stage-Input (shortcut-tools) builds the payload with Make Archive (gz) and
// Base64 Encode, which emit STANDARD base64: '+', '/' and '=' padding rather
// than the url-safe alphabet mint() writes. The decoder has to take both.

test('decodeLocals takes standard base64 with padding, as a shortcut emits it', async () => {
  const { gzipSync } = await import('node:zlib');
  const items = [{ name: 'example.com-link.txt', text: 'https://example.com/a?b=1&c=2' },
                 { name: 'example.com.html', text: '<!DOCTYPE html>\n<html><body>ok ??>>></body></html>' }];
  const std = gzipSync(Buffer.from(JSON.stringify(items))).toString('base64');
  assert.match(std, /[+/=]/, 'the fixture must exercise the standard alphabet');
  const lk = window.StageLink.parseLink('#gz=' + std);
  const back = await window.StageLink.decodeLocals(lk.gz);
  assert.equal(JSON.stringify(back), JSON.stringify(items));
});

// ── The image editor (kits/redact.js) ───────────────────────────────────────
// The kit is canvas work and has no jsdom realm worth testing in, so it is
// stubbed: what is held here is the Stage's half, the slide a staged image
// opens on, the header that acts on it, and the swap that keeps an edit. The
// swap is the point. A redaction that left the uncovered original staged
// beside the result would be one tap from a deposit.

const png = (id, name) => ({ local: true, id, name, path: name, size: 4, isText: false,
  type: 'image/png', bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47]) });
const withRedact = async (fn) => {
  const had = window.Redact;
  window.Redact = { mount: (el, cfg) => {
    withRedact.cfg = cfg;
    el.__redact = withRedact.ed = { active: false, mode: 'box', view: 'image', sel: null, selBox: null,
      styleOpen: false, changed: false, meta: '4 × 4', copy() { this.copied = true; }, apply() {},
      removeBox() { this.removed = true; }, showText() { this.view = 'text'; } };
    return el;
  } };
  try { await fn(); } finally { if (had === undefined) delete window.Redact; else window.Redact = had; }
};

test('a staged image opens in the editor, with the brush and copy on the header and the check mark once edited', async () => {
  reset();
  store.stage = [png(901, 'shot.png'), local(902, 'a.md', 'one\n')];
  await shown();
  await withRedact(async () => {
    await data.view(data.items[0]);
    await shown();
    assert.equal(withRedact.cfg?.name, 'shot.png', 'the slide is the editor, told what it is editing');
    const titles = (n) => data._rActions(n).map(a => a.title || '');
    // The brush is a menu: choosing to crop turns editing on in that mode.
    data._rDeck.el.querySelector('.sd-header button[aria-label="Edit the image"]').click();
    const row = [...document.querySelectorAll('.sd-hdr-menu button')].find(b => b.textContent === 'Crop the image');
    assert.ok(row, 'the brush opens a menu of what to do');
    row.click();
    assert.equal(withRedact.ed.active, true);
    assert.equal(withRedact.ed.mode, 'crop');
    assert.ok(titles(0).includes('Editing: crop the image'), 'and then names what is being done');
    withRedact.ed.mode = 'box';
    assert.ok(!titles(0).includes('Delete the selected box'), 'no box selected, nothing to style or delete');
    withRedact.ed.selBox = {}; withRedact.ed.sel = 1;
    assert.ok(titles(0).includes('Style the selected box'));
    data._rActions(0).find(a => a.title === 'Delete the selected box').onClick();
    assert.ok(withRedact.ed.removed, 'the header deletes through the editor');
    assert.ok(titles(0).includes('Copy the image'));
    assert.ok(!titles(0).some(t => t.startsWith('Keep the edits')), 'nothing to keep before an edit');
    withRedact.ed.changed = true;
    assert.ok(titles(0).includes('Keep the edits: replace shot.png'));
    data._rActions(0).find(a => a.title === 'Copy the image').onClick();
    assert.ok(withRedact.ed.copied, 'the header copy is the editor\'s');
    assert.ok(!titles(0).includes('Show the text in the image'), 'the text toggle steps aside while editing');
    withRedact.ed.active = false;
    data._rActions(0).find(a => a.title === 'Show the text in the image').onClick();
    assert.equal(titles(0).slice(-2).join(' | '), 'Show the image | Copy the text',
      'on the text the header turns back to the image and copies the text, with no brush and nothing to keep');
    assert.ok(!titles(1).includes('Copy the image'), 'markdown is not an image');
  });
  data.reader = null;
});

test('a kept edit replaces the original, under a name that says so', async () => {
  reset();
  store.stage = [png(911, 'shot.png')];
  data.startNote(data.localItems[0]);
  data.noteDraft = 'the account page';
  data.commitNote();
  await data.keepEdit(store.stage[0], { arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
  const imgs = store.stage.filter(it => !it.noteFor);
  assert.deepEqual(plain_(imgs.map(it => it.name)), ['shot-redacted.png'], 'the original is gone, not kept beside it');
  assert.deepEqual([...imgs[0].bytes], [1, 2, 3]);
  assert.equal(imgs[0].isText, false);
  await shown();
  assert.equal(data.reader?.name, 'shot-redacted.png', 'the reader moves to the result');
  const note = store.stage.find(it => it.noteFor);
  assert.equal(note.noteFor, 'local:' + imgs[0].id, 'the note follows its subject');
  assert.equal(note.name, 'shot-redacted.png.note.md');
  assert.match(note.text, /the account page/);
  data.reader = null;
});

test('a second kept edit keeps one -redacted suffix', async () => {
  reset();
  store.stage = [png(921, 'shot-redacted.png')];
  await data.keepEdit(store.stage[0], { arrayBuffer: async () => new Uint8Array([7]).buffer });
  assert.deepEqual(plain_(store.stage.map(it => it.name)), ['shot-redacted.png']);
  assert.deepEqual([...store.stage[0].bytes], [7]);
  data.reader = null;
});

test('nothing above left a warning behind but the copies meant to fail', () => {
  assert.deepEqual(problems.filter(p => !/^copy failures: /.test(p[1])), []);
});
