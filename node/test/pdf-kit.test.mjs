// kits/pdf-tables.js: the pure layers, under node with synthetic fixtures, and how
// the file joins kits/pdf.js.
//
// Everything structural (geom, stream, lattice) takes plain arrays and returns
// plain arrays, with no pdf.js and no DOM. That is what this file exercises. The pdf.js boundary (`open`) and the pdf-lib
// boundary (`doc`) need a real browser and are covered by
// node/test/pdf-kit-browser.mjs against a generated PDF.
//
// Fixtures are hand-built page geometry, in PDF user space (y up). Building
// them by hand is the point: a real PDF would make a failure ambiguous between
// the extractor and the analysis, and the analysis is what is being tested.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const [SHOWN, APART] = ['pdf.js', 'pdf-tables.js'].map((f) => readFileSync(path.join(repoRoot, 'lib', 'kits', f), 'utf8'));

const load = () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.eval(SHOWN);
  window.eval(APART);
  return window.pdf;
};

const pdf = load();

// The kit runs inside the jsdom realm, so the arrays it returns have a
// different Array.prototype and fail strict deepEqual on identity alone.
// Re-materialize into this realm before comparing structure.
const plain = v => JSON.parse(JSON.stringify(v));

// A text item as `open()` produces one. `base` is the baseline, y1/y2 the box.
const item = (str, x1, base, w, opts = {}) => ({
  str, page: opts.page ?? 1,
  x1, x2: x1 + w, base, y1: base, y2: base + (opts.h ?? 8),
  w, h: opts.h ?? 8, fontSize: opts.fontSize ?? 10,
  bold: !!opts.bold, italic: !!opts.italic,
  fontName: opts.fontName ?? 'Helvetica', fontFamily: 'sans-serif',
  glyphs: [], underline: false, strikethrough: false,
});

const hline = (y, x1, x2, o = {}) => ({ id: o.id ?? 0, page: o.page ?? 1, y, x1, x2, color: o.color ?? '#000000', width: o.width ?? 1, origin: 'path' });
const vline = (x, y1, y2, o = {}) => ({ id: o.id ?? 0, page: o.page ?? 1, x, y1, y2, color: o.color ?? '#000000', width: o.width ?? 1, origin: 'path' });

// ---- the two files -------------------------------------------------------

test('kits/pdf.js alone shows and searches; taking a document apart comes with the first open, and a failed load is asked for again', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.eval(SHOWN);
  const { pdf } = window, asked = [];
  for (const k of ['firstLook', 'lookAt', 'flow', 'zoomControl', 'loadPdfjs']) assert.equal(typeof pdf[k], 'function', k);
  for (const k of ['geom', 'stream', 'lattice', 'view', 'PdfDocument']) assert.equal(pdf[k], undefined, k + ' waits for its file');
  let fail = true;
  window.gh = { load: async (p, o) => { asked.push([p, o?.retry]); if (fail) throw new Error('offline'); window.eval(APART); } };
  await assert.rejects(pdf.open(7), /offline/);
  fail = false;
  await assert.rejects(pdf.open(7), /pass a url, a Blob\/File, or bytes/, 'the file\'s own open answers the call that brought it');
  assert.equal(typeof pdf.stream.rows, 'function');
  await assert.rejects(pdf.open(7), /pass a url/);
  assert.deepEqual(asked, [['kits/pdf-tables.js', true], ['kits/pdf-tables.js', true]], 'and it is not loaded again');
});

test('kits/pdf-tables.js on its own says what it needs', () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  assert.throws(() => window.eval(APART), /load pdf\.js first/);
});

// ---- geom ----------------------------------------------------------------

test('snapRound clusters jitter to a shared mean', () => {
  const snap = pdf.geom.snapRound([71.9994, 72.0001, 72.0, 144.5], 1.5, 2);
  assert.equal(snap(71.9994), snap(72.0001));
  assert.equal(snap(72.0), snap(71.9994));
  assert.notEqual(snap(72.0), snap(144.5));
});

test('snapRound leaves values further apart than the tolerance alone', () => {
  const snap = pdf.geom.snapRound([10, 12, 40], 1.5, 2);
  assert.notEqual(snap(10), snap(12));
});

test('snapRound chains through a run of small steps', () => {
  // Documented consequence of single-link clustering: 10 and 13 land together
  // because 11.5 bridges them. Worth pinning, since it is how a too-generous
  // snap tolerance collapses a thin column into its neighbour.
  const snap = pdf.geom.snapRound([10, 11.5, 13], 1.6, 2);
  assert.equal(snap(10), snap(13));
});

test('snapRound survives an empty set', () => {
  assert.equal(pdf.geom.snapRound([], 1.5)(5), 5);
});

test('anchors returns sorted distinct boundaries', () => {
  const a = pdf.geom.anchors([100, 100.4, 300, 299.8, 200], 1.5);
  assert.equal(a.length, 3);
  assert.deepEqual(plain(a).map(Math.round), [100, 200, 300]);
});

test('dedupe drops a doubled stroke', () => {
  const kept = pdf.geom.dedupe([hline(100, 50, 300), hline(100.2, 50.1, 300.1), hline(200, 50, 300)], 'h');
  assert.equal(kept.length, 2);
});

test('joinCollinear merges a dotted leader into one rule', () => {
  // 40 one-point dots with one-point gaps: what a leader row actually emits.
  const dots = Array.from({ length: 40 }, (_, i) => hline(100, 50 + i * 2, 51 + i * 2));
  const joined = pdf.geom.joinCollinear(dots, 'h', { join: 3 });
  assert.equal(joined.length, 1);
  assert.equal(joined[0].x1, 50);
  assert.equal(joined[0].x2, 129);
});

test('joinCollinear merges segments overlapping at the join distance', () => {
  assert.equal(pdf.geom.joinCollinear([hline(700, 0, 50), hline(700, 40, 100)], 'h', { join: 3 }).length, 1);
});

test('joinCollinear keeps a genuine gap apart', () => {
  const joined = pdf.geom.joinCollinear([hline(100, 50, 100), hline(100, 200, 300)], 'h', { join: 3 });
  assert.equal(joined.length, 2);
});

test('joinCollinear merges across a small track difference', () => {
  const joined = pdf.geom.joinCollinear([hline(100, 50, 100), hline(100.4, 101, 200)], 'h', { join: 3, snap: 1.5 });
  assert.equal(joined.length, 1);
});

test('usable drops white strokes, hairlines, and stubs', () => {
  const lines = [
    hline(100, 0, 300),
    hline(110, 0, 300, { color: '#ffffff' }),
    hline(120, 0, 300, { width: 0 }),
    hline(130, 0, 2),
  ];
  const kept = pdf.geom.usable(lines, 'h', { minEdge: 5 });
  assert.equal(kept.length, 1);
  assert.equal(kept[0].y, 100);
});

