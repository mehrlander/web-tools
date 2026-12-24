// Time the Web Tools app's load and a floor-panel toggle in headless Chromium,
// at desktop (1280x800) and phone (390x844) width and at 1x and 6x CPU, for
// comparing two trees (prebuilt-css-srpuqh in web-tools-private's inquiries).
//
//   node node/render/scenarios/css-timing.mjs [runs]
//   ROOT=<other checkout> node node/render/scenarios/css-timing.mjs 3
//   ONLY=desktop6,phone6 node node/render/scenarios/css-timing.mjs 2
//
// ROOT is the tree served (default: this checkout); compare two trees by
// running each, interleaved, since one machine drifts between runs. Each run
// loads the app, waits for idle, then taps the bare ground of
// [data-fab-bottom-head] six times, alternating open and close. Prints per
// configuration on stderr, and the medians as JSON on stdout: first
// contentful paint, alpine:initialized, long tasks during load, and per
// toggle the time to the second frame and the long-task and
// long-animation-frame milliseconds. A browser harness: not part of npm test.
import { launch } from '../chromium.mjs';
import { serveRepo, guardAndRecord } from '../net-harness.mjs';
import { repoRoot } from '../../repo-root.mjs';
const root = process.env.ROOT || repoRoot;
const RUNS = +process.argv[2] || 3;
const srv = await serveRepo(root);
const browser = await launch();
const med = a => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const r = n => n == null ? null : Math.round(n);
async function one(profile, rate) {
  const ctx = await browser.newContext(profile === 'phone'
    ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 }
    : { viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__lt = []; window.__loaf = [];
    new PerformanceObserver(l => { for (const e of l.getEntries()) __lt.push({ s: e.startTime, d: e.duration }); }).observe({ type: 'longtask', buffered: true });
    try { new PerformanceObserver(l => { for (const e of l.getEntries()) __loaf.push({ s: e.startTime, d: e.duration, b: e.blockingDuration }); }).observe({ type: 'long-animation-frame', buffered: true }); } catch {}
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__lcp = e.startTime; }).observe({ type: 'largest-contentful-paint', buffered: true });
    document.addEventListener('alpine:initialized', () => { window.__alp = performance.now(); }, { once: true });
  });
  const reqs = [];
  await guardAndRecord(page, { origin: srv.origin, root, reqs });
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.goto(srv.origin + '/app/index.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__alp, null, { timeout: 60000 });
  await page.waitForSelector('[data-fab-bottom-head]', { state: 'visible', timeout: 60000 });
  await page.waitForTimeout(6000 * (rate > 1 ? 2 : 1)); // idle warm and primer
  const load = await page.evaluate(() => ({
    fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime,
    lcp: window.__lcp, alpine: window.__alp,
    dcl: performance.getEntriesByType('navigation')[0].domContentLoadedEventEnd,
    ltCount: __lt.length, ltSum: __lt.reduce((a, e) => a + e.d, 0), ltMax: Math.max(0, ...__lt.map(e => e.d)),
    stylesheetBytes: [...document.querySelectorAll('style')].reduce((a, s) => a + s.textContent.length, 0),
  }));
  // toggles: click bare ground of the header (its right-of-center empty space via the grip's area)
  const toggles = [];
  for (let i = 0; i < 6; i++) {
    const pt = await page.evaluate(() => {
      const h = document.querySelector('[data-fab-bottom-head]'); const b = h.getBoundingClientRect();
      for (let x = b.right - 4; x > b.left; x -= 3) for (const y of [b.top + b.height / 2, b.bottom - 2]) {
        const el = document.elementFromPoint(x, y);
        if (el && h.contains(el) && !el.closest('button, a, [role="separator"], [data-fab-floor-time], [x-on\\:click], [\\@click]')) return { x, y };
      }
      return null;
    });
    if (!pt) throw new Error('no bare ground');
    const t = await page.evaluate(() => { window.__mark = performance.now(); __lt.length = 0; __loaf.length = 0; return __mark; });
    // the grip sits at center top; click just below it at center, bare ground
    await page.mouse.click(pt.x, pt.y);
    const res = await page.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => {
      const now = performance.now();
      setTimeout(() => res({ open: !!Alpine.$data(document.querySelector('[data-fab-bottom-head]')).bottom, frame: now - __mark, lt: __lt.map(e => r(e.d)), loaf: __loaf.map(e => r(e.d)), ltSum: __lt.reduce((a, e) => a + e.d, 0), loafSum: __loaf.reduce((a, e) => a + e.d, 0) }), 600);
      function r(n) { return Math.round(n); }
    }))));
    toggles.push(res);
    await page.waitForTimeout(800);
  }
  const ext = reqs.filter(q => !q.url.startsWith(srv.origin)).map(q => q.url.slice(0, 90));
  await ctx.close();
  return { load, toggles, ext };
}
const out = {};
for (const profile of ['desktop', 'phone']) for (const rate of [1, 6]) {
  if (process.env.ONLY && !process.env.ONLY.split(',').includes(`${profile}${rate}`)) continue;
  const runs = [];
  for (let i = 0; i < RUNS; i++) runs.push(await one(profile, rate));
  const L = k => r(med(runs.map(x => x.load[k] ?? NaN)));
  const T = runs.flatMap(x => x.toggles);
  out[`${profile} ${rate}x`] = {
    fcp: L('fcp'), lcp: L('lcp'), alpine: L('alpine'), loadLongTasks: L('ltCount'), loadLongTaskMs: L('ltSum'), loadLongestTask: L('ltMax'),
    toggleFrameMedian: r(med(T.map(t => t.frame))), toggleFrameMax: r(Math.max(...T.map(t => t.frame))),
    toggleLongTaskMsMedian: r(med(T.map(t => t.ltSum))), toggleLoafMsMedian: r(med(T.map(t => t.loafSum))),
    toggleSample: T.slice(0, 6).map(t => `${t.open?'O':'C'}${r(t.frame)}|lt[${t.lt}]`).join(' '),
  };
  console.error(profile, rate, JSON.stringify(out[`${profile} ${rate}x`]));
}
console.log(JSON.stringify({ root, out }, null, 1));
await browser.close(); srv.close();
