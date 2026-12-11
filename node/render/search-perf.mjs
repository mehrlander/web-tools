#!/usr/bin/env node
// Search view performance: what app/?view=search costs, per scenario, measured
// in a headless Chromium with the app's GitHub API reads sent LIVE through the
// sandbox's agent proxy (live-proxy.mjs supplies the credentials; the page's
// own token is a placeholder and never leaves the sandbox). Static assets and
// CDN libraries are served from the working tree by cdn.mjs, so load timings
// cover API latency and in-page work, not asset download.
//
//   node node/render/search-perf.mjs [--profile desktop|phone] [--queries floor,inquiry] [--json out.json]
//
// Profiles: desktop is 1280x800, no throttling. phone is 390x844 with CPU
// throttled 4x through CDP (Emulation.setCPUThrottlingRate); network is not
// throttled. Each scenario reports the requests it caused (count, KB, hosts,
// GitHub API calls, 304s), time to first result row and to settled (the view
// not busy and no API request for 1.5 s), DOM element count, rows rendered,
// long tasks over 50 ms, and JS heap.
import { launch } from './chromium.mjs';
import { serveRepo } from './net-harness.mjs';
import { resolveCdn } from './cdn.mjs';
import { liveFetch } from './live-proxy.mjs';
import { repoRoot } from '../repo-root.mjs';
import { writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const opt = { profile: 'desktop', queries: ['floor', 'inquiry'], json: '' };
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--profile') opt.profile = argv[++i];
  else if (argv[i] === '--queries') opt.queries = argv[++i].split(',');
  else if (argv[i] === '--json') opt.json = argv[++i];
}
const PHONE = opt.profile === 'phone';
const { origin, close } = await serveRepo(repoRoot);
const browser = await launch({ args: ['--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const ctx = await browser.newContext({ viewport: PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 },
  isMobile: PHONE, hasTouch: PHONE });
await ctx.addInitScript(() => {
  try { localStorage.setItem('ghToken', 'ghp_placeholder000000000000000000000000'); } catch {}
  window.__longTasks = [];
  try {
    new PerformanceObserver(l => { for (const e of l.getEntries()) window.__longTasks.push({ t: e.startTime, d: e.duration }); })
      .observe({ type: 'longtask', buffered: true });
  } catch {}
});
const page = await ctx.newPage();
if (PHONE) { const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 }); }

const reqs = [];
const t0 = Date.now();
let lastApi = Date.now(), inflight = 0;
const pending = new Set();
await page.route('**/*', async route => {
  const r = route.request(), url = r.url();
  const rec = { t: Date.now() - t0, method: r.method(), url, bytes: 0, status: 0, ms: 0, host: '' };
  try { rec.host = new URL(url).host; } catch {}
  reqs.push(rec);
  if (url.startsWith(origin)) { rec.host = 'local'; return route.continue(); }
  if (rec.host === 'api.github.com') {
    inflight++; lastApi = Date.now(); pending.add(url);
    const s = Date.now();
    rec.inm = !!r.headers()['if-none-match'];
    try {
      const res = await liveFetch(r.method(), url, r.headers(), r.postData());
      rec.status = res.status; rec.bytes = res.body?.length || 0; rec.ms = Date.now() - s; rec.refused = res.refused;
      await route.fulfill({ status: res.status, headers: res.headers, body: res.body });
    } catch (e) { rec.status = 'ERR'; await route.abort().catch(() => {}); }
    finally { inflight--; lastApi = Date.now(); pending.delete(url); }
    return;
  }
  const c = resolveCdn(url, repoRoot, null);
  if (c.kind === 'continue') { rec.host += ' (net)'; return route.continue(); }
  if (c.kind === 'empty') return route.fulfill({ status: 200, contentType: c.contentType, body: '' });
  rec.bytes = Buffer.byteLength(c.body); rec.status = c.status || 200;
  return route.fulfill({ status: rec.status, contentType: c.contentType, body: c.body });
});
const errors = [];
page.on('pageerror', e => errors.push(e.message.slice(0, 160)));

