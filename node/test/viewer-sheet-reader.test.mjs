// The viewer's Sheet mode, as a reader uses it on a workbook in a repository:
// finding a cell, following what it reads, copying it, and the notes other
// readers left on ranges, which are read from the notes store and saved there.
//
// The workbook is built from parts here and read by the real kits, which the page
// asks for through gh.load.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { makeWindow, startAlpine, mount, loadKit, runLib, until } from './bootstrap.mjs';
import { fakeLayout } from './fake-browser.mjs';
import { fakeGH } from './fake-gh.mjs';
import { str, num, fx, row, sheet, workbook } from './xlsx-parts.mjs';

const zip = new JSZip();
for (const [p, xml] of workbook({
  Summary: sheet([
    row(1, [str('A1', 'Plan'), str('B1', 'Amount')]),
    row(2, [str('A2', 'Total'), fx('B2', 'SUM(Ledger!B2:B3)', 30)]),
    row(3, [str('A3', 'Rate'), fx('B3', 'TaxRate', 20)]),
  ], '<hyperlinks><hyperlink ref="A3" location="Ledger!B3"/></hyperlinks>'),
  Ledger: sheet([
    row(1, [str('A1', 'Fund'), str('B1', 'Spend')]),
    row(2, [str('A2', 'General fund'), num('B2', 10)]),
    row(3, [str('A3', 'Roads'), num('B3', 20)]),
  ]),
}, { tail: '<definedNames><definedName name="TaxRate">Ledger!$B$3</definedName></definedNames>' })) zip.file(p, xml);

const { window, problems } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const { document } = window;
fakeLayout(window, { width: 400 });
// No column is measured here, with or without the canvas package installed.
window.HTMLCanvasElement.prototype.getContext = () => null;
const STORE = 'notes/notes.jsonl', AT = 'me/books:FY26%20plan.xlsx#';
const note = (n, about, text, more) => JSON.stringify({ id: 'n' + n, at: `2026-12-0${n}T08:00:00Z`, author: 'ana', about: AT + about, text, ...more });
const gh = fakeGH({
  files: {
    'me/books:FY26 plan.xlsx': await zip.generateAsync({ type: 'uint8array' }),
    [STORE]: [note(1, 'Ledger!A2:B2', 'Includes the carryover', { anchor: { exact: 'General fund\t10' } }),
      note(2, 'Ledger!B3', 'Check this figure', { anchor: { exact: '15' } }),
      note(3, 'Ledger!B3', 'About another file').replace('me/books', 'me/else')].join('\n') + '\n',
  },
  answers: { '/user': { login: 'sam' } },
});
window.GH = gh.GH;
window.TOKEN = 'tkn';
window.gh = new gh.GH({ repo: 'me/page' });
window.gh.load = async (p) => { if (p === 'kits/xlsx.js') loadKit('xlsx', { window }); else runLib(window, 'lib/' + p); };
window.__note = () => {};
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/alpine-bundle.js', 'lib/alpineComponents/viewer.js']);

const v = await mount(window, 'viewer({ bindStore: false })');
const one = (sel) => v.el.querySelector(sel);
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const click = (el, at = {}) => el.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, ...at }));
const cell = (ref) => one(`td[data-c="${ref}"]`);
const tab = () => one('[data-sheet="tabs"] .tab-active').dataset.sheetName;
const picked = () => one('[data-f="at"]').textContent;
const items = () => [...document.querySelectorAll('[role="menuitem"]')];
const menu = (ref) => {
  cell(ref).dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
  return items().map(text);
};
const choose = (label) => click(items().find((i) => text(i).startsWith(label)));
const sheet_ = (k) => one(`[data-sheet="${k}"]`);
const button = (label) => one(`[data-view-controls] [aria-label^="${label}"]`);
let clip = '', copies = true;
window.copy.text = async (t) => { clip = t; return copies; };

await v.data.show('FY26 plan.xlsx', 'PK', { repo: 'me/books', ref: 'main' });

test('a link in a cell, a name typed and a word each land on their cell, on the sheet that holds it', async () => {
  assert.equal(tab(), 'Summary');
  click(cell('A3').querySelector('a'));
  await until(() => tab() === 'Ledger', 'the linked sheet');
  assert.equal(picked(), 'B3');
  v.el.__sheets.show(0);
  assert.deepEqual({ ...await v.el.__sheets.locate('TaxRate') }, { sheet: 'Ledger', cell: 'B3', to: null });
  v.el.__sheets.show(0);
  assert.equal((await v.el.__sheets.locate('general FUND')).cell, 'A2');
  assert.equal(tab(), 'Ledger');
  assert.equal(await v.el.__sheets.locate('Gone!A1'), null);
  assert.equal(tab(), 'Ledger', 'a sheet that is not there moves nothing');
});

test('the menu on a formula follows what it reads, by address and by name', () => {
  v.el.__sheets.show(0);
  assert.ok(menu('B2').includes('Ledger!B2:B3'), items().map(text).join('|'));
  choose('Ledger!B2:B3');
  assert.deepEqual([tab(), picked()], ['Ledger', 'B2:B3']);
  v.el.__sheets.show(0);
  assert.ok(menu('B3').includes('TaxRate (Ledger!B3)'));
  choose('TaxRate');
  assert.deepEqual([tab(), picked()], ['Ledger', 'B3']);
});

