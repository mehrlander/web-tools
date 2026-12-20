// The FAB's ring grown by a held drag (the owner, 2026-12-20): a long press,
// then travel up with the press still held, at the disc's home and with the
// disc moved to the top left. Real pointer gestures throughout.
//
//   FAB_GROW_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --script node/render/scenarios/fab-ring-grow.mjs
//
// For each place (home, top-left) it saves <place>-ring.png (grown a little,
// still the ring), <place>-labels.png (the labelled column) and
// <place>-grid.png (the buttons in the middle of the page), each taken with
// the press still held, then <place>-kept.png after the release. It throws
// where an item leaves the window, two items overlap, the stage read is not
// the one the travel should reach, or the veil behind the grid shows at any
// other stage.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_GROW_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const fab = 'Alpine.$data(document.querySelector(\'[x-data*="fab()"]\'))';
  const read = () => page.evaluate(`(() => { const d = ${fab}; const v = document.querySelector('[data-fab-ring-veil]');
    return { radial: d.radial, stage: d.ringStage, g: d.ringG, veil: !!v && getComputedStyle(v).display !== 'none',
    items: [...document.querySelectorAll('[data-fab-radial-item]')].map(b => { const r = b.getBoundingClientRect();
      const l = b.querySelector('[data-fab-radial-label]'); const lr = l && l.offsetParent ? l.getBoundingClientRect() : null;
      const box = lr ? { l: Math.min(r.left, lr.left), r: Math.max(r.right, lr.right), t: r.top, b: r.bottom } : { l: r.left, r: r.right, t: r.top, b: r.bottom };
      return { key: b.dataset.fabRadialItem, ...box }; }) }; })()`);
  const check = (s, want, label) => {
    if (s.stage !== want) throw new Error(`${label}: stage ${s.stage}, wanted ${want}`);
    const W = page.viewportSize().width, H = page.viewportSize().height;
    for (const i of s.items) if (i.l < 0 || i.t < 0 || i.r > W || i.b > H) throw new Error(`${label}: ${i.key} leaves the window ${JSON.stringify(i)}`);
    for (let a = 0; a < s.items.length; a++) for (let b = a + 1; b < s.items.length; b++) {
      const p = s.items[a], q = s.items[b];
      // Circles (stage 0) by their centres, labelled items by their boxes.
      const hit = s.stage === 0
        ? Math.hypot((p.l + p.r - q.l - q.r) / 2, (p.t + p.b - q.t - q.b) / 2) < (p.r - p.l) - 1
        : p.l < q.r - 1 && q.l < p.r - 1 && p.t < q.b - 1 && q.t < p.b - 1;
      if (hit) throw new Error(`${label}: ${p.key} and ${q.key} overlap`);
    }
    console.log(label, 'stage', s.stage, 'g', s.g.toFixed(2), s.items.length, 'items in the window');
  };
  const disc = async () => {
    const r = await page.locator('[data-fab-wrap] > [role=button]').boundingBox();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  };
  await page.evaluate(() => { try { localStorage.removeItem('fab:ring'); } catch (e) {} });
  for (const place of ['home', 'top-left']) {
    await page.evaluate(`(() => { const d = ${fab}; d.closeRadial(); if (d.open) d.close(); d.closeFloor(); try { localStorage.removeItem('fab:ring'); } catch (e) {}
      if (${place === 'top-left'}) { d.x = -(innerWidth - d.HOME - 56) + 8; d.y = -(innerHeight - d.HOME - 56) + 8; } else { d.x = 0; d.y = 0; } })()`);
    await page.waitForTimeout(500);
    const c = await disc();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.waitForTimeout(900);
    const steps = [[40, 0, 'ring'], [90, 1, 'labels'], [170, 2, 'grid']];
    let y = c.y;
    for (const [up, want, name] of steps) {
      const to = c.y - up;
      for (let k = 1; k <= 6; k++) await page.mouse.move(c.x, y + (to - y) * k / 6);
      y = to;
      await page.waitForTimeout(450);
      const s = await read();
      check(s, want, `${place} ${name}`);
      if (s.veil !== (want === 2)) throw new Error(`${place} ${name}: the veil is ${s.veil ? 'shown' : 'hidden'}`);
      await shot(`${place}-${name}.png`);
    }
    await page.mouse.move(c.x, c.y - 100, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    const kept = await read();
    if (!kept.radial) throw new Error(place + ': the release put the ring away');
    check(kept, 1, `${place} kept`);
    await shot(`${place}-kept.png`);
  }
  await page.evaluate(`(() => { const d = ${fab}; d.closeRadial(); try { localStorage.removeItem('fab:ring'); } catch (e) {} })()`);
}
