// The floor panel's Standing page with a seeded list. The page reads
// state/sessions.json in web-tools-private, which needs a token and a
// checkout beside this one; this scenario seeds standingList instead, so
// the rows, their closing states and the two-column grid render offline.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-standing-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-standing-page.mjs
//
// The script throws where the page shows no row.
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const at = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const row = (icon, name, state, line, h, short) => ({ id: 'session_' + short, icon, name, program: name.toLowerCase(), short, day: '', state, ended: at(h), branches: [],
      last: { line } });
    const seed = [
      row('📰', 'Content', 'look', '👁️‍🗨️ Have a look: the Standing tab in two columns, with the count and the head gone.', 0.4, 'a1b2c3d4'),
      row('🧪', 'Testing', 'choice', '⚖️ Choice needed: keep the browser-free suite, or add one Playwright smoke? Recommended: keep it browser-free, because CI installs no browser.', 2, 'b2c3d4e5'),
      row('🔍', 'Search', 'ready', '🟢 Ready to merge: the finds index reads the new hit kinds.', 5, 'c3d4e5f6'),
      row('🧭', 'Sessions', 'pending', '🟡 Pending: the survey waits on the crawl at 22:00.', 7, 'd4e5f6a7'),
      row('🛠️', 'Code', 'ready', '🟢 Ready to continue: the Traffic list bounds its own scroll next.', 9, 'e5f6a7b8'),
      row('📚', 'Docs', 'needs', '🛵 Needs you: approve the held wording for docs/fab.md.', 20, 'f6a7b8c9'),
      row('🎨', 'Design', 'standby', '⚪ Standing by: nothing asked since the palette landed.', 30, 'a7b8c9d0'),
      row('🗂️', 'Registries', 'merged', '🟣 Merged: registries.csv gains the snag column.', 50, 'b8c9d0e1'),
      row('🌐', 'Network', 'attention', '🟠 Attention: the proxy refuses raw.githubusercontent.com on the crawl host.', 70, 'c9d0e1f2'),
      row('🧹', 'Upkeep', 'clean', '⚫ Clean exit: the stale branches are closed.', 120, 'd0e1f2a3'),
    ];
    d._savedToken = () => 'stand-in';
    d.standingAt = Date.now(); d.standingError = ''; d.standingList = seed;
    d.openFloor('standing');
    window.__standingSeed = seed;
  });
  // The page mounts after openFloor returns; a list set before then is not
  // seen by its x-for, so set it again once the page is there.
  await page.waitForSelector('[data-fab-standing-list]', { state: 'attached', timeout: 15000 });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d.standingAt = Date.now(); d.standingError = ''; d.standingList = [...window.__standingSeed];
  });
  await page.waitForSelector('[data-fab-floor-page="standing"] [data-fab-front-session]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="standing"]');
    const list = p.querySelector('[data-fab-standing-list]');
    return { rows: p.querySelectorAll('[data-fab-front-session]').length, cols: getComputedStyle(list).gridTemplateColumns.split(' ').length,
      listScrolls: list.scrollHeight > list.clientHeight, pageScrolls: p.scrollHeight > p.clientHeight };
  });
  console.log('standing:', JSON.stringify(seen));
  if (!seen.rows) throw new Error('the Standing page: ' + JSON.stringify(seen));
}
