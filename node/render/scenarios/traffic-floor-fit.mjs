// The floor panel's Traffic page at a chosen height, with traffic to draw:
// a month of this browser's bins, two hours of counter samples, four
// tripwire flags, a call ledger of 60 rows behind eight jobs, and six stored
// files whose reads are stubbed in the page. Nothing reaches GitHub.
//
//   FLOOR_PX=200 TRAFFIC_PANE=callers npm run shot -- app/index.html --script node/render/scenarios/traffic-floor-fit.mjs \
//     --eval "window.__trafficFit()"
//
// FLOOR_PX is the Traffic page's own height in pixels (default 200); the
// panel is sized so the page under the floor's header and pills gets it.
// TRAFFIC_PANE picks the view's tab (browser, counter, callers, tripwires,
// tab, stored); STORED_PICK=1 also opens the first stored file. FIT=all instead walks every tab at 200, 360 and 600 pixels
// and prints one `fit:` line of JSON; it throws when the page scrolls.
// window.__trafficFit() reports the page's scrollHeight and clientHeight and
// each bounded scroller's, for --eval.

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]') && window.Traffic,
    null, { timeout: 20000 });

  await page.evaluate(() => {
    const T = window.Traffic, MIN = 60000, now = Date.now(), off = new Date().getTimezoneOffset();
    const files = ['lib/kits/gh-api.js', 'lib/alpineComponents/fab.js', 'app/views/sessions.js', 'app/views/program.js',
      'lib/kits/traffic-log.js', 'app/views/map.js', 'lib/kits/sessions-store.js', 'app/views/lists.js', 'lib/kits/peek.js'];
    const views = ['sessions', 'program', 'map', 'lists'];
    const row = (t, i) => ({
      t, url: 'https://api.github.com/repos/mehrlander/web-tools/contents/x' + (i % 23) + '.json',
      method: i % 40 ? 'GET' : 'PUT', status: i % 31 === 0 ? 404 : i % 47 === 0 ? 500 : i % 4 === 0 ? 304 : 200,
      error: null, wire: 800 + (i * 37) % 20000, ms: 40 + i % 300, hidden: i % 3 === 0,
      job: null, where: views[i % views.length], caller: files[(i * 7) % files.length],
    });
    // A month of calls, denser in the last day and bursty within it.
    const quarters = {}, hours = {}, month = [];
    for (let i = 0; i < 4000; i++) {
      const back = i < 2000 ? (i / 2000) * 24 * 60 * MIN * (1 + 0.6 * Math.sin(i / 90)) : 24 * 60 * MIN + ((i - 2000) / 2000) * 29 * 24 * 60 * MIN;
      month.push(row(now - Math.min(back, 30 * 24 * 60 * MIN - MIN), i));
    }
    const owner = (e) => 'view ' + e.where;
    T.addBins(quarters, month, { step: 15, offset: off, owner });
    T.addBins(hours, month, { step: 60, offset: off, owner });
    localStorage.setItem('traffic:quarters', JSON.stringify(quarters));
    localStorage.setItem('traffic:hours', JSON.stringify(hours));
    const counter = {};
    let used = 300;
    for (let m = 120; m >= 0; m--) {
      const t = now - m * MIN, k = new Date(Math.floor(t / MIN) * MIN).toISOString().slice(0, 16);
      used += 2 + (m % 9) + (m % 23 === 0 ? 30 : 0);
      counter[k] = { used, limit: 5000, reset: Math.floor((now + 30 * MIN) / 1000), at: t, mine: 1 + (m % 5) };
    }
    localStorage.setItem('traffic:counter', JSON.stringify(counter));
    localStorage.setItem('traffic:flags', JSON.stringify(Array.from({ length: 4 }, (_, i) => ({
      t: now - i * 95 * MIN, key: 'k' + i, kind: ['repeat', 'failing', 'burst'][i % 3], caller: files[i % files.length],
      detail: ['Same address asked 12 times in a minute', '6 failed calls in a row', '40 calls in 10 seconds'][i % 3] + ' by ' + files[i % files.length] }))));
    const jobs = Array.from({ length: 8 }, (_, i) => ({ id: i + 1, name: ['Poll sessions', 'Cache check', 'Activity crawl', 'Refresh'][i % 4],
      cause: ['timer', 'arrival', 'boot', 'tap'][i % 4], t: now - (8 - i) * 60000, end: now - (8 - i) * 60000 + 900,
      state: i === 7 ? 'running' : 'done', calls: 4, wire: 9000, unknown: 0, errors: i === 3 ? 1 : 0, writes: 0, hiddenCalls: 1, hiddenWire: 2000 }));
    window.__jobs = jobs;
    window.__traffic = Array.from({ length: 60 }, (_, i) => ({ ...row(now - (60 - i) * 7000, i), n: 900 + i, job: i % 2 ? 1 + (i % 8) : null }));
    window.__trafficTotals = { calls: 60, wire: 6e5, unknown: 0, errors: 2, ms: 9000, trimmed: 0, writes: 1, sent: 0 };
    if (window.TrafficLog && window.TrafficStore) {
      window.TrafficLog.storedList = async () => ({ ok: true, files: Array.from({ length: 6 }, (_, i) => ({
        name: 'f' + i, path: 'logs/traffic-store/f' + i, sha: 's' + i, size: 1, browser: ['iPhone', 'Lenovo', 'Mac'][i % 3],
        from: now - (i + 1) * 8 * 60 * MIN, to: now - i * 8 * 60 * MIN })) });
      window.TrafficLog.storedFile = async (f) => ({
        browser: f.browser,
        calls: Array.from({ length: 120 }, (_, i) => ({ i, t: f.to - i * 40000, addr: 'web-tools/contents/x' + (i % 23) + '.json', method: 'GET',
          status: i % 31 ? 200 : 404, in: 1200, job: 'job:Poll sessions', view: 'view:sessions', code: files[i % files.length], hidden: i % 3 === 0, err: '' })),
        minutes: Array.from({ length: 240 }, (_, i) => ({ t: f.to - i * MIN, tokenUsed: 4000 - i, rise: 3, mine: 2, other: i % 11 ? 0 : 4 })),
      });
    }
    // The page's and every bounded scroller's heights, for --eval.
    window.__trafficFit = () => {
      const p = document.querySelector('[data-fab-floor-traffic]');
      const v = document.querySelector('[data-fab-floor-traffic-view]');
      const d = v && window.Alpine.$data(v);
      const scrollers = v ? [...v.querySelectorAll('*')].filter(el => el.offsetParent && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
        .map(el => ({ part: el.dataset.pane || el.dataset.part || el.dataset.scroll || el.className.split(' ')[0], scrollH: el.scrollHeight, clientH: el.clientHeight })) : [];
      return { pane: d?.pane, page: { scrollH: p.scrollHeight, clientH: p.clientHeight, overflowY: getComputedStyle(p).overflowY }, scrollers };
    };
  });

  await page.evaluate(() => window.Alpine.$data(document.querySelector('[x-data^="fab"]')).openFloor('traffic'));
  await page.waitForFunction(() => document.querySelector('[data-fab-floor-traffic-view] [data-callers]'), null, { timeout: 20000 });

  // Size the panel so the Traffic page itself is `px` tall.
  const size = async (px) => {
    for (let k = 0; k < 3; k++) {
      await page.evaluate((px) => {
        const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
        const panel = document.querySelector('[data-fab-bottom]');
        const pg = document.querySelector('[data-fab-floor-traffic]');
        const parentH = panel.parentElement.getBoundingClientRect().height;
        const over = panel.getBoundingClientRect().height - pg.getBoundingClientRect().height;
        d.bottomPct = (px + over) / parentH * 100;
      }, px);
      await page.waitForTimeout(250);
    }
  };
  const pick = async (pane) => {
    await page.evaluate((pane) => {
      const v = document.querySelector('[data-fab-floor-traffic-view]');
      const d = v && window.Alpine.$data(v);
      if (d && pane && 'pane' in d) d.pane = pane;
    }, pane);
    await page.waitForTimeout(250);
  };

  if (process.env.FIT === 'all') {
    const out = [], bad = [];
    for (const px of [200, 360, 600]) {
      await size(px);
      for (const pane of ['browser', 'counter', 'callers', 'tripwires', 'tab', 'stored']) {
        await pick(pane);
        const f = await page.evaluate(() => window.__trafficFit());
        out.push({ px, pane, page: f.page });
        if (f.page.scrollH > f.page.clientH) bad.push(px + ':' + pane);
      }
    }
    console.log('fit: ' + JSON.stringify(out));
    if (bad.length) throw new Error('the Traffic page scrolls at ' + bad.join(', '));
    await size(Number(process.env.FLOOR_PX) || 200);
  } else {
    await size(Number(process.env.FLOOR_PX) || 200);
  }
  await pick(process.env.TRAFFIC_PANE || '');
  if (process.env.STORED_PICK) await page.evaluate(() => document.querySelector('[data-stored-file]')?.click());
  await page.waitForTimeout(400);
};
