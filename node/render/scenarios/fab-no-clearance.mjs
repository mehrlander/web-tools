// The floor panel's New and Topics pages, and the docked view's body, filled
// past the window, so a reader can see whether any of them leaves a band for
// the launcher. The owner's rule (2026-12-07): the launcher may cover a page,
// and a page keeps no room for it.
//
//   FAB_CLEAR_SHOTS=<dir> npm run shot -- app/index.html --width 1900 --height 1000 \
//     --script node/render/scenarios/fab-no-clearance.mjs
//
// FAB_CLEAR_SHOTS saves new.png, topics.png and dock.png. The script logs each
// page's right and bottom padding and the gap between its widest row and its
// right edge.

import path from 'node:path';
import { fabParts } from '../fab-parts.mjs';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await fabParts(page);
  const dir = process.env.FAB_CLEAR_SHOTS || '';
  const shot = async (name) => { if (dir) await page.screenshot({ path: path.join(dir, name) }); };
  const pad = (sel) => page.evaluate((sel) => {
    const el = document.querySelector(sel); if (!el) return null;
    const cs = getComputedStyle(el);
    return { padRight: cs.paddingRight, padBottom: cs.paddingBottom, width: Math.round(el.getBoundingClientRect().width) };
  }, sel);
  await page.evaluate(async () => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    if (!window.Headlines) await d._selfLoad('kits/headlines.js', () => !!window.Headlines);
    d.loadNews = async () => {}; d.loadTopics = async () => {};
    d.newsError = ''; d.newsLoading = false; d.newsAt = Date.now();
    const lines = ['A Docs view in the header lists every document and marks those with edits waiting for approval.',
      'A panel along the bottom of the window shows New, Branches, Topics and Standing, and you swipe between them.',
      'The budget app opens a CEM view of each decision package.'];
    d.newsList = Array.from({ length: 14 }, (_, i) => ({ id: 'h' + i, program: ['content', 'domain', 'sessions'][i % 3], date: '2026-12-0' + (1 + i % 6),
      line: lines[i % 3], prs: [], week: '2026-W49', from: '2026-11-30', to: '2026-12-06', key: 'headline 2026-W49/h' + i }));
    d.landed = { merged: { at: Date.now(), loading: false, error: '', unread: [], older: 0, rows: [] } };
    d.topicsError = ''; d.topicsLoading = false; d.topicsAt = Date.now();
    d.topicSessions = Array.from({ length: 16 }, (_, i) => ({ short: String(i).padStart(8, '0'), title: 'A session watching the floor panel and its layout',
      name: '2026-12-10-' + String(i).padStart(8, '0'), at: new Date().toISOString(), turnCount: 4,
      headlines: [{ turn: 3, headline: 'A long topic summary reaches the edge without keeping a launcher gutter.' }], waiting: [], flags: [], prs: [] }));
    d.openFloor('new');
  });
  await page.waitForTimeout(900);
  console.log('new:', JSON.stringify(await pad('[data-fab-floor-page="new"]')));
  await shot('new.png');
  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor('topics'));
  await page.waitForTimeout(900);
  console.log('topics:', JSON.stringify(await pad('[data-fab-floor-page="topics"]')));
  await shot('topics.png');
  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).closeFloor?.());
  await page.waitForTimeout(400);
  const disc = page.locator('[data-fab-wrap] > [role=button]');
  await disc.click();
  await page.waitForSelector('[data-fab-radial-item="page:Dock below"]', { state: 'visible', timeout: 5000 });
  await page.click('[data-fab-radial-item="page:Dock below"]');
  await page.waitForSelector('[data-dock-pane] [data-dock-label]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(900);
  console.log('dock body:', JSON.stringify(await pad('[data-dock-body]')));
  await shot('dock.png');
}
