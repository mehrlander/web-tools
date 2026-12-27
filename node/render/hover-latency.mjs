#!/usr/bin/env node
// How long a pointer moving over an app page takes to reach the screen, headless.
//
//   node node/render/hover-latency.mjs [--query 'view=map'] [--page app/index.html]
//       [--throttle 4] [--moves 200] [--ms 2000] [--wait 6000] [--floor]
//       [--scale 2] [--profile <out.cpuprofile>] [--trace <out.json>] [--top 25] [--json]
//
// The page is served from the working tree and every external request resolves
// through cdn.mjs, as screenshot.mjs does; an api.github.com read cdn.mjs has
// no rule for is answered 404 so no run waits on the network. After the page
// settles, CPU throttling is applied (CDP Emulation.setCPUThrottlingRate) and
// the mouse sweeps a zigzag over the viewport: --moves pointer moves spread
// over --ms. Recorded during the sweep:
//   - Event Timing entries (durationThreshold 16) for pointer and mouse
//     events: duration is event start to the next paint, the INP measure;
//   - long tasks (PerformanceObserver 'longtask');
//   - frames: requestAnimationFrame gaps over 50 ms;
//   - a CPU profile (CDP Profiler), whose self time is summed per function
//     and printed as the top --top rows.
// --floor opens the floor panel first (fab's openFloor('new')), for the open-panel case.
// --before '<js>' evaluates an expression after settling and before the sweep (an ablation).
// --bare skips the profiler and the trace, for latency without their overhead.
// --idle holds the pointer still for the same span, to separate background work.
// --seed <n> gives the floor panel's New list n fixture rows (open pull
//   requests in the activity cache's shape, spread over two weeks), since the
//   page's own reads are answered 404 here and would leave the list empty.
//   With --seed, the panel is opened on New and closed again, so its body is
//   built and live as after a reader's first open (a panel never opened
//   holds no body). Then, before the sweep, the page is watched with no input for
//   --idle-ms (default 4000) and the DOM mutation records under the fab's root
//   are counted, outside the footer clock's own text ([data-fab-panel-clock],
//   which a tick may change once a minute). The run exits 1 when that count
//   is over --max-idle-mutations (default 0) a second: a closed panel should
//   change nothing while the page is idle.
//   `npm run hover-idle` runs this check on the app's default view with 64 rows.
import { launch } from './chromium.mjs';
import { serveRepo } from './net-harness.mjs';
import { isWrite, resolveCdn } from './cdn.mjs';
import { repoRoot } from '../repo-root.mjs';
import { writeFile } from 'node:fs/promises';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
const flag = k => args.includes('--' + k);
const o = {
  page: opt('page', 'app/index.html'), query: opt('query', ''), throttle: +opt('throttle', 4),
  moves: +opt('moves', 200), ms: +opt('ms', 2000), wait: +opt('wait', 6000), top: +opt('top', 25),
  profile: opt('profile', ''), floor: flag('floor'), json: flag('json'),
};

const { origin, close } = await serveRepo(repoRoot);
const browser = await launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: +opt('scale', 1) });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.route('**/*', route => {
  const url = route.request().url();
  if (url.startsWith(origin)) return route.continue();
  if (isWrite(route.request())) return route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"blocked by harness"}' });
  const r = resolveCdn(url, repoRoot, null, route.request().headers());
  if (r.kind === 'continue') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});
