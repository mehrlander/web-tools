// alpineComponents/viewer.js — what a HOST contributes to ONE module, through
// the `modules` factory option.
//
// A host can have a reason to draw on a document that the viewer cannot have.
// home's submittal page marks where a crosswalk row lands, on the page it
// lands on, and before this slot existed the only way to keep that mark was to
// keep a private copy of the whole reader beside it: a second mammoth, a
// second marked, a second SheetJS.
//
// What the cases hold is the part that fails quietly. The bag is keyed by
// module id and a module must get its own slice and no other, since a flat bag
// would let one module read options meant for another and neither would say
// so. And a host that passes nothing has to land on exactly today's behavior,
// which is `{}` rather than undefined, because a module reading `ctx.opts.x`
// on a bare mount would throw where it used to work.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { joinViewKits } from './viewer-source.mjs';

const { window } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="host" x-data="viewer({ modules: { probe: { mark: 'A' }, other: { mark: 'B', extra: 1 } } })"></div>
    <div id="bare" x-data="viewer()"></div>
  </body></html>`,
});

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/alpineComponents/viewer.js',
]);
await joinViewKits(window);

// A module with no assets: prepare() short-circuits, so switchMode reaches
// after() without touching a CDN.
const seen = [];
window.ViewRegistry.modules.unshift({
  id: 'probe', label: 'Probe', icon: 'ph-bug',
  test: () => true,
  render: () => '<div data-probe></div>',
  after: (f, ctx) => { seen.push({ id: 'probe', opts: ctx.opts }); },
});

const mount = async (elId, mode = 'probe') => {
  const d = Alpine.$data(window.document.getElementById(elId));
  d.file = 'a.txt';
  d.content = 'x';
  await d.switchMode(mode);
  await tick(4);
  return d;
};

test('a module is handed its own slice of the host bag, by id', async () => {
  seen.length = 0;
  await mount('host');
  assert.equal(seen.length, 1);
  assert.deepEqual(seen[0].opts, { mark: 'A' });
});

test("a module cannot read another module's options", async () => {
  seen.length = 0;
  await mount('host');
  assert.deepEqual(Object.keys(seen[0].opts), ['mark'], 'nothing of the bag, and nothing of the other slice');
});

test('a host that contributes nothing gets an empty object, never undefined', async () => {
  seen.length = 0;
  await mount('bare');
  assert.equal(seen.length, 1);
  // Own keys rather than deepEqual: the object is minted inside the jsdom
  // realm, so it does not share this file's Object.prototype and a strict
  // deep-equal against a literal `{}` fails on the prototype alone.
  assert.ok(seen[0].opts && typeof seen[0].opts === 'object');
  assert.deepEqual(Object.keys(seen[0].opts), []);
});

// ── the table narrowing ──────────────────────────────────────────────────────
//
// The second host hook, and the reason it is initialHeaderFilter rather than
// setFilter: a narrowing the reader cannot see is a table that disagrees with
// its own row count and offers no way back to the whole file.

test('a col/find pair becomes a visible header filter', () => {
  const f = window.ViewRegistry.headerFilter({ filter: { col: 'Vendor', find: 'VOYA' } });
  assert.deepEqual(Object.keys(f), ['initialHeaderFilter']);
  assert.equal(f.initialHeaderFilter.length, 1);
  assert.equal(f.initialHeaderFilter[0].field, 'Vendor');
  assert.equal(f.initialHeaderFilter[0].value, 'VOYA');
});

test('a half-specified narrowing is no narrowing at all', () => {
  // Spread into a Tabulator config, so the empty case has to be an empty
  // object: `{ initialHeaderFilter: undefined }` is a declared key with a
  // garbage value, which Tabulator reads and this does not.
  for (const bad of [undefined, {}, { filter: {} }, { filter: { col: 'a' } }, { filter: { find: 'b' } }]) {
    assert.deepEqual(Object.keys(window.ViewRegistry.headerFilter(bad)), [], JSON.stringify(bad));
  }
});

// Draw one mode over a Tabulator that builds at once, and return the filter it
// was given, what was written into its header boxes and the rows it scrolled to.
// The table mode draws by itself or through kits/tabular-explorer.js.
const ROWS = [{ Vendor: 'ACME' }, { Vendor: 'VOYA' }];
const DRAWS = { grid: ['table'], explorer: ['table', true], workbook: ['xlsx'] };
async function draw(how, opts) {
  const [id, explorer] = DRAWS[how], R = window.ViewRegistry, got = { boxes: [], landed: [] };
  const table = {
    on: (ev, fn) => { if (ev === 'tableBuilt') fn(); },
    setHeaderFilterValue: (...a) => got.boxes.push(a),
    getRows: () => ROWS.map(d => ({ getData: () => d })),
    scrollToRow: async (r) => { got.landed.push(r.getData().Vendor); },
  };
  window.Tabulator = function (el, config) { got.filter = config.initialHeaderFilter?.[0]; return table; };
  window.TabularExplorer = explorer && { mount: (el, o) => { got.filter = R.headerFilter(o.opts).initialHeaderFilter?.[0]; return { table }; } };
  window.TableStats = {};
  window.xlsxKit = { sheetRows: () => ROWS };
  R.loadLib = async () => {};
  R.openWorkbook = async () => ({ xl: {}, size: 1, sheets: [{ key: 's1', s: { name: 'One', cellCount: 2 } }] });
  const mod = R.modules.find(m => m.id === id), root = window.document.createElement('div');
  root.innerHTML = mod.render({});
  await mod.after({ name: 'a.json', ext: 'json', content: JSON.stringify(ROWS) }, { root, opts, alive: () => true, report: () => {} });
  await until(() => got.filter || got.landed.length);
  return got;
}
const NARROWED = { filter: { col: 'Vendor', find: 'VOYA' } };

test('both table-drawing modes read the narrowing', async () => {
  for (const how in DRAWS)
    assert.deepEqual({ ...(await draw(how, NARROWED)).filter }, { field: 'Vendor', value: 'VOYA' }, `the ${how} ignores the host narrowing`);
});

// ── and the input, which the initial filter does not fill ────────────────────
//
// initialHeaderFilter filters the DATA and leaves the header box empty, so a
// reader arriving on a narrowed reference saw 22 rows out of a 568 KB file
// with nothing saying why. Choosing that option over setFilter was meant to
// avoid exactly that, so choosing it was not enough on its own. Measured in a
// real browser against home's submittal page, 2026-08-27.

test('the narrowing is written into the header box, not only applied', () => {
  const seen = [];
  const table = { on: (ev, fn) => seen.push([ev, fn]), setHeaderFilterValue: () => {} };
  window.ViewRegistry.showHeaderFilter(table, { filter: { col: 'Vendor', find: 'VOYA' } });
  assert.equal(seen.length, 1, 'nothing was scheduled to fill the box');
  assert.equal(seen[0][0], 'tableBuilt', 'the header does not exist before tableBuilt');
});

test('it writes the same column and value the data was filtered on', () => {
  const wrote = [];
  const table = {
    on: (ev, fn) => { if (ev === 'tableBuilt') fn(); },
    setHeaderFilterValue: (f, v) => wrote.push([f, v]),
  };
  window.ViewRegistry.showHeaderFilter(table, { filter: { col: 'Vendor', find: 'VOYA' } });
  assert.deepEqual(wrote, [['Vendor', 'VOYA']]);
});

test('a column the sheet does not have is silent, not fatal', () => {
  // Same reason the filter config is safe to apply to every sheet: a workbook
  // switches sheets under one narrowing and most sheets will not carry it.
  const table = {
    on: (ev, fn) => { if (ev === 'tableBuilt') fn(); },
    setHeaderFilterValue: () => { throw new Error('no such column'); },
  };
  assert.doesNotThrow(() =>
    window.ViewRegistry.showHeaderFilter(table, { filter: { col: 'Nope', find: 'x' } }));
});

test('a half-specified narrowing schedules nothing', () => {
  for (const bad of [undefined, {}, { filter: {} }, { filter: { col: 'a' } }]) {
    const seen = [];
    window.ViewRegistry.showHeaderFilter({ on: (e, f) => seen.push(e) }, bad);
    assert.deepEqual(seen, [], JSON.stringify(bad));
  }
});

test('both table-drawing modes fill the box, not just one', async () => {
  for (const how in DRAWS)
    assert.deepEqual((await draw(how, NARROWED)).boxes, [['Vendor', 'VOYA']], `the ${how} narrows invisibly`);
});

// ── A row to land on, the counterpart of the narrowing ─────────────────────
//
// `at: { col, row }` keeps every row and scrolls to the one named. Added
// 2026-09-28 for the Map lede's link, whose point is the sentence among its
// neighbours, which a filter would hide.

const fakeTable = (rows, log) => ({
  on: (ev, fn) => { if (ev === 'tableBuilt') fn(); },
  getRows: () => rows.map(d => ({ getData: () => d, getElement: () => null, d })),
  scrollToRow: (r) => { log.push(r.d); return Promise.resolve(); },
});

test('a landing scrolls to the exact row, not a substring of it', async () => {
  const log = [];
  window.ViewRegistry.landRow(fakeTable([{ tab: 'claims' }, { tab: 'aims' }], log), { at: { col: 'tab', row: 'aims' } });
  await tick();
  assert.deepEqual(log, [{ tab: 'aims' }]);
});

test('a landing that matches nothing, or is half-specified, scrolls nowhere', async () => {
  const log = [];
  window.ViewRegistry.landRow(fakeTable([{ tab: 'set' }], log), { at: { col: 'tab', row: 'nope' } });
  for (const bad of [undefined, {}, { at: {} }, { at: { col: 'tab' } }])
    window.ViewRegistry.landRow(fakeTable([{ tab: 'set' }], log), bad);
  await tick();
  assert.deepEqual(log, []);
});

test('both table-drawing paths of the table mode land', async () => {
  for (const how of ['grid', 'explorer'])
    assert.deepEqual((await draw(how, { at: { col: 'Vendor', row: 'VOYA' } })).landed, ['VOYA'], how);
});
