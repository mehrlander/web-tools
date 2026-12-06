// Row formats, text overflow and the sheet tabs in the Sheet mode, drawn from
// node/test/fixtures/row-format-spill.xlsx (built by row-format-spill.py beside it).
//
//   npm run shot -- app/index.html --query "view=stage" \
//     --script node/render/scenarios/sheet-row-format.mjs
//
// Prints one line per row of the fixture: each cell's address, its fill and
// how wide its text is allowed to run, and `xg` where a gridline under spilled
// text is hidden. ROWFMT_SHOT=<png> saves the frame before the presses, since
// the screenshot itself carries the last press's selection.
import { readFile } from 'node:fs/promises';
import path from 'node:path';

export default async (page, { repoRoot }) => {
  await page.waitForSelector('[x-data*="stager"]', { timeout: 15000 });
  const bytes = [...await readFile(path.join(repoRoot, 'node/test/fixtures/row-format-spill.xlsx'))];
  const name = 'row-format-spill.xlsx';
  await page.evaluate(async ({ bytes, name }) => {
    const data = window.Alpine.$data(document.querySelector('[x-data*="stager"]'));
    const b = new Uint8Array(bytes);
    data.onDropped({ file: {}, name, size: b.length, type: '', bytes: b, buf: b.buffer });
    await data.view(data.localItems.find(x => x.name === name));
  }, { bytes, name });
  await page.waitForSelector('td[data-c]', { timeout: 30000 });
  await page.waitForTimeout(800);
  const rows = await page.evaluate(() => [...document.querySelectorAll('tbody tr')].slice(0, 8).map(tr =>
    [...tr.querySelectorAll('td[data-c]')].map(td => {
      const span = td.querySelector(':scope > span');
      return `${td.dataset.c}:${getComputedStyle(td).backgroundColor}${td.classList.contains('xg') ? ' xg' : ''}${span ? ` run=${span.style.width}` : ''}`;
    }).join(' ')));
  for (const r of rows) console.log('ROW  ' + r);
  if (process.env.ROWFMT_SHOT) await page.screenshot({ path: process.env.ROWFMT_SHOT });
  // A press on spilled text over a neighbour selects the neighbour.
  for (const c of ['C3', 'D1']) {
    const at = await page.evaluate((c) => {
      const r = document.querySelector(`td[data-c="${c}"]`).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }, c);
    await page.mouse.click(at.x, at.y);
    await page.waitForTimeout(200);
    console.log(`PRESS ${c} -> ` + await page.evaluate(() =>
      document.querySelector('td[data-cur]')?.getAttribute('data-c') || null));
  }
  const tab = await page.evaluate(() => {
    const t = document.querySelector('[data-sheet="tabs"] .tab');
    if (!t) return null;
    const r = t.getBoundingClientRect();
    return { h: Math.round(r.height), font: getComputedStyle(t).fontSize };
  });
  console.log('TAB  ' + JSON.stringify(tab));
};
