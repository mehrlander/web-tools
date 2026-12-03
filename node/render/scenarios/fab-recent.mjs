// The FAB bottom panel's Recent tab, populated from fixtures, with no token.
//
//   npm run shot -- app/index.html --script node/render/scenarios/fab-recent.mjs
//   npm run shot -- app/index.html --script node/render/scenarios/fab-recent.mjs --width 390 --touch
//
// The tab's two GitHub reads are answered by page.route, so the component's
// own GH chain runs unmodified: the activity cache (state/activity.json in
// web-tools-private) from fixtures/recent-activity.json, a trimmed capture with
// its push times shifted so the newest is 25 minutes old, and each PR's file
// list from fixtures/recent-pull-files.json (an empty list for a PR it does not
// name). The token is a placeholder the routes never check.
//
// RECENT_TAP=<n> taps row n after the shot's rows draw and prints where the
// tap went: `recent-tap: <address>`, the location after an in-app route.
import { readFileSync } from 'node:fs';

const fx = (f) => JSON.parse(readFileSync(new URL('../fixtures/' + f, import.meta.url), 'utf8'));

export default async (page) => {
  const activity = fx('recent-activity.json');
  const files = fx('recent-pull-files.json');
  const dates = Object.values(activity.repos).flatMap(e => e.openPRs.map(p => Date.parse(p.updatedAt)));
  const shift = Date.now() - 25 * 60e3 - Math.max(...dates);
  for (const e of Object.values(activity.repos)) {
    for (const p of e.openPRs) p.updatedAt = new Date(Date.parse(p.updatedAt) + shift).toISOString().replace(/\.\d+Z$/, 'Z');
  }
  const body = JSON.stringify(activity);

  await page.route(/api\.github\.com\/repos\/mehrlander\/web-tools-private\/contents\/state\/activity\.json/, (route) => {
    const raw = /vnd\.github\.raw/.test(route.request().headers().accept || '');
    route.fulfill(raw
      ? { status: 200, contentType: 'application/vnd.github.raw; charset=utf-8', body }
      : { status: 200, contentType: 'application/json; charset=utf-8',
          body: JSON.stringify({ sha: 'fixture', size: body.length, encoding: 'base64', content: Buffer.from(body).toString('base64') }) });
  });
  await page.route(/api\.github\.com\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/, (route) => {
    const [, repo, n] = /repos\/([^/]+\/[^/]+)\/pulls\/(\d+)\/files/.exec(route.request().url());
    route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify(files[repo + '#' + n] || []) });
  });

  await page.waitForFunction(() => document.querySelector('[x-data^="fab("]') && window.Alpine, null, { timeout: 15000 });
  await page.evaluate(() => {
    try { localStorage.setItem('ghToken', 'FIXTURE'); } catch (e) {}
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    d.openBottom('recent');
  });
  await page.waitForFunction(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    return d.recentAt || d.recentError;
  }, null, { timeout: 15000 });
  const state = await page.evaluate(() => {
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
    return { error: d.recentError, rows: d.recentRows.map(r => r.repo.split('/').pop() + '#' + r.number + ' ' + r.path) };
  });
  console.log('recent-rows: ' + JSON.stringify(state));
  await page.waitForTimeout(400);

  const tap = process.env.RECENT_TAP;
  if (tap != null && tap !== '') {
    await page.evaluate(async (i) => {
      const d = window.Alpine.$data(document.querySelector('[x-data^="fab("]'));
      await d.openRecentRow(d.recentRows[+i]);
    }, tap);
    await page.waitForTimeout(1500);
    console.log('recent-tap: ' + await page.evaluate(() => location.pathname + location.search + location.hash));
  }
};
