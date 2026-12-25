// Range notes in the Sheet mode: the marks on annotated cells, the selection
// menu's Add note and Copy notes, the composer, the file's notes panel, and
// the count on each sheet tab. A second sheet holds a note whose cells have
// changed since, so the panel's "cells changed" check is seen reaching a
// sheet that is not drawn.
//
//   npm run shot -- app/index.html --query "view=stage" \
//     --script node/render/scenarios/sheet-range-notes.mjs
//
// The workbook is dropped as a local file, which has no repo behind it, so
// the scenario hands mountRangeNotes a repo address for it and stands in for
// the notes store: a token, and Notes.load and Notes.append that answer from
// memory with two notes already on the file. Nothing is written anywhere.
// Each step prints one line. NOTES_SHOT=<png> saves the frame with the menu
// open; the screenshot itself is the last step's frame (the composer open).
import ExcelJS from 'exceljs';

const REPO = 'mehrlander/web-tools', PATH = 'docs/examples/range-notes.xlsx';

async function book() {
  const wb = new ExcelJS.Workbook();
  const s = wb.addWorksheet('Fee Detail');
  s.columns = [{ width: 22 }, { width: 12 }, { width: 12 }, { width: 14 }];
  s.addRow(['Item', 'Qty', 'Rate', 'Cost']);
  [['Paper', 10, 2.5], ['Toner', 3, 40], ['Pens', 25, 1.2], ['Folders', 12, 0.8]]
    .forEach(([a, q, r]) => s.addRow([a, q, r, q * r]));
  s.getRow(1).font = { bold: true };
  const t = wb.addWorksheet('Rates 2025');
  t.addRow(['Item', 'Rate']);
  [['Paper', 2.5], ['Toner', 45]].forEach(r => t.addRow(r));
  return [...new Uint8Array(await wb.xlsx.writeBuffer())];
}

