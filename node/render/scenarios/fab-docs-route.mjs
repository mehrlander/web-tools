// A Markdown row on the floor panel's New page opens in the Docs view
// (lib/alpineComponents/fab.js, _planOf and _docsItemOf), not the file view:
// ?view=docs&item=<call id> for a document a documentation user call holds,
// ?view=docs&item=doc:owner/repo:path for any other the Docs view lists.
//
//   FAB_DOCS_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-docs-route.mjs
//
// The harness has no token, so this sets the Docs view's list as the panel
// would read it (_docsIdx), one open pull request on docs/docs that changes
// docs/fab.md (held by a call) and docs/APP.md (listed, not held), and one
// merged pull request that changed docs/CONVERSATION.md (listed). The open
// branch's unheld docs/APP.md must plan the file view at its branch. It taps
// the merged docs/CONVERSATION.md row and checks that the app routed to the
// Docs view, read only, in place, with no reload, the panel still up, and
// that Back returned. HELD=1 taps the held docs/fab.md row instead.
// FAB_DOCS_SHOTS saves list.png and docs.png.

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../../repo-root.mjs';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data*="fab()"]');
    return el && el._x_dataStack && window.Alpine && window.__app;
  }, null, { timeout: 30000 });
  // The branch's kit, over whatever copy the page's build carries.
  await page.addScriptTag({ content: readFileSync(path.join(repoRoot, 'lib/kits/recent-renders.js'), 'utf8') });
  const dir = process.env.FAB_DOCS_SHOTS || '';
  const held = process.env.HELD === '1';
  const out = await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    window.__noReload = 1;
    const at = new Date(Date.now() - 600000).toISOString();
    d.loadRecent = async () => {}; d.loadNews = async () => {}; d.loadCalls = async () => {};
    d.loadTopics = async () => {}; d.loadStanding = async () => {}; d._labelsFill = async () => {};
    d._docsRouteLoad = async () => d._docsIdx;
    d.recentError = ''; d.recentAt = Date.now(); d.mergedAt = Date.now();
    d.mergedChanges = [{ pr: 'mehrlander/web-tools#1900', repo: 'mehrlander/web-tools', number: 1900, walk: '',
      at: new Date(Date.now() - 3 * 3600000).toISOString(),
      targets: [{ id: 'doc:mehrlander/web-tools:docs/CONVERSATION.md', kind: 'doc', repo: 'mehrlander/web-tools', path: 'docs/CONVERSATION.md' }] }];
    d._recentRepos = { 'mehrlander/web-tools': { openPRs: [{ number: 1930, head: 'docs/docs', title: 'Docs held: docs',
      updatedAt: at, sessions: [], pages: [] }] } };
    d._recentFiles = { ['mehrlander/web-tools#1930@' + at]: ['docs/fab.md', 'docs/APP.md'] };
    d._docsIdx = { held: new Map([['mehrlander/web-tools:docs/fab.md', '8263d4f0-fab-new-page-search']]),
                   listed: new Set(['mehrlander/web-tools:docs/fab.md', 'mehrlander/web-tools:docs/APP.md', 'mehrlander/web-tools:docs/CONVERSATION.md']) };
    d._docsIdxAt = Date.now();
    d.recentPlans = {}; d._recentBuild(); await d._recentPlan();
    d.openFloor('new');
    await new Promise(r => setTimeout(r, 900));
    const plans = {};
    for (const r of d.pageRows) plans[r.state + ':' + r.path] = (await d._planOf({ key: r.key, repo: r.repo, branch: r.branch, path: r.path })).open;
    return { plans };
  });
  console.log('docs route plans:', JSON.stringify(out));
  const want = { 'open:docs/fab.md': 'docs', 'open:docs/APP.md': 'file', 'main:docs/CONVERSATION.md': 'docs' };
  for (const [k, v] of Object.entries(want)) if (out.plans[k] !== v) throw new Error(k + ' plans ' + out.plans[k] + ', not ' + v);
  if (dir) await page.screenshot({ path: path.join(dir, 'list.png') });
  const before = await page.evaluate(() => location.search);
  const tap = held ? 'docs/fab.md' : 'docs/CONVERSATION.md';
  await page.locator('[data-fab-floor-page="new"] [data-fab-page-pill]', { hasText: new RegExp('^\\s*' + tap.replace('.', '\\.') + '\\s*$') }).click();
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { search: decodeURIComponent(location.search), kept: window.__noReload === 1, bottom: d.bottom, view: window.__app.view,
             files: !!document.querySelector('[data-view="files"]:not([hidden])') };
  });
  console.log('docs route tap:', JSON.stringify(after));
  const item = held ? '8263d4f0-fab-new-page-search' : 'doc:mehrlander/web-tools:docs/CONVERSATION.md';
  if (after.view !== 'docs' || !after.search.includes('item=' + item)) throw new Error('the tap did not open the Docs view at ' + item + ': ' + JSON.stringify(after));
  if (!after.kept) throw new Error('the tap reloaded the app');
  if (after.bottom !== 'new') throw new Error('the floor panel left its page: ' + after.bottom);
  if (dir) await page.screenshot({ path: path.join(dir, 'docs.png') });
  await page.goBack();
  await page.waitForTimeout(1200);
  const back = await page.evaluate(() => ({ search: location.search, kept: window.__noReload === 1, view: window.__app.view }));
  console.log('docs route back:', JSON.stringify(back));
  if (back.search !== before) throw new Error('Back did not return: ' + back.search + ' (was ' + before + ')');
  if (!back.kept) throw new Error('Back reloaded the app');
}
