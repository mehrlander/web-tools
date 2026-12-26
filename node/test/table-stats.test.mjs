// kits/table-stats.js: the profile and the pivot the viewer's explorer and the
// transform workbench now share. The arithmetic itself is held where its
// readers are (pivot.test.mjs through the workbench, tabular-explorer.test.mjs
// through the explorer); what is here is the one parser both now agree on, and
// that each host really reads the shared engine rather than a copy of its own.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
for (const f of ['lib/vanilla-bundle.js', 'lib/kits/table-stats.js', 'lib/kits/tabular-explorer.js'])
  new window.Function(readFileSync(path.join(repoRoot, f), 'utf8'))();
const { TableStats, TabularExplorer } = window;

test('the parser: decoration and accounting negatives are numbers, codes are not', () => {
  const p = TableStats.parseNum;
  assert.equal(p('$1,234.50'), 1234.5);
  assert.equal(p('(23.00)'), -23);
  assert.equal(p('12%'), 12);
  assert.equal(p('1e3'), 1000);
  for (const code of ['600-1', '0x10', 'n/a', 'A', '', '  ']) assert.equal(p(code), null, JSON.stringify(code));
  assert.equal(p(NaN), null);
});

test('the profile marks a distinct count it stopped counting', () => {
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: 'r' + i, k: i % 3 }));
  const cols = TableStats.profile(rows).columns;
  assert.equal(cols.find(c => c.name === 'id').distinctCapped, true);
  assert.equal(cols.find(c => c.name === 'k').distinctCapped, false);
  assert.equal(cols.find(c => c.name === 'k').distinctCount, 3);
});

test("the explorer's Pivot reads the shared engine: an Across column and a skipped-row note", (t) => {
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const rows = [
    { fund: 'A', year: '2027', amount: '$10.00' },
    { fund: 'A', year: '2028', amount: '$5.25' },
    { fund: 'B', year: '2027', amount: 'n/a' },
    { fund: 'B', year: '2028', amount: '(1.00)' },
  ];
  const engine = TableStats.pivot.tree;
  let asked = 0;
  TableStats.pivot.tree = (...a) => { asked++; return engine(...a); };
  t.after(() => { TableStats.pivot.tree = engine; });
  const exp = TabularExplorer.mount(container, { rows, name: 'f.csv' });
  exp.setView('pivot');
  const selects = [...container.querySelectorAll('select')];
  const across = selects.find(s => s.previousSibling?.textContent === 'Across:');
  across.value = 'year';
  across.dispatchEvent(new window.Event('change'));
  const head = [...container.querySelectorAll('thead th')].map(th => th.textContent);
  assert.deepEqual(head, ['fund', 'Rows', '2027', '2028', 'SUM of amount (total)']);
  const foot = [...container.querySelectorAll('tfoot td')].map(td => td.textContent);
  assert.equal(foot.at(-1), '14.25', 'the grand total is not the sum of the parseable amounts');
  assert.ok(asked, 'the figures are TableStats.pivot\'s');
  assert.deepEqual(TabularExplorer.PivotFields.keep({ ranges: { amount: { hi: 6 } } }, rows), [rows[1], rows[3]], 'a range reads "$5.25" and "(1.00)" as numbers');
  assert.match(container.textContent, /1 row skipped: no number in amount/, 'the "n/a" row vanished without a word');
  exp.destroy();
});

test('list joins each group\'s distinct values, leaves blanks out, and caps a long one', () => {
  const rows = [
    { g: 'a', v: 'x' }, { g: 'a', v: 'y' }, { g: 'a', v: 'x' }, { g: 'a', v: '' },
    { g: 'b', v: 'z' },
  ];
  const res = TableStats.pivot.tree(rows, { rows: ['g'], measure: 'v', agg: 'list', sep: ' | ' });
  assert.deepEqual(JSON.parse(JSON.stringify(res.tree.children.map(c => [c.label, c.value]))), [['a', 'x | y'], ['b', 'z']]);
  assert.equal(res.tree.value, 'x | y | z');
  assert.equal(res.partition, false, 'a list is not a partition');
  const many = Array.from({ length: 25 }, (_, i) => ({ g: 'a', v: 'v' + String(i).padStart(2, '0') }));
  const long = TableStats.pivot.tree(many, { rows: ['g'], measure: 'v', agg: 'list' }).tree.value;
  assert.match(long, /, \+5$/, 'twenty-five values did not stop at twenty with a count of the rest');
});

