// The floor panel's Threads page (inquiry workthreads-15tb14), filled from
// the workthreads list on the registry's background branch when
// FAB_THREADS_WORKTHREADS names one, else from inquiry records: the open ones,
// newest progress first, each with its program, the age of its last Progress
// log entry and its Next: clause.
//
//   FAB_THREADS_WORKTHREADS=<current.json> FAB_THREADS_SHOTS=<dir> npm run shot -- app/index.html \
//     --script node/render/scenarios/fab-threads-page.mjs
//   FAB_THREADS_RECORDS=<records.json> FAB_THREADS_SHOTS=<dir> npm run shot -- app/index.html \
//     --script node/render/scenarios/fab-threads-page.mjs
//
// FAB_THREADS_WORKTHREADS is a sessions/workthreads/current.json; without it
// the background read fails as a missing file does, and the inquiry records
// stand in. FAB_THREADS_RECORDS is a JSON array of { name, text }, such as the
// registry's inquiries/*.md; without it two sample records stand in.
// FAB_THREADS_SHOTS saves threads.png. The script throws where no row draws or
// a row lacks its link: to pages/inquiry.html for an inquiry row, to that, a
// pull request or pages/session.html for a workthread.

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
  const wtFile = process.env.FAB_THREADS_WORKTHREADS || '';
  const workthreads = wtFile ? fs.readFileSync(wtFile, 'utf8') : '';
  await page.evaluate(async ({ records, workthreads }) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    if (!window.InquiryRecords) await d._selfLoad('kits/inquiry-records.js', () => !!window.InquiryRecords);
    window.InquiryRecords.readAll = async () => ({ dir: 'inquiries', records });
    const Real = window.GH;
    const Stub = function (opt) {
      const gh = new Real(opt);
      if (opt && opt.ref === 'background') gh.get = async () => { if (!workthreads) throw new Error('404 Not Found'); return { text: workthreads }; };
      return gh;
    };
    Object.setPrototypeOf(Stub, Real);
    Stub.prototype = Real.prototype;
    window.GH = Stub;
    d._savedToken = () => 'token';
    d.openFloor('threads');
  }, { records, workthreads });
  await page.waitForSelector('[data-fab-thread]', { state: 'visible', timeout: 8000 });
  await page.waitForTimeout(800);
  const seen = await page.evaluate(() => {
    const rows = [...document.querySelectorAll('[data-fab-thread]')];
    return { rows: rows.length, states: rows.filter(r => r.dataset.state).length,
             linked: rows.filter(r => /pages\/(?:inquiry|session)\.html#id=|github\.com\/[^/]+\/[^/]+\/pull\/\d+/.test(r.querySelector('[data-fab-thread-link]')?.href || '')).length };
  });
  console.log('threads:', JSON.stringify(seen));
  if (!seen.rows || seen.linked !== seen.rows) throw new Error('the Threads page: ' + JSON.stringify(seen));
  if (workthreads && seen.states !== seen.rows) throw new Error('the Threads page: a workthread row without its state: ' + JSON.stringify(seen));
  if (dir) await page.screenshot({ path: path.join(dir, 'threads.png') });
}
