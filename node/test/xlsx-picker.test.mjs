// alpineComponents/xlsx-picker.js: what a reader ticks is what is rebuilt and
// saved. The kits are the real ones over a workbook written by ExcelJS; the
// rebuild and the reading are held open where a case needs them to overlap.
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import ExcelJS from 'exceljs';
import { makeWindow, startAlpine, mount, loadKit, until, withTraffic } from './bootstrap.mjs';

const { window } = makeWindow();
withTraffic(window);
loadKit('xlsx', { window });
loadKit('xlsx-write', { window });
globalThis.window = window;
globalThis.DOMParser = window.DOMParser;
const notes = [];
window.__note = (e, at) => notes.push(at);
await startAlpine(window, ['lib/alpineComponents/xlsx-picker.js']);

const book = async (...names) => {
  const wb = new ExcelJS.Workbook();
  for (const n of names) wb.addWorksheet(n).addRow([n]);
  return wb.xlsx.writeBuffer();
};
const file = (name, bytes) => ({ name, arrayBuffer: async () => bytes });
const picker = async (t) => {
  const { data, done } = await mount(window, 'xlsxPicker');
  t.after(done);
  return data;
};
const hold = () => { let go; const p = new Promise(r => { go = r; }); return { p, go }; };

test('the sheets come in the workbook order, all ticked', async (t) => {
  const d = await picker(t);
  await d.open(file('b.xlsx', await book('One', 'Two', 'Three')));
  assert.equal([...d.keep].join(), 'One,Two,Three');
  assert.equal(d.busy, '');
  assert.equal(d.error, '');
});

test('of two files opened together the last one asked for stays', async (t) => {
  const d = await picker(t);
  const slow = hold(), bytes = await book('Slow');
  const first = d.open({ name: 'slow.xlsx', arrayBuffer: async () => { await slow.p; return bytes; } });
  await d.open(file('quick.xlsx', await book('Quick')));
  slow.go();
  await first;
  assert.deepEqual([d.file.name, [...d.keep].join(), d.busy], ['quick.xlsx', 'Quick', '']);
});

test('a tick changed during a rebuild drops the workbook being built', async (t) => {
  const d = await picker(t);
  await d.open(file('b.xlsx', await book('A', 'B')));
  const held = hold(), real = window.xlsxWriteKit.rebuild;
  let asked = 0;
  window.xlsxWriteKit.rebuild = async (...a) => { asked++; const out = await real(...a); await held.p; return out; };
  t.after(() => { window.xlsxWriteKit.rebuild = real; });
  const built = d.build();
  await until(() => asked === 1, 'the rebuild began');
  d.toggle('B');
  held.go();
  await built;
  assert.deepEqual([d.result, d.busy, d.canBuild], [null, '', true]);
  window.xlsxWriteKit.rebuild = real;
  await d.build();
  assert.equal(d.error, '');
  assert.equal(d.outName, 'b-1-sheets.xlsx');
  const back = await window.xlsxKit.readZip(d.result.bytes, { fresh: true });
  assert.deepEqual(Object.values(back.xl.sheets).map(s => s.name), ['A']);
});

test('a carry-over goes and comes back with its sheet, and an unticked one stays unticked', async (t) => {
  const d = await picker(t);
  await d.open(file('b.xlsx', await book('A', 'B')));
  const real = window.xlsxWriteKit.plan;
  t.after(() => { window.xlsxWriteKit.plan = real; });
  window.xlsxWriteKit.plan = (r, p, keep) => ({ ...real(r, p, keep),
    grafts: [{ id: 'pivots', available: keep.includes('B') }, { id: 'vba', available: true }] });
  d.replan();
  d.toggleGraft('vba');
  d.toggle('B');
  assert.equal([...d.grafts].join(), '');
  d.toggle('B');
  assert.equal([...d.grafts].join(), 'pivots');
});

test('a zip that is not a workbook says so, and why is noted', async (t) => {
  const d = await picker(t);
  const zip = new JSZip();
  zip.file('word/document.xml', '<w/>');
  await d.open(file('letter.docx', await zip.generateAsync({ type: 'uint8array' })));
  assert.equal(d.error, 'letter.docx did not open as a workbook: it holds no sheets');
  assert.equal(d.file, null);
  assert.equal(notes.at(-1).why, 'letter.docx did not open as a workbook');
});
