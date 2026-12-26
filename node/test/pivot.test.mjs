// alpineComponents/transform-workbench.js — the Pivot view's arithmetic: the
// column scan that decides dimensions from measures, the grouped tree, and the
// flat rows the pane shows. The arithmetic lives in kits/table-stats.js since
// 2026-10-24; these cases drive it through the workbench, its first reader. Driven against the component factory directly with
// a stubbed Alpine, since none of it touches the DOM; no jsdom, no pixels.
//
// What is actually under test is the pane's three claims: a sum tree is a
// partition (every parent equals the sum of its children), a measure that will
// not parse is skipped rather than counted as a zero, and a sum of money that
// arrived with two decimals comes back with two.
//
// The last block covers the LAYOUT view, which is a second reading of the same
// partition rather than a second computation of it. What it holds is the wiring
// (that the view builds off pvOut.res and redraws when a chip moves) and the one
// rule the two views do not share: subtotals are withheld where the aggregate
// does not partition. The adapter's own arithmetic is held next door in
// report-layout.test.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

// Capture the component factory: the file registers on alpine:init, so a fake
// document hands the listener straight back and a fake Alpine records the
// factory it registers.
function loadFactory(kits = []) {
  let init = null;
  const factories = {};
  const win = {
    document: { addEventListener: (n, f) => { if (n === 'alpine:init') init = f; } },
    Alpine: { data: (name, fn) => { factories[name] = fn; }, raw: x => x, store: () => {} },
    localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
  };
  win.window = win;
  // Kits the component reads off `window`, loaded into this same fake one: the
  // component's `window` is `win`, so a kit on the real global is invisible to it.
  for (const k of kits)
    new Function('window', readFileSync(path.join(repoRoot, k), 'utf8'))(win);
  const src = readFileSync(path.join(repoRoot, 'lib/alpineComponents/transform-workbench.js'), 'utf8');
  new Function('window', 'document', 'Alpine', 'localStorage', 'matchMedia',
    'with (window) { ' + src + ' }')(win, win.document, win.Alpine, win.localStorage, win.matchMedia);
  assert.ok(init, 'the file never registered an alpine:init listener');
  init();
  assert.ok(factories.transformWorkbench, 'transformWorkbench was never registered');
  return factories.transformWorkbench;
}

// A component instance far enough along to pivot: the factory's own defaults,
// one tab of rows, and Alpine.raw as identity.
function bench(rows, kits = []) {
  const wb = loadFactory(['lib/kits/table-stats.js', ...kits])({});
  wb.tabs = [{ name: 't', rows }];
  wb.active = 0;
  wb.sendToViewer = () => {};
  return wb;
}

// Money as a spreadsheet emits it: thousands separators, a currency mark, an
// accounting negative, a blank dimension, and one value that is not a number.
const ROWS = [
  { fund: '600-1', object: 'A', doc_id: 'D1', amount: '$1,000.00' },
  { fund: '600-1', object: 'A', doc_id: 'D2', amount: '$250.25' },
  { fund: '600-1', object: 'B', doc_id: 'D3', amount: '$99.75' },
  { fund: '888-6', object: 'A', doc_id: 'D4', amount: '(400.00)' },
  { fund: '888-6', object: 'B', doc_id: 'D5', amount: '$2,000.00' },
  { fund: '', object: 'B', doc_id: 'D6', amount: '$10.00' },
  { fund: '600-1', object: 'A', doc_id: 'D7', amount: 'n/a' },
];

test('the scan separates measures from dimensions and refuses an id-shaped column', () => {
  // Ahead of the amounts, a numeric id with an amount-like name and a numeric
  // column with neither; ahead of fund, a column of more values.
  const wb = bench(ROWS.map((r, i) => ({ amount_id: 900 + i, pages: i % 3, object: 'ABCD'[i % 4], fund: r.fund, doc_id: r.doc_id, amount: r.amount })));
  wb.pvScan();
  assert.equal(wb.pvIsNum.amount, true, 'a money column read as text is still a measure');
  assert.equal(wb.pvIsNum.fund, false);
  assert.equal(wb.pvIsNum.doc_id, false);
  // doc_id is unique per row, so it is no use as a dimension either; fund is
  // the coarsest real one and is what a first look should land on.
  assert.deepEqual(wb.pvDims, ['fund']);
  assert.equal(wb.pvMeasure, 'amount', 'an amount-like name wins the measure default');
  assert.equal(wb.pvDec.amount, 2, 'the measure carried two decimals');
  const unique = bench(ROWS.map(({ doc_id, amount }) => ({ doc_id, amount })));
  unique.pvScan();
  assert.deepEqual(unique.pvDims, [], 'a column with a value per row is no dimension, even where it is the only one');
});

