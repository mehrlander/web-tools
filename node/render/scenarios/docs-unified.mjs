// docs-unified: the Docs view's one list (2026-12-06), on docs-held-doc.mjs's
// user calls. DOCS_MODE picks the state shown:
//   held  (default) the list as it opens: Held picked, the first call selected
//   all   Held off: every document, held ones first
//   doc   an unheld document selected, read only (docs/APP.md, or the
//         path DOCS_DOC names, such as docs/inbound.md for a wide table)
//   drag  the Repo filter's label (Held's, where no Repo row shows) lifted
//         and held over the list, mid-gesture
//
//   DOCS_MODE=all npm run shot -- app/index.html --script node/render/scenarios/docs-unified.mjs \
//     --out node/.preview/docs-unified-all.png --width 1440 --height 900
import held from './docs-held-doc.mjs';
const MODE = process.env.DOCS_MODE || 'held';
const DOC = process.env.DOCS_DOC || 'docs/APP.md';
export default async (page) => {
  await held(page);
  if (MODE === 'all' || MODE === 'drag') {
    await page.evaluate(() => window.__app.goDocs(undefined, { picks: { held: 'all' } }));
  }
  if (MODE === 'doc') {
    await page.evaluate((doc) => window.__app.goDocs(undefined, { picks: { held: 'all' }, item: 'doc:mehrlander/web-tools:' + doc }), DOC);
    await page.waitForSelector('[data-held-doc-plain] ~ * [data-held-doc-text] > *, [data-waiting-doc-plain] [data-held-doc-text] > *', { timeout: 30000 }).catch(() => {});
  }
  await page.waitForSelector('[data-docs-row][data-held="no"]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
  if (MODE === 'drag') {
    // The Repo row shows only where more than one repo has documents (the
    // crawled index, read from a web-tools-private checkout beside this one);
    // without it the Held row's label is dragged instead.
    await page.waitForSelector('[data-facet-label]', { timeout: 30000 });
    const which = await page.evaluate(() => (document.querySelector('[data-facet-label="repo"]') ? 'repo' : document.querySelector('[data-facet-label]').dataset.facetLabel));
    const label = page.locator('[data-facet-label="' + which + '"]');
    const list = page.locator('[data-waiting-rows]');
    const a = await label.boundingBox(), b = await list.boundingBox();
    if (a && b) {
      const x = a.x + a.width / 2, y = a.y + a.height / 2, tx = b.x + b.width / 2, ty = b.y + Math.min(160, b.height / 2);
      await page.mouse.move(x, y);
      await page.mouse.down();
      for (let i = 1; i <= 12; i++) await page.mouse.move(x + (tx - x) * i / 12, y + (ty - y) * i / 12);
      await page.waitForTimeout(300);
    }
  }
  await page.evaluate((mode) => console.log('DOCS ' + JSON.stringify({ mode, search: location.search,
    rows: document.querySelectorAll('[data-docs-row]').length,
    unheld: document.querySelectorAll('[data-docs-row][data-held="no"]').length,
    filters: [...document.querySelectorAll('[data-docs-filter]')].map((f) => f.dataset.docsFilter),
    plain: !!document.querySelector('[data-waiting-doc-plain] [data-held-doc-text] > *'),
    armed: document.querySelectorAll('[data-pill-armed]').length, over: document.querySelectorAll('[data-pill-over]').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth })), MODE);
};
