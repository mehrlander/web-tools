// The New badge (inquiry new-badge-k5o3y2) over the seeded rows of
// data/new-material.csv, signed out, so reviews are this browser's: the
// header's sparkle count and the dot on Activity, the chip on the Rendered
// pill and its Walkthroughs tab. NEW_OPEN=list opens the panel from the
// header's count, NEW_OPEN=chip from the first chip on the page.
//
//   npm run shot -- app/index.html --query "view=rendered" \
//     --script node/render/scenarios/new-badge.mjs --measure
export default async (page) => {
  await page.waitForSelector('[data-at="new-list"]', { state: 'visible', timeout: 30000 });
  await page.waitForSelector('[data-new-chip]', { state: 'visible', timeout: 30000 });
  if (process.env.NEW_OPEN === 'list') await page.click('[data-at="new-list"]');
  if (process.env.NEW_OPEN === 'chip') await page.click('[data-new-chip]');
  if (process.env.NEW_OPEN) await page.waitForSelector('[data-at="new-panel"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
};
