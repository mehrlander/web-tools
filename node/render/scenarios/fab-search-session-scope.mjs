// The floor panel's Sessions group on the Activity view's scope: what Enter
// on that view's Sessions pane hands over (estate.js openSessionResults,
// through the app's goSearch). The script asks the index once for SEARCH_Q
// (default "floor") across every session, then hands the same word over as
// the pane would, scoped to every other session of that answer and named as
// the pane's Day scope on web-tools, so the shot shows the marker, the
// narrowed list and the button that widens it. cdn.mjs answers the
// registry's session index from the web-tools-private checkout beside this
// one; the token is a stand-in. With SCOPE_WIDEN=1 the marker's button is
// tapped, so the shot shows every session again.
//
//   npm run shot -- app/index.html --width 1280 --height 800 --script node/render/scenarios/fab-search-session-scope.mjs
//   npm run shot -- app/index.html --width 390 --height 844 --touch --script node/render/scenarios/fab-search-session-scope.mjs
//
// The script throws where the scoped list is not the scope's sessions.
//
// test:browser: needs=web-tools-private app/index.html --width 1280 --height 800

export default async function (page) {
  const q = process.env.SEARCH_Q || 'floor';
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => !!window.__app, null, { timeout: 20000 });
  const every = await page.evaluate(async (q) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'stand-in';
    window.TOKEN = window.TOKEN || 'stand-in';
    await d.floorSearchOpen({ q, group: 'sessions' });
    return d.floorSearchAll.map(h => h.id);
  }, q);
  if (every.length < 2) throw new Error('the index answered ' + every.length + ' sessions for ' + q);
  const scope = every.filter((_, i) => i % 2 === 0).slice(0, 8);
  await page.evaluate(async ({ q, scope }) => {
    await window.__app.goSearch({ q, mode: 'sessions', origin: 'activity', sessionExtraIds: [],
      sessionIds: scope, sessionScope: { scope: 'day', repo: 'mehrlander/web-tools', state: '', topic: '', list: '' } });
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d.bottomPct = Math.max(d.bottomPct, 55);
  }, { q, scope });
  await page.waitForFunction(() => {
    const m = document.querySelector('[data-fab-search-session-scope]');
    return m && m.offsetParent && document.querySelectorAll('[data-fab-search-hit]').length;
  }, null, { timeout: 30000 });
  if (process.env.SCOPE_WIDEN) {
    await page.click('[data-fab-search-session-widen]');
    await page.waitForFunction((n) => document.querySelectorAll('[data-fab-search-hit]').length > n, scope.length, { timeout: 30000 });
  }
  await page.waitForTimeout(1200);
  const seen = await page.evaluate(() => ({
    hits: [...document.querySelectorAll('[data-fab-search-hit]')].map(el => el.dataset.key.slice(2)),
    marker: document.querySelector('[data-fab-search-session-scope]')?.offsetParent ? document.querySelector('[data-fab-search-session-scope]').textContent.replace(/\s+/g, ' ').trim() : '',
    url: location.search,
  }));
  console.log('scoped:', JSON.stringify({ every: every.length, scope: scope.length, ...seen }));
  if (!process.env.SCOPE_WIDEN && seen.hits.some(id => !scope.includes(id))) throw new Error('a hit outside the scope: ' + JSON.stringify(seen));
}
