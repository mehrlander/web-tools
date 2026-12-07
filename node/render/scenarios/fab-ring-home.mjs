// The tap ring at the launcher's home: four circles opening up and to the
// left, the disc 24px in from the corner (owner, 2026-12-07: "focused top and
// left; then we could move the fab back a little more into the corner").
//
//   FAB_RING_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-ring-home.mjs
//
// The script throws where the disc slid to open the ring, a circle leaves the
// window, or a circle opens right of or below the disc. FAB_RING_SHOTS saves
// ring.png.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_RING_SHOTS || '';
  const disc = page.locator('[data-fab-wrap] > [role=button]');
  const at = () => page.evaluate(() => { const r = document.querySelector('[data-fab-wrap] > [role=button]').getBoundingClientRect();
    return { right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; });
  const home = await at();
  await disc.click();
  await page.waitForSelector('[data-fab-radial-item="floor"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
  const open = await at();
  const circles = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')].map(b => {
    const r = b.getBoundingClientRect();
    return { key: b.dataset.fabRadialItem, cx: r.left + r.width / 2, cy: r.top + r.height / 2,
             inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
  }));
  console.log('home:', JSON.stringify(home), 'circles:', circles.map(c => c.key + (c.inside ? '' : '(out)')).join(' '));
  if (home.right !== 24 || home.bottom !== 24) throw new Error('the disc is not 24px in: ' + JSON.stringify(home));
  if (open.cx !== home.cx || open.cy !== home.cy) throw new Error('the disc slid to open the ring');
  for (const c of circles) {
    if (!c.inside) throw new Error(c.key + ' leaves the window');
    if (c.cx > home.cx + 1 || c.cy > home.cy + 1) throw new Error(c.key + ' opens right of or below the disc');
  }
  if (dir) await page.screenshot({ path: path.join(dir, 'ring.png') });
}
