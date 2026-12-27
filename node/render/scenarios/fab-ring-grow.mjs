// The FAB's ring grown by a held drag (the owner, 2026-12-20): a long press,
// then travel up with the press still held, at the disc's home and with the
// disc moved to the top left. Real pointer gestures throughout.
//
//   FAB_GROW_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --script node/render/scenarios/fab-ring-grow.mjs
//
// For each place (home, top-left) it saves <place>-ring.png (grown a little,
// still the ring), <place>-labels.png (the labelled column) and
// <place>-full.png (the largest column, at the top of the travel), each taken
// with the press still held, then <place>-kept.png after the release. The
// travel for each step is read from FabRing.ringRate, so a press with less
// room above it than RING_TRAVEL reaches the largest ring near the window's
// top. It throws where an item leaves the window, two items overlap, the
// stage or size read is not the one the travel should reach, or a veil or
// grid from the retired third stage is drawn.
//
// test:browser: app/index.html --width 390 --height 844

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[data-fab-wrap] > [role=button]', { timeout: 20000 });
  const dir = process.env.FAB_GROW_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const fab = 'Alpine.$data(document.querySelector(\'[x-data*="fab()"]\'))';
  const read = () => page.evaluate(`(() => { const d = ${fab}; 
    return { radial: d.radial, stage: d.ringStage, g: d.ringG, half: d.ringHalf, veil: !!document.querySelector('[data-fab-ring-veil]'),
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
    // The wrapper's home sits above the page's footer, so the offsets above
    // can leave the disc off the top; step it to 8px in from the corner.
    if (place === 'top-left') {
      const r = await page.locator('[data-fab-wrap]').boundingBox();
      await page.evaluate(`(() => { const d = ${fab}; d.x += ${8 - r.x}; d.y += ${8 - r.y}; })()`);
      await page.waitForTimeout(500);
    }
    const c = await disc();
    await page.mouse.move(c.x, c.y);
    await page.mouse.down();
    await page.waitForTimeout(900);
    const rate = await page.evaluate(`FabRing.ringRate(${c.y}, 0, innerHeight).up`);
    console.log(place, 'press at y', Math.round(c.y), 'whole range over', Math.round(rate), 'px');
    const steps = [[0.25, 0, 'ring'], [0.75, 1, 'labels'], [1, 1, 'full']];
    let y = c.y;
    for (const [g, want, name] of steps) {
      // A few px past the mark, so rounding of the pointer's px cannot fall short.
      const to = c.y - (g * rate + (g === 1 ? 4 : 1));
      for (let k = 1; k <= 6; k++) await page.mouse.move(c.x, y + (to - y) * k / 6);
      y = to;
      await page.waitForTimeout(450);
      const s = await read();
      check(s, want, `${place} ${name}`);
      if (s.veil) throw new Error(`${place} ${name}: a veil is drawn`);
      if (name === 'full' && (s.g !== 1 || s.half !== 28)) throw new Error(`${place} full: g ${s.g}, half ${s.half}`);
      await shot(`${place}-${name}.png`);
    }
    await page.mouse.move(c.x, c.y - 0.75 * rate, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(450);
    const kept = await read();
    if (!kept.radial) throw new Error(place + ': the release put the ring away');
    check(kept, 1, `${place} kept`);
    await shot(`${place}-kept.png`);
  }
  await page.evaluate(`(() => { const d = ${fab}; d.closeRadial(); try { localStorage.removeItem('fab:ring'); } catch (e) {} })()`);
}
