// The floor panel's Finds page, read through its own loader. cdn.mjs answers
// the read of web-tools-private lists/finds.json from the checkout beside
// this one, so the page shows that checkout's finds; the token is a stand-in,
// since nothing reaches GitHub.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-finds-page.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-finds-page.mjs
//
// The script throws where the page shows no find, no find shows a hit, or the
// newest find shows no index (F<n>).
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    d.openFloor('finds');
  });
  await page.waitForSelector('[data-fab-find]', { state: 'visible', timeout: 15000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-list="finds"]');
    return { finds: p.querySelectorAll('[data-fab-find]').length, hits: p.querySelectorAll('[data-fab-find-hit]').length,
      first: p.querySelector('[data-fab-find-link]')?.getAttribute('href'), index: p.querySelector('[data-fab-find-n]')?.textContent || '' };
  });
  console.log('finds:', JSON.stringify(seen));
  if (!seen.finds || !seen.hits || !/^F\d+$/.test(seen.index)) throw new Error('the Finds page: ' + JSON.stringify(seen));
}
