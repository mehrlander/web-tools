// Links between cells in the Sheet mode: a formula's references tinted and
// followed from the range menu, and in-workbook hyperlinks followed.
//
//   npm run shot -- app/index.html --query "view=stage" \
//     --script node/render/scenarios/sheet-cell-links.mjs
//
// The workbook is built here with ExcelJS (book() below): a Summary sheet
// whose formulas read another sheet, a filled-down column and a defined name,
// and hyperlinks to a range, to a defined name and to a URL. Every computed
// cell caches 0, since nothing here calculates. Each step prints one line:
// the sheet, the selection, the tinted cells and the menu's items.
// LINKS_SHOT=<png> saves the frame with the first menu open; the screenshot
// itself is the last step's frame.
import ExcelJS from 'exceljs';

const FORMULA = 'D7';
const LINK = 'A11';

async function book() {
  const wb = new ExcelJS.Workbook();
  const sum = wb.addWorksheet('Summary');
  const data = wb.addWorksheet('Rate Data');
  data.columns = [{ width: 14 }, { width: 12 }, { width: 12 }];
  data.addRow(['Item', 'Qty', 'Rate']);
  [['Paper', 10, 2.5], ['Toner', 3, 40], ['Pens', 25, 1.2], ['Folders', 12, 0.8]].forEach(r => data.addRow(r));
  data.getCell('A7').value = { text: 'Back to Summary', hyperlink: '#Summary!A1' };
  sum.columns = [{ width: 22 }, { width: 14 }, { width: 14 }, { width: 14 }];
  sum.addRow(['Line', 'Qty', 'Rate', 'Cost']);
  for (let r = 2; r <= 5; r++) {
    for (const c of 'ABC') sum.getCell(`${c}${r}`).value = { formula: `'Rate Data'!${c}${r}`, result: 0 };
    sum.getCell(`D${r}`).value = r === 2
      ? { formula: 'B2*C2', result: 0, shareType: 'shared', ref: 'D2:D5' } : { sharedFormula: 'D2', result: 0 };
  }
  sum.getCell('A7').value = 'Total';
  sum.getCell(FORMULA).value = { formula: 'SUM(D2:D5)+Markup*SUM(D2:D5)', result: 0 };
  sum.getCell('A8').value = 'Markup';
  sum.getCell('B8').value = 0.1;
  wb.definedNames.add('Summary!$B$8', 'Markup');
  wb.definedNames.add("'Rate Data'!$B$2:$C$5", 'RateTable');
  sum.getCell('A10').value = { text: 'See the rates', hyperlink: "#'Rate Data'!A1:C5" };
  sum.getCell(LINK).value = { text: 'The rate table (a name)', hyperlink: '#RateTable' };
  sum.getCell('A12').value = { text: 'example.com', hyperlink: 'https://example.com' };
  sum.getRow(1).font = { bold: true };
  data.getRow(1).font = { bold: true };
  return [...new Uint8Array(await wb.xlsx.writeBuffer())];
}

const state = (page) => page.evaluate(() => ({
  tab: document.querySelector('[data-sheet="tabs"] .tab-active')?.textContent?.trim() || null,
  at: document.querySelector('[data-sheet="inspect"] [data-f="at"]')?.textContent || null,
  selected: [...document.querySelectorAll('td[data-sel]')].map(e => e.getAttribute('data-c')),
  reads: [...document.querySelectorAll('td[data-ref]')].map(e => e.getAttribute('data-c')),
  menu: [...document.querySelectorAll('[role="menu"] > *')].map(e => e.textContent.trim()),
}));
const centre = (page, c) => page.evaluate((c) => {
  const r = document.querySelector(`td[data-c="${c}"]`).getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
}, c);

export default async (page) => {
  await page.waitForSelector('[x-data*="stager"]', { timeout: 15000 });
  const bytes = await book();
  const name = 'cell-links.xlsx';
  await page.evaluate(async ({ bytes, name }) => {
    const data = window.Alpine.$data(document.querySelector('[x-data*="stager"]'));
    const b = new Uint8Array(bytes);
    data.onDropped({ file: {}, name, size: b.length, type: '', bytes: b, buf: b.buffer });
    await data.view(data.localItems.find(x => x.name === name));
  }, { bytes, name });
  await page.waitForSelector('td[data-c]', { timeout: 30000 });
  await page.waitForTimeout(800);

  // 1. A formula cell selected: what it reads on this sheet is tinted.
  let at = await centre(page, FORMULA);
  await page.mouse.click(at.x, at.y);
  await page.waitForTimeout(300);
  console.log('SELECT  ' + JSON.stringify(await state(page)));

  // 2. Its menu lists the references.
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(300);
  console.log('MENU    ' + JSON.stringify(await state(page)));
  if (process.env.LINKS_SHOT) await page.screenshot({ path: process.env.LINKS_SHOT });

  // 3. Follow the defined name, which lives on this sheet, then go back and
  //    follow the first reference on another sheet, if any.
  const pick = async (test) => {
    const ok = await page.evaluate((src) => {
      const t = new Function('s', 'return ' + src);
      const b = [...document.querySelectorAll('[role="menu"] button')].find(e => t(e.textContent.trim()));
      if (b) b.click();
      return !!b;
    }, test);
    await page.waitForTimeout(500);
    return ok;
  };
  await pick("s.startsWith('Markup')");
  console.log('NAME    ' + JSON.stringify(await state(page)));

  // 4. The hyperlink into the workbook.
  at = await centre(page, LINK);
  await page.click(`td[data-c="${LINK}"] a`);
  await page.waitForTimeout(600);
  console.log('LINK    ' + JSON.stringify(await state(page)));

  // 5. Back on the formula's sheet, a filled-down cell reads its own row.
  await page.evaluate(() => [...document.querySelectorAll('[data-sheet="tabs"] button')][0].click());
  await page.waitForTimeout(500);
  at = await centre(page, 'D4');
  await page.mouse.click(at.x, at.y);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(300);
  console.log('FILL    ' + JSON.stringify(await state(page)));
  await page.keyboard.press('Escape');

  // 6. A reference on another sheet: the first one the cell left of it reads.
  at = await centre(page, 'C4');
  await page.mouse.click(at.x, at.y);
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await page.waitForTimeout(300);
  console.log('ACROSS  ' + JSON.stringify(await state(page)));
  await pick("s.includes('!')");
  console.log('FOLLOW  ' + JSON.stringify(await state(page)));
};
