// Three behaviours ported up from mehrlander/home's submittal reader, which had
// grown its own docx/markdown/workbook stack beside this one.
//
// The point of each is that the viewer was WRONG without it, not merely
// different. Frontmatter: a `---` block is typed metadata across this estate,
// and markdown renders the fence as a rule and the next line as a setext
// heading, so a document opened on "date: …" set larger than its own title.
// Word tables: a document table cell holds a sentence and has to wrap, the
// opposite of a spreadsheet cell, and without the rule a prose table ran off
// the side of the pane. Sheets: the tab row is the right answer inside a pane
// and the wrong one on a phone at ten sheets, and a host could not build
// anything else because it could not learn what the sheets were called.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, runLib } from './bootstrap.mjs';
import { joinViewKits } from './viewer-source.mjs';

const { window } = makeWindow();
let viewer;
window.Alpine = { data: (name, make) => { viewer = make; }, store: () => ({}) };
runLib(window, 'lib/kits/swipe-deck.js', 'lib/vanilla-bundle.js', 'lib/alpineComponents/viewer.js');
window.document.dispatchEvent(new window.Event('alpine:init'));
await joinViewKits(window);
const R = window.ViewRegistry;

// ── frontmatter ──────────────────────────────────────────────────────────────

test('a leading YAML block is removed before the markdown is parsed', () => {
  const md = '---\ndate: 2026-07-26\nstatus: living\n---\n# Real Title\n\nBody.\n';
  assert.equal(R.stripFrontmatter(md), '# Real Title\n\nBody.\n');
});

test('CRLF frontmatter is removed too', () => {
  const md = '---\r\ndate: 2026-07-26\r\n---\r\n# Title\r\n';
  assert.equal(R.stripFrontmatter(md), '# Title\r\n');
});

test('a rule further down the file is a rule, not a fence', () => {
  // The anchor is the whole rule: only a block that OPENS the file is metadata.
  const md = '# Title\n\nSome prose.\n\n---\n\nMore prose.\n';
  assert.equal(R.stripFrontmatter(md), md);
});

test('a body with two rules further down is not read as a fence pair', () => {
  // Only a fence that OPENS the file counts; an unanchored match would close
  // the pair between the two mid-file rules and swallow what lies before it.
  const md = '# T\n\ntext\n\n---\n\nmid\n\n---\n\nend\n';
  assert.equal(R.stripFrontmatter(md), md);
});

test('a document with no frontmatter is returned unchanged', () => {
  for (const md of ['# Title\n', '', 'plain text', '--- not a fence\n']) {
    assert.equal(R.stripFrontmatter(md), md);
  }
});

test('nullish content does not throw', () => {
  assert.equal(R.stripFrontmatter(undefined), '');
  assert.equal(R.stripFrontmatter(null), '');
});

