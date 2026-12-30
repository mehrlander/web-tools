// The floor panel's Activity tab, on trial with &floor.activity=1: New with the
// workthreads in it, each with the pull requests it claims under it.
//
//   FAB_THREADS_WORKTHREADS=<current.json> npm run shot -- app/index.html --query floor.activity=1 \
//     --script node/render/scenarios/fab-activity-page.mjs
//
// FAB_THREADS_WORKTHREADS is a sessions/workthreads/current.json; without it one
// sample thread claims the newest pull request the page lists. The activity cache
// is the checkout's beside this one. The script throws where the Threads tab still
// shows, no thread draws, or a claimed pull request is not under its thread.
//
// test:browser: needs=web-tools-private app/index.html --query floor.activity=1 --width 1280 --height 800

import fs from 'node:fs';

export default async function (page) {
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 60000 });
  const file = process.env.FAB_THREADS_WORKTHREADS || '', workthreads = file ? fs.readFileSync(file, 'utf8') : '';
  await page.evaluate(async ({ workthreads }) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._savedToken = () => 'token';
    await d.openPart('new');
    let text = workthreads;
    const Real = window.GH, Stub = function (opt) {
      const gh = new Real(opt);
      if (opt && opt.ref === 'background') gh.get = async () => {
        if (!text) {
          await d.loadRecent();
          const r = d.pageRows[0];
          text = JSON.stringify({ generated_at: new Date().toISOString(), workthreads: [{ id: 'wt-sample', title: 'A sample thread', state: 'active', next: 'the next step', waits_on: 'owner',
            last_activity: r.at, prs: [{ ref: r.id, url: 'https://github.com/' + r.repo + '/pull/' + r.number, merged: false }] }] });
        }
        return { text };
      };
      return gh;
    };
    Object.setPrototypeOf(Stub, Real); Stub.prototype = Real.prototype; window.GH = Stub;
    d.openFloor('threads');
  }, { workthreads });
  await page.waitForSelector('[data-fab-activity-thread] ~ ul [data-fab-page-row]', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    const bands = [...document.querySelectorAll('[data-fab-pages-band]')], under = new Set(), loose = new Set();
    for (const b of bands) for (const r of b.querySelectorAll('[data-fab-page-row]')) (b.querySelector('[data-fab-activity-thread]') ? under : loose).add(r.dataset.key);
    return { tab: d.bottom, threadsPill: !!document.querySelector('[data-floor-key="threads"]'), threads: document.querySelectorAll('[data-fab-activity-thread]').length,
      under: under.size, loose: loose.size, both: [...under].filter(k => loose.has(k)) };
  });
  console.log('activity:', JSON.stringify(seen));
  if (seen.tab !== 'new' || seen.threadsPill || !seen.threads || !seen.under || seen.both.length) throw new Error('the Activity tab: ' + JSON.stringify(seen));
}