// The kit runs in the page's realm, so an answer is compared as plain data.
const plain = (v) => JSON.parse(JSON.stringify(v));

test('a table whose own columns are called level, rows, total and count pivots under them', () => {
  const rows = [
    { level: 'state', rows: 'r1', total: 't1', count: 'c1', year: 'level', amount: 5 },
    { level: 'state', rows: 'r2', total: 't2', count: 'c2', year: 'total', amount: 7 },
    { level: 'county', rows: 'r1', total: 't1', count: 'c1', year: 'level', amount: 1 },
  ];
  const { tree, flat, names } = TableStats.pivot;
  const pivot = (cfg) => { const res = tree(rows, cfg); return plain({ n: names(res, cfg), out: flat(res, cfg) }); };

  // One dimension of each name: its own column still holds the data's values.
  for (const dim of ['level', 'rows', 'total', 'count']) {
    const cfg = { rows: [dim], cols: dim === 'total' ? ['year'] : [], agg: 'count' };
    const { n, out } = pivot(cfg);
    const leaves = out.filter(r => r[n.level] === 1);
    assert.deepEqual(leaves.map(r => r[dim]).sort(), [...new Set(rows.map(r => r[dim]))].sort(), dim);
    assert.deepEqual(leaves.map(r => r[n.rows]).sort(), [1, 2], dim + ': the row counts');
    assert.equal(out[0][n.value], 3, dim + ': the total');
  }
  // A value on the column axis that spells an added column, or a dimension.
  const { n, out } = pivot({ rows: ['level'], cols: ['year'], measure: 'amount', agg: 'sum' });
  assert.deepEqual(n, { cells: ['pivot level', 'total'], level: 'pivot pivot level', rows: 'rows', value: 'pivot total' });
  assert.deepEqual(out.map(r => [r.level, ...n.cells.map(c => r[c]), r[n.value]]), [['', 6, 7, 13], ['state', 5, 7, 12], ['county', 1, '', 1]]);
  // With nothing taken the names are the plain ones.
  assert.deepEqual(plain(names({ colKeys: [] }, { rows: ['fund'], measure: 'amount', agg: 'sum' })), { cells: [], level: 'level', rows: 'rows', value: 'sum(amount)' });
});

test('the explorer draws and copies a pivot by a column called level', async (t) => {
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const copied = [];
  const { text } = window.copy;
  window.copy.text = async (s) => { copied.push(s); return true; };
  t.after(() => { window.copy.text = text; });
  const exp = TabularExplorer.mount(container, { rows: [{ level: 'a', n: '1' }, { level: 'b', n: '2' }, { level: 'a', n: '3' }], name: 'f.csv' });
  exp.setView('pivot');
  const body = () => [...container.querySelectorAll('tbody tr')].map(tr => tr.cells[0].textContent);
  assert.deepEqual(body(), ['a', 'b']);
  [...container.querySelectorAll('button')].find(b => /copy/i.test(b.title + b.textContent + (b.getAttribute('aria-label') || ''))).click();
  await until(() => copied.length, 'the copy');
  assert.match(copied[0], /^level\trows\t.*\n\t3\t.*\na\t2/);
});

test('the pivot offers a column that first appears after the 500th row', () => {
  const rows = Array.from({ length: 600 }, (_, i) => i < 550 ? { a: i } : { a: i, late: 'x' });
  assert.deepEqual(plain(TableStats.pivot.scan(rows).cols), ['a', 'late']);
});

test('the median of an odd count is its middle value, of an even count the mean of two', () => {
  const median = (...v) => TableStats.profile(v.map(n => ({ n }))).columns[0].numStats.median;
  assert.equal(median(3, 1, 2), 2);
  assert.equal(median(1, 2, 3, 10), 2.5);
  assert.equal(median(1, 2), 1.5);
});