test('a sum tree is a partition, and the unparseable row is skipped not zeroed', () => {
  const wb = bench(ROWS);
  wb.pvScan();
  wb.pvDims = ['fund', 'object'];
  const res = wb.pvTree(ROWS);

  assert.equal(res.partition, true);
  assert.equal(res.skipped, 1, 'the "n/a" row is out, and counted');
  assert.equal(res.tree.n, 6, 'six rows reached the tree, not seven');
  // 1000.00 + 250.25 + 99.75 - 400.00 + 2000.00 + 10.00
  assert.equal(res.tree.value, 2960);

  // The claim the indented column rests on, at every level.
  const walk = (n) => {
    if (!n.children.length) return;
    const sum = n.children.reduce((a, c) => a + c.value, 0);
    assert.ok(Math.abs(sum - n.value) < 1e-9, `${n.label || 'Total'}: ${sum} != ${n.value}`);
    n.children.forEach(walk);
  };
  walk(res.tree);

  const byLabel = Object.fromEntries(res.tree.children.map(c => [c.label, c]));
  assert.deepEqual(Object.keys(byLabel).sort(), ['(blank)', '600-1', '888-6'],
    'an empty dimension value is a bucket, not a dropped row');
  assert.equal(byLabel['888-6'].value, 1600, 'the accounting negative parsed as negative');
});

test('a sum of two-decimal money comes back with two decimals', () => {
  const wb = bench([
    { k: 'a', v: '0.10' }, { k: 'a', v: '0.20' }, { k: 'b', v: '0.30' },
  ]);
  wb.pvScan();
  wb.pvDims = ['k']; wb.pvMeasure = 'v'; wb.pvAgg = 'sum';
  const res = wb.pvTree(Object.values(wb.tabs[0].rows));
  // 0.1 + 0.2 is 0.30000000000000004 before the round.
  assert.equal(res.tree.children.find(c => c.label === 'a').value, 0.3);
  assert.equal(res.tree.value, 0.6);
});

test('the decimals of a measure are the widest any row carries, not the last', () => {
  const wb = bench([{ k: 'a', v: '1.255' }, { k: 'a', v: '2.5' }]);
  wb.pvScan();
  assert.equal(wb.pvDec.v, 3);
  wb.pvDims = ['k']; wb.pvMeasure = 'v'; wb.pvAgg = 'sum';
  assert.equal(wb.pvTree(Object.values(wb.tabs[0].rows)).tree.value, 3.755);
});

test('avg, min and max are reported as non-partitions', () => {
  for (const agg of ['avg', 'min', 'max']) {
    const wb = bench(ROWS);
    wb.pvScan(); wb.pvDims = ['fund']; wb.pvAgg = agg;
    assert.equal(wb.pvTree(ROWS).partition, false, `${agg} claimed to be a partition`);
  }
  const wb = bench(ROWS);
  wb.pvScan(); wb.pvDims = ['fund']; wb.pvAgg = 'count'; wb.pvMeasure = '';
  const res = wb.pvTree(ROWS);
  assert.equal(res.partition, true, 'counting rows is a partition');
  assert.equal(res.tree.value, 7, 'counting takes every row, including the unparseable one');
});

test('the flat rows fill the dimension columns down to their own depth', () => {
  const wb = bench(ROWS);
  wb.pvScan();
  wb.pvDims = ['fund', 'object'];
  const flat = wb.pvFlat(wb.pvTree(ROWS));

  assert.equal(flat[0].level, 0);
  assert.equal(flat[0].fund, '');
  assert.equal(flat[0].object, '', 'the grand total fills no dimension');
  assert.equal(flat[0]['sum(amount)'], 2960);

  assert.deepEqual(flat.filter(r => r.level === 2).map(r => r.fund + ' ' + r.object).sort(),
    ['(blank) B', '600-1 A', '600-1 B', '888-6 A', '888-6 B'], 'a leaf for every pair that has rows, filling both levels');
  assert.equal(flat.filter(r => r.level === 1).length, 3);
  assert.equal(flat.length, 1 + 3 + 5);
});

