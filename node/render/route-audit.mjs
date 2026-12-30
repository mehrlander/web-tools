#!/usr/bin/env node
// The route audit: every route of the Web Tools app (docs/app-routes.csv),
// rendered headless at desktop and phone width, with the four budget
// categories the perf-budgets inquiry names (web-tools-private
// inquiries/perf-budgets-fchj94.json, question 4) recorded per route and width:
//
//   Traffic     requests, bytes, and api.github.com calls by how each was
//               answered (local, live, blocked)
//   DOM         elements, depth, frames, and the browser's node and layout
//               counts
//   Processing  long animation frames (long tasks where the browser lacks
//               them), blocking time, script and style time, boot marks, and
//               input delay at two moments: right after the load event and
//               once the network has gone quiet
//   Memory      the JS heap when the route settles, and after a forced
//               garbage collection (what the route keeps)
//
//   node node/render/route-audit.mjs [--routes key,key] [--widths desktop,phone]
//        [--out <file.json>] [--live auto|proxy|token|off] [--channel msedge]
//
// One JSON file per run, with a header naming the date, the commit, the
// machine, Node and browser versions, the GitHub API calls the run spent and
// the guard's readings. Report only: no figure sets the exit code; a route
// that fails to render is recorded with its error and the run goes on.
//
// What is served. As in boot-timing.mjs and netlog.mjs, the app is served from
// this working tree over loopback and every external request goes through
// net-harness.mjs's route: own code, third-party libraries and this
// repository's API reads are answered from local files (cdn.mjs), a sibling
// repository's from its checkout (cdn.mjs siblingRoot, which also finds the
// Lenovo's <repo>/main layout), and writes are refused. So the figures measure
// the app's own work with no network round trip, and byte counts are the
// uncompressed bodies, not gzip on the wire.
//
// The GitHub API reads no local rule answers go live, since a route whose
// reads are refused draws less than a reader's does: this script sets
// SHOT_LIVE_API (cdn.mjs) for its own run, from --live, whatever the shell
// has. They go behind live-budget.mjs's guard, which reads the credential's
// remaining core calls once before the run, refuses to start below its floor
// (by default the limit less 3,500 calls; LIVE_FLOOR sets another count of
// calls left) and answers every further live read 404 locally once a live
// answer falls below it. --live picks the credential:
//   proxy  the sandbox's agent proxy (live-proxy.mjs), which attaches its own
//   token  this machine's own token, from GH_TOKEN, GITHUB_TOKEN or
//          `gh auth token`; it is seeded where the app keeps it (localStorage
//          ghToken, as netlog.mjs does) and sent to api.github.com only
//   off    no live reads: each is answered 404 here
//   auto   (default) proxy where the agent proxy's CA bundle is present,
//          otherwise token where one resolves, otherwise off
//
// Windows. Paths go through node:path and git and gh are spawned without a
// shell. Where Playwright's own Chromium is not installed, the run launches
// the installed Microsoft Edge (--channel msedge, tried by itself on Windows),
// which is Chromium and reports the same entries.
//
// Drives a browser, so it is named without `.test.` and stays out of npm test;
// the arithmetic below is pure and checked by node/test/route-audit.test.mjs.

import os from 'node:os';
import path from 'node:path';
import { readFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { frameStats, median } from './boot-stats.mjs';

export const WIDTHS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
};
// Network quiet (ms) that counts as settled, the longest wait for it after the
// load event, and the dwell after it before the figures are read.
export const QUIET = 1000, CAP = 20000, DWELL = 2000;

// A sample for each placeholder the routes file's addresses carry, so every
// route renders with something real in it.
export const SAMPLES = {
  landing: 'repo=mehrlander/web-tools',
  project: 'repo=mehrlander/home&view=project&project=projects/bills',
  program: 'view=program&program=background',
  app: 'view=app&appRepo=mehrlander/web-tools&appPath=pages/diff-tool.html',
};