await page.addInitScript(() => {
  const w = window; w.__hl = { events: [], longtasks: [], gaps: [], moves: [], on: false };
  // Move-to-frame-end: from a pointermove's timestamp to just after the frame
  // that follows it renders (a message posted from that frame's rAF runs after
  // its style, layout and paint), the afterframe measure.
  let pending = [];
  addEventListener('pointermove', e => {
    if (!w.__hl.on) return;
    if (!pending.length) requestAnimationFrame(() => { const batch = pending; pending = [];
      const ch = new MessageChannel(); ch.port1.onmessage = () => { const t = performance.now(); for (const s of batch) w.__hl.moves.push(t - s); }; ch.port2.postMessage(0); });
    pending.push(e.timeStamp);
  }, { capture: true, passive: true });
  try {
    new PerformanceObserver(l => { if (w.__hl.on) for (const e of l.getEntries()) w.__hl.events.push({ name: e.name, dur: e.duration, input: e.processingStart - e.startTime, proc: e.processingEnd - e.processingStart, present: e.startTime + e.duration - e.processingEnd }); })
      .observe({ type: 'event', durationThreshold: 16, buffered: false });
    new PerformanceObserver(l => { if (w.__hl.on) for (const e of l.getEntries()) w.__hl.longtasks.push(e.duration); })
      .observe({ type: 'longtask' });
  } catch {}
});

const target = `${origin}/${o.page}${o.query ? '?' + o.query : ''}`;
await page.goto(target, { waitUntil: 'load', timeout: 60000 });
await page.waitForTimeout(o.wait);
if (o.floor) {
  await page.evaluate(() => { const f = document.querySelector('[x-data*="fab"]'); const d = f && window.Alpine?.$data(f); d?.openFloor?.('new'); });
  console.log('floor:', await page.evaluate(() => { const f = document.querySelector('[x-data*="fab"]'); const d = f && window.Alpine?.$data(f); return d ? d.bottom + ' open=' + d.open : 'no fab'; }));
  await page.waitForTimeout(2500);
}
let idleMut = null;
if (opt('seed')) {
  const n = +opt('seed');
  const seeded = await page.evaluate(async (n) => {
    const f = document.querySelector('[x-data*="fab()"]'); const d = f && window.Alpine?.$data(f);
    if (!d) return 'no fab';
    await d.openPart?.('new');   // the New page's rows are that file's state
    if (!window.RecentRenders) await d._selfLoad('kits/recent-renders.js', () => !!window.RecentRenders);
    const now = Date.now();
    const openPRs = Array.from({ length: n }, (_, i) => ({ number: 1000 + i, head: 'claude/seed-' + i, title: 'Seeded change ' + i,
      updatedAt: new Date(now - 600000 - i * 14 * 86400000 / n).toISOString(), sessions: [], pages: ['pages/seed-' + i + '.html'] }));
    d._recentRepos = { 'mehrlander/web-tools': { openPRs } };
    d.openFloor('new');
    await new Promise(r => setTimeout(r, 1500));
    d.bottom = '';
    return d.pageRows.length;
  }, n);
  console.log('seeded rows:', seeded);
  if (seeded !== n) {
    console.error(`hover-latency: the New list drew ${seeded === 'no fab' ? 'nothing, since the page has no launcher' : seeded + ' rows'} of the ${n} seeded, so there is nothing to watch`);
    process.exit(1);
  }
  await page.waitForTimeout(2000);
  const idleMs = +opt('idle-ms', 4000);
  idleMut = await page.evaluate(async (ms) => {
    const root = document.querySelector('[x-data*="fab()"]');
    const clock = root.querySelector('[data-fab-panel-clock]');
    const by = {}; let count = 0, clockCount = 0;
    const obs = new MutationObserver(list => { for (const m of list) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (clock && clock.contains(el)) { clockCount++; continue; }
      count++;
      const k = m.type + (m.attributeName ? ':' + m.attributeName : '');
      by[k] = (by[k] || 0) + 1;
    } });
    obs.observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    await new Promise(r => setTimeout(r, ms));
    obs.disconnect();
    const d = window.Alpine.$data(root);
    return { perSec: +(count * 1000 / ms).toFixed(1), clockPerSec: +(clockCount * 1000 / ms).toFixed(1), by,
      panel: d.bottom || 'closed', rootElements: root.getElementsByTagName('*').length };
  }, idleMs);
  console.log('idle mutations:', JSON.stringify(idleMut));
}
if (opt('before')) console.log('before:', JSON.stringify(await page.evaluate(opt('before'))));
const domSize = await page.evaluate(() => document.getElementsByTagName('*').length);

