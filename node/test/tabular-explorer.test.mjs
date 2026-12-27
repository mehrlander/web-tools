import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { makeWindow, repoRoot, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
runLib(window, 'lib/vanilla-bundle.js', 'lib/kits/table-stats.js', 'lib/kits/csv.js', 'lib/kits/tabular-explorer.js');

const { TableStats, TabularExplorer } = window;

test('declared columns survive empty datasets and retain source labels', () => {
  const columns = [{ field: 'first', title: ' a ' }, { field: 'second', title: '' }, { field: 'third', title: ' a ' }];
  const profile = TableStats.profile([], { columns });
  assert.equal(profile.rowCount, 0);
  assert.equal(profile.colCount, 3);
  assert.equal(profile.typeCounts.empty, 3);
  assert.deepEqual(Array.from(profile.columns, c => c.title), [' a ', '', ' a ']);
});

test('explorer uses explicit labels safely in grid, Columns, Pivot, filters and CSV download', async t => {
  const priorTable = window.Tabulator, priorIo = window.io;
  t.after(() => {
    window.Tabulator = priorTable; window.io = priorIo;
  });
  let grid;
  const saved = [];
  window.Tabulator = class { constructor(_target, opts) { grid = opts; } redraw() {} destroy() {} };
  window.io = { save: (text, name) => saved.push([name, text]) };
  const container = window.document.createElement('div');
  const columns = [
    { field: 'a.b', title: '<b>Group</b>' },
    { field: 'col2', title: '' }, { field: 'amount', title: '<b>Group</b>' },
  ];
  const explorer = TabularExplorer.mount(container, {
    columns, rows: [{ 'a.b': 'A', col2: 'keep, this', amount: '12' }], name: 'data.v2.tsv',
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
  await until(() => saved.length);
  assert.deepEqual(saved, [['data.v2.csv', '<b>Group</b>,,<b>Group</b>\nA,"keep, this",12']]);
  explorer.destroy();
});

// A stand-in grid that keeps the settings it was given.
const mounted = (t, rows) => {
  const prior = window.Tabulator;
  let grid;
  window.Tabulator = class { constructor(_target, opts) { grid = opts; } clearFilter() {} setHeaderFilterValue(...a) { this.set = a; } getColumn() {} redraw() {} destroy() {} };
  t.after(() => { window.Tabulator = prior; });
  const container = window.document.createElement('div');
  window.document.body.append(container);
  const explorer = TabularExplorer.mount(container, { rows, name: 'x.json' });
  t.after(() => explorer.destroy());
  return { grid, container, explorer };
};

test('every key of every JSON record is a column, its name shown as text', (t) => {
  const { grid } = mounted(t, [{ a: 1 }, { a: 2, 'b.c': 3, '<img src=x>': 4 }]);
  assert.deepEqual(Array.from(grid.columns, c => [c.field, c.title]), [['a', 'a'], ['b.c', 'b.c'], ['<img src=x>', '&lt;img src=x&gt;']]);
  assert.equal(grid.nestedFieldSeparator, false);
  assert.equal(grid.autoColumns, undefined, 'Tabulator would read the first record alone');
});

test('a column that holds nested values names its sorter, and no other does', (t) => {
  const { grid } = mounted(t, [{ n: 1, x: null }, { n: null, x: { y: 1 } }]);
  assert.deepEqual(Array.from(grid.columns, c => [c.field, c.sorter]), [['n', undefined], ['x', 'string']]);
});

test('no new grid leaves its columns to autoColumns', () => {
  const dirs = ['lib', 'lib/kits', 'lib/alpineComponents'], found = [];
  for (const dir of dirs) for (const f of readdirSync(path.join(repoRoot, dir)).filter(f => f.endsWith('.js')))
    if (/autoColumns: *(true|'full')/.test(readFileSync(path.join(repoRoot, dir, f), 'utf8'))) found.push(f);
  const known = ['transform-workbench.js', 'viewer.js'];
  assert.deepEqual(found.filter(f => !known.includes(f)), [], 'columns come from the profile, their titles escaped');
});

test('a tapped value filters to the rows equal to it, and a typed one to those holding it', (t) => {
  const { grid, explorer } = mounted(t, [{ k: 'Port' }, { k: 'Portals' }]);
  const { headerFilterFunc: match } = grid.columns[0];
  assert.deepEqual(['Port', ' Port ', 'Portals', null].map(v => match('port', v)), [true, true, true, false]);
  explorer.filterByColumnValue('k', 'Port');
  assert.deepEqual(Array.from(explorer.table.set), ['k', 'Port']);
  assert.deepEqual(['Port', ' Port ', 'Portals', null].map(v => match('Port', v)), [true, true, false, false]);
  assert.equal(match('Por', 'Portals'), true, 'typing again matches in part');
});

test('a small measure keeps its decimals in the pivot, and its bar', (t) => {
  const { container, explorer } = mounted(t, [{ k: 'a', v: '0.004' }, { k: 'b', v: '0.002' }]);
  explorer.place('k', 'rows');
  explorer.place('v', 'value');
  const table = container.querySelector('[data-pane=pivot] table');
  assert.match(table.textContent, /0\.004/);
  assert.match(table.querySelector('tfoot').textContent, /0\.006/);
  assert.deepEqual([...table.querySelectorAll('tbody .bg-primary\\/15')].map(b => b.style.width), ['100%', '50%']);
});

test('the pivot filter reaches every value of a field, and says how many it does not list', (t) => {
  const rows = Array.from({ length: 2100 }, (_, i) => ({ id: 'v' + i, n: 1 }));
  const { container, explorer } = mounted(t, rows);
  explorer.place('id', 'rows');
  container.querySelector('[data-pivot-filter=id]').click();
  const card = window.document.querySelector('[data-pivot-filter-card]');
  assert.match(card.textContent, /2,100 values/);
  assert.match(card.textContent, /1,600 rarer values not listed/);
  card.querySelector('[data-pivot-only=v7]').click();
  assert.equal(explorer.state().pivot.excluded.id.length, 2099);
  assert.equal(container.querySelectorAll('[data-pane=pivot] tbody tr').length, 1);
  explorer.setView('columns');
  assert.match(container.textContent, /2,000\+/, 'the profile stopped counting there');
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
  const rows = [{ year: '2028' }, { year: '2029' }, { year: 2028 }];
  s = F.setExcluded(s, 'year', ['']);
  assert.equal(F.keep(s, [...rows, { year: '' }, {}]).length, 3, 'a blank value left out drops the blank rows');
  s = F.setExcluded(s, 'year', ['2029']);
  assert.equal(F.keep(s, rows).length, 2);
  s = F.move(s, 'year', 'filters', 'rows');
  assert.deepEqual([...s.filters], []);
  assert.equal(s.excluded.year, undefined);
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

test('the Columns view is narrowed by name and by type, ordered, and a value tapped in it filters the table', (t) => {
  const rows = [{ fund: 'GF', amount: '10', note: '' }, { fund: 'GF', amount: '20', note: '' }, { fund: 'ERS', amount: '30', note: 'late' }]
    .map((r) => ({ ...r, ...Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['blank' + i, ''])) }));
  const { container, explorer } = mounted(t, rows);
  explorer.setView('columns');
  const names = () => [...container.querySelectorAll('tbody tr')].map((r) => r.children[1].textContent);
  const press = (label) => [...container.querySelectorAll('button')].find((b) => b.firstElementChild?.textContent === label).click();
  assert.equal(names().length, 23);
  const find = (v) => { const box = container.querySelector('input[type=search]'); box.value = v; box.dispatchEvent(new window.Event('input')); };
  find('zzz');
  assert.match(container.textContent, /No columns match this filter/);
  find('');
  press('Numeric');
  assert.deepEqual(names(), ['amount']);
  assert.match(container.textContent, /Distribution \(10 bins\)/, 'the one listed is read out');
  press('All');
  press('Distinct');
  assert.deepEqual(names().slice(0, 2), ['amount', 'fund']);
  find('FUN');
  assert.deepEqual(names(), ['fund']);
  container.querySelector('[data-title-tip=\'Filter Data view by fund = "GF"\']').click();
  assert.equal(container.querySelector('.tab-active').textContent.trim().slice(0, 4), 'Data');
  assert.deepEqual([...explorer.table.set], ['fund', 'GF']);
});

test('the Pivot tab groups by two columns, spreads a third across, and copies what it shows', async (t) => {
  const { container, explorer } = mounted(t, [
    { fund: 'GF', year: '2025', kind: 'x', amount: '10' }, { fund: 'GF', year: '2026', kind: 'y', amount: '30' }, { fund: 'ERS', year: '2025', kind: 'x', amount: '5' }]);
  explorer.setView('pivot');
  const choose = (label, value) => {
    const s = [...container.querySelectorAll('select')].find((x) => x.previousElementSibling?.textContent === label);
    s.value = value; s.dispatchEvent(new window.Event('change'));
  };
  const table = () => [...container.querySelectorAll('table')].at(-1);
  const line = (r) => [...r.children].map((c) => c.textContent);
  choose('Rows:', 'fund'); choose('then:', 'kind'); choose('Across:', 'year'); choose('Measure:', 'amount');
  choose('Aggregate:', 'max');
  assert.deepEqual(line(table().querySelector('thead tr')), ['fund', 'kind', 'Rows', '2025', '2026', 'MAX of amount (total)']);
  assert.deepEqual([...table().querySelectorAll('tbody tr')].map(line).sort(), [['ERS', 'x', '1', '5', '', '5'], ['GF', 'x', '1', '10', '', '10'], ['GF', 'y', '1', '', '30', '30']]);
  assert.deepEqual(line(table().querySelector('tfoot tr')), ['Grand Total', '3 groups', '3', '10', '30', '30']);
  const copied = [], prior = window.copy;
  t.after(() => { window.copy = prior; });
  window.copy = { text: async (s) => { copied.push(s); return copied.length < 2; } };
  const copy = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Copy');
  copy.click();
  await until(() => copy.textContent === 'Copied', 'the copy');
  assert.match(copied[0], /^fund\tkind\t.*\n[^]*GF\ty\t1\t\t30\t30/);
  copy.click();
  await until(() => copy.textContent === 'Copy failed', 'the refusal');
  choose('Measure:', '');
  assert.deepEqual(line(table().querySelector('tfoot tr')).slice(0, 2), ['Grand Total', '3 groups']);
  assert.equal(table().querySelector('thead tr').lastElementChild.textContent, 'Rows (total)');
});

test('a number is filtered by bounds and a text by all or none, and the card closes on Escape or a tap outside', (t) => {
  const { container, explorer } = mounted(t, [{ k: 'a', v: 1 }, { k: 'b', v: 5 }, { k: 'c', v: 9 }]);
  explorer.place('k', 'rows'); explorer.place('v', 'filters');
  const card = () => [...window.document.querySelectorAll('[data-pivot-filter-card]')].at(-1);
  const shown = () => [...container.querySelectorAll('[data-pane=pivot] tbody tr')].map((r) => r.firstElementChild.textContent).join('');
  const button = (label) => [...card().querySelectorAll('button')].find((b) => b.textContent === label);
  container.querySelector('[data-pivot-filter=v]').click();
  const lo = card().querySelector('[data-pivot-range=lo]');
  lo.value = '4'; lo.dispatchEvent(new window.Event('input'));
  assert.equal(shown(), 'bc');
  window.document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.ok(card().classList.contains('hidden'));
  container.querySelector('[data-pivot-filter=v]').click();
  button('Clear bounds').click();
  assert.equal(shown(), 'abc');
  window.document.body.dispatchEvent(new window.Event('pointerdown', { bubbles: true }));
  assert.ok(card().classList.contains('hidden'));
  container.querySelector('[data-pivot-filter=k]').click();
  button('None').click();
  assert.equal(shown(), '');
  button('All').click();
  assert.equal(shown(), 'abc');
});

test('Options hides the empty columns and shows them again, and the row count opens the rows as cards', (t) => {
  const { container, explorer } = mounted(t, [{ a: 1, b: '' }, { a: 2, b: '' }]);
  const hidden = new Set(), decks = [];
  explorer.table.getColumn = (name) => ({ hide: () => hidden.add(name), show: () => hidden.delete(name) });
  const item = () => [...container.querySelectorAll('ul.menu a')].find((x) => /empty columns/.test(x.textContent));
  item().click();
  assert.deepEqual([...hidden], ['b']);
  assert.match(item().textContent, /Show empty columns/);
  item().click();
  assert.equal(hidden.size, 0);
  const prior = window.recordDeck;
  t.after(() => { window.recordDeck = prior; });
  window.recordDeck = { fromGrid: (g, o) => decks.push(o.title) };
  container.querySelector('[aria-label="Browse 2 rows as cards"]').click();
  assert.deepEqual(decks, ['x.json']);
});

test('the Pivot tab still opens on its first look after a docked pane has read the rows', (t) => {
  const rows = [{ Fund: 'Trust', Amount: 1 }, { Fund: 'Trust', Amount: 3 }, { Fund: 'Roads', Amount: 5 }];
  const { container, explorer } = mounted(t, rows);
  explorer.place('Fund', 'rows');
  explorer.setView('pivot');
  assert.ok(!container.textContent.includes('Choose a column for the rows.'));
});

test('opts.pivot starts the pane on a setup, and a narrow width opens it as the Pivot tab', (t) => {
  const rows = [
    { Fund: 'Trust', Year: '2026', Amount: 1 }, { Fund: 'Trust', Year: '2027', Amount: 3 }, { Fund: 'Roads', Year: '2026', Amount: 5 }];
  const prior = window.Tabulator;
  window.Tabulator = class { redraw() {} destroy() {} };
  const container = window.document.createElement('div');
  t.after(() => { window.Tabulator = prior; });
  const pivot = { rows: ['Fund'], cols: ['Year'], value: 'Amount', agg: 'sum', filters: ['Fund'], excluded: { Fund: ['Roads'] }, ranges: {} };
  const explorer = TabularExplorer.mount(container, { rows, name: 'x', opts: { pivot } });
  assert.deepEqual(JSON.parse(JSON.stringify(explorer.state().pivot.rows)), ['Fund']);
  explorer.fit(390);
  const selects = [...container.querySelectorAll('select')].map(s => s.value);
  assert.deepEqual(selects, ['Fund', '', 'Year', 'Amount', 'sum']);
  assert.ok(container.querySelector('[data-pivot-filter="Fund"]'));
  assert.ok(!/Roads/.test(container.querySelector('table').textContent), 'the item the setup leaves out');
  assert.deepEqual(pivot.excluded, { Fund: ['Roads'] }, 'the caller\'s setup is not changed');
  explorer.destroy();
});
