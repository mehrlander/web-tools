// The floor panel's Threads page (inquiry workthreads-15tb14), filled from
// inquiry records: the open ones, newest progress first, each with its
// program, the age of its last Progress log entry and its Next: clause.
//
//   FAB_THREADS_RECORDS=<records.json> FAB_THREADS_SHOTS=<dir> npm run shot -- app/index.html \
//     --script node/render/scenarios/fab-threads-page.mjs
//
// FAB_THREADS_RECORDS is a JSON array of { name, text }, such as the registry's
// inquiries/*.md; without it two sample records stand in. FAB_THREADS_SHOTS
// saves threads.png. The script throws where no row draws or a row lacks its
// link to pages/inquiry.html.

import fs from 'node:fs';
import path from 'node:path';

const SAMPLE = [
  { name: 'workthreads-15tb14.md', text: '---\nid: workthreads-15tb14\ntitle: Workthreads as the floor panel\'s Threads tab\nstatus: open\nprogram: sessions\n---\n## Progress log\n\n- 2026-12-15 00:40Z: Opened. Next: a worker builds the Threads tab.\n' },
  { name: 'crawl-aaaaaa.md', text: '---\nid: crawl-aaaaaa\ntitle: Session crawl on the Lenovo\nstatus: open\nprogram: surfacing\n---\n## Progress log\n\n- 2026-12-11: Queued. Next: the owner starts the crawler.\n' },
];

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  const dir = process.env.FAB_THREADS_SHOTS || '';
  const file = process.env.FAB_THREADS_RECORDS || '';
  const records = file ? JSON.parse(fs.readFileSync(file, 'utf8')) : SAMPLE;
  await page.evaluate(async (records) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    if (!window.InquiryRecords) await d._selfLoad('kits/inquiry-records.js', () => !!window.InquiryRecords);
    window.InquiryRecords.readAll = async () => ({ dir: 'inquiries', records });
    d._savedToken = () => 'token';
    d.openFloor('threads');
  }, records);
  await page.waitForSelector('[data-fab-thread]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-fab-thread]')];
    return { rows: rows.length, linked: rows.filter(r => /pages\/inquiry\.html#id=/.test(r.querySelector('[data-fab-thread-link]')?.href || '')).length };
  });
  console.log('threads:', JSON.stringify(seen));
  if (!seen.rows || seen.linked !== seen.rows) throw new Error('the Threads page: ' + JSON.stringify(seen));
  if (dir) await page.screenshot({ path: path.join(dir, 'threads.png') });
}
