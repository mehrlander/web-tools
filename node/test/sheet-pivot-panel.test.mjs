// A PivotTable's setup: what kits/xlsx.js reads of it (pivotSetup, pivotAt) and
// the panel the Sheet mode shows while one of its cells is selected
// (kits/viewer-sheet-pivot.js). The workbook is written here, with an area
// filled in each way the reader words: filtered items, a page choice, a sort by
// a value, a share of a total, a calculated field, grouped dates, a renamed
// field, and the layout, subtotals and formats Excel keeps in its dialogs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import JSZip from 'jszip';
import { makeWindow, startAlpine, mount, loadKit, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';
import { str, num, row, rels, sheet, workbook } from './xlsx-parts.mjs';

const shared = (list) => `<sharedItems count="${list.length}">${list.map(v => v === null ? '<m/>' : `<s v="${v}"/>`).join('')}</sharedItems>`;
const items = (list) => `<items>${list.map(([x, more = '']) => `<item x="${x}" ${more}/>`).join('')}<item t="default"/></items>`;
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';

const CACHE = `<?xml version="1.0"?><pivotCacheDefinition xmlns="${MAIN}" recordCount="2">
  <cacheSource type="worksheet"><worksheetSource name="Spending"/></cacheSource>
  <cacheFields count="7">
    <cacheField name="Fund">${shared(['Trust', 'General', 'Roads', 'Old fund'])}</cacheField>
    <cacheField name="Agency">${shared(['DRS', 'OFM', 'WSP', 'LNI', null])}</cacheField>
    <cacheField name="Status">${shared(['Open', 'Closed'])}</cacheField>
    <cacheField name="Date"><sharedItems/><fieldGroup base="3"><rangePr groupBy="months" startDate="2026-01-01T00:00:00" endDate="2026-04-01T00:00:00"/><groupItems count="3"><s v="Jan"/><s v="Feb"/><s v="Mar"/></groupItems></fieldGroup></cacheField>
    <cacheField name="Amount"><sharedItems containsNumber="1" minValue="1" maxValue="2500"/></cacheField>
    <cacheField name="Net" formula="Amount*2" databaseField="0"/>
    <cacheField name="Memo"/>
  </cacheFields></pivotCacheDefinition>`;

// As Excel ends a short one: with an <x14:pivotTableDefinition> of its own.
const PIVOT = `<?xml version="1.0"?>
<pivotTableDefinition xmlns="${MAIN}" name="By fund" cacheId="4" rowGrandTotals="0"><location ref="A5:C8" firstHeaderRow="1" firstDataRow="1" firstDataCol="1" rowPageCount="2" colPageCount="1"/>
  <pivotFields>
    <pivotField axis="axisRow" sortType="descending" name="Fund name" outline="0" showAll="0" defaultSubtotal="0" insertBlankRow="1">${items([[0], [1], [2], [3, 'm="1"']])}<autoSortScope><pivotArea><references><reference field="4294967294"><x v="1"/></reference></references></pivotArea></autoSortScope></pivotField>
    <pivotField axis="axisRow">${items([[2], [0, 'h="1"'], [1], [3], [4]])}</pivotField>
    <pivotField axis="axisPage">${items([[0], [1]])}</pivotField>
    <pivotField axis="axisCol">${items([[2], [0], [1]])}</pivotField>
    <pivotField dataField="1" axis="axisPage"/><pivotField dataField="1"/><pivotField name="Note to self"/>
  </pivotFields>
  <rowFields><field x="0"/><field x="1"/></rowFields>
  <colFields><field x="3"/><field x="-2"/></colFields>
  <pageFields><pageField fld="2" item="1"/><pageField fld="4"/></pageFields>
  <dataFields><dataField name="Sum of Amount" fld="4" numFmtId="4"/><dataField name="Share" fld="5" subtotal="average" showDataAs="percentOfRow"/></dataFields>
  <filters><filter fld="0" type="count" iMeasureFld="0"><autoFilter><filterColumn><top10 val="10"/></filterColumn></autoFilter></filter></filters>
  <extLst><ext><x14:pivotTableDefinition xmlns:x14="urn:x14" hideValuesRow="1"/></ext></extLst>
</pivotTableDefinition>`;

const parts = [...workbook({
  Pivot: sheet([
    row(1, [str('A1', 'Title')]),
    row(2, [str('A2', 'Status'), str('B2', 'Closed')]), row(3, [str('A3', 'Amount'), str('B3', '(All)')]),
    row(5, [str('A5', 'Fund'), str('B5', 'Jan'), str('C5', 'Feb')]), row(6, [str('A6', 'Trust'), num('B6', 1), num('C6', 2)]),
    row(7, [str('A7', 'Roads'), num('B7', 3), num('C7', 4)]), row(8, [str('A8', 'Grand Total'), num('B8', 4), num('C8', 6)]),
    row(10, [str('A10', 'Below')]),
  ]),
  Data: sheet([row(1, [str('A1', 'Fund'), str('B1', 'Amount')]), row(2, [str('A2', 'Trust'), num('B2', 1)]), row(3, [str('A3', 'Roads'), num('B3', 3)])]),
}, { tail: '<pivotCaches><pivotCache cacheId="4" r:id="rId9"/></pivotCaches>', links: [['rId9', 'pivotCacheDefinition', 'pivotCache/pivotCacheDefinition1.xml']] }),
['xl/worksheets/_rels/sheet1.xml.rels', rels([['rId1', 'pivotTable', '../pivotTables/pivotTable1.xml']])],
['xl/worksheets/_rels/sheet2.xml.rels', rels([['rId1', 'table', '../tables/table1.xml']])],
['xl/tables/table1.xml', `<?xml version="1.0"?><table xmlns="${MAIN}" id="1" name="Spending" displayName="Spending" ref="A1:B3"><tableColumns/></table>`],
['xl/pivotCache/pivotCacheDefinition1.xml', CACHE],
['xl/pivotTables/pivotTable1.xml', PIVOT]];

const zip = new JSZip();
for (const [p, xml] of parts) zip.file(p, xml);
const bytes = await zip.generateAsync({ type: 'uint8array' });
// PIVOT_SAMPLE=<path> keeps the workbook, to look at the panel over it.
if (process.env.PIVOT_SAMPLE) writeFileSync(process.env.PIVOT_SAMPLE, bytes);

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const { document } = window;
fakeLayout(window, { width: 400 });
window.HTMLCanvasElement.prototype.getContext = () => null;
loadKit('xlsx', { window });
const kit = window.xlsxKit;
const { xl } = kit.analyze(parts);
const part = 'xl/pivotTables/pivotTable1.xml';

test('a pivot names its fields by area, with its filters, sorts and sums in words', () => {
  const p = kit.pivotSetup(xl, part);
  const said = (k) => p[k].map(f => [f.name, f.filter, f.sort, f.by, f.formula, f.show].filter(Boolean).join(' | '));
  assert.equal(p.name, 'By fund', 'Excel\'s own <x14:pivotTableDefinition> does not blank it');
  assert.deepEqual(said('filters'), ['Status | Closed', 'Amount | all']);
  assert.deepEqual(said('columns'), ['Date', 'Values'], 'months in their own order are not called a manual one');
  assert.deepEqual(said('rows'), ['Fund name | top 10 by Sum of Amount | ↓ by Share', 'Agency | without DRS | manual order']);
  assert.deepEqual(said('values'), ['Sum of Amount', 'Share | Average of Net | Amount*2 | % of row total']);
  assert.deepEqual(p.fields.map(f => [f.name, f.areas.join()]), [['Fund name', 'rows'], ['Agency', 'rows'], ['Status', 'filters'],
    ['Date', 'columns'], ['Amount', 'filters,values'], ['Net', 'values'], ['Note to self', '']]);
  assert.deepEqual([p.source.text, p.source.place, p.source.records], ['Spending', { sheet: 'Data', ref: 'A1:B3' }, 2]);
});

test('a field says what Excel keeps in its settings dialogs, and leaves out what does not apply', () => {
  const p = kit.pivotSetup(xl, part), about = (i) => p.fields[i].about.map(a => a.join(': '));
  assert.deepEqual(about(0), ['Source name: Fund', 'Sort: ↓ by Share', 'Filter: top 10 by Sum of Amount', 'Subtotals: none', 'Layout: tabular, blank row after each']);
  assert.deepEqual(about(1), ['Sort: manual order', 'Empty items: shown'], 'the last row field heads no group');
  assert.deepEqual(about(3).slice(0, 2), ['Grouped: by month, 2026-01-01 → 2026-04-01', 'Empty items: shown']);
  assert.deepEqual(about(4), ['Range: 1 → 2,500']);
  assert.deepEqual(p.values.map(v => v.about.map(a => a.join(': '))), [['Source field: Amount', 'Summary: Sum', 'Format: 1,234.50'],
    ['Source field: Net', 'Summary: Average', 'Shown as: % of row total', 'Formula: Amount*2']]);
  assert.deepEqual(p.fields[1].items.map(x => (x.on ? '+' : '-') + x.name), ['+WSP', '-DRS', '+OFM', '+LNI', '+(blank)']);
  assert.deepEqual(p.fields[2].items.map(x => (x.on ? '+' : '-') + x.name), ['-Open', '+Closed'], 'the one item a page filter picks');
  assert.deepEqual(p.fields.filter(f => f.filtered).map(f => f.name), ['Fund name', 'Agency', 'Status']);
  assert.deepEqual(p.layout, { form: 'tabular', totals: 'columns' });
});

test('a filter names the items it leaves or drops while they are few, and counts them after that', () => {
  const agency = (shown) => {
    const items = xl.pivotTables[part].setup.fields[1].items.filter(i => i.kind === 'data');
    const was = items.map(i => i.hidden);
    items.forEach((i) => { i.hidden = !shown.includes(i.x); });
    try { return kit.pivotSetup(xl, part).rows[1].filter; } finally { items.forEach((i, k) => { i.hidden = was[k]; }); }
  };
  assert.deepEqual([[0, 1, 2, 3, 4], [1], [0, 1, 2, 3]].map(agency), ['', 'only OFM', 'without (blank)']);
  xl.pivotTables[part].setup.fields[1].items.push(...[5, 6, 7].map(x => ({ x, kind: 'data', name: 'n' + x, hidden: false, gone: false })));
  assert.equal(agency([0, 1, 2, 3]), '4 of 8 items');
});

test('a cell is in a pivot inside its range and in the filters above it, and nowhere else', () => {
  const s = xl.sheets.sheet1, at = (a) => !!kit.pivotAt(xl, s, Number(a.slice(1)), kit.colIndex(a));
  assert.deepEqual(['A5', 'C8', 'A2', 'B3'].map(at), [true, true, true, true]);
  assert.deepEqual(['A1', 'C2', 'A4', 'D6', 'A9'].map(at), [false, false, false, false, false]);
  assert.equal(kit.pivotAt(xl, xl.sheets.sheet2, 2, 0), null);
});

test('a pivot\'s setup starts the table explorer on its source rows, and says what has no place there', () => {
  const said = (s) => s.left.map(x => x.name + ': ' + x.why);
  // This cache keeps no rows, so the source range is read; it has two of the fields.
  const sheetRows = kit.pivotStart(xl, part);
  assert.equal(sheetRows.from, 'sheet');
  assert.deepEqual(sheetRows.columns, [{ field: 'f0', title: 'Fund name' }, { field: 'f4', title: 'Amount' }]);
  assert.deepEqual(sheetRows.rows, [{ f0: 'Trust', f4: 1 }, { f0: 'Roads', f4: 3 }]);
  assert.ok(said(sheetRows).includes('Agency: row field, not a column of the source'));

  const cache = xl.pivotCaches['xl/pivotCache/pivotCacheDefinition1.xml'];
  cache.recordsPart = 'r';
  xl.pivotRecords.r = { total: 3, truncated: false, rows: [
    ['Trust', 'DRS', 'Closed', '2026-01-05T00:00:00', 10, 'a'],
    ['Roads', 'OFM', 'Closed', '2026-02-01T00:00:00', 5, null],
    ['Trust', null, 'Open', '2026-02-01T00:00:00', 7, null]] };
  try {
    const start = kit.pivotStart(xl, part);
    assert.equal(start.from, 'cache');
    assert.deepEqual(start.rows[1], { f0: 'Roads', f1: 'OFM', f2: 'Closed', f3: '2026-02-01', f4: 5, f6: '' });
    assert.deepEqual(start.state, { rows: ['f0', 'f1'], cols: ['f3'], value: 'f4', agg: 'sum', filters: ['f2', 'f4'],
      excluded: { f1: ['DRS'], f2: ['Open'] }, ranges: {} });
    assert.deepEqual(said(start), ['Share: a calculated field', 'Fund name: filter: top 10 by Sum of Amount',
      'Date: grouped by month, 2026-01-01 → 2026-04-01: single values here',
      'Sort: Fund name ↓ by Share, Agency manual order; the largest group is first here']);
  } finally { delete cache.recordsPart; delete xl.pivotRecords.r; }
});

const gh = fakeGH({ files: { 'me/books:Pivot.xlsx': bytes } });
window.GH = gh.GH;
window.gh = new gh.GH({ repo: 'me/page' });
window.gh.load = async (p) => { if (p === 'kits/xlsx.js') loadKit('xlsx', { window }); else runLib(window, 'lib/' + p); };
window.__note = () => {};
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
const v = await mount(window, 'viewer({ bindStore: false })');
const one = (sel) => v.el.querySelector(sel);
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const fire = (el, type, Kind = 'MouseEvent', more = {}) => el.dispatchEvent(new window[Kind](type, { bubbles: true, cancelable: true, ...more }));
const tap = (ref) => fire(one(`td[data-c="${ref}"]`), 'click');
const panel = () => one('[data-sheet="pivot"]');
const area = (k) => text(panel().querySelector(`[data-pivot-area="${k}"]`));
const reader = v.data.show('Pivot.xlsx', 'PK', { repo: 'me/books', ref: 'main' });

test('the panel shows while a cell of the pivot is selected, and leaves with the selection', async () => {
  await reader;
  await until(() => one('td[data-c="A6"]') && panel(), 'the sheet to be drawn');
  assert.equal(panel().hidden, true);
  tap('B6');
  assert.equal(panel().hidden, false);
  assert.match(text(panel()), /^By fund ?Spending ?2 records/);
  assert.match(area('filters'), /^Filters ?Status ?Closed ?Amount ?all$/);
  assert.match(area('values'), /Share ?Average of Net · % of row total$/);
  tap('A10');
  assert.equal(panel().hidden, true, 'a cell below the pivot is outside it');
  tap('B2');
  assert.equal(panel().hidden, false, 'its filter cells are part of it');
});

test('closed, it stays closed in that pivot until the menu asks or the selection comes back', async () => {
  tap('B6');
  fire(panel().querySelector('[data-pivot-close]'), 'click');
  tap('B7');
  assert.equal(panel().hidden, true);
  await until(() => window.rowMenu, 'the menu kit');
  fire(one('td[data-c="B7"]'), 'contextmenu');
  const item = [...document.querySelectorAll('[role="menuitem"]')].find(e => text(e).startsWith('Show fields'));
  fire(item, 'click');
  assert.equal(panel().hidden, false);
  window.rowMenu.close();
  fire(panel().querySelector('[data-pivot-close]'), 'click');
  tap('A10'); tap('B7');
  assert.equal(panel().hidden, false);
});

test('with a mouse it waits for the button to come up, so it never opens under the press', () => {
  tap('A10');
  const press = (type, on) => { const e = new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }); Object.defineProperty(e, 'pointerType', { value: 'mouse' }); on.dispatchEvent(e); };
  document.elementFromPoint ??= () => null;
  press('pointerdown', one('td[data-c="B6"]'));
  assert.equal(one('[data-f="at"]').textContent, 'B6');
  assert.equal(panel().hidden, true);
  press('pointerup', document);
  assert.equal(panel().hidden, false);
});

