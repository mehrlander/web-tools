// kits/record-deck.js: a table's records, one per slide.
//
// The grid is for SCANNING and the deck is for READING, the same split
// file-deck makes between the Files pane and the file deck. What the cases
// hold is the contract between the two, since the deck chrome itself is
// swipe-deck's (covered in swipe-deck-stack):
//
//   - a bare array of records needs no configuration, and a RAGGED one still
//     shows every field, which is the failure a first-row read would have;
//   - fields most rows leave blank are NAMED at the foot rather than dropped, since a
//     90-column fact table is mostly blank on any row and a reader cannot tell
//     a blank field from a field the format lost;
//   - zero is not empty;
//   - fromGrid reads the ACTIVE rows, so a filtered grid opens a filtered deck.

import test from 'node:test';
import assert from 'node:assert/strict';
import { fakeLayout, makeWindow, runLib, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
fakeLayout(window);
runLib(window, 'lib/kits/swipe-deck.js', 'lib/kits/record-deck.js');
const { recordDeck, swipeDeck } = window;
// The deck draws its first slides and tears itself down a frame after the call.
const shown = async (handle) => { await until(() => handle.deck.track.children[handle.deck.active()].textContent, 'the first slide'); return handle; };
const shut = async (handle) => { handle.close(); await until(() => !handle.el.isConnected, 'the deck to go'); };
const swipe = async (handle, i) => { handle.deck.go(i); await until(() => handle.deck.active() === i, 'slide ' + i); };
const header = (handle) => handle.el.querySelector('.sd-header').textContent;
const slideText = (handle, i) => handle.deck.track.children[i].textContent;
const headline = (handle, i) => handle.deck.track.children[i].querySelector('h2')?.textContent;

test('a bare array needs no columns, and a ragged one keeps every field', async () => {
  const rows = [
    { vendor: 'ODP BUSINESS SOLUTIONS', amount: '606.88' },
    { vendor: 'STAPLES', amount: '254.46', subobj: 'EA' },   // a field row 0 does not have
  ];
  // Joined rather than deepEqual'd: the kit runs in the jsdom realm, so its
  // arrays fail a strict deep comparison on their prototype alone.
  const cols = recordDeck.deriveColumns(rows).map(c => c.field).join(',');
  assert.equal(cols, 'vendor,amount,subobj',
    'the union of keys in first-seen order, not the first row\'s');

  const handle = await shown(recordDeck.open({ rows, title: 'Vendor payments' }));
  const first = slideText(handle, 0);
  assert.match(first, /ODP BUSINESS SOLUTIONS/, 'the headline is the first non-numeric column');
  assert.match(first, /subobj–$/, 'a field half the rows fill keeps its place, with a dash');
  assert.equal(first.match(/ODP BUSINESS SOLUTIONS/g).length, 1, 'and the headline is not said again as a field');
  await shut(handle);
});

test('numeric columns are detected, and zero is not empty', async () => {
  const rows = [{ id: '2023', label: 'CORE', amount: 0 }];
  const cols = recordDeck.deriveColumns(rows);
  assert.equal(cols.find(c => c.field === 'id').num, true);
  assert.equal(cols.find(c => c.field === 'label').num, false);

  const handle = await shown(recordDeck.open({ rows }));
  const text = slideText(handle, 0);
  assert.match(text, /amount0/, 'a zero amount is a fact, so it is a filled field');
  assert.doesNotMatch(text, /Blank:/);
  assert.match(text, /CORE/, 'the headline is the first non-numeric column, not the id');
  await shut(handle);
});

test('the headline is the column that VARIES, not the leftmost one', async () => {
  // Measured on budget-drs's master budget lines, whose columns open with three
  // that are constant across the table: every one of 100 records was headlined
  // "2015-17" and the deck header said it on every swipe.
  const rows = [
    { biennium: '2015-17', stage: 'supp', item_title: "1. Workers' Compensation Changes" },
    { biennium: '2015-17', stage: 'supp', item_title: '2. Central Services Changes' },
    { biennium: '2015-17', stage: 'supp', item_title: '3. Lease Rate Adjustments' },
  ];
  const handle = await shown(recordDeck.open({ rows, title: 'Master budget lines' }));
  assert.equal(headline(handle, 0), "1. Workers' Compensation Changes");
  await shut(handle);

  // …and where the leftmost column IS the varying one, it still wins, so the
  // obvious answer is not sacrificed to fix the case that broke.
  const led = [{ vendor: 'ODP', agency: 'Retirement Systems' },
               { vendor: 'STAPLES', agency: 'Retirement Systems' }];
  const h2 = await shown(recordDeck.open({ rows: led }));
  assert.equal(headline(h2, 0), 'ODP');
  await shut(h2);

  // An explicit titleField outranks the heuristic for a host that knows.
  const h3 = await shown(recordDeck.open({ rows, titleField: 'stage' }));
  assert.equal(headline(h3, 0), 'supp');
  await shut(h3);

  // Several naming fields: each record takes the first it fills.
  const blank = [{ item: '', group: 'Current biennium' }, { item: 'CORE', group: 'New' }];
  const h4 = await shown(recordDeck.open({ rows: blank, titleFields: ['item', 'group'] }));
  assert.equal(headline(h4, 0), 'Current biennium');
  assert.equal(headline(h4, 1), 'CORE');
  await shut(h4);
});

test('a headline column with a written meaning carries it, and is not said again', async () => {
  const handle = await shown(recordDeck.open({ rows: [{ bill: 'HB 1007', n: 1 }, { bill: 'HB 1022', n: 2 }],
    describe: f => f === 'bill' ? 'the bill the note prices' : null }));
  const text = slideText(handle, 0);
  assert.equal(text.match(/HB 1007/g).length, 1);
  assert.match(text, /the bill the note prices/);
  await shut(handle);
});

test('a web address is a link, any other value copies', async () => {
  const handle = await shown(recordDeck.open({ rows: [{ name: 'OFM', url: 'https://ofm.wa.gov/x' }, { name: 'DRS', url: '' }] }));
  const a = handle.deck.track.children[0].querySelector('dd a');
  assert.equal(a.getAttribute('href'), 'https://ofm.wa.gov/x');
  assert.equal(a.closest('dd').getAttribute('data-title-tip'), null);
  await shut(handle);
});

test('the header names the record the reader is ON, not the one they opened at', async () => {
  const rows = [{ agency: 'Retirement Systems' }, { agency: 'Health Care Authority' }];
  const handle = await shown(recordDeck.open({ rows, title: 'Agencies' }));
  assert.match(header(handle), /Retirement Systems/);
  await swipe(handle, 1);
  await until(() => /Health Care Authority/.test(header(handle)), 'the subtitle to follow the swipe');
  await shut(handle);
});

test('fromGrid pages the ACTIVE rows, in the grid\'s order', async () => {
  // A Tabulator stand-in at exactly the depth the adapter uses it. The point
  // of the case is that it asks for 'active' and not for getData(): a grid
  // filtered to two hits must open a deck of two.
  const all = [{ v: 'a' }, { v: 'b' }, { v: 'c' }];
  const active = [all[2], all[0]];                       // filtered AND re-sorted
  const comps = active.map(d => ({ getData: () => d }));
  let asked = null, scrolledTo = null;
  const table = {
    getRows: (which) => { asked = which; return comps; },
    getColumns: () => [{ getField: () => 'v', isVisible: () => true,
                         getDefinition: () => ({ title: 'Value' }) }],
    scrollToRow: (r) => { scrolledTo = r; return Promise.resolve(); },
    on: () => {},
  };
  const handle = await shown(recordDeck.fromGrid(table, { title: 'Rows' }));
  assert.equal(asked, 'active');
  assert.equal(handle.deck.count, 2, 'the deck is the filtered set, not the file');
  assert.equal(headline(handle, 0), 'c', "and it keeps the grid's sort order");

  await swipe(handle, 1);
  await shut(handle);
  assert.equal(scrolledTo, comps[1], 'closing returns the grid to the record the reader left on');
});

test('closing a grid\'s deck scrolls to the record the reader left on, whatever deck was opened before it', async () => {
  await shut(recordDeck.open({ rows: [{ v: 'x' }] }));
  const comps = ['a', 'b', 'c'].map(v => { const d = { v }; return { getData: () => d }; });
  const scrolled = [];
  const table = { getRows: () => comps, getColumns: () => [], scrollToRow: (r) => { scrolled.push(r); return Promise.resolve(); } };
  const handle = await shown(recordDeck.fromGrid(table, { title: 'Rows' }));
  await swipe(handle, 2);
  await shut(handle);
  assert.deepEqual(scrolled.map(r => comps.indexOf(r)), [2]);
});

test('the deck lists itself by the headline, and an unnamed record still gets a row', async () => {
  const rows = [{ vendor: 'ODP BUSINESS SOLUTIONS' }, { vendor: 'STAPLES' }, { amount: '3.00' }];
  const handle = await shown(recordDeck.open({ rows, title: 'Vendor payments' }));
  const mark = handle.el.querySelector('.sd-header').children[1];
  assert.equal(mark.tagName, 'BUTTON',
    'the mark opens the contents rather than sitting there as a plaque');
  mark.click();
  await until(() => handle.el.querySelector('.sd-index')?.children.length, 'the contents');
  const listed = [...handle.el.querySelector('.sd-index').children];
  assert.equal(listed.length, rows.length, 'every record, not just the built slides');
  assert.match(listed[1].textContent, /STAPLES/, 'labelled by the headline column');
  assert.match(listed[2].textContent, /Record 3/,
    'and a record with nothing in that column falls back the way the header does');
  const back = new Promise(r => window.addEventListener('popstate', r, { once: true }));
  mark.click();
  await back;   // folding the contents spends a history entry, and a close before it does not count
  await shut(handle);
});

test('fromGrid preserves the displayed source labels, blanks, and literal entities as text', async () => {
  const labels = [' <tag> ', '&lt;tag&gt;', '', 'same', 'same'];
  const definitions = [' &lt;tag&gt; ', '&amp;lt;tag&amp;gt;', '', 'same', 'same'];
  const columns = labels.map((title, i) => {
    const element = window.document.createElement('div');
    const label = window.document.createElement('div');
    label.className = 'tabulator-col-title';
    label.textContent = title || '\u00a0';
    element.append(label);
    return { getField: () => 'field' + i, getDefinition: () => ({ title: definitions[i] }),
      getElement: () => element };
  });
  columns.push({ getField: () => 'fallback', getDefinition: () => ({ title: '<unrendered>' }) });
  columns.push({ getField: () => 'unnamed', getDefinition: () => ({}) });
  const row = Object.fromEntries(columns.map((c, i) => [c.getField(), 'value ' + i]));
  const table = { getRows: () => [{ getData: () => row }], getColumns: () => columns };
  const handle = await shown(recordDeck.fromGrid(table));
  const slide = handle.deck.track.children[0];
  assert.deepEqual([...slide.querySelectorAll('dt > span')].map(el => el.textContent),
    [...labels.slice(1), '<unrendered>', 'unnamed']);
  assert.equal(slide.querySelector('p').textContent, labels[0], 'the first names the record, over the headline');
  assert.equal(slide.querySelector('tag, unrendered'), null, 'labels are text, never inserted as HTML');
  await shut(handle);
});

test('explicit blank labels survive when a caller opens records without a grid', async () => {
  const handle = await shown(recordDeck.open({
    rows: [{ first: 'one', second: 'two' }],
    columns: [{ field: 'first', title: '' }, { field: 'second' }],
  }));
  assert.deepEqual([...handle.deck.track.children[0].querySelectorAll('dt > span')].map(el => el.textContent),
    ['second']);
  assert.equal(handle.deck.track.children[0].querySelector('p').textContent, '');
  await shut(handle);
});

test('a field\'s width comes from its usual values, and long text and lists follow the short fields', () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ year: 2000 + i, note: 'A sentence that runs on well past the width of any short field, number ' + i, agency_name: i ? 'DRS' : 'A name far longer than the others in this column', total_amount: i ? '1486650.0' : '0.5', files: 'lib/a.js;lib/b.js', seldom: i ? '' : 'x' }));
  const plan = recordDeck.plan(rows), el = window.document.createElement('div');
  const draw = (i) => { recordDeck.card(el, rows[i], i, plan, { headline: false }); return [...el.querySelectorAll('dt')]; };
  const width = (dts, name) => dts.find(d => d.textContent === name).parentElement.className;
  const first = draw(0);
  assert.deepEqual(first.map(d => d.textContent), ['year', 'agency name', 'total amount', 'seldom', 'note', 'files'].filter(x => x !== 'seldom' || rows[0].seldom));
  assert.equal(el.querySelectorAll('li').length, 2, 'a semicolon list is a list');
  const odd = [...el.querySelectorAll('dd')][1];
  assert.ok(odd.hasAttribute('data-clamped'), 'a value longer than usual is cut');
  assert.match(el.textContent, /total amount0\.5/, 'a fraction is not rounded away');
  const next = draw(1);
  for (const name of ['year', 'agency name', 'total amount']) assert.equal(width(next, name), width(first, name), name + ' keeps its width');
  const cells = [...el.querySelectorAll('dl > div')];
  assert.ok(cells.length && cells.every(c => / border /.test(' ' + c.className + ' ') && /(^| )basis-\d+( |$)/.test(c.className)), 'each field is a bordered cell with a starting width');
  assert.ok(cells.every(c => /bg-primary/.test(c.querySelector('dt').className) && !/bg-/.test(c.querySelector('dd').className)), 'the name is on a tinted strip, the value is not');
  assert.match(el.textContent, /year2001/, 'a year takes no separator');
  assert.match(el.textContent, /1,486,650/);
  assert.match(el.textContent, /Blank: seldom$/);
});

