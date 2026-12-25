// The Stage keeps its parts in files of their own, opened as they are wanted
// (lib/alpineComponents/stage.js, STAGE_PARTS; window.viewParts opens them).
//
// stage.js is the staged set, the box that adds to it, the bundle and the send.
// These checks keep it one, and keep the parts reachable:
//   - an overlay, or a library the Stage loads for itself, is a part's, never
//     stage.js's: what opens on a tap gets a file.
//   - no name is defined twice, and a name one file reads or sets is there when it
//     does: its own, stage.js's, that of a part it needs, or a door or a rest.
//   - a Stage that starts with none opens each when it is wanted, once; a late one
//     answers the last tap, and one that does not load says so and opens next time.
// No line limit applies.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { deckGeometry, makeWindow, mount, repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { facts, ownObject, partObject } from './part-facts.mjs';
import { STAGE, STAGE_KITS, STAGE_PARTS, partFile } from './stage-source.mjs';

const core = facts(STAGE, ownObject);
const parts = Object.fromEntries(Object.entries(STAGE_PARTS).map(([key, p]) => [key, facts(partFile(key), partObject(p.ns))]));
const owner = new Map(Object.entries(parts).flatMap(([key, f]) => [...f.defs.keys()].map(n => [n, key])));
const stubs = new Set(Object.values(STAGE_PARTS).flatMap(p => [...p.doors || [], ...p.rests || []]));
const reach = (key) => [key, ...(STAGE_PARTS[key]?.needs || []).flatMap(reach)];

test('the table and the files name the same parts, and each door and rest is a method of its part', () => {
  const kits = readdirSync(path.join(repoRoot, 'lib/kits')).filter(f => /^stage-.*\.js$/.test(f)).map(f => 'lib/kits/' + f);
  assert.deepEqual(Object.keys(parts).map(partFile).sort(), kits.filter(f => !STAGE_KITS.includes(f) && f !== 'lib/kits/stage-handoff.js').sort());
  for (const [key, p] of Object.entries(STAGE_PARTS)) for (const n of [...p.doors || [], ...p.rests || []]) assert.equal(parts[key].defs.get(n), 'method', `${key} offers ${n}`);
});

