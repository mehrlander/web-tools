// The viewer's Structure mode, as a reader uses it on a workbook: what the file
// holds, which sheets and readings to share, the extract that leaves by a link,
// a save or the stage, the links between its parts, and the details behind them.
//
// The workbook is built from parts here and read by the real kits, which the page
// asks for through gh.load. The grid is a stand-in that keeps what it was given.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { makeWindow, startAlpine, mount, loadKit, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';
import { str, num, fx, row, sheet, rels, workbook } from './xlsx-parts.mjs';

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window);
// No column is measured here, with or without the canvas package installed.
window.HTMLCanvasElement.prototype.getContext = () => null;
const gh = fakeGH();
window.GH = gh.GH;
window.gh = new gh.GH({ repo: 'me/page' });
const absent = new Set();   // kits that do not load
window.gh.load = async (p) => {
  if (absent.has(p)) throw new Error('no ' + p);
  if (p === 'kits/xlsx.js') loadKit('xlsx', { window }); else runLib(window, 'lib/' + p);
};
const noted = [];
window.__note = (e, at) => noted.push(at.why);
let grid = null;
window.Tabulator = class {
  constructor(el, config) { grid = this; this.config = config; this.rows = config.data; }
  on(event, fn) { if (event === 'tableBuilt') setTimeout(fn, 0); }
  setFilter(fn) { this.rows = this.config.data.filter(fn); }
  clearFilter() { this.rows = this.config.data; }
  destroy() {}
};
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);
window.ViewRegistry.loadAsset = async () => {};
// Marta Ruiz is a name the lists know; the words are what they would call ordinary.
runLib(window, 'lib/kits/xlsx-people.js');
const People = window.XlsxPeople;
const lists = People.makeLists(['Marta'], ['Ruiz'], ['fund', 'doc']);
People.loadLists = async () => lists;

const LEDGER = [
  row(1, [str('A1', 'Doc'), str('B1', 'Fund'), str('C1', 'Amount')]),
  row(2, [str('A2', 'D-1'), num('B2', 600), num('C2', 10)]),
  row(3, [str('A3', 'D-2'), num('B3', 722), num('C3', 20)]),
  row(4, [str('A4', 'D-3'), num('B4', 600), num('C4', 30)]),
];
const parts = workbook({
  Summary: sheet([row(1, [str('A1', 'Quarterly summary')]), row(2, [str('A2', 'Total'), fx('B2', 'SUM(Ledger!C2:C4)', 60)]),
    row(3, [str('A3', 'Prepared by'), str('B3', 'Marta Ruiz')])]),
  Ledger: sheet(LEDGER),
  Old: sheet([row(1, [str('A1', 'last year')])]),
}, {
  tail: `<definedNames><definedName name="TaxRate">Ledger!$C$2</definedName></definedNames>
    <pivotCaches><pivotCache cacheId="7" r:id="rId9"/></pivotCaches>`,
  links: [['rId9', 'pivotCacheDefinition', 'pivotCache/pivotCacheDefinition1.xml']],
}).map(([p, xml]) => [p, xml.replace('name="Old"', 'name="Old" state="hidden"')]).concat([
  ['xl/worksheets/_rels/sheet1.xml.rels', rels([['rId1', 'pivotTable', '../pivotTables/pivotTable1.xml']])],
  ['xl/pivotTables/pivotTable1.xml', '<?xml version="1.0"?><pivotTableDefinition xmlns="pt" name="ByFund" cacheId="7"><location ref="F1:G4"/></pivotTableDefinition>'],
  ['xl/pivotCache/pivotCacheDefinition1.xml', `<?xml version="1.0"?><pivotCacheDefinition xmlns="pc" recordCount="2"><cacheSource type="worksheet"><worksheetSource ref="A1:C4" sheet="Ledger"/></cacheSource>
    <cacheFields count="2"><cacheField name="Doc"/><cacheField name="Fund"/></cacheFields></pivotCacheDefinition>`],
  ['xl/pivotCache/_rels/pivotCacheDefinition1.xml.rels', rels([['rId1', 'pivotCacheRecords', 'pivotCacheRecords1.xml']])],
  ['xl/pivotCache/pivotCacheRecords1.xml', '<?xml version="1.0"?><pivotCacheRecords xmlns="pc" count="2"><r><s v="D-1"/><n v="600"/></r><r><s v="D-2"/><n v="722"/></r></pivotCacheRecords>'],
]);
const zip = new JSZip();
for (const [p, xml] of parts) zip.file(p, xml);
const BOOK = 'data:application/octet-stream;base64,' + await zip.generateAsync({ type: 'base64' });

