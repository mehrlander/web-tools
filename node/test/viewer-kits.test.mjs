// The viewer keeps each kind of document in a file of its own, joined the first
// time one of its modes is opened (lib/alpineComponents/viewer.js, VIEW_KITS).
//
// viewer.js is the frame, the choice of a mode, and the modes a text file or an
// image is read in. These checks keep it one, and keep the kits reachable:
//   - every mode is drawn by one kit, or by viewer.js while INLINE names it.
//     INLINE only shrinks: a new mode gets a file, and one that leaves drops out.
//   - each kit draws the modes that name it, and no member is defined twice.
//   - a member a kit reads is the registry's own, or of a kit that every mode
//     drawn with it names too.
//   - a viewer that starts with none asks for a kit when its mode is opened, once,
//     and a late or failed one leaves the pane right and is asked for again.
// No line limit applies.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { makeWindow, mount, repoRoot, runLib, startAlpine, tick, until, withBase64 } from './bootstrap.mjs';
import { VIEWER, VIEW_KITS, kitFile } from './viewer-source.mjs';

const acorn = createRequire(import.meta.url)('acorn');
const INLINE = ['raw', 'code', 'comments', 'preview', 'history', 'changes', 'table', 'tree', 'edit', 'image', 'codepen'];

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const asked = [], noted = [];
let load = async (p) => { if (p.startsWith('kits/viewer-')) runLib(window, 'lib/' + p); };   // the readers of the files stay out
window.gh = { load: (p, o) => { asked.push([p, o]); return load(p); } };
window.__note = (e, at) => noted.push([e.message, at.where]);
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', VIEWER]);
const R = window.ViewRegistry, own = new Set(Object.keys(R)), MODES = Array.from(R.modules, m => ({ id: m.id, kits: [...m.kits || []], drawn: !!m.render }));
R.loadAsset = async () => {};
withBase64(window.GH);

const kit = (key) => { const w = {}; runLib(w, kitFile(key)); const { modes = {}, ...members } = w[VIEW_KITS[key].ns](R); return { modes, members }; };

test('the table and the files name the same kits, and each file sets its one name', () => {
  assert.deepEqual(Object.values(VIEW_KITS).map(k => 'lib/' + k.path).sort(),
    readdirSync(path.join(repoRoot, 'lib/kits')).filter(f => /^viewer-.*\.js$/.test(f)).map(f => 'lib/kits/' + f).sort());
  for (const [key, { ns }] of Object.entries(VIEW_KITS)) { const w = {}; runLib(w, kitFile(key)); assert.deepEqual(Object.keys(w), [ns], key); }
});

test('every mode is drawn by one kit, or by viewer.js while INLINE names it', () => {
  const by = new Map(MODES.map(m => [m.id, m.kits.filter(k => { assert.ok(VIEW_KITS[k], `${m.id} names ${k}, which is no kit`); return m.id in kit(k).modes; })]));
  assert.deepEqual(MODES.filter(m => !m.kits.length && !INLINE.includes(m.id)).map(m => m.id), [],
    'a new mode gets a file of its own: a kit in VIEW_KITS (viewer.js) that draws it, and the mode names the kit');
  assert.deepEqual(MODES.filter(m => m.kits.length && (m.drawn || by.get(m.id).length !== 1)).map(m => [m.id, by.get(m.id)]), [], 'a mode with kits is drawn by one of them, and not by viewer.js');
  assert.deepEqual(INLINE.filter(id => !MODES.some(m => m.id === id && m.drawn)), [], 'these left viewer.js; drop them from INLINE');
  for (const key of Object.keys(VIEW_KITS)) for (const id of Object.keys(kit(key).modes)) assert.ok(MODES.find(m => m.id === id)?.kits.includes(key), `${key} draws ${id}, which does not name it`);
});