/** A minimal CSV reader: quoted fields, doubled quotes, newlines in quotes. */
export function parseCsv(text) {
  const rows = []; let row = [], f = '', q = false;
  const s = String(text).replace(/^\uFEFF/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === '"' && s[i + 1] === '"') { f += '"'; i++; }
      else if (c === '"') q = false;
      else f += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(f); f = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(f); f = ''; if (row.some(x => x !== '')) rows.push(row); row = [];
    } else f += c;
  }
  row.push(f); if (row.some(x => x !== '')) rows.push(row);
  const [head, ...body] = rows;
  return body.map(r => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

/**
 * The query each route renders with: its address with optional [..] parts
 * dropped and the first of several ` | ` forms kept, or its sample. The shell
 * (no address) renders as the bare app. A route whose address still carries a
 * <placeholder> and has no sample gets `error`.
 */
export function routeTargets(rows, samples = SAMPLES) {
  return rows.map(r => {
    if (samples[r.key]) return { key: r.key, group: r.group, query: samples[r.key], sample: true };
    let a = String(r.address || '').split(' | ')[0].trim().replace(/\[[^\]]*\]/g, '').replace(/^\?/, '');
    if (/[<>]/.test(a)) return { key: r.key, group: r.group, query: null, error: 'address has a placeholder and no sample: ' + r.address };
    return { key: r.key, group: r.group, query: a };
  });
}

/**
 * Whether a load ended off its route: on the app's token view (`here`) when
 * the route asked for another, as when a failed read or write sends the app
 * there. Such a load measured that view, not the route.
 */
export function offRoute(query, view) {
  return view === 'here' && new URLSearchParams(query || '').get('view') !== 'here';
}

/** Which class a request's host falls in, for the Traffic split. */
export function hostClass(url, origin) {
  if (origin && url.startsWith(origin)) return 'loopback';
  let h = ''; try { h = new URL(url).hostname; } catch { return 'other'; }
  if (h === 'api.github.com') return 'api';
  if (/(^|\.)github\.io$|^raw\.githubusercontent\.com$/.test(h)) return 'own';
  if (/jsdelivr|unpkg|cdnjs|fonts\.(googleapis|gstatic)\.com|esm\.sh|tailwindcss/.test(h)) return 'cdn';
  return 'other';
}

/**
 * The Traffic figures from net-harness's request records ({ url, kind, bytes,
 * status, method }; route-audit sets kind to live, budget or refused on the
 * API reads its live hook took).
 */
export function traffic(reqs, origin) {
  const by = {};
  const api = { calls: 0, local: 0, live: 0, refused: 0, blocked: 0, liveStatus: {}, refusedPaths: [] };
  let bytes = 0;
  for (const r of reqs) {
    const c = hostClass(r.url, origin);
    const g = by[c] ||= { requests: 0, bytes: 0 };
    g.requests++; g.bytes += r.bytes || 0; bytes += r.bytes || 0;
    if (c !== 'api') continue;
    api.calls++;
    if (r.kind === 'live' || r.kind === 'continue') {
      api.live++;
      const s = String(r.status ?? '?'); api.liveStatus[s] = (api.liveStatus[s] || 0) + 1;
    } else if (r.kind === 'refused') {
      api.refused++;
      let p = r.url; try { p = new URL(r.url).pathname; } catch {}
      p = `${r.status ?? '?'} ${p}`;
      if (api.refusedPaths.length < 5 && !api.refusedPaths.includes(p)) api.refusedPaths.push(p);
    } else if (r.kind === 'fulfill' || r.kind === 'empty') api.local++;
    else api.blocked++;
  }
  return { requests: reqs.length, bytes, byHost: by, api };
}

/** Input delay from the probe records ({ delay, dur }): count, worst and median. */
export function inputStats(probes) {
  const d = (probes || []).map(p => p.delay).filter(Number.isFinite);
  return { probes: d.length, worstDelayMs: d.length ? Math.max(...d) : null, medianDelayMs: median(d) };
}