test('a field pressed opens its settings, and a second press, Escape or leaving the pivot closes them', async () => {
  loadKit('panel-tip', { window });
  tap('B6');
  const tip = () => document.querySelector('[data-pivot-tip]'), agency = panel().querySelector('[data-pivot-open="rows:1"]');
  fire(agency, 'click');
  assert.equal(tip().hidden, false);
  assert.equal(agency.getAttribute('aria-expanded'), 'true');
  assert.match(text(tip()), /^Agency Rows Sort ?Manual order/);
  assert.deepEqual([...tip().querySelectorAll('[data-off]')].map(text), ['DRS']);
  fire(agency, 'click');
  assert.equal(tip().hidden, true);
  assert.equal(agency.getAttribute('aria-expanded'), 'false');
  fire(panel().querySelector('[data-pivot-open="fields:6"]'), 'click');
  assert.match(text(tip()), /Not in use/);
  fire(document, 'keydown', 'KeyboardEvent', { key: 'Escape' });
  assert.equal(tip().hidden, true);
  fire(agency, 'click');
  tap('A10');
  assert.equal(tip().hidden, true);
  tap('B6');
});

test('a field pointed at is marked in the list and in its areas, and the source link selects the source', async () => {
  const amount = panel().querySelector('[data-pivot-fields] [data-pivot-field="4"]');
  fire(amount, 'pointerover');
  assert.deepEqual([...panel().querySelectorAll('[data-hit]')].map(e => e.dataset.pivotField), ['4', '4', '4']);
  fire(panel().querySelector('[data-pivot-go]'), 'click');
  await until(() => one('[data-f="at"]').textContent === 'A1:B3', 'the source to be selected');
  assert.equal(one('[data-sheet="tabs"] .tab-active').dataset.sheetName, 'Data');
  assert.equal(panel().hidden, true);
  assert.deepEqual(problems, []);
});

