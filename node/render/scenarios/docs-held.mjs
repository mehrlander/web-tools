// docs-held: the Activity view's Docs tab (lib/alpineComponents/docs-held.js)
// with real data. The token is a placeholder set in the page, not saved, so the
// shell's identity check never runs; every read is answered from the
// web-tools-private checkout beside this one, and the estate's activity cache
// is that checkout's state/activity.json, handed in as the crawl would.
import fs from 'node:fs';
import path from 'node:path';

export default async (page) => {
  const file = path.resolve(process.cwd(), '..', 'web-tools-private', 'state', 'activity.json');
  const activity = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).repos : {};
  await page.evaluate(() => { window.TOKEN = 'local-preview'; window.__shell.estateSeen = true; });
  await page.waitForTimeout(800);
  await page.evaluate((activity) => {
    const d = window.Alpine.$data(document.querySelector('[x-data="estate()"]'));
    d.authed = true; d.activity = activity;
    window.__shell.goDocs();
  }, activity);
  await page.waitForSelector('[data-docs-row]', { timeout: 30000 }).catch(() => {});
  await page.waitForTimeout(2500);
};
