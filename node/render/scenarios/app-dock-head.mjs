// The dock's header and the floor panel's bar, as a reader meets them: the
// tap's ring docks what is showing (app/index.html, dockTarget), the header
// names it and offers a close and nothing else, and the floor panel's dark
// bar is the thinner one of 2026-12-06.
//
//   FAB_DOCK_SHOTS=<dir> npm run shot -- app/index.html --query view=docs \
//     --width 390 --height 844 --touch --script node/render/scenarios/app-dock-head.mjs
//
// The harness's own shot is the floor panel up over the docked pair.
// FAB_DOCK_SHOTS also saves dock.png, the dock just opened from the ring. The
// script throws where the dock does not name the main view or still carries
// a picker, or where the bar is taller than 26px.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_DOCK_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const disc = page.locator('[data-fab-wrap] > [role=button]');
  await disc.click();
  await page.waitForSelector('[data-fab-radial-item="page:Dock below"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(300);
  await page.click('[data-fab-radial-item="page:Dock below"]');
  await page.waitForSelector('[data-dock-pane] [data-dock-label]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(1200);
  const head = await page.evaluate(() => {
    const h = document.querySelector('[data-dock-head]');
    const shell = Alpine.$data(document.querySelector('[data-dock-pane]'));
    return { label: h.querySelector('[data-dock-label]').textContent.trim(), view: shell.view, dock: shell.dock,
             picker: !!h.querySelector('select'), buttons: [...h.querySelectorAll('button')].map(b => b.getAttribute('aria-label')),
             height: Math.round(h.getBoundingClientRect().height) };
  });
  console.log('dock head:', JSON.stringify(head));
  if (head.picker) throw new Error('the dock header still carries a picker');
  if (head.dock !== head.view) throw new Error('the ring docked ' + head.dock + ', not the view showing, ' + head.view);
  if (!head.label) throw new Error('the dock header names nothing');
  await shot('dock.png');
  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor('front'));
  await page.waitForSelector('[data-fab-bottom-head]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(800);
  const bar = await page.evaluate(() => {
    const h = document.querySelector('[data-fab-bottom-head]').getBoundingClientRect();
    const pill = document.querySelector('[data-fab-bottom-tabs] [role="tab"]');
    const hit = pill ? getComputedStyle(pill, '::before') : null;
    return { height: Math.round(h.height), pill: pill ? Math.round(pill.getBoundingClientRect().height) : 0,
             pillHit: hit ? Math.round(pill.getBoundingClientRect().height - 2 * parseFloat(hit.top)) : 0 };
  });
  console.log('floor bar:', JSON.stringify(bar));
  if (bar.height > 26) throw new Error('the floor bar is ' + bar.height + 'px tall');
  await shot('floor.png');
}
