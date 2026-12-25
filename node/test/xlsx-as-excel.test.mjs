// kits/xlsx.js against what Excel shows: number formats, types, sheet order and
// the joins between a workbook's parts. Each case is a value or a file the kit
// once read differently from Excel, with nothing on the page to say so.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit } from './bootstrap.mjs';
import { str, num, fx, row, sheet, rels, workbook, withParts } from './xlsx-parts.mjs';

const { xlsxKit: K } = loadKit('xlsx');
const at = (code, value) => K.formatValue(String(value), { kind: K.formatKind(code), code });

test('a code draws what Excel draws, or the stored number', () => {
  for (const [code, value, want] of [
    ['000-0000', 5551234, '555-1234'],
    ['000-00-0000', 123456789, '123-45-6789'],
    ['00000-0000', 981011234, '98101-1234'],
    ['00000-0000', 12345, '00001-2345'],
    ['[<=9999999]###-####;(###) ###-####', 5551234, '555-1234'],
    ['[<=9999999]###-####;(###) ###-####', 2065551234, '(206) 555-1234'],
    ['[$$-409]#,##0.00', 1234.5, '$1,234.50'],
    ['#,##0.00 [$€-407]', 5, '5.00 €'],
    ['[$EUR] 0', -5, '-EUR 5'],
    ['General" pts"', 5, '5 pts'],
    ['mmmm', 45000, 'March'],
    ['mmm', 45000, 'Mar'],
    ['0.00E+00', 1234.5, '1234.5'],
    ['# ?/?', 1.5, '1.5'],
    ['mmss.0', 0.0034722222, '0500.0'],
  ]) assert.equal(at(code, value), want, `${value} under ${code}`);
  assert.equal(K.formatKind('[$€-407]#,##0'), 'currency');
});