/** The Processing figures from what the page reported. */
export function processing(page, metrics) {
  const frames = (page.frames || []).map(f => ({ start: f.start, duration: f.dur }));
  const fs = frameStats(frames);
  return {
    frameType: page.frameType,
    longFrames: page.frameType ? fs.longFrames : null,
    blockingMs: page.frameType ? Math.round(fs.blockingMs) : null,
    worstFrameMs: page.frameType ? fs.worstFrame : null,
    topScripts: page.topScripts || [],
    scriptMs: metrics.ScriptDuration != null ? Math.round(metrics.ScriptDuration * 1000) : null,
    styleMs: metrics.RecalcStyleDuration != null ? Math.round(metrics.RecalcStyleDuration * 1000) : null,
    layoutMs: metrics.LayoutDuration != null ? Math.round(metrics.LayoutDuration * 1000) : null,
    taskMs: metrics.TaskDuration != null ? Math.round(metrics.TaskDuration * 1000) : null,
    marks: page.marks,
    inputAtLoad: inputStats(page.inputAtLoad),
    inputSettled: inputStats(page.inputSettled),
  };
}

// The figures summarised across routes: per width, each figure's median and
// its three heaviest routes.
export const FIGURES = {
  requests: r => r.traffic?.requests,
  bytes: r => r.traffic?.bytes,
  apiCalls: r => r.traffic?.api?.calls,
  apiLive: r => r.traffic?.api?.live,
  elements: r => r.dom?.elements,
  nodes: r => r.dom?.nodes,
  longFrames: r => r.processing?.longFrames,
  blockingMs: r => r.processing?.blockingMs,
  worstFrameMs: r => r.processing?.worstFrameMs,
  scriptMs: r => r.processing?.scriptMs,
  settledMs: r => r.processing?.marks?.settled,
  inputDelayAtLoadMs: r => r.processing?.inputAtLoad?.worstDelayMs,
  heapMB: r => r.memory?.heapMB,
  heapAfterGcMB: r => r.memory?.heapAfterGcMB,
};

export function summarize(results) {
  const out = {};
  for (const w of [...new Set(results.map(r => r.width))]) {
    // A load that ended on the token view measured that view, not its route.
    const rows = results.filter(r => r.width === w && !r.error && !r.offRoute);
    out[w] = {};
    for (const [k, f] of Object.entries(FIGURES)) {
      const vals = rows.map(r => ({ key: r.key, v: f(r) })).filter(x => Number.isFinite(x.v));
      out[w][k] = { median: median(vals.map(x => x.v)), heaviest: vals.sort((a, b) => b.v - a.v).slice(0, 3).map(x => [x.key, x.v]) };
    }
  }
  return out;
}

const round1 = (b) => b == null ? null : Math.round(b / 1048576 * 10) / 10;

/** This machine's own token, without printing it: GH_TOKEN, GITHUB_TOKEN, then `gh auth token`. */
export function machineToken(env = process.env, spawn = spawnSync) {
  for (const k of ['GH_TOKEN', 'GITHUB_TOKEN']) if ((env[k] || '').trim()) return { token: env[k].trim(), from: k };
  try {
    const r = spawn('gh', ['auth', 'token'], { encoding: 'utf8', windowsHide: true });
    const t = (r.stdout || '').trim();
    if (r.status === 0 && t) return { token: t, from: 'gh auth token' };
  } catch {}
  return null;
}

/** Which live mode `auto` resolves to here. */
export function liveMode(asked, { env = process.env, ca = '/root/.ccr/ca-bundle.crt', token = () => machineToken(env) } = {}) {
  if (asked && asked !== 'auto') return asked;
  if ((env.HTTPS_PROXY || env.https_proxy) && existsSync(ca)) return 'proxy';
  return token() ? 'token' : 'off';
}

// ── The run ───────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const o = { routes: null, widths: Object.keys(WIDTHS), out: null, live: 'auto', channel: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--routes') o.routes = argv[++i].split(',').filter(Boolean);
    else if (a === '--widths') o.widths = argv[++i].split(',').filter(Boolean);
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--live') o.live = argv[++i];
    else if (a === '--channel') o.channel = argv[++i];
    else throw new Error('route-audit: unknown argument ' + a);
  }
  for (const w of o.widths) if (!WIDTHS[w]) throw new Error('route-audit: unknown width ' + w);
  if (!['auto', 'proxy', 'token', 'off'].includes(o.live)) throw new Error('route-audit: --live takes auto, proxy, token or off');
  return o;
}