// ---- the Layout view -------------------------------------------------------

// What the Layout view needs on the page: the kit, and the ambient bundle that
// carries the window.esc it interpolates through.
const KITS = ['lib/vanilla-bundle.js', 'lib/kits/report-layout.js'];

test('the Layout view draws off the partition the Pivot view already built', () => {
  const wb = bench(ROWS, KITS);
  wb.pvDims = ['fund', 'object'];
  wb.pvMeasure = 'amount';
  wb.pvAgg = 'sum';
  wb.curV = 'layout';
  wb.pvDraw();

  assert.ok(wb.rpModel, 'a model was built');
  assert.ok(wb.rpHtml.includes('<table'), 'and drawn');
  // Three funds, so three subtotal rows and one total, over the leaves.
  assert.equal(wb.rpModel.rows.filter(r => r.kind === 'subtotal').length, 3);
  const total = wb.rpModel.rows.find(r => r.kind === 'total');
  assert.equal(total.values[''], 2960, 'the total is the root the pivot computed');
});

test('a chip moving redraws the Layout view, since pvDraw is the one entry', () => {
  const wb = bench(ROWS, KITS);
  wb.pvDims = ['fund', 'object'];
  wb.pvMeasure = 'amount';
  wb.curV = 'layout';
  wb.pvDraw();
  const before = wb.rpHtml;

  wb.pvToggleDim('fund');
  assert.deepEqual(wb.pvDims, ['object']);
  assert.notEqual(wb.rpHtml, before, 'dropping a level changes what is drawn');
  assert.equal(wb.rpModel.rows.filter(r => r.kind === 'subtotal').length, 0,
    'one level leaves nothing to subtotal');
});

test('the Layout view withholds subtotals where the aggregate does not partition', () => {
  const wb = bench(ROWS, KITS);
  wb.pvDims = ['fund', 'object'];
  wb.pvMeasure = 'amount';
  wb.pvAgg = 'avg';
  wb.curV = 'layout';
  wb.pvDraw();

  assert.equal(wb.rpModel.partition, false, 'so the pane can say why');
  assert.equal(wb.rpModel.rows.filter(r => r.kind === 'subtotal').length, 0);
  assert.ok(wb.rpModel.rows.some(r => r.kind === 'item'), 'the items still print');
  assert.match(wb.rpHtml, /tabular-nums">-?[\d,]+\.\d{2}</, 'and its averages keep the decimals the pivot works out');
});

test('the Layout view is inert on a page that did not load the kit', () => {
  const wb = bench(ROWS);   // no KITS: the shape of a host that has not wired it
  wb.pvDims = ['fund'];
  wb.pvMeasure = 'amount';
  wb.curV = 'layout';
  wb.pvDraw();
  assert.equal(wb.rpReady(), false);
  assert.equal(wb.rpHtml, '', 'no markup, and no throw: the pane says what is missing');
});

test("the Profile reads the shared profiler: a spreadsheet's money is numeric, not string", () => {
  const wb = bench(ROWS);
  const prof = wb.profile(ROWS);
  const amount = prof.find(r => r.Column === 'amount');
  assert.equal(amount.Type, 'categorical', 'one "n/a" among the amounts keeps the column from being wholly numeric');
  const clean = wb.profile(ROWS.slice(0, 6)).find(r => r.Column === 'amount');
  assert.equal(clean.Type, 'numeric');
  assert.match(clean.Summary, /^min -400 · median /);
  assert.deepEqual(Object.keys(clean), ['Column', 'Type', 'Filled %', 'Blank', 'Distinct', 'Summary']);
  const fund = wb.profile(ROWS).find(r => r.Column === 'fund');
  assert.equal(fund['Filled %'], 86, 'six of seven funds filled');
  assert.match(fund.Summary, /^600-1 \(4\)/, 'the commonest value leads, with its count');
});
