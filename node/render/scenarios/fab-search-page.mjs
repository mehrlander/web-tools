// The floor panel's Search page: SEARCH_GROUP's pill (default files) on
// SEARCH_Q (default "floor"), run through the page's own calls. cdn.mjs
// answers the registry's file index and content index from the
// web-tools-private checkout beside this one; the token is a stand-in, since
// nothing reaches GitHub. With SEARCH_OPEN=1 the first Markdown hit is then
// opened, so the shot shows it in the page area above the panel. With
// SEARCH_REPO the Files group is scoped to that repo (and SEARCH_PATH to a
// folder), so an empty SEARCH_Q shows the folder listing. With FINDER=1 the
// sidebar's find box is focused empty instead, so the shot shows its dropdown
// of the search groups.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-search-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-search-page.mjs
//
// The script throws where the page shows no hit.
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  const env = process.env;
  const q = env.SEARCH_Q ?? 'floor', group = env.SEARCH_GROUP || 'files';
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  if (env.FINDER) {
    await page.evaluate(() => { window.__app.drawer = true; window.__app.sidebarOpen = true; });
    await page.waitForTimeout(400);
    await page.focus('#quick-find-input');
    await page.waitForSelector('#quick-find-results button', { state: 'visible', timeout: 10000 });
    await page.waitForTimeout(400);
    const rows = await page.evaluate(() => [...document.querySelectorAll('#quick-find-results [role="option"]')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
    console.log('finder:', JSON.stringify(rows));
    if (!rows.length) throw new Error('the finder showed no group');
    return;
  }
  await page.evaluate(async ({ q, group, repo, path }) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    window.TOKEN = window.TOKEN || 'stand-in';
    await d.floorSearchOpen({ q, group, repo, path });
    d.bottomPct = Math.max(d.bottomPct, 55);
  }, { q, group, repo: env.SEARCH_REPO || '', path: env.SEARCH_PATH || '' });
  await page.waitForSelector('[data-fab-search-hit]', { state: 'visible', timeout: 30000 });
  if (env.SEARCH_OPEN) {
    const opened = await page.evaluate(() => {
      const rows = [...document.querySelectorAll('[data-fab-search-hit]')];
      const row = rows.find(r => /\.md$/.test(r.dataset.key)) || rows[0];
      row.querySelector('button').click();
      return row.dataset.key;
    });
    console.log('opened:', opened);
    await page.waitForTimeout(2500);
  }
  await page.waitForTimeout(1200);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="search"]');
    return { hits: p.querySelectorAll('[data-fab-search-hit]').length, note: p.querySelector('[data-fab-search-note]')?.textContent || '',
      covers: p.querySelector('[data-fab-search-covers]')?.textContent || '',
      matches: [...p.querySelectorAll('[data-fab-search-match]')].map(e => e.textContent).filter(Boolean).slice(0, 8),
      url: location.search };
  });
  console.log('search:', JSON.stringify(seen));
  if (!seen.hits) throw new Error('the Search page: ' + JSON.stringify(seen));
}