test('usable honours a non-white page background', () => {
  const lines = [hline(100, 0, 300, { color: '#eeeeee' })];
  assert.equal(pdf.geom.usable(lines, 'h', { background: '#eeeeee' }).length, 0);
  assert.equal(pdf.geom.usable(lines, 'h', { background: '#ffffff' }).length, 1);
});

test('a white stroke that pdf.js hands over as a typed array keeps its colour and is filtered', async () => {
  // Regression. pdf.js delivers colour operands as a Uint8ClampedArray, and
  // mapping one in place returns another typed array that coerces hex strings
  // back to numbers, so every colour silently became #000 and no white rule was
  // ever filtered. A stand-in pdf.js draws one such stroke for `open` to read.
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  const page = {
    getTextContent: async () => ({ items: [], styles: {} }),
    getOperatorList: async () => ({
      fnArray: [1, 2, 5],
      argsArray: [new window.Uint8ClampedArray([255, 255, 255]), [[3, 4], [0, 100, 300, 100]], null],
    }),
  };
  window.pdfjsLib = {
    GlobalWorkerOptions: { workerSrc: 'present' },
    OPS: { setStrokeRGBColor: 1, constructPath: 2, moveTo: 3, lineTo: 4, stroke: 5 },
    getDocument: () => ({ promise: Promise.resolve({ numPages: 1, getPage: async () => page }) }),
  };
  window.eval(SHOWN); window.eval(APART);
  const { paths } = await window.pdf.open(new window.Uint8Array(1));
  assert.deepEqual(plain(paths.h.map(l => l.color)), ['#ffffff']);
  assert.equal(pdf.geom.usable(paths.h, 'h').length, 0);
});

test('overlapArea and centroid agree on a contained box', () => {
  const cell = pdf.geom.box(0, 0, 100, 20);
  const text = pdf.geom.box(10, 5, 40, 15);
  assert.equal(pdf.geom.overlapArea(cell, text), pdf.geom.area(text));
  assert.ok(pdf.geom.contains(cell, pdf.geom.centroid(text)));
});

// ---- stream --------------------------------------------------------------

const TABLE_ITEMS = [
  item('AGENCY', 100, 700, 45, { bold: true }),
  item('CODE', 300, 700, 30, { bold: true }),
  item('AMOUNT', 460, 700, 40, { bold: true }),

  item('Retirement Systems', 100, 680, 90),
  item('1240', 300, 680, 24),
  item('457,833', 460, 680, 40),

  item('Health Care Authority', 100, 660, 100),
  item('1070', 300, 660, 24),
  item('1,204,556', 460, 660, 40),
];

test('rows groups by baseline and reads top to bottom', () => {
  const r = pdf.stream.rows(TABLE_ITEMS);
  assert.equal(r.length, 3);
  assert.equal(r[0].base, 700);
  assert.equal(r[2].base, 660);
  assert.equal(r[0].str, 'AGENCY CODE AMOUNT');
});

test('rows tolerates baseline jitter within tolerance', () => {
  const r = pdf.stream.rows([item('a', 0, 700, 10), item('b', 20, 700.8, 10)], { tol: 2 });
  assert.equal(r.length, 1);
});

test('rows separates lines beyond tolerance', () => {
  const r = pdf.stream.rows([item('a', 0, 700, 10), item('b', 20, 690, 10)], { tol: 2 });
  assert.equal(r.length, 2);
});

test('chunks merges adjacent items and splits on a wide gap', () => {
  const c = pdf.stream.chunks([
    item('Retirement', 100, 680, 50),
    item('Systems', 152, 680, 38),
    item('457,833', 460, 680, 40),
  ]);
  assert.equal(c.length, 2);
  assert.equal(c[0].str, 'Retirement Systems');
  assert.equal(c[1].str, '457,833');
});

test('chunks splits on a style break even when the items touch', () => {
  const c = pdf.stream.chunks([
    item('Total:', 100, 680, 30, { bold: true }),
    item('457,833', 131, 680, 40),
  ]);
  assert.equal(c.length, 2);
  assert.equal(c[0].str, 'Total:');
});

test('chunks can be told to ignore style', () => {
  const c = pdf.stream.chunks([
    item('Total:', 100, 680, 30, { bold: true }),
    item('457,833', 131, 680, 40),
  ], { splitStyle: false });
  assert.equal(c.length, 1);
});

test('columns finds left-aligned columns by frequency', () => {
  const cols = pdf.stream.columns(TABLE_ITEMS);
  assert.equal(cols.length, 3);
  assert.deepEqual(plain(cols).map(c => Math.round(c.at)), [100, 300, 460]);
  assert.equal(cols[0].edge, 'x1');
});

test('columns switches to the right edge for a right-aligned money column', () => {
  // Labels vary in width and never share a left edge; the amounts all end at
  // 560. Nothing tells the function which edge to use; the counts do.
  const money = [
    item('Retirement', 100, 680, 50), item('457,833', 520, 680, 40),
    item('Health', 100, 660, 32), item('1,204,556', 505, 660, 55),
    item('Ecology', 100, 640, 38), item('22,109', 528, 640, 32),
  ];
  const cols = pdf.stream.columns(money);
  assert.equal(cols.some(c => c.edge === 'x2' && Math.round(c.at) === 560), true);
});

test('columns can be forced onto a given edge', () => {
  const cols = pdf.stream.columns(TABLE_ITEMS, { edge: 'x2' });
  assert.ok(cols.every(c => c.edge === 'x2'));
  assert.deepEqual(plain(cols).map(c => Math.round(c.at)), [324, 500]);
});

test('gutters finds the whitespace between columns', () => {
  const g = pdf.stream.gutters(TABLE_ITEMS, { minWidth: 6 });
  // Two interior gutters: 190-300 and 500-460... i.e. after each column block.
  assert.equal(g.length, 2);
  assert.ok(g[0].x1 >= 190 && g[0].x2 <= 300);
  assert.ok(g[1].x1 >= 330 && g[1].x2 <= 460);
});

test('gutters is defeated by a row that spans the page, where columns is not', () => {
  // The documented complementarity. A full-width title bridges every gutter,
  // so the whitespace method sees one column; the frequency method is unmoved.
  const withTitle = [...TABLE_ITEMS, item('SUMMARY OF APPROPRIATIONS BY AGENCY', 100, 720, 400)];
  assert.equal(pdf.stream.gutters(withTitle, { minWidth: 6 }).length, 0);
  assert.equal(pdf.stream.columns(withTitle).length, 3);
});

