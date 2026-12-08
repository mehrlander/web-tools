// The tap ring at the launcher's home: four 30px circles opening up and to
// the left, the disc 24px in from the corner (owner, 2026-12-07: "focused top
// and left; then we could move the fab back a little more into the corner",
// then smaller circles, closer and spread wider). The floor panel's circle
// sits flush with the disc's bottom and the pad's with its right.
//
//   FAB_RING_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-ring-home.mjs
//
// The script throws where the disc slid to open the ring, a circle leaves the
// window, a circle reaches past the disc's right or bottom edge, or the end
// circles are not flush with those edges. FAB_RING_SHOTS saves
// ring.png.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_RING_SHOTS || '';
  const disc = page.locator('[data-fab-wrap] > [role=button]');
  const at = () => page.evaluate(() => { const r = document.querySelector('[data-fab-wrap] > [role=button]').getBoundingClientRect();
    return { right: Math.round(innerWidth - r.right), bottom: Math.round(innerHeight - r.bottom), cx: r.left + r.width / 2, cy: r.top + r.height / 2,
             r: r.right, b: r.bottom }; });
  const home = await at();
  await disc.click();
  await page.waitForSelector('[data-fab-radial-item="floor"]', { state: 'visible', timeout: 5000 });
  await page.waitForTimeout(500);
  const open = await at();
  const circles = await page.evaluate(() => [...document.querySelectorAll('[data-fab-radial-item]')].map(b => {
    const r = b.getBoundingClientRect();
    return { key: b.dataset.fabRadialItem, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: r.right, b: r.bottom, size: Math.round(r.width),
             inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight };
  }));
  console.log('home:', JSON.stringify(home), 'circles:', circles.map(c => c.key + (c.inside ? '' : '(out)')).join(' '));
  if (home.right !== 24 || home.bottom !== 24) throw new Error('the disc is not 24px in: ' + JSON.stringify(home));
  if (open.cx !== home.cx || open.cy !== home.cy) throw new Error('the disc slid to open the ring');
  for (const c of circles) {
    if (!c.inside) throw new Error(c.key + ' leaves the window');
    if (c.r > home.r + 1 || c.b > home.b + 1) throw new Error(c.key + ' reaches past the disc\'s right or bottom');
    if (c.size !== 30) throw new Error(c.key + ' is ' + c.size + 'px, not 30');
  }
  const by = Object.fromEntries(circles.map(c => [c.key, c]));
  if (Math.abs(by.floor.b - home.b) > 1) throw new Error('the floor circle is not flush with the disc\'s bottom');
  if (Math.abs(by.pad.r - home.r) > 1) throw new Error('the pad circle is not flush with the disc\'s right');
  if (dir) await page.screenshot({ path: path.join(dir, 'ring.png') });
}
