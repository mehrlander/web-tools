// The FAB's tap ring, its edge bops and the shortened long-press menu, at
// phone width. Real pointer gestures throughout, since what these shots are
// for is what a finger gets: a tap, a drag held against an edge, a hold.
//
//   npm run shot -- app/index.html --width 390 --touch \
//     --script node/render/scenarios/fab-radial.mjs
//
// The harness's own shot is the ring. FAB_RADIAL_SHOTS=<dir> also saves
// bop-bottom.png and bop-right.png (each taken mid-drag, the finger still down)
// and menu.png. The script logs what each state read, and throws where a
// state did not arrive.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_RADIAL_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const state = () => page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { radial: d.radial, open: d.open, bottom: d.bottom, fabMenu: d.fabMenu, bopAim: d.bopAim, x: d.x, y: d.y };
  });
  const disc = async () => {
    const r = await page.locator('[data-fab-wrap] > [role=button]').boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  const reset = () => page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d.closeRadial(); d.fabMenu = false; if (d.open) d.close(); d.closeFloor(); d.x = 0; d.y = 0;
  }).then(() => page.waitForTimeout(400));
  const { width: W, height: H } = page.viewportSize();

  // 1. Bottom bop: lift the disc to the middle, then push it against the
  //    bottom edge and hold, the finger still down.
  let c = await disc();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(W / 2, H / 2, { steps: 8 });
  await page.mouse.move(W / 2, H + 40, { steps: 8 });
  await page.waitForTimeout(600);
  const bottom = await state();
  await shot('bop-bottom.png');
  await page.mouse.up();
  await page.waitForTimeout(400);
  const afterBottom = await state();
  console.log('bop bottom, held:', JSON.stringify(bottom), 'released:', JSON.stringify(afterBottom));
  if (!bottom.bottom) throw new Error('the bottom bop did not open the floor panel');
  await reset();

  // 2. Right bop, from the middle of the window against the right edge.
  c = await disc();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.mouse.move(W / 2, H / 2, { steps: 8 });
  await page.mouse.move(W + 40, H / 2, { steps: 8 });
  await page.waitForTimeout(600);
  const right = await state();
  await shot('bop-right.png');
  await page.mouse.up();
  await page.waitForTimeout(400);
  console.log('bop right, held:', JSON.stringify(right));
  if (!right.open) throw new Error('the right bop did not open the sidebar');
  await reset();

  // 3. The long press, held past LONG_PRESS.
  c = await disc();
  await page.mouse.move(c.x, c.y);
  await page.mouse.down();
  await page.waitForTimeout(1000);
  await page.mouse.up();
  await page.waitForTimeout(400);
  const menu = await page.evaluate(() => [...document.querySelectorAll('[x-show="fabMenu"] > button span, [x-show="fabMenu"] > a span, [x-show="fabMenu"] > div > span, [x-show="fabMenu"] [data-fab-page-row] span')]
    .filter(s => s.offsetParent).map(s => s.textContent.trim()).filter(Boolean));
  console.log('long-press rows:', JSON.stringify(menu));
  if (!(await state()).fabMenu) throw new Error('the long press did not raise the menu');
  await shot('menu.png');
  await reset();

  // 4. The ring: one tap. Left up for the harness's own shot.
  c = await disc();
  await page.mouse.click(c.x, c.y);
  await page.waitForTimeout(500);
  const ring = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')]
    .map(b => { const r = b.getBoundingClientRect(); return `${b.dataset.fabRadialItem}@${Math.round(r.x)},${Math.round(r.y)}`; }));
  console.log('ring:', JSON.stringify(await state()), JSON.stringify(ring));
  if (!(await state()).radial) throw new Error('a tap did not open the ring');
  await shot('ring.png');
}