test('split assigns a value by where it starts, not where its centre lands', () => {
  // "1,204,556" starts at 460 and runs past the 500 boundary. Centre-based
  // assignment would file it in the last column; start-based keeps it in its own.
  const rows = pdf.stream.split([
    item('Health Care Authority', 100, 660, 100),
    item('1,204,556', 460, 660, 100),
  ], [100, 300, 460, 500, 620]);
  assert.equal(rows[0].cells[2], '1,204,556');
  assert.equal(rows[0].cells[3], '');
});

test('split fills a full table', () => {
  const rows = pdf.stream.split(TABLE_ITEMS, [100, 300, 460]);
  assert.equal(rows.length, 3);
  assert.deepEqual(plain(rows[1].cells), ['Retirement Systems', '1240', '457,833']);
});

test('split keeps a tight header row apart at each boundary, as the overlay colours it', () => {
  // Three header cells set close enough that `chunks` alone merges them into
  // one run. With boundaries between them, each lands in its own column, and
  // `parts` (what an overlay colours from) holds the same assignment as `cells`.
  const header = [item('Agency', 100, 700, 40), item('FTE', 142, 700, 20), item('Amount', 164, 700, 40)];
  assert.equal(pdf.stream.chunks(header).length, 1);
  const bounds = [100, 141, 163];
  const [row] = pdf.stream.split(header, bounds);
  assert.deepEqual(plain(row.cells), ['Agency', 'FTE', 'Amount']);
  row.parts.forEach((col, k) => col.forEach(c => c.items.forEach(it => {
    const owner = bounds.reduce((idx, b, i) => (it.x1 >= b - 0.5 ? i : idx), 0);
    assert.equal(owner, k, `${it.str} coloured in column ${k} but starts in ${owner}`);
  })));
});

// ---- lattice -------------------------------------------------------------

// A 2x2 ruled grid: x at 100/200/300, y at 700/680/660.
const gridLines = () => ({
  h: [hline(700, 100, 300, { id: 1 }), hline(680, 100, 300, { id: 2 }), hline(660, 100, 300, { id: 3 })],
  v: [vline(100, 660, 700, { id: 4 }), vline(200, 660, 700, { id: 5 }), vline(300, 660, 700, { id: 6 })],
});

test('junctions finds every crossing once', () => {
  const { h, v } = gridLines();
  const j = pdf.lattice.junctions(h, v);
  assert.equal(j.length, 9);
});

test('junctions ignores a vertical that stops short of the rule', () => {
  const j = pdf.lattice.junctions([hline(700, 100, 300)], [vline(200, 100, 600)]);
  assert.equal(j.length, 0);
});

test('junctions accepts a near miss inside the intersection tolerance', () => {
  const j = pdf.lattice.junctions([hline(700, 100, 300)], [vline(200, 660, 699.5)], { intersect: 1 });
  assert.equal(j.length, 1);
});

test('cells finds four atomic cells in a 2x2 grid and no enclosing one', () => {
  const { h, v } = gridLines();
  const c = pdf.lattice.cells(pdf.lattice.junctions(h, v));
  assert.equal(c.length, 4);
  // The outer 100..300 x 660..700 rectangle is a valid closed loop but is NOT
  // atomic; the right-and-down walk must never return it.
  assert.equal(c.some(x => x.x1 === 100 && x.x2 === 300), false);
});

test('cells returns nothing for an L of rules with no closing corner', () => {
  const c = pdf.lattice.cells(pdf.lattice.junctions(
    [hline(700, 100, 300)],
    [vline(100, 600, 700)]));
  assert.equal(c.length, 0);
});

test('cells rejects a three-cornered rectangle', () => {
  // Top, left and bottom rules, and a right vertical that leaves the top rule
  // but never reaches the bottom one: three corners exist and the fourth does not.
  const rules = [hline(700, 100, 300, { id: 1 }), hline(660, 100, 300, { id: 2 })];
  const sides = [vline(100, 660, 700, { id: 3 }), vline(300, 690, 700, { id: 4 })];
  const cells = v => {
    const j = pdf.lattice.junctions(rules, v);
    return [j.length, pdf.lattice.cells(j).length];
  };
  assert.deepEqual(cells(sides), [3, 0]);
  // A second vertical below makes the fourth corner, unconnected to the one above.
  assert.deepEqual(cells([...sides, vline(300, 640, 660, { id: 5 })]), [4, 0]);
});

test('cluster keeps one grid together and separates two tables', () => {
  const a = gridLines();
  const far = {
    h: [hline(400, 100, 200, { id: 7 }), hline(380, 100, 200, { id: 8 })],
    v: [vline(100, 380, 400, { id: 9 }), vline(200, 380, 400, { id: 10 })],
  };
  const one = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(a.h, a.v)));
  assert.equal(one.length, 1);
  assert.equal(one[0].cells.length, 4);

  const both = pdf.lattice.cluster(pdf.lattice.cells(
    pdf.lattice.junctions([...a.h, ...far.h], [...a.v, ...far.v])));
  assert.equal(both.length, 2);
});

test('anchorGrid derives rows and columns from the cells themselves', () => {
  const { h, v } = gridLines();
  const table = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(h, v)))[0];
  const grid = pdf.lattice.anchorGrid(table);
  assert.equal(grid.rows, 2);
  assert.equal(grid.cols, 2);
  assert.deepEqual(plain(grid.rowAnchors), [700, 680, 660]); // top down
});

test('anchorGrid reports a spanning cell as a colspan', () => {
  // A header row with no interior vertical: one wide cell over two narrow ones.
  const h = [hline(720, 100, 300, { id: 1 }), hline(700, 100, 300, { id: 2 }), hline(680, 100, 300, { id: 3 })];
  const v = [vline(100, 680, 720, { id: 4 }), vline(200, 680, 700, { id: 5 }), vline(300, 680, 720, { id: 6 })];
  const table = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(h, v)))[0];
  const grid = pdf.lattice.anchorGrid(table);
  const header = grid.cells.find(c => c.row === 0);
  assert.equal(header.colspan, 2);
  assert.equal(grid.cells.filter(c => c.row === 1).length, 2);
});