const cdp = await ctx.newCDPSession(page);
await cdp.send('Emulation.setCPUThrottlingRate', { rate: o.throttle });
const bare = flag('bare');
if (!bare) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); }
await page.evaluate(() => {
  const w = window; w.__hl.on = true; let last = performance.now();
  const tick = t => { if (!w.__hl.on) return; if (t - last > 50) w.__hl.gaps.push(t - last); last = t; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
});
if (!bare) await cdp.send('Profiler.start');
if (!bare) await browser.startTracing(page, { categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing', ...(flag('selectors') ? ['disabled-by-default-blink.debug'] : [])] });
const t0 = Date.now();
const W = 1280, H = 800, rows = 5;
for (let i = 0; i < o.moves; i++) {
  const f = i / o.moves, row = Math.floor(f * rows), u = (f * rows) % 1;
  const x = 20 + (row % 2 ? 1 - u : u) * (W - 40), y = 40 + (row + u) * (H - 80) / rows;
  if (!flag('idle')) await page.mouse.move(x, y);
  const due = t0 + (i + 1) * o.ms / o.moves, now = Date.now();
  if (due > now) await new Promise(r => setTimeout(r, due - now));
}
await page.waitForTimeout(600);
const wall = Date.now() - t0;
const { profile } = bare ? { profile: { nodes: [], samples: [], timeDeltas: [] } } : await cdp.send('Profiler.stop');
const traceBuf = bare ? Buffer.from('{}') : await browser.stopTracing();
const rec = await page.evaluate(() => { window.__hl.on = false; return window.__hl; });
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
await browser.close(); close();
if (o.profile) await writeFile(o.profile, JSON.stringify(profile));
if (opt('trace')) await writeFile(opt('trace'), traceBuf);

// Main-thread renderer work by trace event name (complete events, wall ms).
const trace = JSON.parse(traceBuf.toString()).traceEvents || [];
const mainTid = (trace.find(e => e.name === 'thread_name' && e.args?.name === 'CrRendererMain') || {}).tid;
const phases = {}; const styleRecalcs = [];
for (const e of trace) if (e.tid === mainTid && e.ph === 'X' && /^(UpdateLayoutTree|Layout|PrePaint|Paint|HitTest|EventDispatch|FunctionCall|TimerFire|FireAnimationFrame|Layerize|UpdateLayer|ParseHTML|RunTask|IntersectionObserverController::computeIntersections|ScrollLayer)$/.test(e.name)) {
  phases[e.name] = (phases[e.name] || 0) + e.dur / 1000;
  if (e.name === 'UpdateLayoutTree') styleRecalcs.push({ ms: e.dur / 1000, n: e.args?.elementCount });
}
for (const k in phases) phases[k] = Math.round(phases[k]);
const sel = new Map();
for (const e of trace) for (const r of e.args?.selector_stats?.selector_timings || []) { const x = sel.get(r.selector) || { us: 0, tries: 0, hits: 0 }; x.us += r['elapsed (us)'] || 0; x.tries += r.match_attempts || 0; x.hits += r.match_count || 0; sel.set(r.selector, x); }
const topSel = [...sel].sort((a, b) => b[1].us - a[1].us).slice(0, 15);
styleRecalcs.sort((a, b) => b.ms - a.ms);
// Every thread's busy time, by thread name: raster and compositor work lands off the main thread.
const tname = new Map(trace.filter(e => e.name === 'thread_name').map(e => [e.pid + ':' + e.tid, e.args.name]));
const threads = {};
for (const e of trace) if (e.ph === 'X' && /^(ThreadControllerImpl::RunTask|RunTask)$/.test(e.name)) { const n = (tname.get(e.pid + ':' + e.tid) || '?').replace(/\d+$/, ''); threads[n] = (threads[n] || 0) + e.dur / 1000; }
for (const k in threads) threads[k] = Math.round(threads[k]);

// Self time per function from the sampled profile.
const byId = new Map(profile.nodes.map(n => [n.id, n]));
const self = new Map(); const dt = profile.timeDeltas;
profile.samples.forEach((id, i) => { const n = byId.get(id); const cf = n.callFrame;
  const key = `${cf.functionName || '(anon)'} ${(cf.url || '').replace(origin, '').split('/').slice(-2).join('/')}:${cf.lineNumber + 1}`;
  self.set(key, (self.get(key) || 0) + (dt[i] || 0) / 1000); });
const total = [...self.values()].reduce((a, b) => a + b, 0);
const idle = self.get('(idle) :0') || 0;
const top = [...self].filter(([k]) => !k.startsWith('(idle)')).sort((a, b) => b[1] - a[1]).slice(0, o.top);

const ev = rec.events.filter(e => /pointer|mouse/.test(e.name));
const durs = ev.map(e => e.dur).sort((a, b) => a - b);
const pct = p => durs.length ? Math.round(durs[Math.min(durs.length - 1, Math.floor(p * durs.length))]) : 0;
const sum = a => Math.round(a.reduce((x, y) => x + y, 0));
const mv = rec.moves.slice().sort((a, b) => a - b);
const mp = p => mv.length ? +mv[Math.min(mv.length - 1, Math.floor(p * mv.length))].toFixed(1) : 0;
const out = {
  moves: mv.length, moveMean: mv.length ? +(mv.reduce((a, b) => a + b, 0) / mv.length).toFixed(1) : 0, moveP50: mp(0.5), moveP90: mp(0.9), moveP99: mp(0.99),
  target: target.replace(origin, ''), throttle: o.throttle, floor: o.floor, domSize, wall,
  slowEvents: ev.length, split: ev.length ? ['input', 'proc', 'present'].map(k => Math.round(ev.reduce((a, e) => a + e[k], 0) / ev.length)).join('/') : '-', p50: pct(0.5), p90: pct(0.9), max: durs.at(-1) ? Math.round(durs.at(-1)) : 0,
  byName: Object.fromEntries([...new Set(ev.map(e => e.name))].map(n => [n, ev.filter(e => e.name === n).length])),
  longtasks: rec.longtasks.length, longtaskMs: sum(rec.longtasks), longestTask: Math.round(Math.max(0, ...rec.longtasks)),
  frameGaps: rec.gaps.length, worstGap: Math.round(Math.max(0, ...rec.gaps)),
  threads, phases, styleRecalcCount: styleRecalcs.length, topStyleRecalcs: styleRecalcs.slice(0, 5).map(r => `${r.ms.toFixed(1)}ms/${r.n}el`),
  busyMs: Math.round(total - idle), profiledMs: Math.round(total), errors: errors.length,
  ...(idleMut ? { idleMutationsPerSec: idleMut.perSec, fabRootElements: idleMut.rootElements } : {}),
};
if (o.json) console.log(JSON.stringify({ ...out, top }));
else {
  console.log(Object.entries(out).map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : v}`).join('\n'));
  console.log('\nself ms  function');
  for (const [k, v] of top) console.log(v.toFixed(1).padStart(7), ' ', k);
  if (topSel.length) { console.log('\nselector ms  tries  hits  selector'); for (const [k, v] of topSel) console.log((v.us / 1000).toFixed(1).padStart(7), String(v.tries).padStart(7), String(v.hits).padStart(6), ' ', k.slice(0, 160)); }
}
if (idleMut && idleMut.perSec > +opt('max-idle-mutations', 0)) {
  console.error(`FAIL: ${idleMut.perSec} mutation records a second under the fab's root at idle (panel ${idleMut.panel}), over ${+opt('max-idle-mutations', 0)}`);
  process.exitCode = 1;
}
