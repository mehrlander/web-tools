// The matter docket and the matter view, on the real store: matters/,
// doc-holds/, doc-releases/ and the Words docket CSV, read from the
// web-tools-private checkout beside this one through a placeholder token, as
// inquiry-page.mjs reads its records.
//
//   npm run shot -- app/index.html --script node/render/scenarios/matter-docket.mjs --measure
//   npm run shot -- pages/matter.html --hash "id=app-footer-option-e8noi4" \
//     --script node/render/scenarios/matter-docket.mjs --measure
//
// On the app it opens the floor panel's Matters tab; on matter.html it waits
// for the matter's edits. Either way it prints one line:
//
//   matter-docket cold: first-draw-ms=<n> rows=<n> groups=<n> api=<n> blobs=<n>
//
// first-draw-ms is performance.now() when the first row (the docket) or the
// edits section (the page) is in the DOM, counted from the reload; blobs
// counts the git blob reads among the api reads.
//
// SCROLL=<ready|blocked|stale> on the app scrolls the docket to that section.
// OPEN=<matter id> on the app taps that row, which shows the matter on the
// page above the panel, and prints the address and frames it then holds.
// TIP=<docs|holds|waits> taps the first such mark and prints the panel-tip's
// rows.
// Each run reads twice: cold (IndexedDB's blob caches deleted first) and
// warm (a second reload over what the cold read cached). api counts only the
// reads of web-tools-private, so the rest of the app's start does not blur it.
const once = async (page, label) => {
  const reqs = [];
  const on = (r) => { const u = r.url(); if (u.startsWith('https://api.github.com/') && u.includes('web-tools-private')) reqs.push(u); };
  page.on('request', on);
  await page.reload({ waitUntil: 'domcontentloaded' });
  const app = /\/app\//.test(page.url());
  let sel;
  if (app) {
    await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data*="fab()"]') && Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor, null, { timeout: 30000 });
    await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor('matters'));
    sel = '[data-fab-matter]';
  } else sel = '[data-part="edits"]';
  await page.waitForSelector(sel, { timeout: 30000 }).catch(() => {});
  const at = await page.evaluate(() => Math.round(performance.now()));
  await page.waitForTimeout(2500);
  page.off('request', on);
  const shape = await page.evaluate(() => ({
    rows: document.querySelectorAll('[data-fab-matter], [data-part="doc"]').length,
    groups: document.querySelectorAll('[data-fab-matter-group]').length,
  }));
  console.log(`matter-docket ${label}: first-draw-ms=${at} rows=${shape.rows} groups=${shape.groups} api=${reqs.length} blobs=${reqs.filter((u) => /\/git\/blobs\//.test(u)).length}`);
  return app;
};

export default async (page) => {
  await page.evaluate(async () => {
    try { localStorage.setItem('ghToken', 'local-preview'); } catch {}
    for (const d of (await indexedDB.databases?.()) || []) await new Promise((r) => { const q = indexedDB.deleteDatabase(d.name); q.onsuccess = q.onerror = q.onblocked = r; });
  });
  await once(page, 'cold');
  const app = await once(page, 'warm');
  if (app && process.env.SCROLL) {
    await page.evaluate((k) => document.querySelector(`[data-fab-matters-section="${k}"]`)?.scrollIntoView({ block: 'start' }), process.env.SCROLL);
    await page.waitForTimeout(400);
  }
  if (app && process.env.OPEN) {
    await page.click(`[data-fab-matter="${process.env.OPEN}"] [data-fab-matter-link]`).catch(() => {});
    await page.waitForTimeout(6000);
    console.log('matter-docket open: ' + JSON.stringify(await page.evaluate(() => ({ address: location.href.replace(/^.*?\?/, '?'),
      frames: [...document.querySelectorAll('iframe')].map((f) => (f.src || '').replace(/^.*\/web-tools\//, '')).filter(Boolean) }))));
  }
  if (app && process.env.TIP) {
    const sel = `[data-fab-matter-${process.env.TIP === 'holds' ? 'holds' : process.env.TIP === 'waits' ? 'waits' : 'docs-list'}]:visible`;
    await page.locator(sel).first().scrollIntoViewIfNeeded().catch(() => {});
    await page.waitForTimeout(400);
    await page.click(`[data-fab-matter-${process.env.TIP === 'holds' ? 'holds' : process.env.TIP === 'waits' ? 'waits' : 'docs-list'}]:visible`).catch((e) => console.log('tip: ' + e.message));
    await page.waitForTimeout(600);
    console.log('matter-docket tip: ' + JSON.stringify(await page.evaluate(() => [...document.querySelectorAll('[data-fab-matters-tip] [data-part="tip-row"]')].map((a) => a.textContent.trim().replace(/\s+/g, ' ')))));
  }
};