test('assign places text by majority overlap', () => {
  const { h, v } = gridLines();
  const table = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(h, v)))[0];
  const grid = pdf.lattice.anchorGrid(table);
  const text = [
    item('Agency', 110, 685, 40), item('Amount', 210, 685, 40),
    item('DRS', 110, 665, 20), item('457,833', 210, 665, 40),
  ];
  const placed = pdf.lattice.assign(grid, text);
  assert.equal(placed.unplaced.length, 0);
  const m = pdf.lattice.toMatrix(placed);
  assert.deepEqual(plain(m), [['Agency', 'Amount'], ['DRS', '457,833']]);

  // A cell of two lines whose pieces the page drew out of reading order.
  const again = pdf.lattice.anchorGrid(table);
  const jumbled = pdf.lattice.assign(again, [item('fund', 110, 682, 20), item('name', 140, 690, 20), item('Agency', 105, 690, 30)]);
  assert.equal(plain(pdf.lattice.toMatrix(jumbled))[0][0], 'Agency name fund');

  // Centred 0.3pt right of the rule at 200, inside both padded cells; more of it
  // lies in the right one.
  const astride = pdf.lattice.assign(pdf.lattice.anchorGrid(table), [item('astride', 180.3, 685, 40)]);
  assert.deepEqual(plain(pdf.lattice.toMatrix(astride))[0], ['', 'astride']);
});

test('assign reports text that belongs to no cell', () => {
  const { h, v } = gridLines();
  const table = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(h, v)))[0];
  const grid = pdf.lattice.anchorGrid(table);
  const placed = pdf.lattice.assign(grid, [item('page footer', 100, 100, 60)]);
  assert.equal(placed.unplaced.length, 1);
  assert.equal(placed.unplaced[0].str, 'page footer');
});

test('assign keeps text that overruns its cell by a rounding error', () => {
  const { h, v } = gridLines();
  const table = pdf.lattice.cluster(pdf.lattice.cells(pdf.lattice.junctions(h, v)))[0];
  const grid = pdf.lattice.anchorGrid(table);
  // One starts 0.3pt left of the 100 boundary, one ends 0.2pt short of it: real
  // coordinate bleed, not a different cell. Only the pad reaches the second.
  const placed = pdf.lattice.assign(grid, [item('DRS', 99.7, 665, 20), item('1', 95.8, 685, 4)], { pad: 0.5 });
  assert.equal(placed.unplaced.length, 0);
});

test('grids runs the whole pipeline through dotted rules and white strokes', () => {
  const { h: [top, , bottom], v } = gridLines();
  // The middle rule is drawn as 6pt dashes with 2pt gaps, and has to be joined
  // before it can divide the rows.
  const dashed = Array.from({ length: 26 }, (_, i) => hline(680, 100 + i * 8, 106 + i * 8, { id: 300 + i }));
  const h = [top, ...dashed, bottom];
  const noise = [
    ...Array.from({ length: 30 }, (_, i) => hline(670, 100 + i * 2, 101 + i * 2, { id: 100 + i })),
    hline(690, 100, 300, { color: '#ffffff', id: 200 }),
  ];
  const text = [item('Agency', 110, 685, 40), item('DRS', 110, 665, 20),
                item('Amount', 210, 685, 40), item('457,833', 210, 665, 40)];
  const tables = pdf.lattice.grids({ h: [...h, ...noise], v }, text);
  assert.equal(tables.length, 1);
  // The white rule at y=690 must not have created a third row, and the dotted
  // run at y=670 must not have created a fourth: both are filtered before the
  // junction walk, one by colour and one by never reaching a vertical.
  assert.equal(tables[0].rows, 2);
  assert.deepEqual(plain(tables[0].matrix), [['Agency', 'Amount'], ['DRS', '457,833']]);
});

test('grids returns an empty list for a page with no rules', () => {
  assert.deepEqual(plain(pdf.lattice.grids({ h: [], v: [] }, TABLE_ITEMS)), []);
});

// ---- lattice: open perimeters and unruled headers ---------------------------
//
// A 3x3 table drawn the way many government forms draw one: two interior
// horizontal rules running the full width, two interior verticals running the
// full height, and no outer border. Columns 100/200/300/400, rows 720/700/680/660.
const openLines = () => ({
  h: [hline(700, 100, 400, { id: 1 }), hline(680, 100, 400, { id: 2 })],
  v: [vline(200, 660, 720, { id: 3 }), vline(300, 660, 720, { id: 4 })],
});
const OPEN_TEXT = [
  item('Agency', 110, 705, 40), item('FTE', 210, 705, 20), item('Amount', 310, 705, 40),
  item('DRS', 110, 685, 20), item('1240', 210, 685, 25), item('457,833', 310, 685, 40),
  item('OFM', 110, 665, 20), item('310', 210, 665, 20), item('88,100', 310, 665, 35),
];
const OPEN_MATRIX = [['Agency', 'FTE', 'Amount'], ['DRS', '1240', '457,833'], ['OFM', '310', '88,100']];

test('without inference an open perimeter keeps only its enclosed middle cell', () => {
  // The gap as it stood: four interior junctions close one cell, and the eight
  // around it, including every header and every row label, are lost.
  const [t] = pdf.lattice.grids(openLines(), OPEN_TEXT, { infer: false });
  assert.equal(t.cells.length, 1);
  assert.deepEqual(plain(t.matrix), [['1240']]);
  assert.equal(t.inferred, undefined);
});

test('an open perimeter closes at the rule ends and reads the whole table', () => {
  const tables = pdf.lattice.grids(openLines(), OPEN_TEXT);
  assert.equal(tables.length, 1);
  const [t] = tables;
  assert.deepEqual(plain(t.matrix), OPEN_MATRIX);
  assert.deepEqual([t.x1, t.y1, t.x2, t.y2], [100, 660, 400, 720]);
  // Every edge is marked, and every one is placed by real ink: the ends of the
  // rules that run out to it.
  assert.deepEqual(plain(t.inferred).map(e => `${e.edge}@${e.at}:${e.basis}`).sort(),
    ['bottom@660:rules', 'left@100:rules', 'right@400:rules', 'top@720:rules']);
});

test('each cell names the sides no drawn rule covers, and only those', () => {
  const [t] = pdf.lattice.grids(openLines(), OPEN_TEXT);
  const at = (r, c) => t.cells.find(x => x.row === r && x.col === c);
  assert.deepEqual(plain(at(0, 0).inferred), ['top', 'left']);
  assert.deepEqual(plain(at(0, 1).inferred), ['top']);
  assert.deepEqual(plain(at(2, 2).inferred), ['right', 'bottom']);
  assert.equal(at(1, 1).inferred, undefined); // the middle cell is fully drawn
});

test('a fully ruled table is untouched by inference', () => {
  const { h, v } = gridLines();
  const text = [item('Agency', 110, 685, 40), item('Amount', 210, 685, 40),
                item('DRS', 110, 665, 20), item('457,833', 210, 665, 40)];
  const [t] = pdf.lattice.grids({ h, v }, text);
  assert.deepEqual(plain(t.inferred), []);
  assert.equal(t.cells.some(c => 'inferred' in c), false);
  assert.deepEqual(plain(t.matrix), [['Agency', 'Amount'], ['DRS', '457,833']]);
});

