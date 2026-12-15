// The Finds page's panel-tip for the newest find, pinned open: its index,
// date, origin, the 💬 link to the session it was asked in, and the owner's
// words. Runs fab-finds-page first.
//
//   npm run shot -- app/index.html --width 1280 --height 1100 --script node/render/scenarios/fab-finds-tip.mjs

import finds from './fab-finds-page.mjs';

export default async function (page) {
  await finds(page);
  await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    await d.findTipToggle(d.floorFinds[0], document.querySelector('[data-fab-find-link]'));
  });
  await page.waitForSelector('[data-fab-find-tip] [data-part="asked"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(400);
}