test('no member is defined twice, and each a kit reads is there when the kit runs', () => {
  const where = new Map(), bad = [];
  for (const key of Object.keys(VIEW_KITS)) for (const n of Object.keys(kit(key).members)) {
    if (own.has(n) || where.has(n)) bad.push(`${n}, in ${key} and ${where.get(n) || 'viewer.js'}`);
    where.set(n, key);
  }
  for (const key of Object.keys(VIEW_KITS)) {
    const src = readFileSync(path.join(repoRoot, kitFile(key)), 'utf8'), beside = MODES.filter(m => m.kits.includes(key)).map(m => m.kits), sets = new Set(), reads = new Set();
    (function walk(n, up) {
      if (!n || typeof n !== 'object') return;
      if (Array.isArray(n)) return n.forEach(x => walk(x, up));
      if (n.type === 'MemberExpression' && !n.computed && (n.object.type === 'ThisExpression' || n.object.name === 'ViewRegistry'))
        (up?.type === 'AssignmentExpression' && up.left === n ? sets : reads).add(n.property.name);
      for (const k in n) if (k !== 'type') walk(n[k], n);
    })(acorn.parse(src, { ecmaVersion: 'latest' }));
    assert.ok(beside.length, `${key} is named by no mode`);
    for (const n of reads) if (!own.has(n) && !sets.has(n) && !beside.every(kits => kits.includes(where.get(n)))) bad.push(`${n}, read in ${key}${where.has(n) ? `, is of ${where.get(n)}` : ', is defined nowhere'}`);
  }
  assert.deepEqual(bad, []);
});

// ── A viewer that starts with none of them ───────────────────────────────────
const pane = (v) => v.el.querySelector('[data-view-body]');
const kitsAsked = () => asked.map(([p]) => p).filter(p => p.startsWith('kits/viewer-'));
const viewer = () => mount(window, 'viewer({ bindStore: false })');
const show = (v, name) => v.data.show(name, 'x', { local: true });

test('a text file asks for no kit, and a mode asks for its own the first time it is opened', async () => {
  const v = await viewer();
  try {
    await show(v, 'a.txt');
    assert.deepEqual(kitsAsked(), []);
    await show(v, 'a.docx');
    assert.equal(v.data.mode, 'page');
    assert.deepEqual(kitsAsked(), ['kits/viewer-docx.js']);
    assert.match(pane(v).textContent, /This file is local and its bytes did not survive/, 'drawn by the kit');
    const w = await viewer();
    await show(w, 'b.docx');
    assert.deepEqual(kitsAsked(), ['kits/viewer-docx.js'], 'joined once for every viewer on the page');
    w.done();
  } finally { v.done(); }
});

test('a kit that does not load is said in the pane, and choosing the mode again loads it', async () => {
  const v = await viewer(), was = load;
  noted.length = asked.length = 0;
  load = async (p) => { if (/viewer-pdf/.test(p)) throw new Error('Failed to load script lib/' + p + ': offline'); return was(p); };
  try {
    await show(v, 'a.pdf');
    assert.match(pane(v).textContent, /viewer-pdf\.js: offline, so the file cannot be shown this way/);
    assert.equal(v.data.viewLoading, false, 'no spinner stays');
    assert.equal(v.data.mode, 'pdf', 'the strip shows the mode that was asked for');
    assert.deepEqual(noted.map(([, at]) => at), ['alpineComponents/viewer.js'], 'noted once');
    await show(v, 'a.txt');
    assert.equal(v.data.mode, 'raw', 'the viewer still opens other files');
    load = was;
    await show(v, 'a.pdf');
    assert.match(pane(v).textContent, /This file is local and its bytes did not survive/);
    assert.ok(asked.filter(([p]) => /viewer-pdf/.test(p)).every(([, o]) => o?.retry), 'the loader is told it is another try');
  } finally { load = was; v.done(); }
});