test('a two-column table with one interior rule goes from nothing to a table', () => {
  // One vertical, so every junction lies on one x and the walk finds no
  // rectangle at all: the empty result the task was filed for.
  const lines = { h: [hline(700, 100, 300, { id: 1 }), hline(680, 100, 300, { id: 2 })],
                  v: [vline(200, 660, 720, { id: 3 })] };
  const text = [item('Agency', 110, 705, 40), item('Amount', 210, 705, 40),
                item('DRS', 110, 685, 20), item('457,833', 210, 685, 40),
                item('OFM', 110, 665, 20), item('88,100', 210, 665, 35)];
  assert.deepEqual(plain(pdf.lattice.grids(lines, text, { infer: false })), []);
  const [t] = pdf.lattice.grids(lines, text);
  assert.deepEqual(plain(t.matrix), [['Agency', 'Amount'], ['DRS', '457,833'], ['OFM', '88,100']]);
});

test('rules drawn short of the text let the text place the edge', () => {
  // The row rules are inset, starting 20pt into the first column and stopping
  // 10pt short of the last column's values. The edge moves out to the text,
  // and the basis says so, because that edge is now the evidence stream reads.
  const lines = { h: [hline(700, 130, 340, { id: 1 }), hline(680, 130, 340, { id: 2 })],
                  v: [vline(200, 660, 720, { id: 3 }), vline(300, 660, 720, { id: 4 })] };
  const [t] = pdf.lattice.grids(lines, OPEN_TEXT);
  const byEdge = Object.fromEntries(plain(t.inferred).map(e => [e.edge, e]));
  assert.deepEqual([byEdge.left.basis, byEdge.left.at], ['text', 108.5]);
  assert.deepEqual([byEdge.right.basis, byEdge.right.at], ['text', 351.5]);
  assert.equal(byEdge.top.basis, 'rules');
  assert.deepEqual(plain(t.matrix), OPEN_MATRIX);
});

test('text outside a drawn border never moves it', () => {
  // A form labels its boxes from outside: "Name" sits left of a ruled field.
  // The border is drawn, so the label stays out, however close it sits.
  const { h, v } = gridLines();
  const label = item('Name', 70, 685, 25);
  const [t] = pdf.lattice.grids({ h, v }, [label, item('DRS', 110, 685, 20)]);
  assert.equal(t.x1, 100);
  assert.deepEqual(plain(t.unplaced).map(u => u.str), ['Name']);
});

test('text beyond reach does not stretch an open side', () => {
  // A margin note 80pt left of the table shares its rows but not its columns.
  const note = item('see note', 10, 685, 15);
  const [t] = pdf.lattice.grids(openLines(), [...OPEN_TEXT, note]);
  assert.equal(t.x1, 100);
  assert.equal(plain(t.unplaced).map(u => u.str).includes('see note'), true);
});

test('a stray rule past a drawn border opens a side but closes no cell', () => {
  // A signature line leaves the table's right border and runs on to x=500.
  // The right side is opened at 500, but no second rule reaches the new edge,
  // so no fourth corner ever closes and the table reads as it did.
  const { h, v } = gridLines();
  const text = [item('Agency', 110, 685, 40), item('Amount', 210, 685, 40),
                item('DRS', 110, 665, 20), item('457,833', 210, 665, 40)];
  const stray = hline(670, 100, 500, { id: 9 });
  const [base] = pdf.lattice.grids({ h, v }, text, { infer: false });
  const withStray = pdf.lattice.grids({ h: [...h, stray], v }, text);
  assert.equal(withStray.length, 1);
  assert.equal(withStray[0].x2, 300);
  assert.equal(withStray[0].cells.length, base.cells.length + 2); // 670 splits the lower row, as a drawn rule should
  assert.deepEqual(plain(withStray[0].inferred), []);
});

test('a table does not claim an edge inferred for its neighbour', () => {
  // An open table above a bordered one, both starting at x=100. Found by the
  // browser fixture: matched on position alone, the bordered table reported
  // the open table's left and right edges as its own.
  const { h, v } = gridLines();
  const low = { h: h.map(l => ({ ...l, y: l.y - 200 })), v: v.map(l => ({ ...l, y1: l.y1 - 200, y2: l.y2 - 200 })) };
  const lowText = [item('Agency', 110, 485, 40), item('Amount', 210, 485, 40),
                   item('DRS', 110, 465, 20), item('457,833', 210, 465, 40)];
  const open = openLines();
  const tables = pdf.lattice.grids({ h: [...open.h, ...low.h], v: [...open.v, ...low.v] }, [...OPEN_TEXT, ...lowText]);
  assert.equal(tables.length, 2);
  assert.equal(tables[0].inferred.length, 4);
  assert.deepEqual(plain(tables[1].inferred), []);
});

test('a lone crossing of two rules is not a region', () => {
  const lines = { h: [hline(700, 100, 300, { id: 1 })], v: [vline(200, 600, 800, { id: 2 })] };
  assert.deepEqual(plain(pdf.lattice.grids(lines, [item('x', 120, 720, 5)])), []);
});

// Header ruled above and below, body columns ruled, header columns not.
const headerLines = () => ({
  h: [hline(720, 100, 400, { id: 1 }), hline(700, 100, 400, { id: 2 }), hline(660, 100, 400, { id: 3 })],
  v: [vline(100, 660, 720, { id: 4 }), vline(200, 660, 700, { id: 5 }),
      vline(300, 660, 700, { id: 6 }), vline(400, 660, 720, { id: 7 })],
});
const BODY = [item('DRS', 110, 675, 20), item('1240', 210, 675, 25), item('457,833', 310, 675, 40)];

test('a header with a label per column is split along the body rules', () => {
  const header = [item('Agency', 110, 705, 40), item('FTE', 210, 705, 20), item('Amount', 310, 705, 40)];
  const [t] = pdf.lattice.grids(headerLines(), [...header, ...BODY]);
  assert.deepEqual(plain(t.matrix), [['Agency', 'FTE', 'Amount'], ['DRS', '1240', '457,833']]);
  assert.deepEqual(plain(t.inferred).map(e => `${e.edge}@${e.at}:${e.basis}`),
    ['interior@200:projected', 'interior@300:projected']);
  const h0 = t.cells.filter(c => c.row === 0);
  assert.deepEqual(plain(h0.map(c => c.inferred)), [['right'], ['left', 'right'], ['left']]);
  // Off, the header is the one wide cell the rules describe.
  const [off] = pdf.lattice.grids(headerLines(), [...header, ...BODY], { infer: false });
  assert.deepEqual(plain(off.matrix[0]), ['Agency FTE Amount', 'Agency FTE Amount', 'Agency FTE Amount']);
});