test('a range is copied as it is shown or with its formulas, and a refused copy says so', async () => {
  v.el.__sheets.show(0);
  click(cell('A2')); click(cell('B3'), { shiftKey: true });
  menu('A2'); choose('Copy values');
  assert.equal(clip, 'Total\t30\nRate\t20');
  menu('A2'); choose('Copy with formulas');
  assert.match(clip, /^Total\t=?SUM\(Ledger!B2:B3\)\nRate\t=?TaxRate$/);
  copies = false;
  menu('A2'); choose('Copy values');
  await until(() => items().some((i) => text(i) === 'Copy failed'), 'the refusal');
  copies = true;
  document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'c', ctrlKey: true, cancelable: true }));
  assert.equal(clip, 'Total\t30\nRate\t20', 'and by the keys');
  v.el.__sheets.show(1);
  assert.ok(!menu('B2').includes('Copy with formulas'), 'no formula there to copy');
});

test('a pointer dragged over cells selects them, and lets go', () => {
  v.el.__sheets.show(1);
  const point = (type, el, more) => el.dispatchEvent(Object.assign(new window.MouseEvent(type, { bubbles: true, cancelable: true, button: 0 }), { pointerType: 'mouse', ...more }));
  let over = cell('B3');
  document.elementFromPoint = () => over;
  point('pointerdown', cell('A2'));
  point('pointermove', document);
  assert.equal(picked(), 'A2:B3');
  assert.match(text(one('[data-f="sum"]')), /Sum 30/);
  point('pointerup', document);
  over = cell('A1');
  point('pointermove', document);
  click(cell('B3'));   // the browser's own, after the release
  assert.equal(picked(), 'A2:B3', 'a pointer let go moves nothing');
});

test('the theme chosen for a pivot is drawn, a color of the reader\'s own among them', () => {
  const theme = one('[data-xl-theme]'), own = one('[data-xl-color]'), head = () => one('[data-sheet="stage"] table').style.getPropertyValue('--xl-th-bg');
  theme.value = 'navy'; theme.dispatchEvent(new window.Event('change'));
  const navy = head();
  assert.ok(navy);
  theme.value = 'custom'; own.value = '#123456'; own.dispatchEvent(new window.Event('input'));
  assert.equal(head(), '#123456');
  assert.equal(own.classList.contains('hidden'), false);
});

test('the notes on this file mark their cells, count on their tab, and are read out on a tap', async () => {
  await until(() => one('[data-rn-count]'), 'the notes');
  assert.equal(text(one('[data-rn-count]')), '2', 'the note about another file is not one of them');
  v.el.__sheets.show(1);
  assert.deepEqual([...v.el.querySelectorAll('td[data-rn]')].map((td) => td.dataset.c), ['A2', 'B2', 'B3']);
  assert.match(cell('B3').dataset.titleTip, /ana, 2026-12-02 \(B3\): Check this figure/);
  click(cell('B2'));
  assert.equal(text(sheet_('range-notes-strip')), 'A2:B2 ana: Includes the carryover');
  assert.equal(sheet_('range-notes-strip').hidden, false);
  click(cell('A1'));
  assert.equal(sheet_('range-notes-strip').hidden, true);
  v.el.__sheets.show(0);
  assert.equal(v.el.querySelectorAll('td[data-rn]').length, 0);
});

test('the list of notes says which cells changed since, lands on one, and copies them', async () => {
  click(button('Range notes on this file (2)'));
  const panel = sheet_('range-notes'), rows = [...panel.querySelectorAll('[data-rn-row]')].map(text);
  assert.doesNotMatch(rows[0], /cells changed/);
  assert.match(rows[1], /^Ledger!B3 ana · 2026-12-02 Check this figure cells changed$/);
  click(panel.querySelector('[data-rn="all"]'));
  assert.match(clip, /Ledger!A2:B2 \(ana, 2026-12-01\): Includes the carryover/);
  await until(() => /Copied/.test(panel.textContent), 'the copy');
  click(panel.querySelector('[data-rn-row="0"]'));
  await until(() => picked() === 'A2:B2', 'the cells');
  assert.equal(tab(), 'Ledger');
  assert.ok(panel.classList.contains('hidden'), 'the list gives way to the sheet');
});

test('a note that did not save keeps its words, and saved it stands on its cells', async () => {
  v.el.__sheets.show(0);
  click(cell('B2')); menu('B2'); choose('Add note');
  const box = sheet_('range-note-composer'), part = (k) => box.querySelector(`[data-rn="${k}"]`);
  assert.equal(part('at').textContent, 'Summary!B2');
  part('text').value = 'Ties to the ledger';
  const kept = gh.files[STORE];
  gh.files[STORE] = 500;
  click(part('save'));
  await until(() => /^Not saved: /.test(part('msg').textContent), 'the failure');
  assert.equal(part('text').value, 'Ties to the ledger');
  assert.equal(box.hidden, false);
  gh.files[STORE] = kept;
  await until(() => !part('save').disabled, 'the button');
  click(part('save'));
  await until(() => box.hidden, 'the save');
  const line = JSON.parse(gh.writes.at(-1).text.trim().split('\n').at(-1));
  assert.deepEqual([line.about, line.author, line.text, line.anchor.exact], [AT + 'Summary!B2', 'sam', 'Ties to the ledger', '30']);
  assert.ok(gh.writes.at(-1).text.startsWith(kept), 'the notes already there stand');
  assert.equal(cell('B2').dataset.rn, '1');
  assert.ok(button('Range notes on this file (3)'));
  assert.ok(menu('B2').includes('Copy notes (1)'));
});

test('with no token a note cannot be written, and the page says what is needed', () => {
  window.TOKEN = '';
  try {
    menu('A1'); choose('Add note');
    const box = sheet_('range-note-composer');
    assert.match(text(box), /needs a GitHub token/);
    assert.equal(box.querySelector('[data-rn="save"]').disabled, true);
    click(box.querySelector('[data-rn="cancel"]'));
    assert.equal(box.hidden, true);
  } finally { window.TOKEN = 'tkn'; }
});

test('nothing above printed an error', () => assert.deepEqual(problems, []));
