// The floor panel's Renders page: a row per changed page, document or data
// file, newest first, in recency bands, with the kind on each row's icon and a
// tick on a file rendered since its branch's last push.
//
//   FAB_RENDERS_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-renders-list.mjs
//
// The harness has no token, so the page would read nothing: this sets sample
// cards (the shape kits/recent-renders.js cards() returns) with pushes spread
// over today, yesterday, this week and earlier, one file on two branches, and
// one card marked seen. FAB_RENDERS_SHOTS saves list.png. The script throws
// where a band is missing, a file repeats, or the page scrolls sideways.

import path from 'node:path';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_RENDERS_SHOTS || '';
  const out = await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const card = (n, repo, h, files, seen = false) => ({ key: repo + '#' + n + '@' + ago(h), repo, number: n, title: 'PR ' + n,
      branch: 'claude/sample-' + n, updatedAt: ago(h), draft: false, session: '', files, more: 0, seen });
    const now = new Date(), sinceMidnight = (now - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 3600000;
    d.loadRecent = async () => {};
    d.recentError = ''; d.recentLoading = false; d.recentAt = Date.now();
    d.recentCards = [
      card(1891, 'mehrlander/web-tools', Math.min(0.3, sinceMidnight / 2), ['pages/floor.html', 'docs/fab.md']),
      card(1888, 'mehrlander/web-tools', Math.min(1.5, sinceMidnight * 0.8), ['app/index.html', 'docs/fab.md'], true),
      card(52, 'mehrlander/budget-drs', sinceMidnight + 5, ['app/view/app.html', 'data/budget.csv']),
      card(1870, 'mehrlander/web-tools', sinceMidnight + 60, ['docs/registries.csv', 'skills/notes/SKILL.md']),
      card(1820, 'mehrlander/web-tools', sinceMidnight + 24 * 9, ['pages/branch.html']),
    ];
    d.openFloor('recent');
    await new Promise(r => setTimeout(r, 900));
    const page = document.querySelector('[data-fab-floor-page="recent"]');
    return { bands: d.recentBands.map(b => b.key + ':' + b.rows.length),
             rows: [...document.querySelectorAll('[data-fab-recent-row]')].length,
             md: d.recentBands.flatMap(b => b.rows).filter(r => r.path === 'docs/fab.md').length,
             sideways: page ? page.scrollWidth - page.clientWidth : -1 };
  });
  console.log('renders list:', JSON.stringify(out));
  for (const k of ['today', 'yesterday', 'week', 'earlier']) if (!out.bands.some(b => b.startsWith(k + ':'))) throw new Error('no ' + k + ' band: ' + out.bands.join());
  if (out.md !== 1) throw new Error('docs/fab.md, changed on two branches, lists ' + out.md + ' times');
  if (out.sideways > 1) throw new Error('the Renders page scrolls sideways by ' + out.sideways + 'px');
  if (dir) await page.screenshot({ path: path.join(dir, 'list.png') });
}