test('a header label bleeding 0.3pt over a body rule still splits, by the default pad', () => {
  const header = [item('Agency', 110, 705, 90.3), item('FTE', 210, 705, 20), item('Amount', 310, 705, 40)];
  const [t] = pdf.lattice.grids(headerLines(), [...header, ...BODY]);
  assert.deepEqual(plain(t.matrix[0]), ['Agency', 'FTE', 'Amount']);
});

test('a genuine spanning header is left whole', () => {
  // Centred over all three columns: text crosses no anchor, but the outer
  // pieces would be empty, which is what a real span looks like.
  const header = [item('FY 2025', 235, 705, 30)];
  const [t] = pdf.lattice.grids(headerLines(), [...header, ...BODY]);
  const top = t.cells.filter(c => c.row === 0);
  assert.equal(top.length, 1);
  assert.equal(top[0].colspan, 3);
  assert.deepEqual(plain(t.inferred), []);
});

test('a header label that crosses a body rule blocks the split there', () => {
  const header = [item('Agency and FTE', 110, 705, 130), item('Amount', 310, 705, 40)];
  const [t] = pdf.lattice.grids(headerLines(), [...header, ...BODY]);
  assert.deepEqual(plain(t.matrix[0]), ['Agency and FTE', 'Agency and FTE', 'Amount']);
  const top = t.cells.filter(c => c.row === 0);
  assert.deepEqual(plain(top.map(c => c.colspan)), [2, 1]);
});

test('stream and lattice agree on an open-perimeter table', () => {
  const lat = pdf.lattice.grids(openLines(), OPEN_TEXT)[0].matrix;
  const str = pdf.stream.split(OPEN_TEXT, pdf.stream.columns(OPEN_TEXT).map(c => c.x1)).map(r => r.cells);
  assert.deepEqual(plain(lat), plain(str));
});

// ---- recurring and trim: the page axis --------------------------------------

// Four pages with a running head, a folio whose text changes, and one body
// line per page at a genuinely different height.
//
// The body lines step by 20pt rather than by 1, and that is not incidental.
// snapRound clusters by single link, so a body line drifting one point per page
// chains into one group and reads as furniture. The detector inherits that
// property from its tolerance, which is worth knowing before trusting it on a
// document whose body text happens to sit at nearly the same height throughout.
const BOOK = [1, 2, 3, 4].flatMap(p => [
  item('BUDGET REPORT', 72, 740, 90, { page: p }),
  item(`Page ${p}`, 500, 40, 30, { page: p }),
  item(`body line ${p}`, 72, 400 - p * 20, 120, { page: p }),
]);

test('recurring finds the running head and the folio, not the body', () => {
  const r = pdf.stream.recurring(BOOK);
  assert.equal(r.length, 2);
  assert.ok(r.every(x => x.ratio === 1));
});

test('recurring separates fixed text from text that changes each page', () => {
  const r = pdf.stream.recurring(BOOK);
  const head = r.find(x => x.samples.includes('BUDGET REPORT'));
  const folio = r.find(x => x.base === 40);
  assert.equal(head.varies, false);
  assert.equal(folio.varies, true);
  assert.equal(folio.samples.length, 3); // capped, and they differ
});

test('recurring respects minRatio', () => {
  // A rule drawn on only two of four pages: furniture at 0.5, noise above it.
  const partial = [...BOOK, item('DRAFT', 250, 600, 40, { page: 1 }), item('DRAFT', 250, 600, 40, { page: 2 })];
  assert.equal(pdf.stream.recurring(partial, { minRatio: 0.5 }).length, 3);
  assert.equal(pdf.stream.recurring(partial, { minRatio: 0.75 }).length, 2);
});

test('recurring tolerates small position drift between pages', () => {
  const drifting = [1, 2, 3].map(p => item('HEADER', 72 + p * 0.4, 740 - p * 0.3, 50, { page: p }));
  assert.equal(pdf.stream.recurring(drifting, { tol: 3 }).length, 1);
  assert.equal(pdf.stream.recurring(drifting, { tol: 0.1 }).length, 0);
});

test('trim keeps a region and reports what it removed', () => {
  // Cut the folio band off every page: everything below y 100 goes.
  const { kept, removed } = pdf.stream.trim(BOOK, { y1: 100, mode: 'keep' });
  assert.equal(removed.length, 4);
  assert.ok(removed.every(i => i.str.startsWith('Page ')));
  assert.equal(kept.length, 8);
});

test('trim can drop a region instead of keeping it', () => {
  const { kept, removed } = pdf.stream.trim(BOOK, { y1: 700, mode: 'drop' });
  assert.equal(removed.length, 4);
  assert.ok(removed.every(i => i.str === 'BUDGET REPORT'));
});

test('trim has a page axis, which is what makes it three-dimensional', () => {
  const { kept } = pdf.stream.trim(BOOK, { pageFrom: 2, pageTo: 3 });
  assert.equal(kept.length, 6);
  assert.deepEqual(plain([...new Set(kept.map(i => i.page))]), [2, 3]);
});

test('an unspecified bound does not constrain', () => {
  assert.equal(pdf.stream.trim(BOOK, {}).kept.length, BOOK.length);
  assert.equal(pdf.stream.trim(BOOK, {}).removed.length, 0);
});

test('recurring feeds trim: detect the furniture, then cut it', () => {
  // The loop the stack view exists to make visible. Nothing here inspects a
  // picture; the picture shows what these two functions already decided.
  const furniture = pdf.stream.recurring(BOOK, { minRatio: 1 });
  const lowest = Math.max(...furniture.filter(f => f.base < 400).map(f => f.y2));
  const { kept, removed } = pdf.stream.trim(BOOK, { y1: lowest + 1 });
  assert.equal(removed.length, 4);
  assert.ok(kept.every(i => !i.str.startsWith('Page ')));
});

// ---- view: PDF space to screen space and back ----------------------------

// What pdf.js hands back from page.getViewport({scale: 2}) on a 612x792 page:
// scale 2 on x, scale -2 on y with the page height as the flip offset.
const VP = { width: 1224, height: 1584, scale: 2, transform: [2, 0, 0, -2, 0, 1584] };

test('view projects a box and flips y', () => {
  const v = pdf.view(VP);
  const b = v.box({ x1: 72, y1: 700, x2: 172, y2: 712 });
  assert.equal(b.left, 144);
  assert.equal(b.right, 344);
  // y 712 is higher up the page, so it becomes the SMALLER screen y.
  assert.equal(b.top, 1584 - 712 * 2);
  assert.equal(b.bottom, 1584 - 700 * 2);
  assert.equal(b.h, 24);
});