const v = await mount(window, 'viewer({ bindStore: false })');
const one = (sel) => v.el.querySelector(sel);
const xs = (k) => one(`[data-xs="${k}"]`);
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const open = async () => {
  await v.data.show('books/FY26 plan.xlsx', BOOK, { repo: 'me/books', ref: 'main' });
  await v.data.switchMode('xlsx-structure');
};
const segment = (id) => one(`[data-seg="${id}"]`).click();
const details = (id) => one(`[data-dt="${id}"]`).click();
const listed = (name) => [...v.el.querySelectorAll('[data-ov-row]')].find((r) => r.dataset.ovId === name);
const check = (name) => listed(name).querySelector('[data-ov-icon]').click();
const roster = () => Object.fromEntries([...xs('ex-roster').children].map((line) => [line.children[0].textContent, text(line.children[1])]));
const built = () => until(() => !xs('ex-save').disabled, 'the extract');
const change = (el, value) => { el.value = value; el.dispatchEvent(new window.Event('change')); };

test('it opens on the sheets, the first one read out: its labels, what it reads and what is hidden', async () => {
  await open();
  assert.deepEqual([...v.el.querySelectorAll('[data-ov-row]')].map((r) => r.dataset.ovId).slice(0, 3), ['Summary', 'Ledger', 'Old']);
  assert.match(text(listed('Ledger')), /table 4 × 3.*Doc · Fund · Amount/);
  assert.match(listed('Old').innerHTML, /Hidden in Excel; left out unless ticked/);
  assert.match(text(xs('ov-detail')), /^Summary.*Reads.*Ledger · formulas in 1 cell: B2.*Names ?Summary!B3 Marta Ruiz.*First rows/);
  assert.deepEqual(roster(), { in: '—', out: 'Summary names · Ledger · Old hidden', names: '—' });
  assert.deepEqual(['ex-copy', 'ex-save', 'ex-open'].map((k) => xs(k).disabled), [true, true, true], 'nothing is picked, so nothing can leave');
});

test('a tap or an arrow reads another sheet, and a link inside one goes to the sheet it names', () => {
  listed('Ledger').click();
  assert.match(text(xs('ov-detail')), /^Ledger.*Columns ?A Doc ?B Fund ?C Amount.*Feeds.*Summary · formulas in 1 cell: B2/);
  xs('ov-list').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
  assert.match(text(xs('ov-detail')), /^Old hidden/);
  listed('Ledger').click();
  one('[data-ov-goto="Summary"]').click();
  assert.match(text(xs('ov-detail')), /^Summary/);
  assert.equal(roster().in, '—', 'reading a sheet does not pick it');
});

test('a ticked sheet goes into the extract with the names it carries, and the JSON shown is the one saved', async () => {
  const saved = [];
  check('Summary'); await built();
  assert.match(roster().in, /^Summary/);
  assert.equal(roster().names, 'Marta Ruiz');
  assert.match(text(xs('ex-fig')), /^1 item · 3 rows · .* · link /);
  xs('ov-json').click();
  assert.equal(xs('ov-json-box').classList.contains('hidden'), false);
  const shown = JSON.parse(xs('ex-preview-json').textContent);
  runLib(window, 'lib/kits/io.js');
  window.io.saveJson = (data, name) => saved.push([name, data]);
  xs('ex-save').click();
  await until(() => saved.length, 'the save');
  assert.equal(saved[0][0], 'FY26 plan.extract.json');
  assert.deepEqual(JSON.parse(JSON.stringify(saved[0][1])), shown);
  assert.match(xs('ex-preview-json').textContent, /Marta Ruiz/);
  assert.match(JSON.stringify(shown), /me\/books/, 'the extract says where the workbook is');
  check('Summary');
  assert.equal(xs('ex-save').disabled, true, 'an emptied pick leaves nothing to save');
});

