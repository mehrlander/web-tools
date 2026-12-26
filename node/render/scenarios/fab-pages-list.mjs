// The floor panel's New page, one row per change (PAGES_BODY in
// lib/kits/fab-new.js): the open pull requests and those merged in
// the last two weeks, newest change first, in recency bands, each its PR's
// one-line "What this PR does" with its state (an open branch's PR number, or
// main with the merge date), footprints where the PR has a walkthrough and a
// diff mark where it has none, and under it a pill per page or app view it
// changed, coloured by kind. Every PR is a row, one with no page and no
// walkthrough included. No documents: renderables only.
//
//   FAB_PAGES_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-pages-list.mjs
//   FAB_PAGES_SHOTS=<dir> npm run shot -- app/index.html --width 1280 --height 800 \
//     --script node/render/scenarios/fab-pages-list.mjs
//
// The harness has no token, so the page would read nothing: this sets sample
// open pull requests (the activity cache's openPRs shape) and merged changes
// (the shape _mergedLoad builds from the search) spread over today,
// yesterday, this week and earlier, with one page changed on a branch and on
// main, a view, a page no headline cites, another repo's page with its tone, a
// document an open PR changed (which must not list), walkthroughs, one
// merged PR that changed six views, and one with no page and no walkthrough. Then it taps the Map view's pill and
// checks that the app routed to it without a reload, the panel stayed up on
// its page, and Back returned. FAB_PAGES_SHOTS saves list.png and tapped.png.
// The script throws where a band is missing, a change makes more than one
// row, a PR is left out, a document lists, the walkthrough or diff marks are
// wrong, the page scrolls
// sideways, or the tap reloads, closes the panel or does not go back.
//
// test:browser: app/index.html --width 390 --height 844 --touch

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../../repo-root.mjs';
import { fabParts } from '../fab-parts.mjs';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data*="fab()"]');
    return el && el._x_dataStack && window.Alpine && window.__app;
  }, null, { timeout: 30000 });
  await fabParts(page);
  // The branch's kit, over whatever copy the page's build carries.
  await page.addScriptTag({ content: readFileSync(path.join(repoRoot, 'lib/kits/recent-renders.js'), 'utf8') });
  const dir = process.env.FAB_PAGES_SHOTS || '';
  const out = await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    window.__noReload = 1;
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const now = new Date(), sinceMidnight = (now - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 3600000;
    const guide = (line) => '[//]: # (guide)\n\n## What this PR does\n\n' + line + '\n[//]: # (/guide)\n';
    const pr = (number, h, pages, extra = {}) => ({ number, head: 'claude/sample-' + number, title: 'PR ' + number,
      body: guide('PR ' + number + ': what this branch makes possible, in one sentence.'),
      updatedAt: ago(h), draft: true, sessions: [], pages, ...extra });
    d.loadRecent = async () => {}; d.loadNews = async () => {}; d.loadCalls = async () => {};
    d.loadTopics = async () => {}; d.loadStanding = async () => {}; d._tonesFill = async () => {};
    d._repoTone = async () => '';
    d.recentError = ''; d.recentLoading = false; d.recentAt = Date.now();
    d.newsError = ''; d.newsLoading = false; d.newsAt = Date.now();
    d._hubTitles = { 'pages/branch.html': 'Branch', 'pages/standing.html': 'Standing sessions' };
    d._recentRepos = {
      'mehrlander/web-tools': { openPRs: [
        pr(1931, Math.min(0.3, sinceMidnight / 2), ['pages/standing.html']),
        pr(1929, Math.min(1.5, sinceMidnight * 0.8), ['app/index.html']),
        pr(1925, sinceMidnight + 60, ['pages/branch.html']),
      ], branchPRs: [{ number: 1918, state: 'merged', updatedAt: ago(sinceMidnight + 3) }] },
      'mehrlander/budget-drs': { openPRs: [pr(52, sinceMidnight + 5, ['cem/x.html'])] },
    };
    d._recentFiles = {
      ['mehrlander/web-tools#1931@' + d._recentRepos['mehrlander/web-tools'].openPRs[0].updatedAt]: ['pages/standing.html', 'docs/fab.md'],
    };
    d.repoTones = { 'mehrlander/budget-drs': 'emerald' };
    d.newsList = [
      { key: 'headline W/map', date: '2026-12-07', line: 'The Map view names the program each document answers to.', prs: ['mehrlander/web-tools#1918'] },
      { key: 'headline W/docs', date: '2026-12-04', line: 'A Docs view in the header lists every document and marks those with edits waiting for approval.', prs: ['mehrlander/web-tools#1860'] },
      { key: 'headline W/digest', date: '2026-12-03', line: 'A progress digest by `day`.', prs: ['mehrlander/web-tools-private#262'] },
    ];
    d.repoTitles = { 'mehrlander/budget-drs': { 'app/view/app.html': 'Budget DRS' } };
    d.landed = { merged: { at: Date.now(), loading: false, error: '', unread: [], older: 0, rows: [
      { pr: 'mehrlander/web-tools#1918', repo: 'mehrlander/web-tools', number: 1918, at: ago(sinceMidnight + 3), walk: '',
        summary: 'The Map view names the program each document answers to.',
        targets: [{ id: 'view:map', kind: 'view', label: 'Map', url: 'https://mehrlander.github.io/web-tools/app/?view=map', title: 'The Map view of the app' }] },
      { pr: 'mehrlander/web-tools#1950', repo: 'mehrlander/web-tools', number: 1950, at: ago(sinceMidnight + 6),
        walk: 'https://mehrlander.github.io/web-tools/app/?view=research#look=res1',
        summary: 'The Activity group gains a Research pill (?view=research) that lists research runs beside their sources.',
        targets: ['branches', 'sessions', 'state', 'research', 'probe', 'files'].map(k => ({ id: 'view:' + k, kind: 'view',
          label: k[0].toUpperCase() + k.slice(1), url: 'https://mehrlander.github.io/web-tools/app/?view=' + k, title: 'The ' + k + ' view of the app' })) },
      { pr: 'mehrlander/web-tools#1922', repo: 'mehrlander/web-tools', number: 1922, at: ago(sinceMidnight + 30),
        walk: 'https://mehrlander.github.io/web-tools/pages/index.html#look=idx1', summary: 'The pages index groups its cards by purpose.',
        targets: [{ id: 'page:pages/index.html', kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/index.html', title: 'pages/index.html' }] },
      { pr: 'mehrlander/web-tools#1860', repo: 'mehrlander/web-tools', number: 1860, at: ago(sinceMidnight + 80), walk: '',
        targets: [{ id: 'view:docs', kind: 'view', label: 'Docs', url: 'https://mehrlander.github.io/web-tools/app/?view=docs', title: 'The Docs view of the app' },
                  { id: 'page:pages/branch.html', kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/branch.html', title: 'pages/branch.html' }] },
      { pr: 'mehrlander/budget-drs#48', repo: 'mehrlander/budget-drs', number: 48, at: ago(sinceMidnight + 24 * 9), walk: '',
        targets: [{ id: 'app:mehrlander/budget-drs:app/view/app.html', kind: 'app', repo: 'mehrlander/budget-drs', path: 'app/view/app.html', title: 'budget-drs' }] },
      { pr: 'mehrlander/web-tools-private#262', repo: 'mehrlander/web-tools-private', number: 262, at: ago(sinceMidnight + 24 * 4),
        walk: 'https://mehrlander.github.io/web-tools/pages/branch.html#look=digest1', targets: [] },
      { pr: 'mehrlander/web-tools#1750', repo: 'mehrlander/web-tools', number: 1750, at: ago(sinceMidnight + 24 * 5), walk: '', targets: [] },
    ] } };
    d.recentPlans = {}; d._recentPlan().catch(() => {});
    d.openFloor('new');
    await new Promise(r => setTimeout(r, 900));
    const el = document.querySelector('[data-fab-floor-page="new"]');
    return { bands: d.pageBands.map(b => b.key + ':' + b.rows.length),
             rows: document.querySelectorAll('[data-fab-floor-page="new"] [data-fab-page-row]').length,
             branch: d.pageItems.filter(r => r.path === 'pages/branch.html').map(r => r.state + '#' + r.number),
             bare: d.pageRows.filter(r => !r.items.length && !r.walk).map(r => r.id),
             diffs: [...el.querySelectorAll('[data-fab-page-diff]')].filter(e => getComputedStyle(e).display !== 'none').length,
             docs: d.pageItems.filter(r => r.kind === 'doc').length,
             walks: d.pageRows.filter(r => r.walk).length,
             shown: [...el.querySelectorAll('[data-fab-page-walk]')].filter(e => getComputedStyle(e).display !== 'none').length,
             wide: (() => { const r = [...el.querySelectorAll('[data-fab-page-row]')].find(e => e.dataset.key === 'main:mehrlander/web-tools#1950');
                            return r ? r.querySelectorAll('[data-fab-page-pill]').length : -1; })(),
             summaries: [...el.querySelectorAll('[data-fab-page-line="summary"]')].length,
             pills: [...el.querySelectorAll('[data-fab-page-pill]')].map(p => p.textContent.trim()),
             sideways: el ? el.scrollWidth - el.clientWidth : -1 };
  });
  console.log('pages list:', JSON.stringify(out));
  for (const k of ['today', 'yesterday', 'week', 'earlier']) if (!out.bands.some(b => b.startsWith(k + ':'))) throw new Error('no ' + k + ' band: ' + out.bands.join());
  if (out.branch.join() !== 'open#1925,main#1860') throw new Error('pages/branch.html, on a branch and on main, lists as ' + out.branch.join());
  if (out.wide !== 6) throw new Error('the PR that changed six views draws ' + out.wide + ' pills in its one row');
  if (out.bare.join() !== 'mehrlander/web-tools#1750') throw new Error('expected #1750, with no page and no walkthrough, as a row of its own, got ' + out.bare.join());
  if (out.rows !== 11) throw new Error('expected a row per pull request, 11, got ' + out.rows);
  if (out.diffs !== out.rows - out.walks) throw new Error('expected a diff mark on each of the ' + (out.rows - out.walks) + ' rows with no walkthrough, got ' + out.diffs);
  if (out.docs) throw new Error('New lists ' + out.docs + ' document rows; renderables only');
  if (out.walks !== 3) throw new Error('expected three rows with a walkthrough, got ' + out.walks);
  if (out.sideways > 1) throw new Error('the New page scrolls sideways by ' + out.sideways + 'px');
  if (dir) await page.screenshot({ path: path.join(dir, 'list.png') });

  // A tap on the Map view's pill: the app routes in place, the panel stays.
  const before = await page.evaluate(() => location.search);
  await page.locator('[data-fab-floor-page="new"] [data-fab-page-pill]', { hasText: /^\s*Map\s*$/ }).click();
  await page.waitForTimeout(1200);
  const after = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { search: location.search, kept: window.__noReload === 1, bottom: d.bottom, view: window.__app.view };
  });
  console.log('pages tap:', JSON.stringify(after));
  if (!/[?&]view=map\b/.test(after.search)) throw new Error('the tap did not route to the Map view: ' + after.search);
  if (!after.kept) throw new Error('the tap reloaded the app');
  if (after.bottom !== 'new') throw new Error('the floor panel left its page: ' + after.bottom);
  if (dir) await page.screenshot({ path: path.join(dir, 'tapped.png') });
  await page.goBack();
  await page.waitForTimeout(1000);
  const back = await page.evaluate(() => ({ search: location.search, kept: window.__noReload === 1, view: window.__app.view }));
  console.log('pages back:', JSON.stringify(back));
  if (back.search !== before) throw new Error('Back did not return: ' + back.search + ' (was ' + before + ')');
  if (!back.kept) throw new Error('Back reloaded the app');
}