test('the preview module runs the body through it, not the raw content', () => {
  window.marked = { parse: (md) => md };
  window.DOMPurify = { sanitize: (html) => html, addHook: () => {} };
  try {
    const html = R.modules.find(m => m.id === 'preview').render({ ext: 'md', content: '---\ndate: 2026-07-26\n---\n# Real Title\n' });
    assert.match(html, /# Real Title/);
    assert.doesNotMatch(html, /date:/);
  } finally { delete window.marked; delete window.DOMPurify; }
});

// ── the Word table rule ──────────────────────────────────────────────────────

test('a Word table wraps and is held to the pane', () => {
  // The rules live in the module's scoped stylesheet, which render() returns
  // inline with the markup rather than injecting.
  const src = R.modules.find(m => m.id === 'docx').render();
  assert.match(src, /table-layout:\s*fixed/, 'a prose table can still run off the pane');
  assert.match(src, /overflow-wrap:\s*anywhere/, 'a long cell cannot break');
});

test('a Word table and a spreadsheet table are styled opposite, deliberately', () => {
  // The distinction is the finding, so it is held: nothing in the docx sheet
  // may pin a cell to one line, which is exactly what a SHEET cell needs.
  const src = R.modules.find(m => m.id === 'docx').render();
  assert.doesNotMatch(src, /white-space:\s*nowrap/,
    'the docx stylesheet pins cells to one line, which is the spreadsheet rule');
  assert.match(drawWith(layoutWith({})), /td\{[^}]*white-space:nowrap/, 'and the sheet does');
});

// ── the sheet list ───────────────────────────────────────────────────────────

// The publication is a shared helper rather than a line inside one module,
// because BOTH sheet modes have to publish it: home's submittal page reads
// __sheets to build its swipe deck, and a reader who switched to the grid must
// not lose the deck. Called directly here rather than matched in source.
const fakeHost = () => ({ root: {} });

test('the sheet publication carries a list and a way to switch', () => {
  const host = fakeHost();
  const sheets = [{ key: 'sheet1', s: { name: 'Form', cellCount: 12 } },
                  { key: 'sheet2', s: { name: null, cellCount: 0 } }];
  R.publishSheets(host, sheets, () => {}, () => false);
  // Names, because a deck labels its slides; a bare count would not do. A
  // sheet the workbook never claimed keeps its part name.
  // Spread into a node-realm literal, and each entry too: the helper builds
  // them inside jsdom and assert/strict compares prototypes.
  assert.deepEqual([...host.root.__sheets.list].map(o => ({ ...o })),
    [{ name: 'Form', cellCount: 12 }, { name: 'sheet2', cellCount: 0 }]);
  assert.equal(typeof host.root.__sheets.show, 'function');
});

test('the switch is guarded by the mount still being alive and in range', () => {
  const seen = [];
  const host = fakeHost();
  const sheets = [{ key: 's1', s: {} }, { key: 's2', s: {} }];
  R.publishSheets(host, sheets, (i) => seen.push(i), () => false);
  host.root.__sheets.show(1);
  host.root.__sheets.show(-1);
  host.root.__sheets.show(2);
  assert.deepEqual(seen, [1], 'out of range is ignored, not clamped');

  const dead = fakeHost();
  R.publishSheets(dead, sheets, (i) => seen.push(i), () => true);
  dead.root.__sheets.show(0);
  assert.deepEqual(seen, [1], 'a superseded mount does not paint over the current file');
});

// A workbook of two sheets mounted in one of the two modes, over a kit and a
// Tabulator that hold one cell a sheet.
async function workbookIn(id) {
  const mod = R.modules.find(m => m.id === id), root = window.document.createElement('div');
  const sheets = ['Alpha', 'Beta'].map((name, i) => ({ key: 'sheet' + (i + 1), s: { name, cellCount: 1, merges: [] } }));
  R.loadLib = async () => {};
  R.openWorkbook = async () => ({ xl: {}, sheets, size: 1 });
  window.xlsxKit = { sheetRows: (s) => [{ Row: 1, A: s.name }], sheetLayout: () => layoutWith({}), workbookNotes: () => [],
    colLetter: (n) => String.fromCharCode(65 + n), colIndex: (a) => a.charCodeAt(0) - 65, cellStyle: () => null, formulaFor: () => '', formulaText: () => '', cellFormat: () => null };
  window.Tabulator = class {
    constructor(el, { data }) { this.rows = data.map((d) => ({ getData: () => d, scrollTo() {}, getElement: () => el })); }
    on(ev, fn) { fn(); }
    getRows() { return this.rows; }
    destroy() {}
  };
  root.innerHTML = mod.render({});
  window.document.body.append(root);
  await mod.after({ name: 'book.xlsx', ext: 'xlsx', local: true }, { root, opts: {}, alive: () => true, report: () => {} });
  return root;
}

test('both sheet modes publish, so switching mode does not cost the host its deck', async () => {
  for (const id of ['sheet', 'xlsx']) {
    const root = await workbookIn(id);
    assert.deepEqual([...root.__sheets.list].map(s => s.name), ['Alpha', 'Beta'], `${id} does not publish its sheets`);
    assert.deepEqual([...root.querySelectorAll('[role=tab]')].map(b => b.textContent), ['Alpha', 'Beta'], `${id} does not mount the tab strip`);
    root.remove();
  }
});

test('show() drops what the last file published', async () => {
  const v = viewer({});
  v.$root = { __sheets: { list: [] } };
  let left;
  v.switchMode = async () => { left = v.$root.__sheets; };
  await v.show('a.txt', 'x');
  assert.equal(left, null, 'a host can read the previous workbook between show() and the next mount');
});

// ── the sheet render's three overlays ────────────────────────────────────────
//
// drawSheet turns a layout into markup. The layout itself is the kit's, and
// node/test/xlsx.test.mjs holds it; what is checked here is that each of the
// three things a sheet carries beside its cells reaches the page.

const layoutWith = (cell, extra = {}) => ({
  cols: [{ index: 0, width: 60 }, { index: 1, width: 60 }],
  rows: [{ row: 1, height: 20, cells: [
    { col: 0, text: 'A', numeric: false, style: null, raw: null, cf: null,
      colSpan: 1, rowSpan: 1, spillLeft: 0, spillRight: 0 },
    { col: 1, text: 'B', numeric: false, style: null, raw: null, cf: null,
      colSpan: 1, rowSpan: 1, spillLeft: 0, spillRight: 0, ...cell },
  ] }],
  maxCol: 1, freeze: null, truncated: null, drawings: [], cfSkipped: 0, empty: false,
  ...extra,
});

const drawWith = (layout, kit = {}) => {
  const prev = window.xlsxKit;
  window.xlsxKit = {
    sheetLayout: () => layout,
    colLetter: (n) => String.fromCharCode(65 + n), colIndex: (a) => a.charCodeAt(0) - 65,
    cellStyle: () => null,
    dxfStyle: () => ({ bold: true, color: '#ffffff', fill: '#ff0000' }),
    ...kit,
  };
  try { return R.drawSheet({ name: 'S', merges: [] }, {}, 'sheet1').innerHTML; }
  finally { window.xlsxKit = prev; }
};

// Centred text with empty neighbours on both sides. The kit says how far the
// neighbours ALLOW a spill; the renderer decides how far the text NEEDS one.
const centredRow = (text, left, right) => ({
  cols: [0, 1, 2, 3, 4].map(index => ({ index, width: 60 })),
  rows: [{ row: 1, height: 20, cells: [0, 1, 2, 3, 4].map(col => ({
    col, text: col === 2 ? text : '', numeric: false, style: col === 2 ? 7 : null, raw: null, cf: null,
    colSpan: 1, rowSpan: 1, spillLeft: col === 2 ? left : 0, spillRight: col === 2 ? right : 0 })) }],
  maxCol: 4, freeze: null, truncated: null, drawings: [], cfSkipped: 0, empty: false,
});
const centred = { cellStyle: (xl, s) => (String(s) === '7' ? { align: 'center' } : null) };

test('short centred text stays in its own cell, however many neighbours are empty', () => {
  // "6-8" over a run of blanks two to the left and one to the right was drawn
  // centred over the whole run, across a column line from its own cell.
  const html = drawWith(centredRow('6-8', 2, 1), centred);
  assert.doesNotMatch(html, /margin-left:-/, 'no spill for text that fits');
});

test('long centred text spills the same distance each way, about its own centre', () => {
  const html = drawWith(centredRow('A heading far wider than one sixty-pixel column', 2, 1), centred);
  const m = /width:(\d+)px;margin-left:-(\d+)px;margin-right:-(\d+)px/.exec(html);
  assert.ok(m, 'the text spills');
  assert.equal(m[2], m[3], 'evenly, so its centre stays on its own cell');
  assert.ok(Number(m[2]) <= 60, 'and no further than the narrower side allows');
});

// Row groups: rows 2-3 fold under summary row 4, and the margin's +/- box
// and level buttons fold and unfold them in place.
test('a row group draws a +/- box on its summary row and folds its rows in place', () => {
  const row = (n, level, hidden) => ({ row: n, height: 20, level, hidden, cells: [
    { col: 0, text: String(n), numeric: false, style: null, raw: null, cf: null,
      colSpan: 1, rowSpan: 1, spillLeft: 0, spillRight: 0 }] });
  const layout = {
    cols: [{ index: 0, width: 60 }], maxCol: 0, freeze: null, truncated: null, drawings: [], cfSkipped: 0, empty: false,
    rows: [row(1, 0, false), row(2, 1, true), row(3, 1, true), row(4, 0, false)],
    outline: { levels: 1, summaryBelow: true, groups: [{ level: 1, r1: 2, r2: 3, summary: 4, collapsed: true }] },
  };
  const prev = window.xlsxKit;
  window.xlsxKit = { sheetLayout: () => layout, colLetter: (n) => String.fromCharCode(65 + n), colIndex: (a) => a.charCodeAt(0) - 65, cellStyle: () => null };
  let el;
  try { el = R.drawSheet({ name: 'S', merges: [] }, {}, 'sheet1'); } finally { window.xlsxKit = prev; }
  const hidden = () => [...el.querySelectorAll('tbody tr.xl-ol-hid')].map(tr => tr.querySelector('th').dataset.r);
  const box = el.querySelector('tr:last-child .xl-ol-btn');
  assert.ok(box, 'the summary row carries the box');
  assert.equal(box.textContent, '+');
  assert.deepEqual(hidden(), ['2', '3'], 'folded as the file saved it');
  box.dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(hidden(), [], 'the box unfolds the group');
  assert.equal(box.textContent, '\u2212');
  el.querySelector('.xl-ol-lv[data-lv="1"]').dispatchEvent(new window.MouseEvent('click', { bubbles: true }));
  assert.deepEqual(hidden(), ['2', '3'], 'level 1 folds every group');
});

test('a conditional format reaches the page as its own rule, not an inline style', () => {
  const html = drawWith(layoutWith({ cf: 3 }));
  assert.match(html, /td\.cf3\{[^}]*background:#ff0000/, 'the dxf became a rule');
  assert.match(html, /class="cf3"/, 'and the cell claims it');
  // After the cell's own style rules, so a conditional format wins on what it
  // sets and leaves the rest of the cell standing.
  assert.ok(html.indexOf('td.cf3{') > html.indexOf('td.n{'), 'rule order decides the cascade');
});

test('a cell with no conditional format carries no class for one', () => {
  assert.doesNotMatch(drawWith(layoutWith({})), /class="cf/);
});

test('a validation list gets the caret and its options in the note', () => {
  const html = drawWith(layoutWith({ note: { kind: 'list', title: '', prompt: '', options: ['Bill', 'Budget'] } }));
  assert.match(html, /class="dv"/);
  assert.match(html, /data-title-tip="One of: Bill, Budget"/);
});

test('an input message gets the corner wedge and the form’s own words', () => {
  const html = drawWith(layoutWith({ note: { kind: 'instruction', title: 'Fee Code', prompt: 'Enter the four digit code.', options: null } }));
  assert.match(html, /class="note"/);
  // Excel draws the field name bold above the message, so the render does too
  // rather than inventing "Fee Code: Enter …" for something already formatted.
  assert.match(html, /data-title-tip-lead="Fee Code"/);
  assert.match(html, /data-title-tip="Enter the four digit code\."/);
});

test('a long option list is trimmed in the note and says how many it dropped', () => {
  const options = Array.from({ length: 55 }, (_, i) => 'opt' + i);
  const html = drawWith(layoutWith({ note: { kind: 'list', title: '', prompt: '', options } }));
  assert.match(html, /and 15 more/);
});

// ── comments ─────────────────────────────────────────────────────────────────
//
// The one annotation a person wrote by hand, and the one mark on the sheet that
// is not this render's invention: Excel draws the red corner itself.

const commented = (over = {}) => layoutWith({ note: {
  kind: 'comment', title: '', prompt: '', options: null,
  comment: { author: 'Shields, Sharon (OFM)', text: 'Include sales tax.' }, ...over } });

test('a comment wears Excel\'s red corner and names who left it', () => {
  const html = drawWith(commented());
  assert.match(html, /class="note cmt"/, 'cmt recolours the wedge the note class draws');
  assert.match(html, /td\.cmt::before\{border-top-color:#dc2626/);
  assert.match(html, /data-title-tip-lead="Shields, Sharon \(OFM\):"/,
    'Excel writes the author with a colon over the comment, and bold');
  assert.match(html, /data-title-tip="Include sales tax\."/);
});

test('a comment outranks a list, so one cell wears one mark', () => {
  // The kit already decided this by setting `kind`; what is held here is that
  // the render obeys it rather than re-deciding from whichever field is set.
  const html = drawWith(commented({ options: ['Yes', 'No'] }));
  assert.match(html, /class="note cmt"/);
  assert.doesNotMatch(html, /class="[^"]*\bdv\b/, 'the caret would be a second mark on one cell');
  assert.match(html, /One of: Yes, No/, 'and the choices are still in the note');
});

test('everything a commented cell knows arrives in one note, in reading order', () => {
  const html = drawWith(commented({ title: 'Rate', prompt: 'Hourly.' }), {});
  // Read back off the DOM, so the &#10; the markup carries is a real newline
  // here; a reader sees the break either way.
  const note = /\bdata-title-tip="([^"]*)"/.exec(html)[1];
  assert.equal(note, 'Include sales tax.\n\nRate: Hourly.',
    'the comment first, the form\'s own instruction after, separated by a blank line');
  assert.match(html, /data-title-tip-lead="Shields, Sharon \(OFM\):"/,
    'the author took the lead line, so the form\'s own title comes back inline');
});

test('a fact never rides in a title attribute', () => {
  // House style rule 10: a title reaches no touch screen and cannot be captured
  // in a screenshot, so a fact parked in one is invisible to a pixel review.
  const html = drawWith(commented({ title: 'Rate', prompt: 'Hourly.', options: ['Yes'] }));
  assert.doesNotMatch(html, /\stitle="/, 'the cell markup carries a title attribute');
});

test('a picture is drawn inside its own cell, positioned by its offsets', () => {
  const html = drawWith(layoutWith({}, {
    drawings: [{ row: 1, col: 1, dx: 4, dy: 6, width: 120, height: 40,
               src: 'data:image/png;base64,AAAA', name: 'Logo' }],
  }));
  assert.match(html, /class="img"/, 'the host cell is the positioning context');
  assert.match(html, /<img src="data:image\/png;base64,AAAA" alt="Logo"[^>]*left:4px;top:6px;width:120px;height:40px/);
});

// ── addressing a place inside a workbook ─────────────────────────────────────
//
// The grammar and its resolution are separate on purpose: parsePlace reads a
// string, readPlace decides what it means against the sheets that exist. A
// bare word is genuinely ambiguous, and only the workbook settles it.

// Spread into a node-realm literal: these are built inside jsdom and
// assert/strict compares prototypes, the same trap the sheet list carries.
const place = (s) => ({ ...R.parsePlace(s) });
const read = (s, sheets) => ({ ...R.readPlace(s, sheets) });

test('parsePlace reads the three shapes a cite is written in', () => {
  assert.deepEqual(place('DP Addendum!H11'), { sheet: 'DP Addendum', cell: 'H11' });
  assert.deepEqual(place('H11'), { sheet: null, cell: 'H11' });
  assert.deepEqual(place('$H$11'), { sheet: null, cell: 'H11' }, 'absolute refs are still refs');
  assert.deepEqual(place('A1:C3'), { sheet: null, cell: 'A1', to: 'C3' }, 'a range lands on its corner and names the far one');
  assert.deepEqual(place("'It''s'!B2"), { sheet: "It's", cell: 'B2' }, 'a doubled quote in a sheet name is one');
  assert.deepEqual(place("'Fed Funding'!Total"), { sheet: 'Fed Funding', text: 'Total' });
  assert.deepEqual(place('Reductions - Adds Prioritized'),
    { sheet: 'Reductions - Adds Prioritized' });
  assert.deepEqual(place(''), {});
});

test('a sheet name is split on the LAST bang, since a name may carry one', () => {
  assert.deepEqual(place('Is it done!?!B4'), { sheet: 'Is it done!?', cell: 'B4' });
});

test('readPlace: a bare word that names no sheet is text, not a miss', () => {
  const sheets = [{ key: 'sheet1', s: { name: 'DP Addendum' } },
                  { key: 'sheet2', s: { name: 'Reference Tables' } }];
  assert.deepEqual(read('Reference Tables', sheets), { sheet: 'Reference Tables' });
  // "Externally Mobile" is a plausible sheet name and is in fact a column
  // heading. The workbook is the only thing that can tell them apart.
  assert.deepEqual(read('Externally Mobile', sheets), { sheet: null, text: 'Externally Mobile' });
  // An explicit sheet keeps its meaning even where no sheet matches, so the
  // caller gets a clean miss rather than a search of the wrong document.
  assert.deepEqual(read('Nope!A1', sheets), { sheet: 'Nope', cell: 'A1' });
});

test('sheetIndex matches on alphanumerics, so a cite survives a stray dash', () => {
  const sheets = [{ key: 'sheet1', s: { name: 'Reductions - Adds Prioritized' } },
                  { key: 'sheet2', s: { name: null } }];
  assert.equal(R.sheetIndex(sheets, 'Reductions – Adds Prioritized'), 0, 'an en dash still matches');
  assert.equal(R.sheetIndex(sheets, 'sheet2'), 1, 'a sheet the workbook never named keeps its part name');
  assert.equal(R.sheetIndex(sheets, 'Nope'), -1);
});

test('landOnCell marks one cell at a time and lets the mark expire', async () => {
  const doc = window.document;
  const pane = doc.createElement('div');
  const a = doc.createElement('td'), b = doc.createElement('td');
  pane.append(a, b);
  doc.body.append(pane);
  a.classList.add('landed');
  R.landOnCell(pane, b);
  assert.ok(!a.classList.contains('landed'), 'the previous cite is cleared, not stacked');
  assert.ok(b.classList.contains('landed'));
  assert.equal(R.landOnCell(pane, null), false, 'nothing to mark is not a mark');
  pane.remove();
});

test('both sheet modes publish a locate, so a cite survives a mode switch', async () => {
  for (const id of ['sheet', 'xlsx']) {
    const root = await workbookIn(id);
    const at = await root.__sheets.locate('Beta!A1');
    assert.deepEqual([at.sheet, at.cell], ['Beta', 'A1'], id);
    assert.equal(root.querySelector('.tab-active').textContent, 'Beta', `${id} opens the sheet cited`);
    assert.equal(await root.__sheets.locate('Nope!A1'), null, `${id} says it missed`);
    root.remove();
  }
});

// ── the notes panel ──────────────────────────────────────────────────────────
//
// The other reading of a workbook's annotations: all of them at once, which is
// the thing Excel makes hard. A row is a cite, so the list is only useful
// because tapping one lands on the cell.

const notesPanel = (notes) => {
  const prev = window.xlsxKit;
  window.xlsxKit = { workbookNotes: () => notes };
  const root = window.document.createElement('div');
  root.innerHTML = '<div data-sheet="stage"></div>';
  const controls = window.document.createElement('div');
  const landed = [];
  try {
    const panel = R.mountNotesPanel({ controls }, {}, root, (p) => { landed.push({ ...p }); });
    return { panel, controls, root, landed };
  } finally { window.xlsxKit = prev; }
};

const NOTES = [
  { sheet: 'EXAMPLE-Tech Pool', cell: 'G37', kind: 'comment',
    author: 'Shields, Sharon (OFM)', title: '', text: 'Include sales tax.', options: null },
  { sheet: 'Fee form', cell: 'D1', span: 'D1:D50', kind: 'list',
    author: '', title: 'Code', text: '', options: ['Bill', 'Budget'] },
];

test('the panel lists every note in the workbook, whatever sheet it is on', () => {
  const { panel } = notesPanel(NOTES);
  const rows = panel.querySelectorAll('[data-note-row]');
  assert.equal(rows.length, 2);
  assert.match(rows[0].textContent, /EXAMPLE-Tech Pool/);
  assert.match(rows[0].textContent, /Shields, Sharon \(OFM\)/);
  assert.match(rows[0].textContent, /Include sales tax\./);
  assert.match(rows[1].textContent, /D1:D50/, 'a rule says the whole range it covers');
  assert.match(rows[1].textContent, /One of: Bill, Budget/);
});

test('the panel opens from a control in the header, not from the pane', () => {
  // The sheet keeps the whole of the pane's height; the drawer is over it.
  const { panel, controls } = notesPanel(NOTES);
  assert.equal(controls.children.length, 1);
  assert.ok(panel.classList.contains('hidden'), 'a workbook opens on its sheet, not on its notes');
  controls.firstElementChild.click();
  assert.equal(panel.classList.contains('hidden'), false);
  controls.firstElementChild.click();
  assert.ok(panel.classList.contains('hidden'), 'the same control closes it');
});

test('a row is a cite: tapping one lands on the cell and closes the drawer', async () => {
  const { panel, controls, landed } = notesPanel(NOTES);
  controls.firstElementChild.click();
  panel.querySelector('[data-note-row="1"]').click();
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(landed, [{ sheet: 'Fee form', cell: 'D1' }]);
  assert.ok(panel.classList.contains('hidden'),
    'a drawer left open covers the cell the reader just asked to see');
});

test('a workbook with no notes grows no control', () => {
  const { panel, controls } = notesPanel([]);
  assert.equal(panel, null);
  assert.equal(controls.children.length, 0);
});

test('a sheet names itself once per run, so the column reads as a grouping', () => {
  // The fee form's whole instruction set is thirteen rules on one sheet, and
  // repeating its name down the list was the loudest thing on the panel.
  const same = (cell) => ({ ...NOTES[1], sheet: 'Fee form', cell });
  const { panel } = notesPanel([NOTES[0], same('D1'), same('E1'), { ...NOTES[0], cell: 'H2' }]);
  const names = [...panel.querySelectorAll('[data-note-row] td:first-child')]
    .map(td => td.textContent.trim());
  assert.deepEqual(names, ['EXAMPLE-Tech Pool', 'Fee form', '', 'EXAMPLE-Tech Pool'],
    'the name returns when the sheet does, so a run is never mislabelled by the one above it');
});

test('a sheet cell asks the title-tip kit for Excel\'s comment box', () => {
  // The sheet beside it is a reproduction, and a rounded panel in the page's
  // own theme was the one thing on it that announced it was not Excel.
  const html = drawWith(commented());
  assert.match(html, /data-title-tip-look="excel"/);
  assert.match(html, /#wt-title-tip\[data-look="excel"\]\{[^}]*background:#ffffe1/,
    "Windows' info-tip yellow, which is what Excel fills a comment with");
  assert.match(html, /#wt-title-tip\[data-look="excel"\]\{[^}]*border-radius:0/,
    'square corners: the rounded default is the tell');
});

test('every cell note wears the same box, not only the comments', () => {
  // One sheet cannot show two kinds of tooltip. An input instruction is not a
  // comment and still gets Excel's frame.
  const instr = drawWith(layoutWith({ note: { kind: 'instruction', title: '', prompt: 'Enter the amount.' } }));
  assert.match(instr, /data-title-tip-look="excel"/);
  assert.match(instr, /data-title-tip="Enter the amount\."/);
});

test('a stored value is the formula bar\'s to show, not a tooltip\'s', () => {
  // "Stored as 0.125" rode in a tooltip on every rounded number until the
  // formula bar showed it on selection; repeated over a sheet of currency it
  // was the tooltip's most common line and told the reader nothing new.
  const stored = drawWith(layoutWith({ raw: '0.125' }));
  assert.doesNotMatch(stored, /data-title-tip=/);
});

test('the Excel look is asked for per note, so it cannot leak to the page', () => {
  // The kit owns ONE panel, shared by every note on the page, so the rule has
  // to be unscoped; what keeps it off the rest of the estate is that the kit
  // stamps data-look per note and clears it again.
  const html = drawWith(commented());
  assert.doesNotMatch(html, /#wt-title-tip\{/, 'the bare panel selector would restyle every note there is');
});

// A cell with one written edge keeps the gridlines on its other sides, as Excel
// draws them. The sheet paints gridlines as each td's right and bottom border,
// so writing `border-right:none` for an unset side erased them.
test('styleCss paints only the edges a border record writes', () => {
  const css = R.styleCss({ border: { top: null, right: null, bottom: { style: 'thin', color: '#000000' }, left: null } });
  assert.match(css, /border-bottom:1px solid #000000/);
  assert.doesNotMatch(css, /border-(top|right|left)/, 'an unset side leaves the gridline alone');
});

// The pivot theme picker #791 shipped: a mount with a theme callback carries it,
// a mount without one (the filtered grid) does not.
test('sheet tabs are daisyUI tabs, and the pivot theme picker rides the sheet mount only', () => {
  const sheets = [{ key: 'sheet1', s: { name: 'Alpha', cellCount: 1 } }, { key: 'sheet2', s: { name: 'Beta', cellCount: 2 } }];
  const withPicker = window.document.createElement('div');
  let picked = null;
  R.mountSheetTabs(withPicker, sheets, () => {}, (theme) => { picked = theme; });
  assert.deepEqual([...withPicker.querySelectorAll('button')].map(b => b.className.split(' ')[0]), ['tab', 'tab']);
  const select = withPicker.querySelector('[data-xl-theme]');
  assert.ok(select, 'the sheet view keeps its theme picker');
  select.value = 'green';
  select.dispatchEvent(new window.Event('change'));
  assert.equal(picked.thBg, R.SHEET_THEMES.green.thBg);

  const plain = window.document.createElement('div');
  R.mountSheetTabs(plain, sheets, () => {});
  assert.equal(plain.querySelector('[data-xl-theme]'), null);
  assert.equal(plain.querySelectorAll('button').length, 2);
});
