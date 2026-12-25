import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
new window.Function(readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'))();
new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/table-stats.js'), 'utf8'))();
new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/tabular-explorer.js'), 'utf8'))();

const { TableStats, TabularExplorer } = window;

test('declared columns survive empty datasets and retain source labels', () => {
  const columns = [{ field: 'first', title: ' a ' }, { field: 'second', title: '' }, { field: 'third', title: ' a ' }];
  const profile = TableStats.profile([], { columns });
  assert.equal(profile.rowCount, 0);
  assert.equal(profile.colCount, 3);
  assert.equal(profile.typeCounts.empty, 3);
  assert.deepEqual(Array.from(profile.columns, c => c.title), [' a ', '', ' a ']);
});

test('explorer uses explicit labels safely in grid, Columns, Pivot, filters and CSV download', t => {
  const priorTable = window.Tabulator, priorPapa = window.Papa;
  const priorUrl = window.URL.createObjectURL, priorRevoke = window.URL.revokeObjectURL;
  t.after(() => {
    window.Tabulator = priorTable; window.Papa = priorPapa;
    window.URL.createObjectURL = priorUrl; window.URL.revokeObjectURL = priorRevoke;
  });
  let grid, exported;
  window.Tabulator = class { constructor(_target, opts) { grid = opts; } redraw() {} destroy() {} };
  window.Papa = { unparse: data => { exported = data; return 'csv'; } };
  window.URL.createObjectURL = () => 'blob:test';
  window.URL.revokeObjectURL = () => {};
  const container = window.document.createElement('div');
  const columns = [
    { field: 'a.b', title: '<b>Group</b>' },
    { field: 'col2', title: '' }, { field: 'amount', title: '<b>Group</b>' },
  ];
  const explorer = TabularExplorer.mount(container, {
    columns, rows: [{ 'a.b': 'A', col2: 'keep', amount: '12' }],
    opts: { filter: { col: 'a.b', find: 'A' } },
  });
  assert.equal(grid.columns.length, 3);
  assert.equal(grid.columns[0].title, '&lt;b&gt;Group&lt;/b&gt;');
  assert.equal(grid.columns[1].title, '');
  assert.equal(grid.nestedFieldSeparator, false);
  assert.equal(grid.initialHeaderFilter[0].field, 'a.b');
  explorer.setView('columns');
  assert.equal(container.querySelector('tbody tr td:nth-child(2)').textContent, '<b>Group</b>');
  assert.equal(container.querySelectorAll('b').length, 0);
  explorer.setView('pivot');
  assert.ok(Array.from(container.querySelectorAll('option')).some(o => o.value === 'amount' && o.textContent === '<b>Group</b>'));
  assert.ok(container.textContent.includes('SUM of <b>Group</b>'));
  container.querySelector('i.ph-download-simple').closest('a').click();
  assert.deepEqual(Array.from(exported.fields), ['<b>Group</b>', '', '<b>Group</b>']);
  assert.deepEqual(Array.from(exported.data[0]), ['A', 'keep', '12']);
  explorer.destroy();
});

test('parseNum parses numbers, currencies, and accounting negatives', () => {
  assert.equal(TableStats.parseNum(42), 42);
  assert.equal(TableStats.parseNum('42'), 42);
  assert.equal(TableStats.parseNum('  1,234.50  '), 1234.5);
  assert.equal(TableStats.parseNum('$1,234.50'), 1234.5);
  assert.equal(TableStats.parseNum('(23.00)'), -23);
  assert.equal(TableStats.parseNum('($23.50)'), -23.5);
  assert.equal(TableStats.parseNum('0.00 '), 0);
  assert.equal(TableStats.parseNum(''), null);
  assert.equal(TableStats.parseNum(null), null);
  assert.equal(TableStats.parseNum('NotANumber'), null);
});

test('the profile types empty, numeric, categorical, and text columns', () => {
  const sample = [
    { package: 'CORE PAM', amount: '(23.00)', emptyCol: '', year: '2028', desc: 'A long description of the budget request...' },
    { package: 'CORE PAM', amount: '100.00',  emptyCol: '', year: '2029', desc: 'Second description with some details.' },
    { package: 'Portals',  amount: '50.00',   emptyCol: '', year: '2028', desc: 'Third description for testing.' },
    { package: 'Portals',  amount: '0.00',    emptyCol: '', year: '2029', desc: 'Fourth description for testing.' },
  ];

  const profile = TableStats.profile(sample.map((r, i) => ({ ...r, when: `2028-01-0${i + 1}`, note: `${i} `.padEnd(61, 'x') })));
  assert.equal(profile.rowCount, 4);
  assert.equal(profile.colCount, 7);
  assert.equal(profile.typeCounts.empty, 1);
  assert.equal(profile.typeCounts.numeric, 1);

  const amountCol = profile.columns.find(c => c.name === 'amount');
  assert.equal(amountCol.type, 'numeric');
  assert.equal(amountCol.numStats.min, -23);
  assert.equal(amountCol.numStats.max, 100);
  assert.equal(amountCol.numStats.sum, 127);
  assert.equal(amountCol.numStats.negatives, 1);
  assert.equal(amountCol.numStats.zeros, 1);
  assert.equal(amountCol.numStats.bins.length, 10);
  assert.equal(amountCol.numStats.p25, 0);
  assert.equal(amountCol.numStats.median, 25, 'the mean of the two middle values, 0 and 50');
  assert.equal(amountCol.numStats.p75, 100);
  assert.equal(amountCol.numStats.mean, 31.75);
  assert.deepEqual(Array.from(amountCol.numStats.bins, b => b.count), [1, 1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const pkgCol = profile.columns.find(c => c.name === 'package');
  assert.equal(pkgCol.type, 'categorical');
  assert.equal(pkgCol.distinctCount, 2);
  assert.equal(pkgCol.topValues.length, 2);
  assert.equal(pkgCol.topValues[0].count, 2);

  assert.deepEqual(['when', 'note'].map(n => profile.columns.find(c => c.name === n).type), ['temporal', 'text']);

  const emptyCol = profile.columns.find(c => c.name === 'emptyCol');
  assert.equal(emptyCol.type, 'empty');
  assert.equal(emptyCol.fillRate, 0);
});

test('TabularExplorer.mount builds navigation, columns schema matrix, and pivot stages', () => {
  const container = window.document.createElement('div');
  window.document.body.append(container);

  const sample = [
    { program: 'A', amount: '10' },
    { program: 'A', amount: '20' },
    { program: 'B', amount: '30' },
  ];

  const explorer = TabularExplorer.mount(container, {
    rows: sample,
    name: 'test.csv',
  });

  assert.ok(container.querySelector('.tabular-explorer'));
  assert.ok(container.querySelector('button i.ph-table'));
  assert.ok(container.querySelector('[role=tab] i.ph-columns'));
  assert.ok(container.querySelector('button i.ph-square-split-horizontal'));

  // The card button carries the row count, the set it browses
  const cardBtn = container.querySelector('button i.ph-cards-three')?.parentElement;
  assert.ok(cardBtn);
  assert.equal(cardBtn.textContent.trim(), '3 rows');

  // Three-dot menu exists for options
  assert.ok(container.querySelector('details summary i.ph-dots-three-vertical'));

  // Switch to columns (or profile)
  explorer.setView('columns');
  const colRows = container.querySelectorAll('tbody tr');
  assert.ok(colRows.length >= 2, 'lists dataset columns in schema table');

  // Verify inspector is present
  assert.ok(container.querySelector('.font-bold'), 'inspector renders active column details');

  // Switch to pivot
  explorer.setView('pivot');
  const pivotTable = [...container.querySelectorAll('table')].filter(t => !t.closest('.hidden'));
  assert.equal(pivotTable.length, 1);
  assert.equal(pivotTable[0].querySelector('thead th').textContent, 'program');

  explorer.destroy();
  assert.equal(container.children.length, 0);
});

test('PivotFields places a field in one role, lets a filter ride beside, and counts a non-number value', () => {
  const F = TabularExplorer.PivotFields;
  let s = F.blank();
  assert.ok(F.isEmpty(s));
  s = F.place(s, 'program', 'rows');
  s = F.place(s, 'year', 'cols');
  assert.deepEqual([...s.rows], ['program']);
  assert.deepEqual([...s.cols], ['year']);
  // Rows to across: one role at a time.
  s = F.place(s, 'program', 'cols');
  assert.deepEqual([...s.rows], []);
  assert.deepEqual([...s.cols], ['year', 'program']);
  // A number as the value sums; a non-number counts.
  s = F.place(s, 'amount', 'value', true);
  assert.equal(s.value, 'amount');
  assert.equal(s.agg, 'sum');
  assert.deepEqual(JSON.parse(JSON.stringify(F.cfg(s))), { rows: [], cols: ['year', 'program'], measure: 'amount', agg: 'sum' });
  s = F.place(s, 'program', 'value', false);
  assert.equal(s.agg, 'count');
  assert.equal(F.cfg(s).measure, null);
  assert.deepEqual([...s.cols], ['year']);
  // A filter rides beside a role; a move out of the filter zone drops the filter.
  s = F.place(s, 'year', 'filters');
  assert.deepEqual([...s.cols], ['year']);
  assert.equal(F.roleOf(s, 'year'), 'cols');
  s.pick.year = '2028';
  const rows = [{ year: '2028' }, { year: '2029' }, { year: 2028 }];
  assert.equal(F.keep(s, rows).length, 2);
  s.pick.year = '';
  assert.equal(F.keep(s, [...rows, { year: '' }, {}]).length, 2, 'a blank pick keeps the blank rows');
  s.pick.year = '2028';
  s = F.move(s, 'year', 'filters', 'rows');
  assert.deepEqual([...s.filters], []);
  assert.equal(s.pick.year, undefined);
  assert.deepEqual([...s.rows], ['year']);
  // Removing every field empties the state, which closes the pane.
  s = F.remove(F.remove(s, 'year', 'rows'), 'program', 'value');
  assert.ok(F.isEmpty(s));
  // An unknown zone places nothing.
  assert.ok(F.isEmpty(F.place(F.blank(), 'x', 'tray')));
});

test('Columns docks beside the table, returns to a tab, and stays a tab below the sm width', () => {
  window.localStorage.removeItem('tabular-explorer.dock');
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const explorer = TabularExplorer.mount(container, {
    rows: [{ program: 'A', amount: '10' }, { program: 'A', amount: '20' }, { program: 'B', amount: '30' }],
    name: 'test.csv',
  });
  const side = container.querySelector('[data-pane="columns"]');
  const tab = container.querySelector('[role=tab][data-pill-drag="columns"]');
  assert.equal(explorer.state().docked, false);
  assert.ok(side.classList.contains('hidden'));

  // The dock button on the tab docks it.
  explorer.setView('columns');
  tab.querySelector('button').click();
  assert.equal(explorer.state().docked, true);
  assert.ok(!side.classList.contains('hidden'));
  assert.ok(tab.classList.contains('hidden'));
  assert.equal(side.querySelectorAll('li[data-pill-from="list"]').length, 2);
  assert.ok(side.textContent.includes('program'), 'the short card names the selected column');
  assert.equal(window.localStorage.getItem('tabular-explorer.dock'), 'columns');

  // Below the sm width the pane hides and the tab, undraggable, is back.
  explorer.fit(TabularExplorer.NARROW_PX - 1);
  assert.equal(explorer.state().docked, false);
  assert.ok(side.classList.contains('hidden'));
  assert.ok(!tab.classList.contains('hidden'));
  assert.equal(tab.getAttribute('data-pill-drag'), null);
  explorer.dock(true);
  assert.equal(explorer.state().docked, false, 'docking is unavailable while narrow');
  explorer.fit(1000);
  assert.equal(explorer.state().docked, true, 'the dock returns with the width');

  // The pivot pane opens with a field and closes with the last one.
  const pane = container.querySelector('[data-pane="pivot"]');
  explorer.place('program', 'rows');
  assert.equal(explorer.state().pivotOpen, true);
  assert.ok(!pane.classList.contains('hidden'));
  assert.deepEqual(Array.from(pane.querySelectorAll('[data-pill-zone]'), z => z.dataset.pillZone), ['rows', 'cols', 'value', 'filters']);
  assert.ok(pane.querySelector('table'), 'the pane draws the pivot');
  assert.ok(pane.textContent.includes('Grand Total'));
  explorer.place('amount', 'value');
  assert.ok(pane.textContent.includes('SUM of amount'));
  explorer.remove('program', 'rows');
  explorer.remove('amount', 'value');
  assert.equal(explorer.state().pivotOpen, false);
  assert.ok(pane.classList.contains('hidden'));

  // The return control undocks.
  side.querySelector('button[aria-label="Return Columns to a tab"]').click();
  assert.equal(explorer.state().docked, false);
  assert.ok(!tab.classList.contains('hidden'));
  explorer.fit(TabularExplorer.NARROW_PX - 1);
  explorer.dock(true);
  explorer.fit(1000);
  assert.equal(explorer.state().docked, false, 'a dock refused while narrow is not kept for later');
  window.localStorage.removeItem('tabular-explorer.dock');
  explorer.destroy();
});

test('PivotFields supports exclusion sets, numeric ranges, badges, and filtering directly on a rows pill', () => {
  const F = TabularExplorer.PivotFields;
  const rows = [
    { program: 'A', amount: 10 },
    { program: 'A', amount: 25 },
    { program: 'B', amount: 50 },
    { program: 'C', amount: 100 },
  ];
  let s = F.place(F.blank(), 'program', 'rows');
  s = F.toggleExclude(s, 'program', 'C');
  assert.equal(F.isFiltered(s, 'program'), true);
  assert.equal(F.filterBadge(s, 'program', ['A', 'B', 'C']), '2/3');
  assert.deepEqual(F.keep(s, rows).map((r) => r.program), ['A', 'A', 'B']);
  s = F.setRange(s, 'amount', 'lo', '20');
  s = F.setRange(s, 'amount', 'hi', '60');
  assert.equal(F.filterBadge(s, 'amount'), '≥20 ≤60');
  assert.deepEqual(F.keep(s, rows).map((r) => r.amount), [25, 50]);

  const container = window.document.createElement('div');
  window.document.body.append(container);
  const explorer = TabularExplorer.mount(container, { rows, name: 'test.csv' });
  explorer.place('program', 'rows');
  const pane = container.querySelector('[data-pane="pivot"]');
  const fBtn = pane.querySelector('[data-pivot-filter="program"]');
  assert.ok(fBtn, 'every placed pill carries a filter trigger button');
  fBtn.click();
  const card = window.document.querySelector('[data-pivot-filter-card]');
  assert.ok(card && !card.classList.contains('hidden'), 'clicking the filter trigger opens the values card');
  const cbC = card.querySelector('input[data-pivot-check="C"]');
  cbC.checked = false;
  cbC.dispatchEvent(new window.Event('change', { bubbles: true }));
  assert.deepEqual([...explorer.state().pivot.excluded.program], ['C']);
  assert.equal(pane.querySelector('[data-pivot-filter="program"]').textContent.trim(), '2/3');
  explorer.destroy();
});
