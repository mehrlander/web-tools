// The panel that shows a PivotTable's setup while a cell of it is selected
// (kits/viewer-sheet-pivot.js), in the Sheet mode.
//
//   npm run shot -- app/index.html --query "view=stage" \
//     --script node/render/scenarios/sheet-pivot-panel.mjs
//
// PIVOT_BOOK=<workbook> (default docs/examples/demonstration-workbooks.xlsx),
// PIVOT_AT=<sheet>!<cell> (default PivotSummary!B8) and PIVOT_OUT=<sheet>!<cell>
// for a cell outside every pivot. Prints the panel's text after each step; the
// frame shot is the last one with the panel open. PIVOT_TOUCH=1 with the shot's
// --touch taps instead of clicking.
import { readFileSync } from 'node:fs';
import path from 'node:path';

const BOOK = process.env.PIVOT_BOOK || 'docs/examples/demonstration-workbooks.xlsx';
const AT = process.env.PIVOT_AT || 'PivotSummary!B8', OUT = process.env.PIVOT_OUT || 'PivotSummary!B2';

export default async (page) => {
  await page.waitForSelector('[x-data*="stager"]', { timeout: 15000 });
  const bytes = [...new Uint8Array(readFileSync(BOOK))], name = path.basename(BOOK);
  await page.evaluate(async ({ bytes, name }) => {
    const data = window.Alpine.$data(document.querySelector('[x-data*="stager"]'));
    const b = new Uint8Array(bytes);
    data.onDropped({ file: {}, name, size: b.length, type: '', bytes: b, buf: b.buffer });
    await data.view(data.localItems.find(x => x.name === name));
  }, { bytes, name });
  await page.waitForSelector('td[data-c]', { timeout: 30000 });
  await page.waitForTimeout(600);
  const press = async (place) => {
    const [sheet, cell] = place.split('!');
    await page.evaluate((s) => document.querySelector(`[data-sheet="tabs"] [data-sheet-name="${s}"]`).click(), sheet);
    await page.waitForTimeout(300);
    const td = page.locator(`td[data-c="${cell}"]`);
    await td.evaluate((e) => e.scrollIntoView({ block: 'center', inline: 'center' }));
    await page.waitForTimeout(500);
    const b = await td.boundingBox();
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    await (process.env.PIVOT_TOUCH ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
    await page.waitForTimeout(400);
  };
  const said = () => page.evaluate(() => {
    const p = document.querySelector('[data-sheet="pivot"]');
    const td = document.querySelector('td[data-cur]')?.getBoundingClientRect(), box = document.querySelector('[data-sheet="stage"] > div')?.getBoundingClientRect();
    return { open: !!p && !p.hidden, at: document.querySelector('[data-f="at"]').textContent, scroll: document.querySelector('[data-sheet="stage"] > div').scrollTop,
      inView: !!td && td.top >= box.top && td.bottom <= box.bottom + 1 && td.left < box.right, text: p && !p.hidden ? p.innerText.replace(/\s*\n\s*/g, ' | ') : '' };
  });
  await press(AT); console.log('IN     ' + JSON.stringify(await said()));
  await press(OUT); console.log('OUT    ' + JSON.stringify(await said()));
  await press(AT);
  if (await page.locator('[data-pivot-go]').count()) {
    await page.locator('[data-pivot-go]').click(); await page.waitForTimeout(500);
    console.log('SOURCE ' + JSON.stringify(await said()));
    await press(AT);
  }
  await page.locator('[data-pivot-close]').click(); await page.waitForTimeout(200);
  console.log('CLOSED ' + JSON.stringify(await said()));
  await press(OUT); await press(AT);
  console.log('AGAIN  ' + JSON.stringify(await said()));
  // PIVOT_EXPLORE=1 opens the pivot's source rows and leaves them in the shot.
  if (process.env.PIVOT_EXPLORE) {
    await page.locator('[data-pivot-explore]').click();
    await page.waitForSelector('[data-sheet="explore"] .tabular-explorer', { timeout: 20000 });
    await page.waitForTimeout(1200);
    console.log('EXPLORE ' + JSON.stringify(await page.evaluate(() => document.querySelector('[data-sheet="explore"]').innerText.replace(/\s*\n\s*/g, ' | ').slice(0, 900))));
    return;
  }
  // PIVOT_FIELD=rows:0 leaves that field's settings open in the shot.
  if (process.env.PIVOT_FIELD) {
    const field = page.locator(`[data-pivot-open="${process.env.PIVOT_FIELD}"]`);
    await field.scrollIntoViewIfNeeded(); await page.waitForTimeout(300);
    await field.click(); await page.waitForTimeout(600);
    console.log('FIELD  ' + JSON.stringify(await page.evaluate(() => {
      const t = document.querySelector('[data-pivot-tip]'), r = t?.getBoundingClientRect();
      const top = r && document.elementFromPoint(r.left + r.width / 2, r.top + 20);
      return { open: !!t && !t.hidden, onTop: !!top && t.contains(top), at: r && [r.left, r.top, r.right, r.bottom].map(Math.round), text: t?.innerText.replace(/\s*\n\s*/g, ' | ') };
    })));
    // The shot resizes the window, which closes a panel-tip, so this takes its own.
    if (process.env.PIVOT_SHOT) await page.screenshot({ path: process.env.PIVOT_SHOT });
  }
};
