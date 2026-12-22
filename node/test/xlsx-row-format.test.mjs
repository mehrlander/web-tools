// Row and column formats, and where text spills, in kits/xlsx.js: the parse
// on both of its paths (the text reader by position and the DOM walk) and the
// layout sheetLayout() builds from it. The browser half, where the spill is
// drawn, is node/render/scenarios/sheet-row-format.mjs.

import test from 'node:test';
import assert from 'node:assert/strict';
import jsdomPkg from 'jsdom';
import { loadKit } from './bootstrap.mjs';

const { JSDOM } = jsdomPkg;
globalThis.DOMParser = new JSDOM('').window.DOMParser;
const { xlsxKit } = loadKit('xlsx');

// Row 1 is openpyxl's banner: a row format (s=1, customFormat) and the title
// in A1 alone. Row 2 has s without customFormat, which Excel ignores. Column
// C carries a column format (s=2). Row 3 is a note blocked by a formula that
// returns "", row 4 a shrink-to-fit note, row 5 a plain note for contrast.
const SHEET = `<?xml version="1.0"?>
<worksheet xmlns="ws">
<cols><col min="3" max="3" width="10" style="2"/></cols>
<sheetData>
  <row r="1" customFormat="1" s="1"><c r="A1" s="1" t="inlineStr"><is><t>A long banner title</t></is></c></row>
  <row r="2" s="1"><c r="A2"><v>1</v></c></row>
  <row r="3"><c r="A3" t="inlineStr"><is><t>Blocked by a formula</t></is></c><c r="C3" t="str"><f>""</f><v></v></c></row>
  <row r="4"><c r="A4" s="3" t="inlineStr"><is><t>Shrunk to fit its column</t></is></c></row>
  <row r="5"><c r="A5" t="inlineStr"><is><t>A plain note</t></is></c><c r="E5"><v>9</v></c></row>
</sheetData>
</worksheet>`;

const STYLES = `<?xml version="1.0"?>
<styleSheet xmlns="s">
  <fonts count="2"><font><sz val="11"/></font><font><b/><sz val="13"/><color rgb="FFFFFFFF"/></font></fonts>
  <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FF1F3864"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/></patternFill></fill></fills>
  <borders count="1"><border/></borders>
  <cellXfs count="4">
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="0"/>
    <xf numFmtId="0" fontId="0" fillId="3" borderId="0"/>
    <xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment shrinkToFit="1"/></xf>
  </cellXfs>
</styleSheet>`;

const parts = () => [
  ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="ct"/>'],
  ['xl/workbook.xml', `<?xml version="1.0"?><workbook xmlns="wb" xmlns:r="rel"><sheets><sheet name="One" sheetId="1" r:id="rId1"/></sheets></workbook>`],
  ['xl/_rels/workbook.xml.rels', `<?xml version="1.0"?><Relationships xmlns="rel"><Relationship Id="rId1" Type=".../worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
  ['xl/worksheets/sheet1.xml', SHEET],
  ['xl/styles.xml', STYLES],
];

for (const dom of [false, true]) {
  test(`a row format counts only with customFormat (${dom ? 'DOM' : 'text'} reader)`, () => {
    const { xl } = xlsxKit.analyze(parts(), { dom });
    const s = xl.sheets.sheet1;
    assert.equal(s.rows.find(r => r.row === 1).style, '1');
    assert.equal(s.rows.find(r => r.row === 2).style, null, 's without customFormat is ignored');
    assert.equal(s.rows.find(r => r.row === 3).style, null);
    assert.equal(s.cols[0].style, '2');
  });
}

const layout = () => {
  const { xl } = xlsxKit.analyze(parts());
  const lay = xlsxKit.sheetLayout(xl.sheets.sheet1, xl);
  const at = (row, col) => lay.rows.find(r => r.row === row).cells.find(c => c.col === col);
  return { xl, at };
};

test('a cell with no <c> takes its row format, else its column format', () => {
  const { xl, at } = layout();
  for (let c = 0; c <= 4; c++) assert.equal(at(1, c).style, '1', `row 1, column ${c}`);
  assert.equal(xlsxKit.cellStyle(xl, at(1, 3).style).fill.toLowerCase(), '#1f3864');
  assert.equal(at(2, 1).style, null, 'no customFormat, no column format: unstyled');
  assert.equal(at(2, 2).style, '2', 'no row format: the column format');
  assert.equal(at(5, 2).style, '2');
});

test('a cell with its own <c> keeps its own style, absent or not', () => {
  const { at } = layout();
  assert.equal(at(3, 2).style, null, 'C3 is written with no s, so the column format does not reach it');
  assert.equal(at(4, 0).style, '3');
});

test('text spills across empty cells and stops at a value, a formula or shrink-to-fit', () => {
  const { at } = layout();
  assert.equal(at(1, 0).spillRight, 4, 'the banner title runs across the row format');
  assert.equal(at(3, 0).spillRight, 1, 'a formula returning "" holds C3');
  assert.equal(at(4, 0).spillRight, 0, 'a shrink-to-fit cell does not spill');
  assert.equal(at(5, 0).spillRight, 3, 'stops before the value in E5');
});

test('text in the last used column draws the blank columns it runs into', () => {
  const { xl } = xlsxKit.analyze(parts());
  const sheet = xl.sheets.sheet1;
  const plain = xlsxKit.sheetLayout(sheet, xl);
  assert.equal(plain.maxCol, 4, 'without a measure, the used range');
  // Seven pixels a character: "Shrunk..." is shrink-to-fit and "A plain
  // note" is blocked by E5, so only the banner can widen the drawing.
  const lay = xlsxKit.sheetLayout(sheet, xl, { textWidth: (t) => t.length * 7 });
  assert.equal(lay.maxCol, 4, 'the banner fits inside A:E at seven pixels a character');
  const wide = xlsxKit.sheetLayout(sheet, xl, { textWidth: (t) => t.length * 30 });
  assert.ok(wide.maxCol > 4, 'a wider banner takes more columns');
  const at = (row, col) => wide.rows.find(r => r.row === row).cells.find(c => c.col === col);
  assert.equal(at(1, wide.maxCol).style, '1', 'and the row format paints them');
  assert.equal(at(1, 0).spillRight, wide.maxCol, 'and the title spills to the new edge');
});
