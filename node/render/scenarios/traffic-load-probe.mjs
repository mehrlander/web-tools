// Measure what the floor panel's Traffic page costs to open and to keep open,
// under a heavy but plausible load: a month of this browser's bins with more
// callers than a bin names, six hours of counter samples, a day of tripwire
// flags, a full call ledger (400 rows) with a hundred jobs behind it, and
// stored files whose reader lists thousands of calls and a week of minutes.
// Nothing reaches GitHub: the stored-file reads are stubbed in the page.
//
//   npm run shot -- app/index.html --script node/render/scenarios/traffic-load-probe.mjs --wait 500
//
// Prints one `probe:` line of JSON: DOM elements under the page, long tasks
// (PerformanceObserver 'longtask') per phase, time to first paint of the page,
// the mean cost of a ledger 'traffic' event and of a clock tick, and the same
// for the stored reader once a file is open. PROBE=open stops after opening;
// PROBE=control never opens the page, so its long tasks are the app's own.

const PHASE_MS = 1200;

export default async (page) => {
  await page.waitForFunction(() => window.Alpine && document.querySelector('[x-data^="fab"]') && window.Traffic,
    null, { timeout: 20000 });

  await page.evaluate(() => {
    const T = window.Traffic, MIN = 60000, now = Date.now(), off = new Date().getTimezoneOffset();
    // Long tasks, tagged by the phase running when each ended.
    window.__probe = { phase: 'seed', long: [] };
    try {
      new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__probe.long.push({ phase: window.__probe.phase, ms: Math.round(e.duration) }); })
        .observe({ type: 'longtask', buffered: false });
    } catch (e) {}

    // Callers: forty files, so the stores' cap (CALLER_CAP) is reached.
    const files = Array.from({ length: 40 }, (_, i) => ['lib/kits/', 'lib/alpineComponents/', 'app/views/'][i % 3] + 'file' + i + '.js');
    const views = ['sessions', 'program', 'map', 'lists', 'here', 'docs'];
    const row = (t, i) => ({
      t, url: 'https://api.github.com/repos/mehrlander/web-tools/contents/x' + (i % 97) + '.json',
      method: i % 50 ? 'GET' : 'PUT', status: i % 41 === 0 ? 404 : i % 67 === 0 ? 500 : i % 5 === 0 ? 304 : 200,
      error: null, wire: i % 9 ? 800 + (i * 37) % 30000 : null, ms: 40 + i % 300, hidden: i % 3 === 0,
      job: null, where: views[i % views.length], caller: files[(i * 7) % files.length],
    });
    // A month of calls: about 30,000, denser in the last day.
    const quarters = {}, hours = {};
    const owner = (e) => 'view ' + e.where;
    const month = [];
    for (let i = 0; i < 30000; i++) {
      const back = i < 12000 ? (i / 12000) * 24 * 60 * MIN : 24 * 60 * MIN + ((i - 12000) / 18000) * 29 * 24 * 60 * MIN;
      month.push(row(now - back, i));
    }
    T.addBins(quarters, month, { step: 15, offset: off, owner });
    T.addBins(hours, month, { step: 60, offset: off, owner });
    localStorage.setItem('traffic:quarters', JSON.stringify(quarters));
    localStorage.setItem('traffic:hours', JSON.stringify(hours));
    // Six hours of counter samples, one a minute.
    const counter = {};
    let used = 100;
    for (let m = 360; m >= 0; m--) {
      const t = now - m * MIN, k = new Date(Math.floor(t / MIN) * MIN).toISOString().slice(0, 16);
      used += 3 + (m % 7);
      counter[k] = { used, limit: 5000, reset: Math.floor((now + 30 * MIN) / 1000), at: t, mine: 2 + (m % 5) };
    }
    localStorage.setItem('traffic:counter', JSON.stringify(counter));
    // A day of tripwire flags, at the cap of 50.
    localStorage.setItem('traffic:flags', JSON.stringify(Array.from({ length: 50 }, (_, i) => ({
      t: now - i * 25 * MIN, key: 'k' + i, kind: ['repeat', 'failing', 'burst'][i % 3], caller: files[i % files.length],
      detail: 'Same address asked 12 times in a minute by ' + files[i % files.length] }))));

    // The call ledger, full: 400 rows, owned by a hundred jobs and the views.
    const jobs = Array.from({ length: 100 }, (_, i) => ({ id: i + 1, name: ['Poll sessions', 'Cache check', 'Activity crawl', 'Refresh'][i % 4],
      cause: ['timer', 'arrival', 'boot', 'tap'][i % 4], t: now - (100 - i) * 30000, end: now - (100 - i) * 30000 + 900,
      state: i === 99 ? 'running' : 'done', calls: 4, wire: 9000, unknown: 0, errors: 0, writes: 0, hiddenCalls: 1, hiddenWire: 2000 }));
    const ledger = Array.from({ length: 400 }, (_, i) => ({ ...row(now - (400 - i) * 7000, i), n: 600 + i, job: i % 2 ? 1 + (i % 100) : null }));
    window.__jobs = jobs;
    window.__traffic = ledger;
    window.__trafficTotals = { calls: 999, wire: 4e6, unknown: 40, errors: 12, ms: 90000, trimmed: 599, writes: 8, sent: 0 };
    // Slow frames and input for the Browser pill (kits/browser-perf.js):
    // a frame a few seconds, some of them long, each with the scripts behind it.
    if (window.BrowserPerf) {
      const S = window.BrowserPerf.state;
      for (let i = 0; i < 80; i++) S.frames.push({ t: now - i * 3500, dur: 60 + (i * 37) % 700, blocking: 40,
        scripts: [{ url: 'https://mehrlander.github.io/web-tools/lib/' + files[i % 12], fn: ['draw', 'read', 'tick', 'render'][i % 4], invoker: '', dur: 40 + (i * 23) % 400 }],
        job: i % 3 ? 'Poll sessions' : '', view: views[i % views.length] });
      for (let i = 0; i < 120; i++) S.events.push({ t: now - i * 2000, name: ['pointerdown', 'dragover', 'drop', 'keydown'][i % 4], dur: 40 + (i * 29) % 320 });
      S.supported = true;
    }

    // Stored files: twenty listed; a tap reads 6,000 calls and a week of minutes.
    if (window.TrafficLog && window.TrafficStore) {
      const S = window.TrafficStore;
      const iso = (t) => new Date(t).toISOString();
      window.TrafficLog.storedList = async () => ({ ok: true, files: Array.from({ length: 20 }, (_, i) => ({
        name: 'f' + i, path: 'logs/traffic-store/f' + i, sha: 's' + i, size: 1, browser: 'b' + (i % 3),
        from: now - (i + 1) * 8 * 60 * MIN, to: now - i * 8 * 60 * MIN })) });
      window.TrafficLog.storedFile = async (f) => ({
        browser: f.browser,
        calls: Array.from({ length: 6000 }, (_, i) => ({ i, t: f.to - i * 4000, addr: 'web-tools/contents/x' + (i % 97) + '.json', method: 'GET',
          status: i % 41 ? 200 : 404, in: 1200, job: 'job:Poll sessions', view: 'view:sessions', code: files[i % 40], hidden: i % 3 === 0, err: '' })),
        minutes: Array.from({ length: 7 * 24 * 60 }, (_, i) => ({ t: f.to - i * MIN, tokenUsed: 4000 - i % 4000, rise: 3, mine: 2, other: i % 11 ? 0 : 4 })),
      });
      S.covering = (list) => (list || []).slice(0, 2);
      void iso;
    }
  });

  const frame = () => page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => r(performance.now())))));

  // Open: from the call to the second frame after the view has its rows.
  const opened = await page.evaluate(async (control) => {
    window.__probe.phase = 'open';
    const d = window.Alpine.$data(document.querySelector('[x-data^="fab"]'));
    const t0 = performance.now();
    if (control) return 0;
    d.openFloor('traffic');
    await new Promise((resolve) => {
      const check = () => {
        const v = document.querySelector('[data-fab-floor-traffic-view]');
        if (v && v.querySelector('[data-callers], [data-traffic-pills]')) return requestAnimationFrame(() => requestAnimationFrame(resolve));
        setTimeout(check, 5);
      };
      check();
    });
    return Math.round(performance.now() - t0);
  }, process.env.PROBE === 'control');
  await page.waitForTimeout(PHASE_MS);
  const count = () => page.evaluate(() => document.querySelector('[data-fab-floor-traffic-view]')?.querySelectorAll('*').length || 0);
  const domOpen = await count();
  if (process.env.PROBE === 'open') { console.log('probe: ' + JSON.stringify({ opened, domOpen })); return; }

  // A ledger event: four new calls, then 'traffic', as gh-boot fires it
  // (coalesced, at most every 250ms). Timed from the event to the next frame.
  const eventCost = () => page.evaluate(async () => {
    window.__probe.phase = 'events';
    const out = [];
    for (let k = 0; k < 12; k++) {
      const L = window.__traffic, last = L[L.length - 1];
      for (let j = 1; j <= 4; j++) L.push({ ...last, n: last.n + j, t: Date.now() });
      L.splice(0, L.length - 400);
      const t0 = performance.now();
      window.dispatchEvent(new CustomEvent('traffic'));
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
      out.push(performance.now() - t0);
      await new Promise(r => setTimeout(r, 250));
    }
    out.sort((a, b) => a - b);
    return { median: Math.round(out[out.length >> 1]), max: Math.round(out[out.length - 1]) };
  });
  // A clock tick: what the second's interval does, `now` moved.
  const tickCost = () => page.evaluate(async () => {
    window.__probe.phase = 'ticks';
    const el = document.querySelector('[data-fab-floor-traffic-view]');
    const v = el ? window.Alpine.$data(el) : { now: 0 };
    const out = [];
    for (let k = 0; k < 12; k++) {
      const t0 = performance.now();
      v.now = Date.now() + k;
      await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
      out.push(performance.now() - t0);
      await new Promise(r => setTimeout(r, 100));
    }
    out.sort((a, b) => a - b);
    return { median: Math.round(out[out.length >> 1]), max: Math.round(out[out.length - 1]) };
  });

  const events = await eventCost();
  const ticks = await tickCost();
  if (process.env.PROBE === 'control') {
    const long = await page.evaluate(() => window.__probe.long.filter(l => l.phase !== 'seed').reduce((s, l) => s + l.ms, 0));
    console.log('probe: ' + JSON.stringify({ control: true, events, ticks, longMs: long }));
    return;
  }

  // The stored reader: tap the first stored file, then its Minutes tab.
  const stored = await page.evaluate(async () => {
    window.__probe.phase = 'stored';
    const b = document.querySelector('[data-stored-file]');
    if (!b) return { skipped: 'no stored list' };
    const t0 = performance.now();
    b.click();
    await new Promise((resolve) => {
      const check = () => document.querySelector('[data-stored-calls] [class*="grid-cols"]') ? requestAnimationFrame(() => requestAnimationFrame(resolve)) : setTimeout(check, 5);
      check();
    });
    const callsMs = Math.round(performance.now() - t0);
    const view = document.querySelector('[data-fab-floor-traffic-view]');
    const domCalls = view.querySelectorAll('*').length;
    const t1 = performance.now();
    [...document.querySelectorAll('[data-stored-calls] [role="tab"]')].find(x => /Minutes/.test(x.textContent))?.click();
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    return { callsMs, domCalls, minutesMs: Math.round(performance.now() - t1), domMinutes: view.querySelectorAll('*').length };
  });
  await frame();
  const eventsStored = await eventCost();
  const ticksStored = await tickCost();

  const long = await page.evaluate(() => {
    const by = {};
    for (const l of window.__probe.long) { const p = (by[l.phase] ||= { n: 0, ms: 0, max: 0 }); p.n++; p.ms += l.ms; p.max = Math.max(p.max, l.ms); }
    return by;
  });
  console.log('probe: ' + JSON.stringify({ opened, domOpen, events, ticks, stored, eventsStored, ticksStored, long }));
};
