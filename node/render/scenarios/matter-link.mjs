// A matter's link in the app (?view=inquiries&floor=matters&floor.matter=<id>,
// kits/matters.js page): the matter over the view, the docket behind it.
//
//   SHOT_NO_LIVE_API=1 MATTER=<id> [SECOND=<id>] [MATTER_SHOTS=<dir>] \
//     npm run shot -- app/index.html --script node/render/scenarios/matter-link.mjs --width 390 --height 844 --touch
//
// Cold: IndexedDB's caches are deleted, then the link is loaded. It prints
// when the matter's view first draws and when the docket's first row does,
// in ms from the navigation, with the private-store reads by then; the
// matter must not wait on the docket. Then Close (the matter off, the
// docket's address, the row ringed and in view), a tap on the row and Back
// (the same), and a second matter by a tap and Close. Each step prints the
// address and what shows; MATTER_SHOTS saves open-<width>.png (the cold
// matter) and closed-<width>.png (the list after Close).
import path from 'node:path';

export default async (page) => {
  const id = process.env.MATTER, second = process.env.SECOND || '';
  if (!id) throw new Error('MATTER=<id> names the matter to link');
  const dir = process.env.MATTER_SHOTS || '';
  const w = page.viewportSize()?.width || 0;
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name + '-' + w + '.png') }); };
  const state = async (label) => console.log('matter-link ' + label + ': ' + JSON.stringify(await page.evaluate(() => {
    const o = document.querySelector('[data-fab-matter-overlay]');
    const shown = !!o && getComputedStyle(o).display !== 'none';
    const ring = document.querySelector('[data-fab-matter][aria-current="true"]');
    const r = ring?.getBoundingClientRect();
    return { address: location.search, overlay: shown ? (o.querySelector('[data-fab-matter-brief]')?.dataset.fabMatterBrief || 'empty') : '',
             rect: shown ? [Math.round(o.getBoundingClientRect().top), Math.round(o.getBoundingClientRect().bottom)] : null,
             ringed: ring?.dataset.fabMatter || '', inView: !!r && r.top >= 0 && r.bottom <= innerHeight, history: history.length };
  })));

  await page.evaluate(async () => {
    try { localStorage.setItem('ghToken', 'local-preview'); } catch {}
    for (const d of (await indexedDB.databases?.()) || []) await new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = r; });
  });
  const reqs = [];
  page.on('request', (r) => { const u = r.url(); if (u.startsWith('https://api.github.com/') && u.includes('web-tools-private')) reqs.push(u); });
  const base = page.url().replace(/[?#].*$/, '');
  await page.goto(base + '?view=inquiries&floor=matters&floor.matter=' + encodeURIComponent(id), { waitUntil: 'domcontentloaded' });
  const t = await page.evaluate(() => new Promise((done) => {
    const out = {};
    const look = () => {
      if (!out.matter && document.querySelector('[data-fab-matter-overlay] [data-part="matter-page"]')) out.matter = Math.round(performance.now());
      if (!out.docket && document.querySelector('[data-fab-matter]')) out.docket = Math.round(performance.now());
      if (out.matter && out.docket) return done(out);
      if (performance.now() > 60000) return done(out);
      setTimeout(look, 50);
    };
    look();
  }));
  console.log(`matter-link cold: matter-ms=${t.matter} docket-ms=${t.docket} api=${reqs.length}`);
  await page.waitForTimeout(1500);
  await state('cold');
  await shot('open');

  await page.click('[data-fab-matter-overlay] [data-part="matter"] [data-part="close"]');
  await page.waitForTimeout(1200);
  await state('after Close');
  await shot('closed');

  await page.click(`[data-fab-matter="${id}"] [data-fab-matter-link]`);
  await page.waitForTimeout(1500);
  await state('tap');
  await page.goBack();
  await page.waitForTimeout(1500);
  await state('after Back');

  if (second) {
    await page.locator(`[data-fab-matter="${second}"] [data-fab-matter-link]`).scrollIntoViewIfNeeded().catch(() => {});
    await page.click(`[data-fab-matter="${second}"] [data-fab-matter-link]`);
    await page.waitForTimeout(2500);
    await state('second');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1200);
    await state('after Escape');
  }
};
