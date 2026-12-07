// The floor panel's New page (kits/headlines.js; inquiry
// reflect-progress-qskjlm) over one week file, with no network: the file
// comes from HEADLINES_FILE, else from a web-tools-private checkout beside
// this one. Two lines are marked acknowledged so both states show.
//
//   HEADLINES_FILE=../web-tools-private/progress/headlines/2026-W49.json \
//     npm run shot -- app/index.html --script node/render/scenarios/floor-new.mjs
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../../repo-root.mjs';

export default async (page) => {
  const file = process.env.HEADLINES_FILE
    || path.join(repoRoot, '..', 'web-tools-private', 'progress', 'headlines', '2026-W49.json');
  if (!existsSync(file)) throw new Error('floor-new: no week file at ' + file + '; set HEADLINES_FILE');
  const doc = JSON.parse(readFileSync(file, 'utf8'));
  await page.waitForSelector('[x-data="fab()"]', { state: 'attached', timeout: 30000 });
  await page.waitForFunction(() => {
    const el = document.querySelector('[x-data="fab()"]');
    return el && el._x_dataStack && window.Alpine;
  }, null, { timeout: 30000 });
  // The branch's kit, over whatever copy the page's build carries.
  await page.addScriptTag({ content: readFileSync(path.join(repoRoot, 'lib/kits/headlines.js'), 'utf8') });
  await page.evaluate((doc) => {
    const d = window.Alpine.$data(document.querySelector('[x-data="fab()"]'));
    const list = window.Headlines.flatten([doc]);
    d.newsList = list;
    d.newsReviewed = Object.fromEntries(list.slice(1, 3).map(h => [h.key, '2026-12-07T00:00:00Z']));
    d.newsKind = 'shared';
    d.newsAt = Date.now();
    d._newsTell();
    d.openFloor('new');
  }, doc);
  await page.waitForSelector('[data-fab-news-row]', { state: 'visible', timeout: 10000 });
  await page.waitForTimeout(600);
};