test('no built-in format prints its own code', () => {
  for (let id = 1; id <= 49; id++) {
    const { xl } = K.analyze([['xl/styles.xml', `<styleSheet xmlns="s"><cellXfs><xf numFmtId="${id}"/></cellXfs></styleSheet>`]]);
    const f = K.cellFormat(xl, 0);
    if (f?.code) assert.doesNotMatch(K.formatValue('1234.5', f), /[#?]|E\+|General|yy|hh|ss/, `${id}: ${f.code}`);
  }
});

test('every minute of a day prints as itself', () => {
  const wrong = [];
  for (let m = 0; m < 1440; m++) {
    const want = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    if (at('h:mm', 45000 + m / 1440) !== want) wrong.push(want);
  }
  assert.deepEqual(wrong, []);
});

const one = (rows, extra = []) => K.analyze([...workbook({ One: sheet(rows) }), ...extra]).xl;
const drawn = (xl) => K.sheetLayout(xl.sheets.sheet1, xl).rows.map(r => r.cells.map(c => c.text));

test('a cell shows its value as Excel does, and keeps the stored one', () => {
  const xl = one([row(1, [num('A1', '1.1000000000000001'), num('B1', '0.28999999999999998'), num('C1', '1E-3'),
    '<c r="D1" t="b"><v>1</v></c>', '<c r="E1" t="b"><v>0</v></c>', str('F1', '00123')])]);
  assert.deepEqual(drawn(xl), [['1.1', '0.29', '0.001', 'TRUE', 'FALSE', '00123']]);
  assert.equal(K.sheetLayout(xl.sheets.sheet1, xl).rows[0].cells[0].raw, '1.1000000000000001');
  assert.deepEqual(K.sheetRows(xl.sheets.sheet1, xl), [{ Row: 1, A: '1.1', B: '0.29', C: '0.001', D: 'TRUE', E: 'FALSE', F: '00123' }]);
});

test('sheets read in workbook order, and by part number where there is none', () => {
  const names = Array.from({ length: 11 }, (_, i) => `S${i + 1}`);
  const parts = workbook(Object.fromEntries(names.map(n => [n, sheet([row(1, [num('A1', 1)])])])));
  assert.deepEqual(K.views.connections(K.analyze(parts)).map(r => r.Name), names);
  const loose = K.analyze(parts.filter(([p]) => /worksheets/.test(p))).xl;
  assert.deepEqual(K.sheetsInOrder(loose).map(({ key, s }) => [key, s.index]), names.map((_, i) => [`sheet${i + 1}`, i]));
});

test('a chart sheet is not merged into a worksheet, and a part of any name is read', () => {
  const parts = withParts(workbook({ Data: sheet([row(1, [num('A1', 7)])]), MyChart: sheet([]) }), {
    'xl/_rels/workbook.xml.rels': rels([['rId1', 'worksheet', '/xl/worksheets/budget.xml'], ['rId2', 'chartsheet', 'chartsheets/sheet1.xml']]),
  }).map(([p, xml]) => p === 'xl/worksheets/sheet1.xml' ? ['xl/worksheets/budget.xml', xml]
    : p === 'xl/worksheets/sheet2.xml' ? ['xl/chartsheets/sheet1.xml', '<chartsheet xmlns="s"/>'] : [p, xml]);
  const { xl } = K.analyze(parts);
  assert.deepEqual(K.sheetsInOrder(xl).map(({ key, s }) => [key, s.name, s.cellCount]), [['budget', 'Data', 1]]);
  assert.deepEqual([...xl.unread], ['MyChart'], 'and the sheet not shown is named');
});

test('a part that does not parse is named, not dropped', () => {
  const parts = workbook({ Whole: sheet([]), Cut: sheet([row(1, [num('A1', 1)])]) });
  const { xl } = K.analyze([...withParts(parts, { 'xl/worksheets/sheet2.xml': '<worksheet><sheetPr' }), ['xl/styles.xml', '<styleSheet><fonts>']]);
  assert.deepEqual(Object.keys(xl.sheets), ['sheet1']);
  assert.deepEqual([...xl.unread].sort(), ['Cut', 'xl/styles.xml']);
});

test('a comment counts on the sheet it is on, whatever number its part has', () => {
  const r = K.analyze([...workbook({ One: sheet([]), Two: sheet([]) }),
    ['xl/worksheets/_rels/sheet2.xml.rels', rels([['rId1', 'comments', '../comments1.xml']])],
    ['xl/comments1.xml', '<comments xmlns="c"><authors><author>A</author></authors><commentList><comment ref="A1" authorId="0"><text><t>hi_x000a_there</t></text></comment></commentList></comments>']]);
  assert.deepEqual(K.views.connections(r).map(s => s.Comments), [0, 1]);
  assert.equal(K.views.files(r).find(f => /comments/.test(f.File))['Sheets Touched'], 'sheet2');
  assert.equal(r.xl.sheets.sheet2.comments[0].text, 'hi\nthere');
});

test('named ranges and calc cells count on the sheet they name', () => {
  const tail = `<definedNames><definedName name="A">RawData!$A$1</definedName><definedName name="B">'Q1 data'!$A$1</definedName></definedNames>`;
  const r = K.analyze([...workbook({ Data: sheet([]), RawData: sheet([]), 'Q1 data': sheet([]) }, { tail }),
    ['xl/calcChain.xml', '<calcChain xmlns="c"><c r="A1" i="1"/><c r="A2"/><c r="A3" i="3"/></calcChain>']]);
  const rows = K.views.connections(r);
  assert.deepEqual(rows.map(s => s['Named Ranges']), [0, 1, 1]);
  assert.deepEqual(rows.map(s => s['Calc Chain']), [2, 0, 1], 'an entry with no i repeats the sheet before it');
});

test('a list offers what its range holds, however the range is written', () => {
  const list = (formula) => `<dataValidations><dataValidation type="list" sqref="A1"><formula1>${formula}</formula1></dataValidation></dataValidations>`;
  const tail = `<definedNames><definedName name="Picks">'Bob''s'!$AA$1:$AA$2</definedName><definedName name="Moving">OFFSET('Bob''s'!$AA$1,0,0,2)</definedName></definedNames>`;
  const options = (formula) => {
    const { xl } = K.analyze(workbook({ One: sheet([row(1, [str('A1', ''), str('AA1', 'x')]), row(2, [str('AA2', 'y')])], list(formula)),
      "Bob's": sheet([row(1, [str('AA1', 'p')]), row(2, [str('AA2', 'q')])]) }, { tail }));
    return K.workbookNotes(xl)[0]?.options?.join() ?? null;
  };
  assert.equal(options('AA1:AA2'), 'x,y');
  assert.equal(options("'Bob''s'!$AA$1:$AA$2"), 'p,q');
  assert.equal(options('Picks'), 'p,q');
  assert.equal(options('Moving'), null, 'a range worked out by a formula is not guessed');
  assert.equal(options('INDIRECT(A1)'), null);
});

test('shiftRefs leaves a quoted sheet, a table and its columns alone', () => {
  assert.equal(K.shiftRefs("'Q1 data'!B1", 1, 0), "'Q1 data'!B2");
  assert.equal(K.shiftRefs('Table1[Q1]+A1', 1, 0), 'Table1[Q1]+A2');
  assert.equal(K.shiftRefs('T1[Col]+[1]Rates!B2', 0, 1), 'T1[Col]+[1]Rates!C2');
});

test('conditional text rules ignore case, and a rule a cell cannot meet is not one the kit skipped', () => {
  const rule = (o) => ({ type: 'cellIs', operator: '', formulas: [], text: '', ...o });
  assert.equal(K.cfApplies(rule({ type: 'containsText', text: 'yes' }), { text: 'Yes' }), true);
  assert.equal(K.cfApplies(rule({ operator: 'equal', formulas: ['"open"'] }), { text: 'Open' }), true);
  const cf = '<conditionalFormatting sqref="A1:A3"><cfRule type="cellIs" operator="greaterThan" priority="1" dxfId="0"><formula>5</formula></cfRule></conditionalFormatting>';
  const { xl } = K.analyze(workbook({ One: sheet([row(1, [num('A1', 10)]), row(2, [str('A2', '')]), row(3, [str('A3', 'n/a')])], cf) }));
  const l = K.sheetLayout(xl.sheets.sheet1, xl);
  assert.deepEqual([l.rows[0].cells[0].cf, l.cfSkipped], [0, 0]);
});
