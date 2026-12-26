// kits/range-notes.js: a note in the notes store about a range of cells in a
// workbook. What breaks without these: a subject the store refuses as a
// locator (a sheet name with a space), a subject read back to the wrong
// cells, an anchor that cannot tell changed cells from the same ones, and a
// copied block that drops the cells a note was written about.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const win = { GH: {} };
for (const f of ['repo-address.js', 'notes.js', 'xlsx.js', 'range-notes.js'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', f), 'utf8'))(win);
const R = win.RangeNotes, N = win.Notes;
const file = { repo: 'me/books', path: 'forms/fee.xlsx' };

test('a subject names the file, the sheet and the range, and is a locator', () => {
  const s = R.subject({ ...file, sheet: 'Sheet1', address: 'A1:C4' });
  assert.equal(s, 'me/books:forms/fee.xlsx#Sheet1!A1:C4');
  assert.ok(N.isLocator(s));
  assert.equal(N.subject(s).kind, 'file');
  assert.equal(N.subject(s).path, 'forms/fee.xlsx');
});

test('a sheet name with a space is encoded, and read back whole', () => {
  const s = R.subject({ ...file, sheet: 'Fee Detail', address: 'B2' });
  assert.equal(s, 'me/books:forms/fee.xlsx#Fee%20Detail!B2');
  assert.ok(N.isLocator(s));
  assert.deepEqual(R.parse(s), { ...file, sheet: 'Fee Detail', address: 'B2', r1: 2, r2: 2, c1: 1, c2: 1 });
});

test('a path with a space, a # or a % is encoded, read back whole, and its notes are found', () => {
  for (const p of ['forms/Fee Schedule.xlsx', 'forms/fee #2.xlsx', 'forms/50%.xlsx', 'forms/a%20b.xlsx']) {
    const s = R.subject({ repo: file.repo, path: p, sheet: 'Sheet1', address: 'B2' });
    assert.ok(N.isLocator(s), s);
    assert.equal(R.parse(s).path, p);
    const note = N.make({ about: s, text: 'x', author: 'me' });
    assert.equal(R.onFile([note], file.repo, p).length, 1);
    assert.equal(R.onFile([note], file.repo, 'forms/other.xlsx').length, 0);
  }
});

test('a range is read back with its corners in order, columns from 0', () => {
  const p = R.parse('me/books:forms/fee.xlsx#Sheet1!AA10:B3');
  assert.deepEqual([p.r1, p.r2, p.c1, p.c2], [3, 10, 1, 26]);
  assert.equal(R.colOf('AA'), 26);
  assert.equal(R.colLetter(26), 'AA');
});

test('a subject that is not a range on a sheet is not a range note', () => {
  for (const s of ['me/books:forms/fee.xlsx', 'me/books:forms/fee.xlsx#intro', 'me/books', 'note:nabc', 'me/books:a.xlsx#S!A1:'])
    assert.equal(R.parse(s), null, s);
});

test('the anchor quotes the shown values, a tab between cells and a line per row', () => {
  assert.deepEqual(R.quote([['Fee', '12'], ['Total', '']]), { exact: 'Fee\t12\nTotal\t' });
  assert.deepEqual(R.quote([['a\tb', 'c\nd']]), { exact: 'a b\tc d' });
  assert.equal(R.quote([['', ''], ['']]), null);
});

test('a note says its cells changed only when they did', () => {
  const n = { anchor: R.quote([['Fee', '12']]) };
  assert.equal(R.changed(n, [['Fee', '12']]), false);
  assert.equal(R.changed(n, [['Fee', '13']]), true);
  assert.equal(R.changed(n, [['']]), true, 'cells cleared since are changed');
  assert.equal(R.changed({}, [['x']]), false);
});

test('a note with its anchor is one Notes.make takes', () => {
  const about = R.subject({ ...file, sheet: 'Sheet1', address: 'A1:B1' });
  const n = N.make({ about, text: 'Rates are from the 2025 schedule.', author: 'me', anchor: R.quote([['Rate', '0.5']]) });
  assert.deepEqual(n.anchor, { exact: 'Rate\t0.5', prefix: '', suffix: '' });
});

test('the notes on a file, their overlaps, and the block a reader copies', () => {
  const at = (i) => `2026-12-1${i}T00:00:00Z`;
  const notes = [
    { id: 'n2', at: at(2), author: 'b', about: 'me/books:forms/fee.xlsx#Sheet1!B2:C3', text: 'Second.', anchor: { exact: 'x\ty\nz\tw' } },
    { id: 'n1', at: at(1), author: 'a', about: 'me/books:forms/fee.xlsx#Sheet1!A1', text: 'First.' },
    { id: 'n3', at: at(3), author: 'c', about: 'me/books:forms/other.xlsx#Sheet1!A1', text: 'Elsewhere.' },
    { id: 'n4', at: at(4), author: 'd', about: 'note:n1', text: 'A reply.' },
  ];
  const on = R.onFile(notes, file.repo, file.path);
  assert.deepEqual(on.map(n => n.id), ['n1', 'n2']);
  assert.ok(R.meets(on[1].range, 'Sheet1', { r1: 3, r2: 9, c1: 2, c2: 2 }));
  assert.ok(!R.meets(on[1].range, 'Sheet2', { r1: 3, r2: 3, c1: 2, c2: 2 }));
  assert.ok(R.covers(on[0].range, 'Sheet1', 1, 0));
  const text = R.block(on, { ...file, now: (q) => q.address === 'B2:C3' ? [['x', 'y'], ['z', 'CHANGED']] : null });
  assert.equal(text, [
    'Notes on me/books:forms/fee.xlsx', '',
    '- Sheet1!A1 (a, 2026-12-11): First.',
    '- Sheet1!B2:C3 (b, 2026-12-12): Second.',
    '  Cells when written (changed since):',
    '    x\ty', '    z\tw',
  ].join('\n'));
});

test('a sheet named with a ! is encoded, read back whole, and its notes are found', () => {
  const s = R.subject({ ...file, sheet: 'Go! 100%', address: 'B2' });
  assert.ok(N.isLocator(s), s);
  assert.equal(R.parse(s).sheet, 'Go! 100%');
  assert.equal(R.onFile([N.make({ about: s, text: 'x', author: 'me' })], file.repo, file.path).length, 1);
});
