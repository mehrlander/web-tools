// The floor panel's Search page, run through its own call (EstateSearch.files).
// cdn.mjs answers the registry's file index and content index from the
// web-tools-private checkout beside this one; the token is a stand-in, since
// nothing reaches GitHub. With SEARCH_OPEN=1 the first Markdown hit is then
// opened, so the shot shows it in the page area above the panel.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-search-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-search-page.mjs
//
// SEARCH_Q sets the query (default "floor") and SEARCH_MODE the lane. The
// script throws where the page shows no hit.

export default async function (page) {
  const q = process.env.SEARCH_Q || 'floor', mode = process.env.SEARCH_MODE || 'names';
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(({ q, mode }) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    d.openFloor('search');
    d.floorSearchMode = mode;
    d.floorSearchQ = q;
    d.floorSearchRun();
  }, { q, mode });
  await page.waitForSelector('[data-fab-search-hit]', { state: 'visible', timeout: 20000 });
  if (process.env.SEARCH_OPEN) {
    const opened = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-fab-search-hit]')];
      const row = rows.find(r => /\.md$/.test(r.dataset.key)) || rows[0];
      row.querySelector('button').click();
      return row.dataset.key;
    });
    console.log('opened:', opened);
    await page.waitForTimeout(2500);
  }
  await page.waitForTimeout(600);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="search"]');
    return { hits: p.querySelectorAll('[data-fab-search-hit]').length, note: p.querySelector('[data-fab-search-note]')?.textContent || '',
      count: p.querySelector('[data-fab-search-hit]') ? p.closest('[data-fab-bottom]')?.querySelector('[data-fab-search-list]')?.children.length : 0,
      url: location.search };
  });
  console.log('search:', JSON.stringify(seen));
  if (!seen.hits) throw new Error('the Search page: ' + JSON.stringify(seen));
}
