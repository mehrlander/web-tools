// test:browser: app/index.html --query view=docs --width 390 --height 844 --touch
// The launcher's home, the dock's header and the floor panel's bar, as a
// reader meets them: a hold at home opens the ring with no slide sideways (fab.js,
// HOME), the long-press menu carries no Dock row (since 2026-12-08), a dock
// opened by its address (?dock=recent&dockat=below) has a header that names
// it and offers a close and nothing else, and the floor panel's dark bar is
// the thinner one of 2026-12-06.
//
//   FAB_DOCK_SHOTS=<dir> npm run shot -- app/index.html --query view=docs \
//     --width 390 --height 844 --touch --script node/render/scenarios/app-dock-head.mjs
//
// The harness's own shot is the floor panel up over the docked pair.
// FAB_DOCK_SHOTS also saves ring-home.png (the ring opened at home), menu.png
// (the long-press menu) and dock.png (the dock opened by its address). The
// script throws where the disc slides at home or sits in a bop zone, where the
// menu or the ring still offers to dock, where the dock repeats the main view
// or still carries a picker, or where the bar is taller than 26px.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_DOCK_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const disc = page.locator('[data-fab-wrap] > [role=button]');
  const fab = () => page.evaluate(() => { const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const r = document.querySelector('[data-fab-wrap] > [role=button]').getBoundingClientRect();
    return { x: d.x, y: d.y, right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom) }; });
  const home = await fab();
  if (home.right < 16 + 1 || home.bottom < 16 + 1) throw new Error('the disc at home sits in a bop zone: ' + JSON.stringify(home));
  const box = await disc.boundingBox();
  const hold = await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).LONG_PRESS);
  const press = async () => {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(hold + 150);
    await page.mouse.up();
  };
  await press();
  await page.waitForSelector('[data-fab-radial-item="floor"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(400);
  const opened = await fab();
  const ring = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')].map(b => b.getBoundingClientRect())
    .every(r => r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight));
  console.log('home:', JSON.stringify(home), 'ring open:', JSON.stringify(opened), 'inside:', ring);
  // The app's footer stands at the foot of the window, so the disc steps up to
  // keep its lowest circle clear of it, and never sideways.
  const foot = await page.evaluate(() => document.querySelector('[data-fab-bottom-head]').getBoundingClientRect().top
    - Math.max(...[...document.querySelectorAll('[data-fab-radial-item]')].map(b => b.getBoundingClientRect().bottom)));
  if (opened.x !== home.x || opened.y > home.y) throw new Error('the disc slid at home: ' + JSON.stringify({ home, opened }));
  if (foot < 0) throw new Error('a ring circle covers the footer by ' + -foot + 'px');
  if (!ring) throw new Error('a ring circle leaves the window at home');
  await shot('ring-home.png');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(600);
  const closed = await fab();
  if (closed.x !== home.x || closed.y !== home.y) throw new Error('the disc did not return home: ' + JSON.stringify({ home, closed }));
  // Raised again, the ring still offers no docking.
  await press();
  await page.waitForTimeout(600);
  if (await page.locator('button[aria-label^="Dock"], button[aria-label="Undock"]').count()) throw new Error('the long-press menu still offers to dock');
  if (await page.locator('[data-fab-radial-item^="page:Dock"]').count()) throw new Error('a Dock circle is still on the ring');
  await shot('menu.png');
  await page.keyboard.press('Escape');
  // The dock by its address: the same shell, the New page docked below.
  await page.evaluate(() => {
    const shell = Alpine.$data(document.querySelector('[data-dock-pane]'));
    shell.readDockParams(new URLSearchParams('dock=recent&dockat=below'));
  });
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
  if (head.dock === head.view) throw new Error('the dock repeats the main view, ' + head.view);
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