test('a reading, a row cap and an object each change what is taken', async () => {
  listed('Ledger').click();
  const reading = (id) => one(`[data-ex-sheet="Ledger"][data-ex-cell="${id}"]`);
  reading('values').click(); reading('cells').click(); await built();
  assert.match(text(xs('ex-fig')), /^2 items/);
  one('[data-ov-kind="cells"]').click(); await built();
  assert.match(text(xs('ex-fig')), /^1 item /, 'taken back from every ticked sheet');
  const pivot = [...v.el.querySelectorAll('[data-ov-row="object"]')].find((r) => /ByFund/.test(r.textContent));
  pivot.querySelector('[data-ov-icon]').click(); await built();
  assert.match(text(xs('ex-fig')), /^2 items/);
  assert.match(text(xs('ov-detail')), /^ByFund pivot/);
  change(xs('ex-preview-pick'), xs('ex-preview-pick').options[1].value);
  assert.ok(xs('ex-preview-json').textContent.length, 'one item alone');
  change(xs('ex-cap'), '');
  await built();
  assert.equal(xs('ex-cap').selectedOptions[0].textContent, 'all parsed rows');
  change(xs('ex-preview-pick'), '');
  assert.match(xs('ex-preview-json').textContent, /D-1[^]*D-3/, 'every row');
});

test('the link holds the extract, and a copy that failed says so', async () => {
  let clip = '';
  const copy = window.copy.text;
  window.copy.text = async (t) => { clip = t; return true; };
  try {
    xs('ex-copy').click();
    await until(() => text(xs('ex-fig')) === 'Link copied', 'the copy');
    const env = JSON.parse(await window.GzPayload.decode(clip.split('#gz=')[1]));
    assert.match(JSON.stringify(env), /ByFund/);
    window.copy.text = async () => false;
    xs('ex-copy').click();
    await until(() => text(xs('ex-fig')) === 'The copy failed', 'the refusal');
  } finally { window.copy.text = copy; }
});

test('Links lists what reads what, and the filter narrows it', async () => {
  segment('links');
  assert.ok(grid.rows.some((r) => r.From.includes('Ledger') && r.To.includes('Summary') && r.Cells === 'B2'), JSON.stringify(grid.rows));
  const all = grid.rows.length, find = one('input[type="search"]');
  find.value = 'BYFUND'; find.dispatchEvent(new window.Event('input'));
  assert.ok(grid.rows.length && grid.rows.length < all);
  assert.ok(grid.rows.every((r) => /ByFund/.test(JSON.stringify(r))));
  find.value = ''; find.dispatchEvent(new window.Event('input'));
  assert.equal(grid.rows.length, all);
});

test('Details profiles the sheet the picker names under the header row given, and an empty kind cannot be opened', () => {
  segment('details');
  assert.deepEqual(grid.rows.map((r) => [r.Name, r.Visibility]), [['Summary', 'visible'], ['Ledger', 'visible'], ['Old', 'hidden']]);
  details('columns');
  change(xs('pick'), '1');
  const headers = () => [...grid.rows].map((r) => String(r.Header)).join();
  assert.equal(headers(), 'Doc,Fund,Amount');
  change(xs('hdr'), '2');
  assert.equal(headers(), 'D-1,600,10');
  details('records');
  assert.deepEqual(grid.rows.map((r) => r.Doc), ['D-1', 'D-2']);
  details('names');
  assert.deepEqual({ ...grid.rows[0] }, { Name: 'TaxRate', Scope: 'workbook', 'Refers to': 'Ledger!$C$2' });
  details('people');
  assert.match(JSON.stringify(grid.rows), /Marta Ruiz/);
  assert.equal(one('[data-dt="queries"]').disabled, true);
});