test('a tap opens a cut value in full and copies it as the file has it', async (t) => {
  const copied = [];
  window.copy = { text: async (v) => { copied.push(v); return true; } };
  t.after(() => { delete window.copy; });
  const rows = [{ k: 'a', cost: '1200.0' }], el = window.document.createElement('div');
  recordDeck.card(el, rows[0], 0, recordDeck.plan(rows), { headline: false });
  const dd = [...el.querySelectorAll('dd')][1];
  assert.equal(dd.textContent, '1,200');
  dd.click();
  await until(() => /copied/.test(dd.textContent), 'the copy');
  assert.deepEqual(copied, ['1200.0']);
  assert.ok(!dd.hasAttribute('data-clamped'));
});

test('an empty collection opens nothing rather than an empty deck', () => {
  const before = swipeDeck.stack.length;
  assert.equal(recordDeck.open({ rows: [] }), null);
  assert.equal(recordDeck.open({}), null);
  assert.equal(swipeDeck.stack.length, before, 'and it does not push a deck it cannot fill');
});

test('the entry affordance is one glyph and one wording, estate-wide', () => {
  assert.equal(swipeDeck.entry.icon, 'ph-cards-three',
    'the glyph Branch detail already uses to enter the file deck');
  assert.equal(swipeDeck.entry.title(27, 'record'), 'Read 27 records one at a time');
  assert.equal(swipeDeck.entry.title(1, 'file'), 'Read 1 file one at a time');
  assert.equal(swipeDeck.entry.title(0, 'record'), 'Read records one at a time',
    'a caller that has not fetched yet still gets the promise, without a number');
  const b = swipeDeck.entry({ count: 3, noun: 'file', onOpen: () => {} });
  assert.match(b.className, /btn-square/);
  // 44px ON A PHONE BY DEFAULT, and a surface that wants less says so.
  //
  // WRONG 2026-09-07 → this paragraph: it read "ONE SIZE, 32px", on the
  // argument that the target is "the kit's to make once rather than each
  // host's to make differently". The branch page's heading row did want 32,
  // and the reader picked it from four renderings; what did not follow is that
  // the other seven doors wanted it. Taking the floor out of the shared class
  // dropped six of them from 44 to 32 on a phone, and left the session brief's
  // 12px short of the three siblings on its own row. Making it once is right;
  // making it once from the surface with the tightest band is not.
  assert.match(b.className, /\bbtn-sm\b/, 'the size the door takes');
  assert.match(b.className, /max-sm:h-11 max-sm:w-11/, 'and the phone floor with it');
  assert.doesNotMatch(swipeDeck.entry.cls('primary', 'tight'), /max-sm:h-/,
    'which one surface declines by name rather than by editing the class');
  // NO FILL. Primary colours the glyph rather than a ground behind it, which is
  // what the tone was for: the host saying this deck is what most readers came
  // to do. Ghost still earns its colour on hover instead of at rest.
  assert.match(b.className, /btn-ghost text-primary/, 'primary tone wears no fill');
  assert.doesNotMatch(b.className, /btn-soft/);
  assert.match(b.querySelector('i').className, /ph-cards-three/);
});

test('copying goes through io.js, and says whether it worked', async () => {
  const copied = [];
  let works = true;
  window.copy = { text: async (t) => { if (works) copied.push(t); return works; } };
  const handle = await shown(recordDeck.open({ rows: [{ v: 'x', n: 2 }], title: 'One' }));
  const btn = handle.el.querySelector('[aria-label="Copy this record for a spreadsheet"]');
  btn.click();
  await until(() => btn.querySelector('.ph-check'), 'the copy to be confirmed');
  assert.deepEqual(copied, ['v\tn\nx\t2']);
  works = false;
  handle.el.querySelector('dd').click();
  await until(() => /not copied/.test(handle.el.textContent), 'the refusal to be said');
  delete window.copy;
  await shut(handle);
});