const state = (page) => page.evaluate(() => ({
  at: document.querySelector('[data-sheet="inspect"] [data-f="at"]')?.textContent || null,
  marked: [...document.querySelectorAll('td[data-rn]')].map(e => e.getAttribute('data-c')),
  menu: [...document.querySelectorAll('[role="menu"] > *')].map(e => e.textContent.trim()),
  strip: document.querySelector('[data-sheet="range-notes-strip"]:not([hidden])')?.textContent.trim() || null,
  composer: !document.querySelector('[data-sheet="range-note-composer"]')?.hidden,
  panel: document.querySelector('[data-sheet="range-notes"]')?.textContent.replace(/\s+/g, ' ').trim().slice(0, 300) || null,
  tabs: [...document.querySelectorAll('[data-sheet-name]')].map(b => `${b.dataset.sheetName}=${b.querySelector('[data-rn-count]')?.textContent || 0}`),
}));
const centre = (page, c) => page.evaluate((c) => {
  const r = document.querySelector(`td[data-c="${c}"]`).getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, c);

export default async (page) => {
  await page.waitForSelector('[x-data*="stager"]', { timeout: 15000 });
  const bytes = await book();
  const name = 'range-notes.xlsx';
  await page.evaluate(async ({ bytes, name, REPO, PATH }) => {
    const VR = window.ViewRegistry;
    await VR.prepare('sheet');   // so that mountRangeNotes, below, is there to wrap
    await VR.loadLib('kits/notes.js');
    window.TOKEN = 'scenario';
    const about = (sheet, a) => `${REPO}:${PATH}#${encodeURIComponent(sheet)}!${a}`;
    let all = [
      { id: 'n1', at: '2026-12-12T18:00:00Z', author: 'mehrlander', about: about('Fee Detail', 'C2:C5'),
        text: 'Rates are the 2025 schedule; toner went up in 2026.', anchor: { exact: '2.5\n40\n1.2\n0.8', prefix: '', suffix: '' } },
      { id: 'n2', at: '2026-12-12T19:00:00Z', author: 'claude', about: about('Fee Detail', 'A3'),
        text: 'Toner is bought in packs of three.', anchor: { exact: 'Toner', prefix: '', suffix: '' } },
      { id: 'n3', at: '2026-12-12T20:00:00Z', author: 'mehrlander', about: about('Rates 2025', 'B3'),
        text: 'Toner rate from the March quote.', anchor: { exact: '40', prefix: '', suffix: '' } },
    ];
    const N = window.Notes, send = () => {
      window.dispatchEvent(new CustomEvent('notes:changed', { detail: { repo: 'mehrlander/web-tools-private', notes: all } }));
      return all;
    };
    N.load = async () => send();
    N.append = async (gh, n) => { all = all.concat(n); return send(); };
    N.author = async () => 'scenario';
    const mount = VR.mountRangeNotes;
    VR.mountRangeNotes = function (f, ...rest) { return mount.call(this, { ...f, repo: REPO, name: PATH, local: false }, ...rest); };
    const data = window.Alpine.$data(document.querySelector('[x-data*="stager"]'));
    const b = new Uint8Array(bytes);
    data.onDropped({ file: {}, name, size: b.length, type: '', bytes: b, buf: b.buffer });
    await data.view(data.localItems.find(x => x.name === name));
  }, { bytes, name, REPO, PATH });
  await page.waitForSelector('td[data-c]', { timeout: 30000 });
  await page.waitForSelector('td[data-rn]', { timeout: 15000 });
  console.log('MARKS   ' + JSON.stringify(await state(page)));

  // 1. A tap on a marked cell shows its notes under the sheet.
  let at = await centre(page, 'A3');
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(300);
  console.log('TAP     ' + JSON.stringify(await state(page)));

  // 2. A range selected and its menu opened: Add note, and Copy notes for
  //    the notes it meets.
  at = await centre(page, 'B3');
  await page.mouse.click(at.x, at.y);
  const to = await centre(page, 'C4');
  await page.keyboard.down('Shift');
  await page.mouse.click(to.x, to.y);
  await page.keyboard.up('Shift');
  await page.mouse.click(to.x, to.y, { button: 'right' });
  await page.waitForTimeout(300);
  console.log('MENU    ' + JSON.stringify(await state(page)));
  if (process.env.NOTES_SHOT) await page.screenshot({ path: process.env.NOTES_SHOT });

  // 3. The panel, with every note on the file.
  await page.keyboard.press('Escape');
  await page.evaluate(() => document.querySelector('[data-title-tip^="Range notes on this file"]')?.click());
  await page.waitForTimeout(300);
  console.log('PANEL   ' + JSON.stringify(await state(page)));
  if (process.env.PANEL_SHOT) await page.screenshot({ path: process.env.PANEL_SHOT });
  await page.evaluate(() => document.querySelector('[data-title-tip^="Range notes on this file"]')?.click());

  // 3a. The other sheet's tab: its note is marked once it is drawn.
  await page.click('[data-sheet-name="Rates 2025"]');
  await page.waitForSelector('td[data-rn]', { timeout: 10000 });
  console.log('OTHER   ' + JSON.stringify(await state(page)));
  await page.click('[data-sheet-name="Fee Detail"]');
  await page.waitForTimeout(300);
  at = await centre(page, 'B3');
  await page.mouse.click(at.x, at.y);
  await page.keyboard.down('Shift');
  await page.mouse.click(to.x, to.y);
  await page.keyboard.up('Shift');

  // 4. Add note opens the composer; saving appends and marks the new range.
  await page.mouse.click(to.x, to.y, { button: 'right' });
  await page.waitForTimeout(300);
  await page.evaluate(() => [...document.querySelectorAll('[role="menu"] button')].find(e => e.textContent.trim() === 'Add note')?.click());
  await page.waitForTimeout(300);
  await page.fill('[data-sheet="range-note-composer"] textarea', 'Check these against the vendor quote.');
  console.log('COMPOSE ' + JSON.stringify(await state(page)));
  await page.click('[data-sheet="range-note-composer"] [data-rn="save"]');
  await page.waitForTimeout(400);
  console.log('SAVED   ' + JSON.stringify(await state(page)));
  await page.mouse.click(to.x, to.y, { button: 'right' });
  await page.waitForTimeout(300);
  await page.evaluate(() => [...document.querySelectorAll('[role="menu"] button')].find(e => e.textContent.trim() === 'Add note')?.click());
  await page.waitForTimeout(300);
};
