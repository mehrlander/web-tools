// The floor panel's Pages list narrowed to one session by its address,
// app/?floor=new&floor.session=<id> (app/index.html readFloorParams, fab.js
// floorAddress): the filter strip with its "All work" clear, then the
// session's changes, open and landed, in recency bands, a pill per page.
//
//   FAB_SESSION_SHOTS=<dir> npm run shot -- app/index.html --width 1280 --height 800 --scale 2 \
//     --query "floor=new&floor.session=01Ug8CXAtTdCAqhzUhcYETSa" --script node/render/scenarios/fab-pages-session.mjs
//   FAB_SESSION_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 --touch --scale 2 \
//     --query "floor=new&floor.session=01Ug8CXAtTdCAqhzUhcYETSa" --script node/render/scenarios/fab-pages-session.mjs
//
// The address opens the panel; the harness has no token, so the page reads
// nothing, and this sets sample open pull requests (the activity cache's
// openPRs shape, one of them another session's) and the session's landed
// changes (the shape _sessionLoad builds). FAB_SESSION_SHOTS saves
// filtered.png. The script throws where the address did not open New
// narrowed, the strip is missing, another session's page lists, the page
// scrolls sideways, or "All work" does not clear the filter and the address.

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../../repo-root.mjs';
import { fabParts } from '../fab-parts.mjs';

const ID = '01Ug8CXAtTdCAqhzUhcYETSa';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data*="fab()"]');
    return el && el._x_dataStack && window.Alpine && window.__app;
  }, null, { timeout: 30000 });
  await fabParts(page);
  await page.addScriptTag({ content: readFileSync(path.join(repoRoot, 'lib/kits/recent-renders.js'), 'utf8') });
  await page.waitForFunction(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).bottom === 'new', null, { timeout: 20000 });
  const dir = process.env.FAB_SESSION_SHOTS || '';
  const out = await page.evaluate(async (ID) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    const now = new Date(), sinceMidnight = (now - new Date(now.getFullYear(), now.getMonth(), now.getDate())) / 3600000;
    const mine = 'https://claude.ai/code/session_' + ID;
    const guide = (line) => '[//]: # (guide)\n\n## What this PR does\n\n' + line + '\n[//]: # (/guide)\n';
    d.loadRecent = async () => {}; d.loadNews = async () => {}; d.loadCalls = async () => {};
    d.loadTopics = async () => {}; d.loadStanding = async () => {}; d._sessionLoad = async () => {};
    d._repoTone = async () => '';
    d.recentError = ''; d.recentLoading = false; d.recentAt = Date.now();
    d.newsError = ''; d.newsLoading = false; d.newsAt = Date.now();
    d.mergedError = ''; d.mergedLoading = false;
    d._hubTitles = { 'pages/branch.html': 'Branch', 'pages/standing.html': 'Standing sessions' };
    d._recentRepos = {
      'mehrlander/web-tools': { openPRs: [
        { number: 1909, head: 'claude/floor-session-filter', title: 'Floor session filter', updatedAt: ago(Math.min(0.4, sinceMidnight / 2)),
          draft: true, sessions: [mine], pages: ['pages/standing.html'],
          body: guide('An address opens the floor panel on one session\'s pages, open or merged.') },
        { number: 1931, head: 'claude/other', title: 'Another session', updatedAt: ago(Math.min(1, sinceMidnight * 0.8)),
          draft: true, sessions: ['https://claude.ai/code/session_01OtherSession000000'], pages: ['pages/branch.html'],
          body: guide('Another session\'s work, which the filter leaves out.') },
      ] },
    };
    d.repoTones = { 'mehrlander/budget-drs': 'emerald' };
    d.repoTitles = { 'mehrlander/budget-drs': { 'app/view/app.html': 'Budget DRS' } };
    d.sessionChanges = [
      { pr: 'mehrlander/web-tools#1905', repo: 'mehrlander/web-tools', number: 1905, at: ago(sinceMidnight + 4),
        walk: 'https://mehrlander.github.io/web-tools/pages/branch.html#look=b1', summary: 'The Branch page reads a merged branch at main.',
        targets: [{ id: 'page:pages/branch.html', kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/branch.html', title: 'pages/branch.html' },
                  { id: 'view:map', kind: 'view', label: 'Map', url: 'https://mehrlander.github.io/web-tools/app/?view=map', title: 'The Map view of the app' }] },
      { pr: 'mehrlander/budget-drs#52', repo: 'mehrlander/budget-drs', number: 52, at: ago(sinceMidnight + 50), walk: '',
        summary: 'The CEM view lists each benchmark beside its source.',
        targets: [{ id: 'app:mehrlander/budget-drs:app/view/app.html', kind: 'app', repo: 'mehrlander/budget-drs', path: 'app/view/app.html', title: 'budget-drs' }] },
    ];
    d.sessionFor = d.pagesSession; d.sessionAt = Date.now();
    d.recentPlans = {}; d._recentPlan().catch(() => {});
    await new Promise(r => setTimeout(r, 900));
    const el = document.querySelector('[data-fab-floor-page="new"]');
    const strip = el && el.querySelector('[data-fab-pages-filter]');
    return { session: d.pagesSession, search: location.search,
             strip: strip ? getComputedStyle(strip).display !== 'none' && strip.textContent.replace(/\s+/g, ' ').trim() : '',
             rows: d.pageItems.map(r => r.state + ':' + (r.path || r.id)),
             sideways: el ? el.scrollWidth - el.clientWidth : -1 };
  }, ID);
  console.log('session pages:', JSON.stringify(out));
  if (out.session !== ID) throw new Error('the address did not narrow the list: ' + out.session);
  if (!new URLSearchParams(out.search).get('floor.session')) throw new Error('the address lost its filter: ' + out.search);
  if (!/One session's work/.test(out.strip || '') || !/All work/.test(out.strip || '')) throw new Error('no filter strip: ' + out.strip);
  if (out.rows.some(r => r.includes('pages/branch.html') && r.startsWith('open'))) throw new Error('another session\'s open page lists');
  if (!out.rows.includes('open:pages/standing.html') || !out.rows.includes('main:pages/branch.html')) throw new Error('rows: ' + out.rows.join());
  if (out.sideways > 1) throw new Error('the Pages list scrolls sideways by ' + out.sideways + 'px');
  if (dir) await page.screenshot({ path: path.join(dir, 'filtered.png') });

  // "All work" clears the filter, and the address with it.
  await page.locator('[data-fab-floor-page="new"] [data-fab-pages-filter-clear]').click();
  await page.waitForTimeout(600);
  const cleared = await page.evaluate(() => ({ session: Alpine.$data(document.querySelector('[x-data*="fab()"]')).pagesSession, search: location.search }));
  console.log('cleared:', JSON.stringify(cleared));
  if (cleared.session) throw new Error('All work left the filter on');
  if (/floor\.session=/.test(cleared.search)) throw new Error('the address kept the filter: ' + cleared.search);
  if (!/[?&]floor=new\b/.test(cleared.search)) throw new Error('the address lost the panel: ' + cleared.search);
}