test('its rows open over the sheet with what is not carried over listed, and close back to the sheet', async () => {
  const sheets = window.loadAsset;
  window.loadAsset = async () => {};
  const was = JSON.stringify(xl);
  try {
    fire(one('[data-sheet="tabs"] [data-sheet-name="Pivot"]'), 'click');
    await until(() => one('td[data-c="B6"]'), 'the pivot\'s sheet');
    tap('B6');
    fire(panel().querySelector('[data-pivot-explore]'), 'click');
    const over = () => one('[data-sheet="explore"]');
    await until(() => over()?.querySelector('.tabular-explorer'), 'the explorer');
    assert.match(text(over().querySelector('[data-explore-left]')), /^Not carried over ?Agency row field, not a column of the source/);
    assert.equal(over().querySelectorAll('[data-pill-drag="f0"][data-pill-from="rows"]').length, 1, 'the row field the source has');
    fire(over().querySelector('[aria-label="Close the pivot"]'), 'click');
    assert.ok(over().querySelector('[data-pane="pivot"]').classList.contains('hidden'), 'closed, the pane is gone');
    fire(over().querySelector('[data-explore-reset]'), 'click');
    assert.ok(!over().querySelector('[data-pane="pivot"]').classList.contains('hidden'), 'the workbook\'s fields again');
    fire(document, 'keydown', 'KeyboardEvent', { key: 'Escape' });
    assert.equal(over(), null);
    assert.equal(panel().hidden, false);
    assert.equal(JSON.stringify(xl), was);
    assert.deepEqual(problems, []);
  } finally { window.loadAsset = sheets; }
});
