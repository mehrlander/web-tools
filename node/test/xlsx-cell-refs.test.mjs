// kits/xlsx.js cellRefs: the ranges one formula reads, which the workbook
// viewer's Follow reference menu lists and its precedent tint paints.
//
// What would rot silently, in order:
//
//   1. a reference is found however it is written: relative or absolute, a
//      cell, an area, a whole column or row, behind a bare, quoted, external
//      or 3D sheet prefix.
//   2. look-alikes are not references: a function with digits in its name
//      (LOG10), a cell address inside a string, a structured reference's
//      column, a table named like a cell.
//   3. a defined name resolves to its range, a sheet-local name wins on its
//      own sheet, and a name the workbook lacks is no reference.

import test from 'node:test';
import assert from 'node:assert/strict';
import jsdomPkg from 'jsdom';
import { loadKit } from './bootstrap.mjs';

const { JSDOM } = jsdomPkg;
globalThis.DOMParser = new JSDOM('').window.DOMParser;

const { xlsxKit } = loadKit('xlsx');
// The parts a reader checks, spread into node-realm arrays.
const refs = (f, opts) => xlsxKit.cellRefs(f, opts).map(r => [r.text, r.sheet, r.address]);

test('cells, areas, columns and rows, relative or absolute', () => {
  assert.deepEqual(refs('=SUM(A1:B4)+$C$2*D$3'), [
    ['A1:B4', null, 'A1:B4'], ['$C$2', null, 'C2'], ['D$3', null, 'D3'],
  ]);
  assert.deepEqual(refs('=SUM(C:C)+SUM($3:$5)'), [['C:C', null, 'C:C'], ['$3:$5', null, '3:5']]);
  const [col, row] = xlsxKit.cellRefs('=SUM(C:D)+SUM(3:5)');
  assert.deepEqual({ ...col, text: 0 }, { text: 0, sheet: null, external: null, name: null, address: 'C:D', r1: 1, c1: 2, r2: 1048576, c2: 3 });
  assert.deepEqual([row.r1, row.c1, row.r2, row.c2], [3, 0, 5, 16383]);
});

test('an area written backwards is the same rectangle', () => {
  const [r] = xlsxKit.cellRefs('=SUM(C9:A1)');
  assert.deepEqual([r.r1, r.c1, r.r2, r.c2], [1, 0, 9, 2]);
});

test('sheet prefixes: bare, quoted, external and 3D', () => {
  assert.deepEqual(refs("=Sheet2!A1+'Q1 / Q2'!A1:B4+'It''s'!C3+FY2024!B2"), [
    ['Sheet2!A1', 'Sheet2', 'A1'], ["'Q1 / Q2'!A1:B4", 'Q1 / Q2', 'A1:B4'],
    ["'It''s'!C3", "It's", 'C3'], ['FY2024!B2', 'FY2024', 'B2'],
  ]);
  const [ext, three] = xlsxKit.cellRefs('=[1]Rates!B2+SUM(Jan:Mar!B4)');
  assert.deepEqual([ext.sheet, ext.external, ext.address], ['Rates', 1, 'B2']);
  assert.deepEqual([three.sheet, three.external, three.address], ['Jan', null, 'B4'], 'a 3D span lands on its first sheet');
});

test('each range once, in the order the formula names it', () => {
  assert.deepEqual(refs('=B2+A1+b2+Sheet2!A1+A1'), [
    ['B2', null, 'B2'], ['A1', null, 'A1'], ['Sheet2!A1', 'Sheet2', 'A1'],
  ]);
});

test('look-alikes are not references', () => {
  assert.deepEqual(refs('=LOG10(A1)+ATAN2(B1,C1)'), [['A1', null, 'A1'], ['B1', null, 'B1'], ['C1', null, 'C1']]);
  assert.deepEqual(refs('="See A1"&D1'), [['D1', null, 'D1']]);
  assert.deepEqual(refs('=SUM(Table1[Col])+T1[x]+Table1[[#This Row],[B2]]'), []);
  assert.deepEqual(refs('=IF(TRUE,1,0)'), []);
  assert.deepEqual(refs(''), []);
  assert.deepEqual(refs(null), []);
});

test('defined names resolve to their ranges', () => {
  const names = [
    { name: 'Rates', sheetId: 'global', reference: 'Sheet2!$A$1:$B$9' },
    { name: 'Rates', sheetId: '1', reference: 'Local!$C$3' },
    { name: 'Broken', sheetId: 'global', reference: '#REF!' },
  ];
  assert.deepEqual(refs('=A1*Rates+Broken+Missing', { names }), [
    ['A1', null, 'A1'], ['Rates', 'Sheet2', 'A1:B9'],
  ]);
  const [local] = xlsxKit.cellRefs('=rates', { names, local: 1 });
  assert.deepEqual([local.name, local.sheet, local.address], ['Rates', 'Local', 'C3'], 'a sheet-local name wins on its sheet');
});
