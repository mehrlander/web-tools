// The floor panel's Calls page: the open user calls, and under them the
// documentation calls released in the last 14 days (lib/alpineComponents/
// fab.js, releasedCalls), one group per repo, each closed until tapped
// (releasedGroups). A documentation call opens its document (callGo):
// an open call in the Docs view's held reader (?view=docs&item=<call id>), a
// released call in the Docs view on main (?view=docs&item=doc:owner/repo:path)
// where the Docs view lists the document, else the file view at main.
//
//   FAB_DOCS_SHOTS=<dir> npm run shot -- app/index.html --width 390 --height 844 \
//     --touch --script node/render/scenarios/fab-docs-route.mjs
//
// The harness has no token, so this sets the calls as kits/user-calls.js
// returns them (one open documentation call, one decision, two released
// documentation calls, and one replaced, which must not list) and the Docs
// view's list as the panel reads it (_docsIdx). It taps the released
// docs/APP.md call, after opening its repo's group, and checks that the app
// routed to the Docs view in place, with no reload, the panel still up on
// Calls, and that Back returned. HELD=1 taps the open call instead.
// FAB_DOCS_SHOTS saves calls.png (the groups closed), group.png (web-tools's
// group open) and docs.png.

import path from 'node:path';
import { readFileSync } from 'node:fs';
import { repoRoot } from '../../repo-root.mjs';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data*="fab()"]');
    return el && el._x_dataStack && window.Alpine && window.__app;
  }, null, { timeout: 30000 });
  // The branch's kits, over whatever copies the page's build carries.
  for (const k of ['lib/kits/recent-renders.js', 'lib/kits/watch-feed.js'])
    await page.addScriptTag({ content: readFileSync(path.join(repoRoot, k), 'utf8') });
  const dir = process.env.FAB_DOCS_SHOTS || '';
  const held = process.env.HELD === '1';
  const out = await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    window.__noReload = 1;
    // No token in the harness: a private read the Docs view makes would send
    // the app to its sign-in page (routeAuthFail), which a reader with a token
    // never meets. Held here so the shot shows the Docs view.
    window.__app.routeAuthFail = () => {};
    const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
    d.loadRecent = async () => {}; d.loadNews = async () => {}; d.loadCalls = async () => {}; d.loadPages = async () => {};
    d.loadTopics = async () => {}; d.loadStanding = async () => {};
    d._docsRouteLoad = async () => d._docsIdx;
    const calls = [
      { id: '8263d4f0-fab-new-page-search', kind: 'documentation', open: true, created: ago(2), session: '8263d4f0',
        question: 'Describe New as one list of pages, merged PRs found by search?', file: 'mehrlander/web-tools@docs/docs:docs/fab.md' },
      { id: 'a1b2c3d4-tracker-verdict', kind: 'decision', open: true, created: ago(30), session: 'a1b2c3d4',
        question: 'Keep the tracker board as one file per lane?', file: '' },
      { id: '52f9a2a1-app-record-keys', kind: 'documentation', open: false, created: ago(80), session: '52f9a2a1',
        question: 'Name where older record links live?', file: 'mehrlander/web-tools@docs/docs:docs/APP.md',
        closed: { at: ago(20), answer: 'Applied' } },
      { id: '39b6c9ca-discovery-readme', kind: 'documentation', open: false, created: ago(200), session: '39b6c9ca',
        question: 'Move the discovery README with programs/?', file: 'mehrlander/web-tools-private@claude/docs/programs:programs/discovery/README.md',
        closed: { at: ago(60), answer: 'Landed' } },
      { id: '11aa22bb-standing-readme', kind: 'documentation', open: false, created: ago(120), session: '11aa22bb',
        question: 'Say what a standing session is in the standing README?', file: 'mehrlander/web-tools@docs/pages:pages/README.md',
        closed: { at: ago(40), answer: 'Approved' } },
      { id: '33cc44dd-home-plan', kind: 'documentation', open: false, created: ago(150), session: '33cc44dd',
        question: 'Keep the home plan to one page?', file: 'mehrlander/home@claude/docs/projects:projects/plan.md',
        closed: { at: ago(100), answer: 'Take' } },
      { id: 'ffff0000-old-wording', kind: 'documentation', open: false, created: ago(90), session: 'ffff0000',
        question: 'Replaced wording?', file: 'mehrlander/web-tools@docs/docs:docs/fab.md', closed: { at: ago(10), answer: 'Replaced' } },
    ];
    d.callsError = ''; d.callsLoading = false; d.callsAt = Date.now();
    d.callRows = window.WatchFeed.openCalls(calls);
    d.callsAll = calls;
    d._docsIdx = { held: new Map([['mehrlander/web-tools:docs/fab.md', '8263d4f0-fab-new-page-search']]),
                   listed: new Set(['mehrlander/web-tools:docs/fab.md', 'mehrlander/web-tools:docs/APP.md']) };
    d._docsIdxAt = Date.now();
    d.openFloor('calls');
    await new Promise(r => setTimeout(r, 900));
    const el = document.querySelector('[data-fab-floor-page="calls"]');
    return { sections: [...el.querySelectorAll('[data-fab-call-section]')].map(s => s.dataset.fabCallSection + ':' + s.querySelectorAll('[data-fab-call-row]').length),
             groups: [...el.querySelectorAll('details[data-fab-released-repo]')].map(g => g.dataset.fabReleasedRepo.split('/').pop() + ':' + g.querySelectorAll('[data-fab-call-row]').length + (g.open ? ':open' : '')),
             released: d.releasedCalls.map(r => r.id), sideways: el.scrollWidth - el.clientWidth };
  });
  console.log('calls:', JSON.stringify(out));
  if (out.sections.join() !== 'open:2,released:4') throw new Error('Calls sections: ' + out.sections.join());
  if (out.groups.join() !== 'web-tools:2,web-tools-private:1,home:1') throw new Error('released groups: ' + out.groups.join());
  if (out.released.includes('ffff0000-old-wording')) throw new Error('a replaced call lists as released');
  if (out.sideways > 1) throw new Error('the Calls page scrolls sideways by ' + out.sideways + 'px');
  if (dir) await page.screenshot({ path: path.join(dir, 'calls.png') });
  const before = await page.evaluate(() => location.search);
  if (!held) {
    await page.locator('details[data-fab-released-repo="mehrlander/web-tools"] > summary').click();
    await page.waitForTimeout(400);
    if (dir) await page.screenshot({ path: path.join(dir, 'group.png') });
  }
  const tap = held ? '[data-fab-call-section="open"] [data-fab-call-row] a:not([aria-label="Session"])' : 'details[data-fab-released-repo="mehrlander/web-tools"] [data-fab-call-row] a:not([aria-label="Session"])';
  await page.locator(tap).first().click();
  await page.waitForTimeout(2500);
  const after = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { search: decodeURIComponent(location.search), kept: window.__noReload === 1, bottom: d.bottom, view: window.__app.view };
  });
  console.log('calls tap:', JSON.stringify(after));
  const item = held ? '8263d4f0-fab-new-page-search' : 'doc:mehrlander/web-tools:docs/APP.md';
  if (after.view !== 'docs' || !after.search.includes('item=' + item)) throw new Error('the tap did not open the Docs view at ' + item + ': ' + JSON.stringify(after));
  if (!after.kept) throw new Error('the tap reloaded the app');
  if (after.bottom !== 'calls') throw new Error('the floor panel left Calls: ' + after.bottom);
  if (dir) await page.screenshot({ path: path.join(dir, 'docs.png') });
  await page.goBack();
  await page.waitForTimeout(1200);
  const back = await page.evaluate(() => ({ search: location.search, kept: window.__noReload === 1, view: window.__app.view }));
  console.log('calls back:', JSON.stringify(back));
  if (back.search !== before) throw new Error('Back did not return: ' + back.search + ' (was ' + before + ')');
  if (!back.kept) throw new Error('Back reloaded the app');
}
