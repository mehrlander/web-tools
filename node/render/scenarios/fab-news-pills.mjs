// The floor panel's New page with its pills, and a pill tapped, at phone width.
//
//   FAB_NEWS_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-news-pills.mjs
//
// The harness has no token, so the page would read nothing: this sets sample
// headlines and their pills (the shape _newsTargetsLoad builds) and the route
// manifest's real view URLs. FAB_NEWS_SHOTS saves page.png (the rows and their
// pills: app views light blue, a page neutral, another repo's app in its
// tone), tapped.png (a view pill tapped: the view above, the panel and the
// launcher where they were) and back.png (Back: the view before). The script
// throws where the page shows a pull request number or an acknowledgement
// control, where the tap reloads the page or puts the panel away, or where Back
// does not return.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_NEWS_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    window.__noReload = true;
    const H = (id, program, date, line) => ({ id, program, date, line, prs: [], week: '2026-W49', from: '2026-11-30', to: '2026-12-06', key: 'headline 2026-W49/' + id });
    d.loadNews = async () => {};
    d.newsError = ''; d.newsLoading = false; d.newsAt = Date.now();
    d.newsList = [
      H('docs-view', 'content', '2026-12-06', 'A Docs view in the header lists every document and marks those with edits waiting for approval.'),
      H('floor-panel', 'content', '2026-12-06', 'A panel along the bottom of the window shows Calls, Topics, Renders and Standing, and you swipe between them.'),
      H('budget-cem', 'domain', '2026-12-04', 'The budget app opens a CEM view of each decision package.'),
    ];
    if (!window.Headlines) await d._selfLoad('kits/headlines.js', () => !!window.Headlines);
    const view = (key, label) => ({ id: 'view:' + key, kind: 'view', label, url: 'https://mehrlander.github.io/web-tools/app/?view=' + key, title: 'The ' + label + ' view of the app' });
    d.newsTargets = {
      'headline 2026-W49/docs-view': [view('docs', 'Docs'), view('calls', 'Calls')],
      'headline 2026-W49/floor-panel': [{ id: 'page:standing', kind: 'page', label: 'Standing sessions', repo: 'mehrlander/web-tools', path: 'pages/standing.html', title: 'pages/standing.html' }, view('map', 'Map')],
      'headline 2026-W49/budget-cem': [{ id: 'app:b', kind: 'app', label: 'budget-drs · cem', repo: 'mehrlander/budget-drs', path: 'cem/index.html', tone: 'emerald', title: 'mehrlander/budget-drs: cem/index.html' }],
    };
    d.openFloor('new');
  });
  await page.waitForSelector('[data-fab-news-pill]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(700);
  const seen = await page.evaluate(() => {
    const p = document.querySelector('[data-fab-floor-page="new"]');
    return { pills: [...p.querySelectorAll('[data-fab-news-pill]')].map(a => a.dataset.fabNewsPill + ':' + a.textContent.trim()),
             prNumbers: /#\d{3}/.test(p.textContent), ack: p.querySelectorAll('[data-fab-news-ack], [data-fab-news-all], [data-fab-news-head]').length,
             view: new URLSearchParams(location.search).get('view') || '' };
  });
  console.log('news page:', JSON.stringify(seen));
  if (seen.prNumbers || seen.ack) throw new Error('the page still shows pull request numbers or acknowledgement: ' + JSON.stringify(seen));
  await shot('page.png');

  const before = seen.view;
  await page.click('[data-fab-news-pill="view"]:has-text("Map")');
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => ({ view: new URLSearchParams(location.search).get('view') || '', marker: !!window.__noReload,
    bottom: Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottom }));
  console.log('tapped Map:', JSON.stringify(after));
  if (after.view !== 'map') throw new Error('the tap did not open the Map view: ' + JSON.stringify(after));
  if (!after.marker) throw new Error('the tap reloaded the page');
  if (after.bottom !== 'new') throw new Error('the floor panel did not stay on New');
  await shot('tapped.png');

  await page.goBack();
  await page.waitForTimeout(1200);
  const back = await page.evaluate(() => ({ view: new URLSearchParams(location.search).get('view') || '', marker: !!window.__noReload }));
  console.log('back:', JSON.stringify(back), 'before:', before);
  if (back.view !== before || !back.marker) throw new Error('Back did not return to the view before without a reload: ' + JSON.stringify(back));
  await shot('back.png');
}
