// Drive the FAB's floor panel through the ways into it: the ring's floor
// panel circle, then Peek and the probe from the panel's footer, and the Notes tab from the long-press Note
// row's page aim. FAB_SHOT picks where it stops: ring, peek, probe, all (Peek,
// then Probe) or notes (default; 'comment', its name before 2026-12-06, still
// works). Every probe or notes run checks that the panel runs to the window's
// right edge, with the launcher drawn over it, above the panel's layer and
// clear of the panel's header controls.
//
//   FAB_SHOT=probe npm run shot -- pages/index.html --script node/render/scenarios/fab-bottom-tabs.mjs
// The panel runs to the edge; the launcher is drawn over it and must not
// cover the controls at the right end of the panel's header.
async function checkGutter(page) {
  const r = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-bottom]').getBoundingClientRect();
    const l = document.querySelector('[data-fab-wrap]').getBoundingClientRect();
    const head = document.querySelector('[data-fab-bottom-head]').getBoundingClientRect();
    const zl = +getComputedStyle(document.querySelector('[data-fab-wrap]')).zIndex;
    const zp = +getComputedStyle(document.querySelector('[data-fab-bottom-viewport]')).zIndex;
    return { right: Math.round(p.right), vw: innerWidth, above: zl > zp, covers: l.top < head.bottom && l.bottom > head.top && l.left < head.right };
  });
  if (r.right !== r.vw) throw new Error(`fab-bottom-tabs: the panel's right edge is ${r.right}, expected the window's ${r.vw}`);
  if (!r.above) throw new Error('fab-bottom-tabs: the launcher is not above the panel');
  if (r.covers) throw new Error('fab-bottom-tabs: the launcher covers the panel header\'s controls');
  console.log('fab-bottom-tabs edge:', JSON.stringify(r));
}

export default async (page) => {
  let stop = process.env.FAB_SHOT || 'notes';
  if (stop === 'comment') stop = 'notes';
  await page.waitForSelector('[data-fab-wrap] [role="button"]', { timeout: 20000 });
  const disc = page.locator('[data-fab-wrap] [role="button"]').first();
  const ring = async () => {
    await disc.click();
    await page.waitForSelector('[data-fab-radial-item="floor"]', { state: 'visible', timeout: 5000 });
    await page.waitForTimeout(400);
  };
  // The panel's footer holds Peek and the probe; the ring's floor circle opens it.
  // The panel slides up, so its footer takes taps only once it has risen.
  const footer = async (sel) => {
    const up = await page.evaluate(() => !!Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottom);
    if (!up) { await ring(); await page.click('[data-fab-radial-item="floor"]'); await page.waitForTimeout(1200); }
    await tap(sel);
  };
  const tap = async (sel) => { await page.click(sel); await page.waitForTimeout(600); };
  if (stop === 'ring') { await ring(); return; }
  if (stop === 'peek') {
    await footer('[data-fab-bottom-peek]');
    const box = await page.locator('h1, h2, main').first().boundingBox();
    if (box) await page.mouse.click(box.x + 20, box.y + 10);
    await page.waitForTimeout(500);
    return;
  }
  if (stop === 'probe' || stop === 'all') {
    if (stop === 'all') await footer('[data-fab-bottom-peek]');
    await footer('[data-fab-bottom-probe]');
    await page.waitForSelector('[data-fab-probe-host] #wt-probe', { timeout: 8000 });
    await page.mouse.move(200, 200); await page.mouse.move(260, 240);
    await page.waitForTimeout(400);
    await checkGutter(page);
    return;
  }
  await disc.click({ button: 'right' });
  await page.waitForSelector('[x-show="fabMenu"] [aria-label="Note the page"]', { state: 'visible', timeout: 5000 });
  await tap('[x-show="fabMenu"] [aria-label="Note the page"]');
  await page.waitForSelector('[data-fab-bottom] [data-fab-note-ta]', { state: 'visible', timeout: 5000 });
  await page.fill('[data-fab-bottom] [data-fab-note-ta]', 'The header wraps at phone width; the second button drops below the first.');
  await page.waitForTimeout(300);
  await checkGutter(page);
};
