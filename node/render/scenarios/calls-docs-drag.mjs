// calls-docs-drag: calls-docs.mjs, then the drag-splitter between the list
// and the strip dragged by pointer, 150px down when they are stacked (a
// phone) or 150px right side by side, so the shot shows the split moved.
import base from './calls-docs.mjs';
export default async (page) => {
  await base(page);
  const row = page.locator('[data-waiting-split="row"]');
  const col = page.locator('[data-waiting-split="col"]');
  const h = (await row.isVisible()) ? row : col;
  const b = await h.boundingBox();
  if (!b) return;
  const x = b.x + b.width / 2, y = b.y + b.height / 2, down = h === row;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let i = 1; i <= 10; i++) await page.mouse.move(down ? x : x + 15 * i, down ? y + 15 * i : y);
  await page.mouse.up();
  await page.waitForTimeout(800);
};