// Runs in the page before any of its scripts: the browser-perf kit itself
// (lib/kits/browser-perf.js, whose observers then see the whole boot; the app
// finds it present and keeps it), the boot marks, and the input probe's
// listener, which reads how long a key press waited before its handler ran.
function initScript() {
  document.addEventListener('alpine:initialized', () => { window.__auditAlpine = performance.now(); }, { once: true });
  window.__auditInput = [];
  addEventListener('keydown', (e) => {
    if (e.key !== 'Shift') return;
    window.__auditInput.push({ delay: Math.round(performance.now() - e.timeStamp) });
  }, true);
}

async function readPage(tab) {
  return tab.evaluate(() => {
    const BP = window.BrowserPerf;
    const st = BP ? BP.state : { frames: [], tasks: [] };
    const origin = performance.timeOrigin;
    const useFrames = st.frames.length || (BP && BP.state.kinds['long-animation-frame']);
    const list = useFrames ? st.frames : st.tasks;
    const frames = list.map(f => ({ start: f.t - origin, dur: f.dur }));
    const sum = BP ? BP.summary(st, Date.now(), { window: 1e9, frameWindow: 1e9 }) : null;
    const nav = performance.getEntriesByType('navigation')[0];
    const ends = performance.getEntriesByType('resource').map(r => r.responseEnd);
    let depth = 0;
    const walk = (el, d) => { if (d > depth) depth = d; for (const c of el.children) walk(c, d + 1); };
    walk(document.documentElement, 1);
    const counts = BP?.elementCounts?.(document);
    return {
      frameType: BP ? (BP.state.kinds['long-animation-frame'] ? 'long-animation-frame' : BP.state.kinds.longtask ? 'longtask' : null) : null,
      frames,
      topScripts: sum ? sum.scripts.slice(0, 3).map(s => ({ who: s.who, ms: s.ms, n: s.n })) : [],
      marks: {
        dcl: nav ? Math.round(nav.domContentLoadedEventEnd) : null,
        load: nav ? Math.round(nav.loadEventEnd) : null,
        alpine: window.__auditAlpine != null ? Math.round(window.__auditAlpine) : null,
        settled: Math.round(Math.max(nav?.loadEventEnd || 0, window.__auditAlpine || 0, ...ends)),
      },
      dom: { elements: counts?.elements ?? document.getElementsByTagName('*').length,
        depth, iframes: document.querySelectorAll('iframe').length,
        elementsInFrames: counts?.elementsInFrames ?? null, elementsWithFrames: counts?.total ?? null,
        framesIncludingNested: counts?.frames.length ?? null, unreadableFrames: counts?.unreadable ?? null },
      heapPerf: performance.memory ? performance.memory.usedJSHeapSize : null,
      title: document.title,
      view: (window.__app && window.__app.view) || null,
      authFail: (() => { try { const f = window.__app && window.__app.authFail; return f ? { status: f.status, method: f.method, path: String(f.path || '').slice(0, 120), repo: f.repo || '', hadToken: !!f.hadToken, message: String(f.message || '').slice(0, 160) } : null; } catch (e) { return null; } })(),
    };
  });
}

async function probeInput(tab, n = 3) {
  const before = await tab.evaluate(() => window.__auditInput.length).catch(() => 0);
  for (let i = 0; i < n; i++) { await tab.keyboard.press('Shift').catch(() => {}); await tab.waitForTimeout(50); }
  return tab.evaluate((b) => window.__auditInput.slice(b), before).catch(() => []);
}

async function metricsOf(cdp) {
  if (!cdp) return {};
  try { const { metrics } = await cdp.send('Performance.getMetrics'); return Object.fromEntries(metrics.map(m => [m.name, m.value])); }
  catch { return {}; }
}