test('a kit that arrives late draws nothing over the file opened since, and is there for the next', async () => {
  const v = await viewer(), was = load;
  let arrive; const held = new Promise(r => { arrive = r; });
  load = async (p) => { if (/viewer-pptx/.test(p)) await held; return was(p); };
  try {
    const slow = show(v, 'a.pptx');
    await until(() => kitsAsked().includes('kits/viewer-pptx.js'), 'the deck\'s kit to be asked for');
    assert.equal(v.data.viewLoading, true, 'the viewer says it is loading');
    await show(v, 'b.txt');
    arrive(); await slow; await tick();
    assert.deepEqual([v.data.file, v.data.mode], ['b.txt', 'raw']);
    assert.equal(pane(v).querySelector('[data-slides]'), null);
    await show(v, 'a.pptx');
    assert.ok(pane(v).querySelector('[data-slides="root"]'));
    assert.equal(kitsAsked().filter(p => /pptx/.test(p)).length, 1);
  } finally { load = was; v.done(); }
});

test('a workbook\'s modes share what opened it: each asks only for what is its own', async () => {
  const v = await viewer(); asked.length = 0;
  window.xlsxKit = { readZip: async () => { throw new Error('no'); } };
  try {
    await v.data.show('a.xlsx', 'data:x;base64,UEs=', { local: true });
    assert.equal(v.data.mode, 'sheet');
    assert.deepEqual(kitsAsked().sort(), ['kits/viewer-sheet-draw.js', 'kits/viewer-sheet-pivot.js', 'kits/viewer-sheet-select.js', 'kits/viewer-sheet.js', 'kits/viewer-workbook.js']);
    assert.match(pane(v).textContent, /did not open as a workbook/);
    asked.length = 0; await v.data.switchMode('xlsx');
    assert.deepEqual(kitsAsked(), ['kits/viewer-grid.js']);
    asked.length = 0; await v.data.switchMode('xlsx-structure');
    assert.deepEqual(kitsAsked(), ['kits/viewer-structure.js']);
    assert.match(pane(v).textContent, /did not open as a workbook/);
  } finally { delete window.xlsxKit; v.done(); }
});

test('the library a mode reads its file by is asked for beside its kit, and once it failed, again', async () => {
  const v = await viewer(), was = load; asked.length = noted.length = 0;
  let arrive; const held = new Promise(r => { arrive = r; });
  load = async (p) => { if (p === 'kits/pdf.js') throw new Error('offline'); };
  const redo = R.joinKit; R.joinKit = async (k) => { await held; return redo.call(R, k); };
  try {
    const slow = v.data.show('a.pdf', 'data:application/pdf;base64,UEs=', { local: true });
    await until(() => asked.some(([p]) => p === 'kits/pdf.js'), 'the PDF reader to be asked for');
    assert.equal(v.data.viewLoading, true, 'while its kit is still on the way');
    arrive(); await slow;
    assert.match(pane(v).textContent, /Could not read the PDF: offline/);
    assert.equal(noted.length, 1, 'the mode\'s own ask says it, once');
    load = async (p) => { if (p === 'kits/pdf.js') window.pdf = { firstLook: async () => { throw new Error('two bytes are no PDF'); } }; };
    await v.data.switchMode('pdf');
    assert.match(pane(v).textContent, /two bytes are no PDF/, 'the reader is there now');
  } finally { load = was; R.joinKit = redo; delete window.pdf; v.done(); }
});

// A page can hold two viewers at two refs (pages/toss-render.html). Each is given
// its own ref's kit, by its own loader, whatever the other has put on window.
test('a second viewer.js asks for its own kits, and leaves the first its own', async () => {
  const first = window.ViewRegistry; asked.length = 0;
  runLib(window, VIEWER);
  const second = window.ViewRegistry;
  try {
    assert.notEqual(second, first);
    await second.prepare('slides');
    assert.deepEqual(kitsAsked(), ['kits/viewer-pptx.js']);
    assert.notEqual(second.modules.find(m => m.id === 'slides').after, first.modules.find(m => m.id === 'slides').after);
  } finally { window.ViewRegistry = first; }
});

test('all of it stayed quiet', () => assert.deepEqual(problems, []));