test('view round-trips a point through the inverse transform', () => {
  const v = pdf.view(VP);
  const p = v.point(123.5, 456.25);
  const back = v.unpoint(p.x, p.y);
  assert.equal(back.x, 123.5);
  assert.equal(back.y, 456.25);
});

test('unbox recovers PDF coordinates from a dragged screen rectangle', () => {
  // The 2026-05 splitter converted mouse pixels back to PDF units by dividing
  // by the scale, which drops the translation and drifts. Going through the
  // real inverse is exact, and this is the test that says so.
  const v = pdf.view(VP);
  const original = { x1: 100, y1: 640, x2: 300, y2: 700 };
  const screen = v.box(original);
  const back = v.unbox(screen);
  assert.deepEqual(plain(back), plain(pdf.geom.box(100, 640, 300, 700)));
});

test('point, unpoint and unbox are exact under a translated viewport', () => {
  const shifted = { width: 1224, height: 1584, transform: [2, 0, 0, -2, 40, 1584] };
  const v = pdf.view(shifted);
  const p = v.point(100, 700);
  assert.equal(p.x, 240);                 // 100*2 + 40
  assert.equal(v.unpoint(p.x, p.y).x, 100);
  const box = pdf.geom.box(100, 640, 300, 700);
  assert.deepEqual(plain(v.unbox(v.box(box))), plain(box));  // dividing by the scale gives x 120
});

test('view rejects a degenerate transform instead of returning nonsense', () => {
  assert.throws(() => pdf.view({ transform: [0, 0, 0, 0, 0, 0] }), /degenerate/);
});

test('view projects items and their glyphs together', () => {
  const it = { ...item('AB', 100, 700, 20), glyphs: [
    { char: 'A', x1: 100, x2: 110 }, { char: 'B', x1: 110, x2: 120 },
  ] };
  const [p] = pdf.view(VP).items([it]);
  assert.equal(p.str, 'AB');
  assert.equal(p.left, 200);
  assert.equal(p.glyphs.length, 2);
  assert.equal(p.glyphs[1].left, 220);
  assert.equal(p.glyphs[0].top, p.top); // glyphs inherit the item's vertical band
});

test('view projects rules on both axes', () => {
  const v = pdf.view(VP);
  const { h, v: vert } = v.lines({ h: [hline(700, 100, 300)], v: [vline(100, 660, 700)] });
  assert.equal(h[0].h, 0);        // a horizontal rule has no height on screen
  assert.equal(h[0].w, 400);
  assert.equal(vert[0].w, 0);
  assert.equal(vert[0].h, 80);
});

test('at() finds the item under a screen point', () => {
  const v = pdf.view(VP);
  const projected = v.items([item('AGENCY', 100, 700, 45), item('AMOUNT', 300, 700, 40)]);
  assert.equal(v.at(210, 1584 - 704 * 2, projected)?.str, 'AGENCY');
  assert.equal(v.at(610, 1584 - 704 * 2, projected)?.str, 'AMOUNT');
  assert.equal(v.at(500, 1584 - 704 * 2, projected), null);
});

test('select intersect keeps what a drag touches; contain keeps only what it encloses', () => {
  const v = pdf.view(VP);
  const projected = v.items([
    item('Retirement Systems', 100, 680, 90),
    item('457,833', 460, 680, 40),
  ]);
  // A drag from x 90 to x 150 in PDF terms: clips the first label, misses the
  // amount entirely.
  const rect = { left: 180, top: 1584 - 690 * 2, right: 300, bottom: 1584 - 675 * 2 };
  assert.equal(v.select(rect, projected).length, 1);
  assert.equal(v.select(rect, projected, { mode: 'contain' }).length, 0);
});

test('select normalizes a rectangle dragged right-to-left and upward', () => {
  const v = pdf.view(VP);
  const projected = v.items([item('Retirement Systems', 100, 680, 90)]);
  const backwards = { left: 400, top: 1584 - 675 * 2, right: 180, bottom: 1584 - 690 * 2 };
  assert.equal(v.select(backwards, projected).length, 1);
});

test('a selection round-trips back into a PDF-space region the pure layers accept', () => {
  // The whole reason `view` lives in the kit: a drag on screen becomes a region
  // the analysis layer can be run against, with no second conversion by hand.
  const v = pdf.view(VP);
  const items = TABLE_ITEMS;
  const rect = v.box({ x1: 95, y1: 655, x2: 350, y2: 705 });
  const region = v.unbox(rect);
  const inRegion = items.filter(i =>
    i.x1 >= region.x1 && i.x2 <= region.x2 && i.base >= region.y1 && i.base <= region.y2);
  assert.equal(inRegion.length, 6);                       // two columns, three rows
  assert.equal(pdf.stream.columns(inRegion).length, 2);
});

// ---- the two methods against each other ----------------------------------

test('stream and lattice agree on a fully ruled table', () => {
  // The control the kit exists to make possible: two unrelated readings of the
  // same page, compared. Agreement here is evidence; a disagreement would be
  // the finding.
  const { h, v } = gridLines();
  const text = [item('Agency', 110, 685, 40), item('Amount', 210, 685, 40),
                item('DRS', 110, 665, 20), item('457,833', 210, 665, 40)];

  const lat = pdf.lattice.grids({ h, v }, text)[0].matrix;
  const str = pdf.stream.split(text, pdf.stream.columns(text).map(c => c.x1)).map(r => r.cells);
  assert.deepEqual(plain(lat), plain(str));
});

test('lookAt.destroy clears cached text and destroys the backing pdf.js document', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (s) => ({ width: s.length * 6 }) });
  window.eval(SHOWN);
  let textReads = 0, destroyed = 0;
  const fakeDoc = {
    numPages: 1,
    async getPage() {
      return {
        async getTextContent() {
          textReads++;
          return { items: [{ str: 'DRS', transform: [1, 0, 0, 1, 10, 20], width: 18, height: 10 }], styles: {} };
        },
      };
    },
    destroy() { destroyed++; return 'closed'; },
  };
  const look = window.pdf.lookAt(fakeDoc);
  const first = await look.items(1);
  assert.equal(first.length, 1);
  assert.equal(textReads, 1);
  await look.items(1);
  assert.equal(textReads, 1, 'second read on same page hits textCache');
  assert.equal(look.destroy(), 'closed');
  assert.equal(destroyed, 1);
  await look.items(1);
  assert.equal(textReads, 2, 'textCache is cleared by destroy()');
});

// ---- open, over a stand-in pdf.js ------------------------------------------

const NAMES = ['save', 'restore', 'transform', 'setLineWidth', 'setStrokeRGBColor', 'setFillRGBColor', 'constructPath',
  'moveTo', 'lineTo', 'rectangle', 'closePath', 'stroke', 'fill', 'endPath', 'clip', 'paintFormXObjectBegin', 'paintFormXObjectEnd'];