async function auditOne({ browser, origin, target, width, mode, token, live, kit, repoRoot, guardAndRecord, newContext }) {
  const ctx = await newContext(browser, { token: mode === 'token' ? token : '', ...WIDTHS[width] });
  const reqs = [];
  try {
    await ctx.addInitScript(initScript);
    await ctx.addInitScript({ content: kit });
    const tab = await ctx.newPage();
    const errors = [];
    tab.on('pageerror', e => errors.push(String(e.message).split('\n')[0].slice(0, 160)));
    await guardAndRecord(tab, { origin, root: repoRoot, reqs, siblingTrees: true, live });
    let cdp = null;
    try { cdp = await ctx.newCDPSession(tab); await cdp.send('Performance.enable'); } catch { cdp = null; }
    let inflight = 0, lastChange = Date.now();
    const done = () => { inflight--; lastChange = Date.now(); };
    tab.on('request', () => { inflight++; lastChange = Date.now(); });
    tab.on('requestfinished', done);
    tab.on('requestfailed', done);
    const url = `${origin}/app/${target.query ? '?' + target.query : ''}`;
    const t0 = Date.now();
    await tab.goto(url, { waitUntil: 'load', timeout: 60000 });
    const inputAtLoad = await probeInput(tab);
    const start = Date.now();
    let capped = true;
    while (Date.now() - start < CAP) {
      if (inflight <= 0 && Date.now() - lastChange >= QUIET) { capped = false; break; }
      await tab.waitForTimeout(100);
    }
    await tab.waitForTimeout(DWELL);
    const inputSettled = await probeInput(tab);
    await tab.waitForTimeout(300);
    const page = await readPage(tab);
    const m = await metricsOf(cdp);
    let gc = {};
    if (cdp) { try { await cdp.send('HeapProfiler.collectGarbage'); gc = await metricsOf(cdp); } catch {} }
    return {
      key: target.key, width, query: target.query, ms: Date.now() - t0, capped, title: page.title, view: page.view,
      offRoute: offRoute(target.query, page.view),
      authFail: page.authFail,
      traffic: traffic(reqs, origin),
      dom: { ...page.dom, nodes: m.Nodes ?? null, listeners: m.JSEventListeners ?? null, documents: m.Documents ?? null,
             layouts: m.LayoutCount ?? null, styleRecalcs: m.RecalcStyleCount ?? null },
      processing: processing({ ...page, inputAtLoad, inputSettled }, m),
      memory: { heapMB: round1(m.JSHeapUsedSize ?? page.heapPerf), heapTotalMB: round1(m.JSHeapTotalSize),
                heapAfterGcMB: round1(gc.JSHeapUsedSize) },
      pageErrors: errors.slice(0, 5), pageErrorCount: errors.length,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}

function gitInfo(root) {
  const g = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', windowsHide: true });
  return { commit: g('rev-parse', 'HEAD').stdout.trim() || null, branch: g('rev-parse', '--abbrev-ref', 'HEAD').stdout.trim() || null,
           dirty: !!g('status', '--porcelain', '--untracked-files=no').stdout.trim() };
}

async function main() {
  const o = parseArgs(process.argv.slice(2));
  const { repoRoot } = await import('../repo-root.mjs');
  const { serveRepo, guardAndRecord, newContext } = await import('./net-harness.mjs');
  const { launch } = await import('./chromium.mjs');
  const { liveFetch } = await import('./live-proxy.mjs');
  const { budgetGuard, readBudget } = await import('./live-budget.mjs');
  const { reclassify, endRender } = await import('./api-tally.mjs');
  const log = (s) => console.error(s);

  const rows = parseCsv(readFileSync(path.join(repoRoot, 'docs', 'app-routes.csv'), 'utf8'));
  let targets = routeTargets(rows);
  const unknown = (o.routes || []).filter(k => !targets.some(t => t.key === k));
  if (unknown.length) throw new Error(`route-audit: no route ${unknown.join(', ')} in docs/app-routes.csv`);
  if (o.routes) targets = targets.filter(t => o.routes.includes(t.key));
  const kit = readFileSync(path.join(repoRoot, 'lib', 'kits', 'browser-perf.js'), 'utf8');

  // The guard: one live read before the run, then each live answer's figure.
  const mode = liveMode(o.live);
  const tok = mode === 'token' ? machineToken() : null;
  if (mode === 'token' && !tok) throw new Error('route-audit: --live token, but no token from GH_TOKEN, GITHUB_TOKEN or `gh auth token`');
  const { fetch: undiciFetch } = await import('undici');
  const withToken = (u, opts) => undiciFetch(u, { ...opts, headers: { ...opts.headers, authorization: 'Bearer ' + tok.token } });
  const read = mode === 'token' ? () => readBudget({ fetchImpl: withToken }) : () => readBudget();
  const guard = mode === 'off' ? null : budgetGuard({ read, log });
  // cdn.mjs refuses an unanswered read unless this allows it; allowed, the read
  // goes to the `live` hook below and nowhere else.
  if (mode === 'off') delete process.env.SHOT_LIVE_API;
  else process.env.SHOT_LIVE_API = mode === 'proxy' ? 'proxy' : '1';
  if (mode === 'proxy') (await import('./cdn.mjs')).relayLiveReads();
  let budgetStart = null;
  if (guard) budgetStart = await guard.start();   // throws below the floor: nothing runs
  log(`route-audit: ${targets.length} route(s) × ${o.widths.length} width(s), live reads: ${mode}${tok ? ' (' + tok.from + ')' : ''}`);

  // The live hook net-harness hands each API read no local rule answered. With
  // --live off none arrives: cdn.mjs refuses them.
  let liveCalls = 0;
  const notFound = (message) => ({ status: 404, contentType: 'application/json', body: JSON.stringify({ message }) });
  const live = async (route, rec) => {
    const q = route.request(), url = q.url();
    if (guard.tripped) {
      rec.kind = 'budget';
      reclassify(url, 'blocked');   // resolveCdn counted it live-anon
      return route.fulfill(notFound('Not Found (route-audit: below the live-read floor)'));
    }
    liveCalls++;
    if (mode === 'proxy') {
      try {
        const { refused, budget, ...f } = await liveFetch(q.method(), url, q.headers(), q.postData(), guard);
        rec.kind = budget ? 'budget' : refused ? 'refused' : 'live';
        rec.status = refused || f.status;
        rec.bytes = f.body ? Buffer.byteLength(f.body) : 0;
        return route.fulfill(f);
      } catch (e) { rec.kind = 'refused'; rec.status = 'FAIL'; return route.abort(); }
    }
    // token: the page's own request, carrying the seeded token, is fetched
    // here, so its answer's rate figure feeds the guard before the page sees
    // it. A 401 or 403 is answered 404, as live-proxy.mjs answers it: the app
    // sends any 401 or 403 to its token view (routeAuthFail), so passing one on
    // measures that view instead of the route. The first audit on the Lenovo
    // (2026-12-21) ended 54 of 58 loads on the token view, sent there by a
    // refused write answered 403, with 239 reads
    // answered 403 besides.
    try {
      const resp = await route.fetch();
      guard.note(resp.headers());
      const status = resp.status();
      if (status === 401 || status === 403) {
        rec.kind = 'refused'; rec.status = status;
        return route.fulfill(notFound(`Not Found (route-audit: GitHub answered ${status})`));
      }
      const body = await resp.body();
      rec.kind = 'live'; rec.status = status; rec.bytes = body.length;
      return route.fulfill({ response: resp, body });
    } catch (e) { rec.kind = 'refused'; rec.status = 'FAIL'; return route.abort(); }
  };

  const { origin, close } = await serveRepo(repoRoot);
  const channel = o.channel || null;
  let browser;
  try { browser = await launch({ args: ['--no-sandbox'], ...(channel ? { channel } : {}) }); }
  catch (e) {
    if (channel || process.platform !== 'win32' || !/Executable doesn't exist/.test(String(e?.message))) throw e;
    log('route-audit: Playwright\'s Chromium is not installed; launching the installed Microsoft Edge');
    browser = await launch({ args: ['--no-sandbox'], channel: 'msedge' });
  }
  const results = [];
  const started = new Date();
  try {
    // One discarded load, so no figure carries the browser's first navigation.
    await auditOne({ browser, origin, target: { key: 'warm-up', query: '' }, width: 'desktop', mode, token: tok?.token, live, kit, repoRoot,
      guardAndRecord, newContext }).catch(() => {});
    endRender();
    for (const t of targets) for (const w of o.widths) {
      if (t.error) { results.push({ key: t.key, width: w, error: t.error }); continue; }
      try {
        const r = await auditOne({ browser, origin, target: t, width: w, mode, token: tok?.token, live, kit, repoRoot,
          guardAndRecord, newContext });
        results.push(r);
        log(`${t.key.padEnd(12)} ${w.padEnd(7)} ${String(r.traffic.requests).padStart(4)} req ${String(Math.round(r.traffic.bytes / 1024)).padStart(6)} KB ` +
            `api ${r.traffic.api.calls}/${r.traffic.api.live} live  ${String(r.dom.elements).padStart(6)} el  ` +
            `${r.processing.longFrames ?? '?'} long, ${r.processing.blockingMs ?? '?'} ms blocking  ${r.memory.heapMB} MB`);
      } catch (e) {
        results.push({ key: t.key, width: w, query: t.query, error: String(e.message || e).split('\n')[0].slice(0, 200) });
        log(`${t.key} ${w}: failed, ${e.message}`);
      }
      endRender();
    }
  } finally {
    await browser.close().catch(() => {});
    close();
  }
  const ended = new Date();
  let budgetEnd = null;
  if (guard) { try { budgetEnd = await read(); } catch (e) { log('route-audit: closing guard reading failed: ' + e.message); } }

  const cpus = os.cpus();
  const header = {
    tool: 'node/render/route-audit.mjs',
    date: started.toISOString().slice(0, 10), started: started.toISOString(), ended: ended.toISOString(),
    wallSeconds: Math.round((ended - started) / 1000),
    ...gitInfo(repoRoot),
    machine: { host: os.hostname(), platform: `${os.platform()} ${os.release()}`, cpus: cpus.length, cpu: cpus[0]?.model?.trim() || null,
               memoryGB: Math.round(os.totalmem() / 1073741824) },
    node: process.version, browser: `${browser.browserType().name()}${channel ? ' (' + channel + ')' : ''} ${browser.version()}`,
    widths: Object.fromEntries(o.widths.map(w => [w, WIDTHS[w]])), settle: { quietMs: QUIET, capMs: CAP, dwellMs: DWELL },
    samples: SAMPLES,
    api: {
      live: mode, credential: tok ? tok.from : mode === 'proxy' ? 'agent proxy' : null,
      liveCalls, calls: results.reduce((s, r) => s + (r.traffic?.api?.calls || 0), 0),
      guard: guard ? { floor: guard.floor, tripped: guard.tripped,
        start: budgetStart && { remaining: budgetStart.remaining, limit: budgetStart.limit, reset: new Date(budgetStart.reset).toISOString() },
        end: budgetEnd && { remaining: budgetEnd.remaining, limit: budgetEnd.limit, reset: new Date(budgetEnd.reset).toISOString() } } : null,
    },
    totals: {
      loads: results.length, failed: results.filter(r => r.error).length, offRoute: results.filter(r => r.offRoute).length,
      requests: results.reduce((s, r) => s + (r.traffic?.requests || 0), 0),
      bytes: results.reduce((s, r) => s + (r.traffic?.bytes || 0), 0),
    },
  };
  const doc = { header, summary: summarize(results), routes: results };
  const out = o.out ? path.resolve(o.out) : path.join(repoRoot, 'node', '.preview', 'route-audit', `${header.started.slice(0, 19).replace(/:/g, '')}.json`);
  mkdirSync(path.dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(doc, null, 1) + '\n');
  log(`route-audit: ${results.length} load(s), ${header.totals.failed} failed, ${header.totals.offRoute} off route and left out of the medians, ${header.wallSeconds} s, ${liveCalls} live API call(s)` +
      (guard ? `, guard ${budgetStart?.remaining} -> ${budgetEnd?.remaining ?? '?'}${guard.tripped ? ' (TRIPPED)' : ''}` : ''));
  console.log('wrote: ' + out);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((e) => { console.error(e.message || e); process.exit(2); });
}