test('an overlay, and a library loaded for one, is a part\'s and not stage.js\'s', () => {
  const src = readFileSync(path.join(repoRoot, STAGE), 'utf8').replace(/^const STAGE_PARTS = \{[^]*?\n\};/m, '').replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual([...src.matchAll(/load\('([^']+)'/g)].map(m => m[1]), ['gh-transfer.js'],
    'a new part of the Stage gets a file of its own: add it to STAGE_PARTS (stage.js), with the library under `ahead`');
  assert.doesNotMatch(src, /swipeDeck|loadAsset|loadLib/);
});

test('no name is defined twice', () => {
  const seen = new Map(), bad = [];
  for (const [file, f] of [['stage.js', core], ...Object.entries(parts)]) {
    bad.push(...f.twice.map(n => `${n} twice in ${file}`));
    for (const n of f.defs.keys()) { if (seen.has(n)) bad.push(`${n} in ${seen.get(n)} and ${file}`); seen.set(n, file); }
  }
  assert.deepEqual(bad, []);
});

for (const [key, f] of [['stage.js', core], ...Object.entries(parts)]) test(`${key}: each Stage member it reads or sets is there when it does`, () => {
  const here = parts[key] ? reach(key) : [], bad = [];
  const strays = (n) => owner.has(n) && !core.defs.has(n) && !here.includes(owner.get(n));
  for (const [n, { soft }] of f.reads) if (strays(n) && !stubs.has(n) && !soft) bad.push(`${n}, of ${owner.get(n)}`);
  // A part brings its members' starting values, so one set before it opens is lost.
  for (const n of f.sets) if (strays(n)) bad.push(`${n}, set, of ${owner.get(n)}`);
  assert.deepEqual(bad, [], 'give the reader the part in `needs`, make the name a door or a rest, or keep it in stage.js');
});

// ── A Stage that starts with none of them ────────────────────────────────────
const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>', width: 1280 });
const document = window.document;
deckGeometry(window);
window.URL.createObjectURL = () => 'blob:x'; window.URL.revokeObjectURL = () => {};
const gh = fakeGH({ files: { 'mehrlander/web-tools:bookmarklets/courier-stage.js': 'javascript:0', 'me/registry@background:errands/requests/e1.json': { id: 'e1', note: 'Look here', dest: 'me/dest:d' } },
  methods: { async recentFiles() { return []; } } });
window.GH = gh.GH;
const asked = [], said = [];
const here = async (p) => { runLib(window, 'lib/' + p); };
let load = here;
window.gh = { load: (p, o) => { asked.push([p, o]); return /^(kits\/(stage-|swipe-deck|subject-channel))/.test(p) ? load(p) : Promise.resolve(); } };
const Alpine = await startAlpine(window, ['lib/alpine-bundle.js', 'lib/kits/url-params.js', 'lib/kits/errands.js', 'lib/kits/text-diff.js', 'lib/kits/git-change.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/viewer.js', 'lib/alpineComponents/drag-splitter.js', ...STAGE_KITS, STAGE]);
Alpine.store('toast', (icon, text) => { said.push(text); });
const store = Alpine.store('browser');
store.gh = new gh.GH({ token: 't', repo: 'me/open' });
window.__app = { REGISTRY_REPO: 'me/registry', estateRepos: [] };
const IN = window.StageIntake, partsAsked = () => asked.map(([p]) => p).filter(p => p.startsWith('kits/stage-')).map(p => /stage-(\w+)/.exec(p)[1]);
const slides = () => [...document.querySelectorAll('[data-reader-slide]')];
const TWO = () => [IN.textItem('a.txt', 'one\n'), IN.textItem('b.txt', 'two\n')];
// A Stage on the page with `stage` staged, no part's file in the window yet, and
// `loader` to bring one.
const bench = async (stage = [], loader = here) => {
  for (const p of Object.values(STAGE_PARTS)) delete window[p.ns];
  load = loader; asked.length = said.length = 0;
  Object.assign(store, { stage, stageOffers: [], stageFocus: '' });
  const m = await mount(window, 'stager');
  return { ...m, d: m.data, done: async () => { m.data._cmpDeck?.drop(); m.data._rDeck?.drop(); store.stage = []; await tick(2); m.done(); } };
};

test('a Stage with nothing staged asks for the errands alone, and draws them', async () => {
  const b = await bench();
  try {
    await until(() => b.el.querySelector('[data-pattern="list-detail"] [data-part="detail"]'), 'the errand\'s card');
    assert.match(b.el.querySelector('[data-pattern="list-detail"]').textContent, /Look here/);
    assert.deepEqual(partsAsked(), ['errands']);
    b.d.dictCancel(); b.d.invalidateDiff(); b.d._rSyncChrome(0);
    assert.deepEqual(partsAsked(), ['errands'], 'a rest asks for nothing');
  } finally { await b.done(); }
});

test('a tap on a staged file opens the reader, and Compare the comparison, each file read once', async () => {
  const b = await bench(TWO());
  try {
    await until(() => partsAsked().length, 'the errands');
    await b.d.view(store.stage[1]);
    assert.deepEqual(partsAsked(), ['errands', 'reader']);
    assert.ok(asked.findIndex(([p]) => p === 'kits/swipe-deck.js') >= 0, 'its deck is asked for with it');
    assert.equal(b.d.reader.name, 'b.txt');
    await b.d.openCompare(1);
    assert.deepEqual(partsAsked(), ['errands', 'reader', 'compare']);
    await until(() => b.d.diffRows, 'the difference');
    assert.equal(b.d.readerPairLabel(1), 'b.txt ↔ a.txt');
    b.d._cmpDrop();
    await b.d.view(store.stage[0]);
    assert.equal(b.d.reader.name, 'a.txt');
    assert.equal(partsAsked().length, 3, 'nothing is read again');
  } finally { await b.done(); }
});

test('dictation whose listener did not load says so, and the next tap has it', async () => {
  const b = await bench();
  let fail = true;
  const was = window.gh;
  window.gh = { load: async (p, o) => { asked.push([p, o]); if (p !== 'kits/dictate.js') return was.load(p, o); if (fail || !o?.retry) throw new Error('offline'); window.Dictate = { create: () => ({ text: '', segments: [], start() {}, stop() {}, paint() {} }) }; } };
  try {
    await b.d.dictStart();
    assert.deepEqual(said, ['Dictate: offline']);
    assert.equal(b.d.dictOpen, false);
    fail = false;
    await b.d.dictStart();
    assert.equal(b.d.dictOpen, true);
  } finally { window.gh = was; delete window.Dictate; await b.done(); }
});

test('of two taps while the reader is on its way, the later one is what opens', async () => {
  const b = await bench(TWO());
  let arrive; const held = new Promise(r => { arrive = r; });
  load = async (p) => { if (/reader/.test(p)) await held; return here(p); };
  try {
    const one = b.d.view(store.stage[0]), two = b.d.view(store.stage[1]);
    await until(() => partsAsked().includes('reader'), 'the reader to be asked for');
    assert.equal(b.d.reader, null, 'nothing is open yet');
    arrive(); await one; await two;
    assert.equal(b.d.reader.name, 'b.txt');
    await until(() => slides().length, 'a slide');
    assert.equal(new Set(slides().map(e => e.dataset.readerSlide)).size, slides().length, 'one deck, not two');
    assert.equal(partsAsked().filter(k => k === 'reader').length, 1);
  } finally { arrive(); await b.done(); }
});

test('a file taken off the Stage while the reader was on its way opens nothing', async () => {
  const b = await bench(TWO().slice(0, 1));
  let arrive; const held = new Promise(r => { arrive = r; });
  load = async (p) => { if (/reader/.test(p)) await held; return here(p); };
  try {
    const tap = b.d.view(store.stage[0]);
    store.stage = []; arrive(); await tap;
    assert.equal(b.d._rDeck, null);
    assert.equal(slides().length, 0);
  } finally { arrive(); await b.done(); }
});

test('a reader that does not load is said, and the next tap opens it', async () => {
  const b = await bench(TWO()), notes = [], was = window.__note;
  window.__note = (e, at) => notes.push([at.where, at.why]);
  load = async (p) => { if (/reader/.test(p)) throw new Error('offline'); return here(p); };
  try {
    await b.d.view(store.stage[0]);
    assert.deepEqual(said, ['The reader did not load: offline']);
    assert.deepEqual(notes, [['alpineComponents/stage.js', 'The reader did not load']]);
    assert.equal(b.d.reader, null);
    load = here;
    await b.d.view(store.stage[0]);
    assert.equal(b.d.reader.name, 'a.txt');
    assert.ok(asked.filter(([p]) => /reader/.test(p)).every(([, o]) => o?.retry), 'the loader is told it is another try');
  } finally { window.__note = was; await b.done(); }
});

test('errands that did not load stand as a line with a way to try again', async () => {
  let fail = true;
  const b = await bench([], async (p) => { if (/errands/.test(p) && fail) throw new Error('offline'); return here(p); });
  const line = () => [...b.el.querySelectorAll('[data-stage-part-error]')].find(e => e.style.display !== 'none');
  try {
    await until(line, 'the line');
    assert.match(line().textContent, /The errands did not load: offline/);
    fail = false;
    line().querySelector('button').click();
    await until(() => b.d.errands?.length, 'the errands');
    await until(() => !line(), 'the line to go');
  } finally { await b.done(); }
});

test('a change package draws its card when it is staged, and a second one is checked with no second read', async () => {
  const b = await bench();
  const pack = (sha) => IN.take({ text: JSON.stringify({ schema: 'git-change/1', repository: 'me/x', proposed_branch: 'claude/y', payload: { data: 'AA==', sha256: sha } }), name: 'c-' + sha + '.git-change.json' });
  try {
    await until(() => partsAsked().length, 'the errands');
    assert.equal(b.el.querySelector('[data-at="git-change-mismatch"]'), null, 'no card is drawn before there is one');
    pack('one');
    await until(() => b.d.gitChangeVerified === 'mismatch', 'the check');
    assert.ok(b.el.querySelector('[data-at="git-change-mismatch"]'), 'the card');
    assert.ok(b.el.querySelector('[x-model="gitChangeOpenDraftPr"]'), 'and its options under Send');
    assert.equal(b.d.destSpec, 'me/x@claude/y', 'the Stage is aimed whether or not the card is there yet');
    assert.equal(partsAsked().filter(k => k === 'change').length, 1);
  } finally { b.d.destSpec = ''; await b.done(); }
});

test('the paste bar is drawn when a paste carried more, and what was picked stays when it closes', async () => {
  const b = await bench();
  const html = '<table><tr><td>1</td></tr></table>';
  try {
    await IN.takeFlavors([{ kind: 'text', type: 'text/plain', text: '1', size: 1 }, { kind: 'text', type: 'text/html', text: html, size: html.length }]);
    await until(() => b.el.querySelector('[data-title-tip="Done: keep what is staged"]'), 'the bar');
    const fl = b.d.offers.find(f => /html/.test(f.type));
    assert.equal(b.d.flavorStaged(fl), false);
    await b.d.toggleFlavor(fl);
    assert.equal(store.stage.length, 2);
    b.d.dismissOffers();
    assert.equal(store.stage.length, 2);
  } finally { await b.done(); }
});

test('dictation starts with its bar drawn, so the first words have somewhere to land', async () => {
  const b = await bench();
  let told = null;
  window.Dictate = { create: (on) => { told = on; return { text: '', interim: '', segments: [], start() { this.listening = true; on.onState(); }, stop() {}, flush() {}, paint() {}, available: () => true }; } };
  try {
    await b.d.dictStart();
    assert.ok(b.d.dictOpen && b.d.dictOn);
    assert.equal(b.d._dictHost?.isConnected, true, 'the bar is on the page and bound');
    assert.ok(told);
    b.d.dictCancel();
    assert.equal(b.d.dictOpen, false);
  } finally { delete window.Dictate; await b.done(); }
});

// The link's reading is set before either file is here.
test('a link that opens on its comparison opens it, against the file and in the view it names', async () => {
  const three = [...TWO(), IN.textItem('c.txt', 'three\n')];
  const read = window.StageLink.read;
  window.StageLink.read = () => ({ items: [], prompts: [{ label: 'L', ask: 'A' }], mode: 'diff', view: 'patch', cmp: IN.keyOf(three[2]), dest: '', gz: '' });
  let b;
  try {
    b = await bench();
    store.stage = three;   // the shell seeds a link's files once the Stage is up
    await until(() => b.d._cmpDeck && b.d.diffRows, 'the comparison');
    assert.equal(b.d.readerPairLabel(0), 'a.txt ↔ c.txt');
    assert.equal(b.d.cmpView, 'patch');
    assert.equal(b.d.diffPrompts[0].label, 'L');
  } finally { window.StageLink.read = read; await b.done(); }
});

test('all of it stayed quiet', () => assert.deepEqual(problems, []));