const OPS = Object.fromEntries(NAMES.map((n, i) => [n, i + 1]));
// A page is its operators, [name, args] each, and its words, [text, x, y].
const opened = async (...pages) => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
  window.HTMLCanvasElement.prototype.getContext = () => ({ font: '', measureText: (s) => ({ width: s.length * 6 }) });
  window.pdfjsLib = { GlobalWorkerOptions: { workerSrc: 'present' }, OPS,
    getDocument: () => ({ promise: Promise.resolve({ numPages: pages.length, getPage: async (n) => ({
      getTextContent: async () => ({ styles: {}, items: (pages[n - 1].words || []).map(([str, x, y]) => ({ str, transform: [10, 0, 0, 10, x, y], width: str.length * 6, height: 8 })) }),
      getOperatorList: async () => ({ fnArray: (pages[n - 1].ops || []).map(([op]) => OPS[op]), argsArray: (pages[n - 1].ops || []).map(([, args]) => args) }),
    }) }) }) };
  window.eval(SHOWN); window.eval(APART);
  return window.pdf.open(new window.Uint8Array(1));
};
const line = (x1, y1, x2, y2) => ['constructPath', [[OPS.moveTo, OPS.lineTo], [x1, y1, x2, y2]]];
const rect = (x, y, w, h) => ['constructPath', [[OPS.rectangle], [x, y, w, h]]];
const boxed = (x, y, w, h) => [['constructPath', [[OPS.rectangle], [x, y, w, h]]], ['stroke']];

test('a page of a long document reads as it would alone', async () => {
  // The same rules on both pages, words a point further right on the second,
  // and baselines that sit between the first page's.
  const words = (d) => Array.from({ length: 30 }, (_, i) => ['w' + i, 100 + d + (i % 10) * 1.2 * (i + 1), 700 - i * 12 - d]);
  const pages = [0, 1].map(d => ({ ops: [...boxed(60 + d * 40, 60, 100, 100), ['constructPath', [[OPS.moveTo, OPS.lineTo], [60, 40, 500, 40]]], ['stroke']], words: words(d) }));
  const all = await opened(...pages);
  for (const [i, page] of pages.entries()) {
    const alone = await opened(page);
    const at = (d, n) => plain({ h: d.linesOn(n).h.map(l => [l.y, l.x1, l.x2]), v: d.linesOn(n).v.map(l => [l.x, l.y1, l.y2]),
      words: d.page(n).map(w => [w.str, w.x1, w.base]), rows: d.rows(n).map(r => r.str), grids: d.grids(n).map(g => g.cells.map(c => [c.x1, c.y1, c.x2, c.y2])) });
    assert.deepEqual(at(all, i + 1), at(alone, 1), `page ${i + 1}`);
    assert.equal(all.page(i + 1)[0].x1, 100 + i, 'a word sits where the file puts it');
  }
  assert.deepEqual(plain(all.rows().map(r => r.str)), plain([...all.rows(1), ...all.rows(2)].map(r => r.str)));
  assert.equal(all.grids().length, all.grids(1).length + all.grids(2).length);
});

test('recurring does not chain body lines into the furniture', () => {
  const items = [];
  for (let p = 1; p <= 6; p++) {
    items.push(item('Header', 72, 760, 40, { page: p }));
    for (let i = 0; i < 50; i++) items.push(item(`p${p} line ${i}`, 72, 700 - i * 12 - p * 2, 60, { page: p }));
  }
  const head = pdf.stream.recurring(items).find(r => r.samples.includes('Header'));
  assert.deepEqual([head.count, head.y2 - head.y1], [6, 8]);
  assert.ok(pdf.stream.recurring(items).every(r => r.items.length <= 6), 'no group swallows the page');
});

test('restore takes back every transform since the save, and the colours with them', async () => {
  const d = await opened({ ops: [
    ['save'], ['transform', [1, 0, 0, 1, 0, 500]], ['transform', [1, 0, 0, 1, 0, 100]], ['setStrokeRGBColor', [255, 255, 255]], ['restore'],
    line(0, 10, 100, 10), ['stroke'],
    ['paintFormXObjectBegin', [[1, 0, 0, 1, 0, 50]]], line(0, 10, 100, 10), ['stroke'], ['paintFormXObjectEnd'],
    line(0, 30, 100, 30), ['stroke'],
  ] });
  assert.deepEqual(plain(d.paths.h.map(l => [l.y, l.color])), [[10, '#000000'], [60, '#000000'], [30, '#000000']]);
});

test('a path is a rule only when it is painted, in the colour that paints it', async () => {
  const d = await opened({ ops: [
    rect(0, 0, 100, 100), ['clip'], ['endPath'],
    ['setFillRGBColor', [255, 255, 255]], rect(0, 200, 100, 0.5), ['fill'],
    ['constructPath', [[OPS.moveTo, OPS.lineTo, OPS.lineTo, OPS.lineTo, OPS.closePath], [10, 300, 110, 300, 110, 400, 10, 400]]], ['stroke'],
  ] });
  assert.deepEqual(plain(d.paths.h.map(l => [l.y, l.color])), [[200.25, '#ffffff'], [300, '#000000'], [400, '#000000']]);
  assert.deepEqual(plain(d.paths.v.map(l => l.x)), [10, 110], 'the closing side is drawn');
});

test('a rule just under a line underlines the words above it, and one through a line strikes them out', async () => {
  const d = await opened({ words: [['under', 100, 700], ['plain', 200, 700], ['struck', 100, 650], ['far', 100, 600]],
    ops: [line(100, 698, 130, 698), ['stroke'], line(100, 653, 136, 653), ['stroke'], line(100, 590, 130, 590), ['stroke']] });
  assert.deepEqual(plain(d.page(1).map(w => [w.str, w.underline, w.strikethrough, w.decoration.length])), [['under', true, false, 5], ['plain', false, false, 0], ['struck', false, true, 6], ['far', false, false, 0]]);
  assert.deepEqual(plain(d.linesOn(1).h.map(l => [l.y, l.role ?? null])), [[698, 'underline'], [653, 'strikethrough'], [590, null]]);
});

test('a library that did not load is named, and asked for again', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><head></head><body></body></html>' });
  window.eval(SHOWN); window.eval(APART);
  const added = [];
  window.document.head.appendChild = (el) => { added.push(el); return el; };
  for (let k = 1; k <= 2; k++) {
    const load = window.pdf.loadPdfjs();
    await Promise.resolve();
    added.at(-1).onerror(new window.Event('error'));
    await assert.rejects(load, /pdf\.min\.js did not load/);
    assert.equal(added.length, k);
  }
});