// Waits until the view is not busy and no API request has run for `ms`.
// Returns the settle time relative to `since`: the later of the last API
// response and the last poll that saw the view busy (100 ms granularity),
// or -1 on timeout.
const quiet = async (ms = 1500, max = 45000, since = Date.now()) => {
  const start = Date.now();
  let busy = false, lastBusy = since;
  while (Date.now() - start < max) {
    busy = await page.evaluate(() => {
      const el = document.querySelector('[x-data="searchView()"]');
      const d = el && window.Alpine?.$data?.(el);
      return !!(d && (d.busy || d.findsBusy));
    }).catch(e => 'eval: ' + e.message);
    if (busy) lastBusy = Date.now();
    if (!busy && inflight === 0 && Date.now() - lastApi > ms) return Math.max(0, Math.max(lastBusy, lastApi) - since);
    await page.waitForTimeout(100);
  }
  console.error(`  quiet timeout: busy=${busy} inflight=${inflight} pending=${[...pending].slice(0, 3).join(' ')}`);
  return -1;
};
const snap = () => page.evaluate(() => {
  const el = document.querySelector('[x-data="searchView()"]');
  const d = el && window.Alpine?.$data?.(el);
  const lt = window.__longTasks.splice(0);
  return {
    dom: document.getElementsByTagName('*').length,
    viewDom: el ? el.getElementsByTagName('*').length : 0,
    rows: el ? el.querySelectorAll('[data-part="item"]:not([x-cloak])').length : 0,
    visibleRows: el ? [...el.querySelectorAll('[data-part="item"], [data-session-result]')].filter(n => n.offsetParent).length : 0,
    sessionRows: el ? el.querySelectorAll('[data-session-result]').length : 0,
    findRows: el ? el.querySelectorAll('[data-finds] button, [data-finds] li').length : 0,
    hits: d?.hits?.length ?? null, total: d?.total ?? null, error: d?.error || '',
    longTasks: lt.length, longMs: Math.round(lt.reduce((n, x) => n + x.d, 0)), longMax: Math.round(Math.max(0, ...lt.map(x => x.d))),
    heapMB: performance.memory ? +(performance.memory.usedJSHeapSize / 1048576).toFixed(1) : null,
    stats: window.EstateSearch?.stats?.() || null,
    scope: d ? (d.repo || 'All') + (d.path ? '/' + d.path : '') : '', estateRepos: (window.__app?.estateRepos || []).length,
  };
});
// First visible result row after an action, timed in the page.
const armFirst = () => page.evaluate(() => {
  window.__first = null;
  const start = performance.now();
  const el = document.querySelector('[x-data="searchView()"]');
  const d = window.Alpine.$data(el);
  let seenBusy = false;
  const tick = () => {
    if (d.busy) seenBusy = true;
    const n = [...el.querySelectorAll('[data-part="item"], [data-session-result]')].some(x => x.offsetParent);
    if (n && !d.busy && (seenBusy || performance.now() - start > 50)) { window.__first = Math.round(performance.now() - start); return; }
    if (performance.now() - start < 120000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
});

const out = [];
async function scenario(name, act, { first = true } = {}) {
  await page.evaluate(() => window.__longTasks.splice(0)).catch(() => {});
  const n0 = reqs.length;
  if (first) await armFirst().catch(() => {});
  const s = Date.now();
  await act();
  const settleWait = await quiet(1500, 45000, s);
  const settled = settleWait;
  const firstMs = first ? await page.evaluate(() => window.__first).catch(() => null) : null;
  const mine = reqs.slice(n0);
  const api = mine.filter(r => r.host === 'api.github.com');
  const hosts = {};
  for (const r of mine) hosts[r.host] = (hosts[r.host] || 0) + 1;
  const endpoints = {};
  for (const r of api) {
    const u = new URL(r.url);
    const k = u.pathname.replace(/^\/repos\/[^/]+\/([^/]+)/, '$1')
      .replace(/(contents\/[^/]+\/[^/]+\/)[^?]+/, '$1…').replace(/git\/(trees|blobs)\/[^?]+/, 'git/$1/{sha}');
    const e = endpoints[k] || (endpoints[k] = { n: 0, kb: 0, s304: 0, refused: 0 });
    e.n++; e.kb += r.bytes / 1024; if (r.status === 304) e.s304++; if (r.refused) e.refused++;
  }
  const s1 = await snap();
  const row = {
    scenario: name, settledMs: settleWait < 0 ? 'timeout' : settled, firstMs,
    requests: mine.length, kb: Math.round(mine.reduce((n, r) => n + r.bytes, 0) / 1024),
    api: api.length, apiKB: Math.round(api.reduce((n, r) => n + r.bytes, 0) / 1024),
    api304: api.filter(r => r.status === 304).length, apiRefused: api.filter(r => r.refused).length,
    apiMaxMs: Math.max(0, ...api.map(r => r.ms)), hosts, endpoints: Object.fromEntries(Object.entries(endpoints).map(([k, e]) => [k, { ...e, kb: Math.round(e.kb) }])),
    ...s1,
  };
  out.push(row);
  console.error(`[${opt.profile}] ${name}: settled ${row.settledMs} ms, first ${firstMs} ms, ${row.requests} req (${row.api} API, ${row.apiKB} KB), rows ${row.rows}/${row.sessionRows}, dom ${row.dom}, long ${row.longTasks}x/${row.longMs}ms, heap ${row.heapMB} MB${row.error ? ', note: ' + row.error.slice(0, 80) : ''}`);
  return row;
}

const input = () => page.locator('[data-search-tab] input[data-find-input]');
const lane = (key) => page.locator('[data-search-tab] [role="tablist"] button', { hasText: new RegExp('^\\s*' + key + '\\s*$', 'i') }).first();

// 1. Cold open: the whole app booting straight into the Search view.
await scenario('open view cold (lands on Finds)', async () => {
  await page.goto(`${origin}/app/?view=search`, { waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('[x-data="searchView()"] [data-finds]', { timeout: 60000 });
}, { first: false });
// 1b. The same open again in the same browser profile: IndexedDB and
// localStorage now hold what the first open stored (in-memory caches do not).
await scenario('open view again (warm browser storage)', async () => {
  await page.reload({ waitUntil: 'load', timeout: 90000 });
  await page.waitForSelector('[x-data="searchView()"] [data-finds]', { timeout: 60000 });
}, { first: false });
// 2. The Search tab, empty query: enterSearch() lists the browsed repo.
await scenario('Search tab, empty (Names browse)', async () => {
  await page.locator('[data-tab="search"]').first().click();
});
for (const key of ['Contents', 'Sessions', 'Chats', 'Names'])
  await scenario(`lane ${key}, empty query`, async () => { await lane(key).click(); }, { first: false });

// 3. Per-keystroke work, without submitting: mutations and long tasks per key.
const typing = await page.evaluate(() => {
  const el = document.querySelector('[x-data="searchView()"]');
  window.__mut = 0;
  new MutationObserver(l => { window.__mut += l.length; }).observe(el, { subtree: true, childList: true, attributes: true, characterData: true });
  return true;
});
const keyRows = [];
await input().click();
await input().fill('');
for (const ch of 'floor') {
  await page.evaluate(() => { window.__mut = 0; window.__longTasks.splice(0); });
  const s = Date.now();
  await page.keyboard.type(ch);
  await page.waitForTimeout(400);
  const n = reqs.length;
  keyRows.push(await page.evaluate(() => ({ mutations: window.__mut, longTasks: window.__longTasks.length })));
}
console.error(`[${opt.profile}] per keystroke (no submit): ${JSON.stringify(keyRows)}`);
await input().fill('');

// 4. Each lane, each query, submitted with Enter.
for (const key of ['Names', 'Contents', 'Sessions', 'Chats']) {
  // Empty the box first: setMode() re-runs the current query in the new lane.
  await input().fill('');
  await lane(key).click();
  await quiet(500);
  for (const q of opt.queries) {
    await scenario(`${key}: "${q}"`, async () => {
      await input().fill(q);
      await input().press('Enter');
      await page.waitForTimeout(100);
    });
  }
  // Names opens scoped to the browsed repo (enterSearch); ask estate-wide too.
  if (key === 'Names') {
    await input().fill('');   // pickRepo() re-runs a query left in the box
    await page.locator('[data-search-tab] [data-slot="frame:rail-filter"] button', { hasText: /^All$/ }).first().click();
    await quiet(500);
    for (const q of opt.queries) {
      await scenario(`Names (All repos): "${q}"`, async () => {
        await input().fill(q);
        await input().press('Enter');
        await page.waitForTimeout(100);
      });
    }
  }
}
await page.evaluate(() => window.gc?.()).catch(() => {});
const end = await snap();
console.error(`[${opt.profile}] heap after all queries (after gc): ${end.heapMB} MB; caches ${JSON.stringify(end.stats)}`);
if (errors.length) console.error('page errors:', errors.slice(0, 8));

const result = { profile: opt.profile, at: new Date().toISOString(), keystrokes: keyRows, end, scenarios: out };
if (opt.json) writeFileSync(opt.json, JSON.stringify(result, null, 1));
else console.log(JSON.stringify(result, null, 1));
await browser.close(); close();