// ── a repository that asks for this workbook ─────────────────────────────────

const ASKED = { id: 'plan', label: 'Budget plan', match: { sheets: ['Ledger'] }, omit: ['hidden'], never: ['Summary'], readings: ['cells'], dest: 'in/{stem}', file: '{sheet}.json' };

test('a repository that asks for the workbook gets it on the stage, and a sheet it must never get blocks that', async () => {
  window.__app = { estateConfigs: { 'me/plan': { receptions: [ASKED] } } };
  const staged = [], aims = [];
  window.StageIntake = { aim: (at) => aims.push(at), take: (f) => { staged.push(f); return [f]; }, focus() {} };
  try {
    await open(); await until(() => xs('ex-stage').textContent.includes('never'), 'the block');
    assert.match(text(xs('ex-stage')), /^Summary: never$/);
    await built();
    assert.equal(xs('ex-stage').disabled, true);
    assert.match(text(xs('ex-reception')), /^Budget plan me\/plan .*→ me\/plan:in\/FY26-plan\//);
    check('Summary');
    await until(() => !xs('ex-stage').disabled, 'the stage button');
    assert.match(text(xs('ex-dest')), /\/ledger\.json$/, 'the file named is the one staged');
    xs('ex-stage').click();
    assert.deepEqual(aims, ['me/plan:in/FY26-plan']);
    assert.equal(staged[0].name, 'ledger.json');
    assert.match(staged[0].text, /D-1/);
    assert.doesNotMatch(staged[0].text, /Marta/);
  } finally { delete window.StageIntake; delete window.__app; }
});

test('with no stage on the page the extract is saved, and the header says so', async () => {
  window.__app = { estateConfigs: { 'me/plan': { receptions: [{ ...ASKED, never: [] }] } } };
  const saved = [];
  window.io.saveJson = (data, name) => saved.push(name);
  try {
    await open(); check('Summary');
    await until(() => !xs('ex-stage').disabled, 'the stage button');
    xs('ex-stage').click();
    await until(() => /No stage on this page/.test(v.data.stats), 'the header');
    assert.deepEqual(saved, ['ledger.json']);
  } finally { delete window.__app; }
});

// ── what did not load ────────────────────────────────────────────────────────

test('a names check that could not be made is not a clean one, and the rest still reads', async () => {
  noted.length = 0;
  People.loadLists = async () => { throw new Error('HTTP 503'); };
  const scan = People.scan;
  try {
    await open();
    listed('Ledger').click();
    assert.match(text(xs('ov-detail')), /Names ?not checked/);
    assert.match(roster().names, /\?$/);
    assert.equal(noted.length, 1);
    People.scan = () => { throw new Error('bad cell'); };
    await open();
    assert.equal(roster().names, '?');
    segment('details'); details('people');
    assert.match(text(xs('dt-body')), /names check could not be made: bad cell, so this workbook has not been checked/);
  } finally { People.loadLists = async () => lists; People.scan = scan; }
});

test('a selection or links kit that did not load is said where its part would be', async () => {
  const { XlsxExtract, XlsxMap } = window;
  delete window.XlsxExtract; delete window.XlsxMap;
  absent.add('kits/xlsx-extract.js').add('kits/xlsx-map.js');
  try {
    await open();
    assert.match(text(xs('stage')), /selection kit did not load/);
    segment('links');
    assert.match(text(xs('stage')), /links kit did not load/);
    segment('details');
    assert.equal(grid.rows.length, 3, 'the details still read');
  } finally { absent.clear(); Object.assign(window, { XlsxExtract, XlsxMap }); }
});

test('nothing above printed an error', () => assert.deepEqual(problems, []));
