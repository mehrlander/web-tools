#!/usr/bin/env node
// How long each page waits on GitHub: load pages headless, record their
// api.github.com calls, and estimate the wait a reader would see from the
// calls' shape and a table of field latencies (node/render/net-wait.mjs says
// how, and what the estimate does and does not claim).
//
//   npm run net-wait -- <page...>            the named pages
//   npm run net-wait -- --all                app/index.html, then every page
//                                            pages-shots shoots
//       [--jobs N] [--settle MS] [--cap MS] [--visitor] [--git-api MODE]
//       [--table <json>] [--summary <file>]
//
// A page may carry its own address: `pages/session.html#id=b9716e4b` or
// `pages/branch.html?gh=o/r@b`. A page named bare gets its shot-query meta,
// as pages-shots and page-measures give it, so --all measures what they shoot.
//
// NOTHING REACHES GITHUB'S API. SHOT_LIVE_API is cleared before any page
// loads, so every api.github.com call that cdn.mjs cannot answer from this
// checkout or a sibling checkout beside it is answered with a local 404, and
// net-harness.mjs refuses every write. No token is read from the environment.
// The run's render-api tally must read live-proxy=0 and live-anon=0; if it does
// not, the report says so once every page is done and the run exits 3.
//
// A placeholder token is seeded (not a credential: it never leaves this
// machine, since no API call does), so the paths a signed-in reader runs are
// taken, as in the owner's browser: the app made 270 calls that way against 19
// as a visitor (2026-12-18). --visitor seeds none.
// --git-api sets SHOT_GIT_API (default `siblings`: branch, compare and pull
// reads of the other repositories answered from their checkouts' git refs;
// `1` adds this repository's; `off` leaves it unset).
//
// TIMING comes from the browser, not from this process: a PerformanceObserver
// installed before any page script keeps every resource entry (gh-boot.js
// caps the buffer at 600), in every frame, on the page's own clock. A route
// handler here that blocks (a git spawn) therefore does not shift when a call
// was issued. Method and bytes come from the route's record of the same URL;
// the bytes are the body gzipped, as GitHub sends it.
//
// A page is done when no request has started for --settle ms (default 2500)
// after load, or at --cap ms (default 25000).
//
// Output: node/.preview/net-wait/report.md and report.json (gitignored), and
// the report appended to --summary when given (a workflow's job summary).

import { mkdir, readFile, writeFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { launch } from './chromium.mjs';
import { serveRepo, newContext, guardAndRecord, visit, numberOf } from './net-harness.mjs';
import { endRender, parseLine } from './api-tally.mjs';
import { estimateWait, busySpan, endpointOf, latencyOf, DEFAULTS } from './net-wait.mjs';
import { median } from './boot-stats.mjs';
import { listPages } from '../build/pages-shots.mjs';
import { repoRoot } from '../repo-root.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(name); return i < 0 ? dflt : args.splice(i, 2)[1]; };
const flag = name => { const i = args.indexOf(name); return i >= 0 && !!args.splice(i, 1); };
const number = (name, dflt, least) => numberOf(name, opt(name, dflt), least);
const summary = opt('--summary'), jobs = number('--jobs', 2, 1), settleMs = number('--settle', 2500), capMs = number('--cap', 25000);
const tablePath = path.resolve(repoRoot, opt('--table', 'data/net-wait/latency.json'));
const gitApi = opt('--git-api', 'siblings'), signedIn = !flag('--visitor'), all = flag('--all'), simulate = !flag('--no-simulate');
const OUT = path.join(repoRoot, 'node/.preview/net-wait');
const REFERENCE = 'app/index.html';

// Before any request is resolved: cdn.mjs reads these per call.
delete process.env.SHOT_LIVE_API;
if (gitApi === 'off') delete process.env.SHOT_GIT_API; else process.env.SHOT_GIT_API = gitApi;

const pages = all ? [REFERENCE, ...(await listPages()).map(p => p.src).filter(p => p !== REFERENCE)] : args;
if (!pages.length) { console.error('net-wait: name pages, or pass --all'); process.exit(2); }
const table = JSON.parse(await readFile(tablePath, 'utf8'));

// Every resource entry, in every frame, past the buffer's cap.
const OBSERVE = () => {
  const keep = window.__netWaitRes = [];
  const origin = performance.timeOrigin;
  try {
    new PerformanceObserver(list => {
      for (const e of list.getEntries())
        keep.push({ url: e.name, start: origin + e.startTime, end: origin + e.responseEnd, type: e.initiatorType });
    }).observe({ type: 'resource', buffered: true });
  } catch {}
};

const { origin, close } = await serveRepo(repoRoot);
const browser = await launch({ args: ['--no-sandbox'] });
const tally = { local: 0, 'live-proxy': 0, 'live-anon': 0, blocked: 0 };
const GAPS = [250, 500, 1500, 5000];

const sleep = ms => new Promise(r => setTimeout(r, ms));
const isApi = url => { try { return new URL(url).hostname === 'api.github.com'; } catch { return false; } };

// One load of one page. With `hold`, every API answer is held back by its
// endpoint's latency from the table before the usual route answers it (a
// later route runs first; route.fallback() hands on to net-harness's).
async function load(rel, address, hold) {
  const ctx = await newContext(browser, { token: signedIn ? 'ghp_netwait_placeholder_not_a_credential' : '' });
  await ctx.addInitScript(OBSERVE);
  const page = await ctx.newPage();
  const reqs = [], t0 = Date.now();
  await guardAndRecord(page, { origin, root: repoRoot, reqs, t0, siblingTrees: true });
  if (hold) await page.route(u => u.hostname === 'api.github.com', async route => {
    const q = route.request();
    await sleep(latencyOf(endpointOf(q.url(), q.method()), table).ms);
    return route.fallback();
  });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message.slice(0, 160)));
  // A call no local rule answered gets cdn.mjs's live-API-off 404, which says
  // so in its body; a 404 for a file that is not there does not. Counted here,
  // per page: the render-api tally is per process, and pages load side by side.
  const missed = {}, reading = [];
  page.on('response', resp => {
    if (resp.status() !== 404 || !isApi(resp.url())) return;
    reading.push(resp.text().then(t => {
      if (!/live API off/.test(t)) return;
      const e = endpointOf(resp.url(), resp.request().method());
      missed[e] = (missed[e] || 0) + 1;
    }).catch(() => {}));
  });
  let loadErr = null;
  try { await visit(page, `${origin}/${rel}${address}`, { waitUntil: 'load', timeout: 30000 }); }
  catch (e) { loadErr = e.message.split('\n')[0]; }
  // Settle: no new request for settleMs, or the cap.
  let seen = -1, quietSince = Date.now();
  while (Date.now() - t0 < capMs) {
    await sleep(250);
    if (reqs.length !== seen) { seen = reqs.length; quietSince = Date.now(); }
    else if (Date.now() - quietSince >= settleMs) break;
  }
  const capped = Date.now() - t0 >= capMs;
  const entries = [];
  for (const f of page.frames()) {
    try { entries.push(...await f.evaluate(() => window.__netWaitRes || [])); } catch {}
  }
  await Promise.all(reading);
  await ctx.close();
  const line = parseLine(endRender());
  for (const k of Object.keys(tally)) tally[k] += line?.counts[k] || 0;

  // Method and bytes from the route's records, matched by URL in order.
  const byUrl = new Map();
  for (const r of reqs) { if (!byUrl.has(r.url)) byUrl.set(r.url, []); byUrl.get(r.url).push(r); }
  const api = entries.filter(e => isApi(e.url)).sort((a, b) => a.start - b.start);
  const zero = api.length ? api[0].start : 0;
  const records = api.map(e => {
    const r = byUrl.get(e.url)?.shift();
    return { url: e.url, method: r?.method || (/\/graphql$/.test(new URL(e.url).pathname) ? 'POST' : 'GET'),
             start: e.start - zero, end: e.end > 0 ? e.end - zero : null, bytes: wireBytes(r), matched: !!r };
  });
  return { records, missed, unanswered: Object.values(missed).reduce((a, b) => a + b, 0), routed: reqs.filter(r => isApi(r.url)).length, observed: api.length,
           unmatched: records.filter(r => !r.matched).length, capped, loadErr, errors: errors.slice(0, 5) };
}

// A body's size as GitHub sends it, gzipped, at zlib's default level. Pages
// share their large files, so one size is kept per URL and body length.
const wired = new Map();
function wireBytes(r) {
  if (!r?.body) return r?.bytes || 0;
  const key = `${r.bytes} ${r.url}`;
  if (!wired.has(key)) wired.set(key, gzipSync(r.body).length);
  return wired.get(key);
}

async function measure(arg) {
  const [, rel, given = ''] = /^([^?#]*)(.*)$/.exec(arg);
  const html = await readFile(path.join(repoRoot, rel), 'utf8').catch(() => null);
  if (html == null) return { page: arg, error: 'no such page' };
  const meta = html.match(/<meta\s+name="shot-query"\s+content="([^"]*)"/);   // as pages-shots and page-measures read it
  const address = given || (meta ? '?' + meta[1] : '');
  const plain = await load(rel, address, false);
  const est = estimateWait(plain.records, table);
  // How much the inferred chain leans on the gap limit: the same calls at tighter and looser limits.
  const sensitivity = Object.fromEntries(GAPS.map(g => { const e = estimateWait(plain.records, table, { maxGapMs: g });
    return [g, { depth: e.depth, chainMs: e.chainMs }]; }));
  let sim = null;
  if (simulate && plain.observed) {
    const held = await load(rel, address, true);
    const span = busySpan(held.records, { maxGapMs: est.params.maxGapMs });
    const heldEst = estimateWait(held.records, table);
    sim = { calls: held.observed, spanMs: span.ms, spanCalls: span.calls, later: span.later, depth: heldEst.depth,
            waitMs: span.ms + est.transferMs, capped: held.capped, unanswered: held.unanswered };
  }
  const { records, ...rest } = plain;
  return { page: arg, address, ...est, sensitivity, sim, ...rest,
           waitMs: sim ? sim.waitMs : est.estimateMs };
}

await mkdir(OUT, { recursive: true });
const t0 = Date.now();
const queue = [...pages], rows = [];
await Promise.all(Array.from({ length: Math.min(jobs, pages.length) }, async () => {
  while (queue.length) {
    const p = queue.shift();
    const r = await measure(p).catch(e => ({ page: p, error: String(e.message || e).split('\n')[0] }));
    rows.push(r);
    console.error(`net-wait: ${p}: ${r.error || `${r.calls} calls, depth ${r.depth}, inferred ~${(r.estimateMs / 1000).toFixed(1)} s` +
      (r.sim ? `, simulated ~${(r.sim.waitMs / 1000).toFixed(1)} s` : '')}`);
  }
}));
await browser.close(); close();
const wall = ((Date.now() - t0) / 1000).toFixed(0);

// ---- report ----
const s = ms => (ms / 1000).toFixed(1) + ' s';
const kb = b => b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.round(b / 1024) + ' KB';
const cell = v => String(v).replace(/\|/g, '\\|');
rows.sort((a, b) => (b.waitMs ?? -1) - (a.waitMs ?? -1) || a.page.localeCompare(b.page));
const ok = rows.filter(r => !r.error);
const leak = tally['live-proxy'] + tally['live-anon'];
const P = { ...DEFAULTS, ...(table.bandwidthBytesPerSec ? { bandwidthBytesPerSec: table.bandwidthBytesPerSec } : {}) };
const quiet = ok.filter(r => !r.calls);
const broke = r => !!r.loadErr || !!r.errors.length;
const lines = [
  '## GitHub wait per page', '',
  `${pages.length} page(s) in ${wall} s, ${jobs} at a time, ${signedIn ? 'signed in (a placeholder token that never leaves the machine)' : 'as a visitor (no token)'}, ` +
  `with every API call answered locally (SHOT_LIVE_API unset, SHOT_GIT_API=${process.env.SHOT_GIT_API || 'unset'}).`, '',
  '- **Simulated**: the page loaded again with each API answer held back by its endpoint\'s latency, and the time the API stayed ' +
  'busy measured, plus the transfer term. The page\'s own code decides what waits on what. The table is sorted by it.',
  `- **Inferred**: from the plain load, the heaviest chain of calls that each started after the one before it came back, at each ` +
  `endpoint's latency, plus the transfer term. Timing, not code, says what is a chain, so it over-links dense traffic.`,
  `- **Transfer**: API bytes at ${kb(P.bandwidthBytesPerSec)}/s, each local answer counted at its gzipped size, as GitHub sends it.`,
  '- **Depth**: the longest chain, plain load / held load. Holding answers keeps independent calls overlapping, so the second is the truer one.',
  '- **Unanswered**: calls no local rule could answer (each got a local 404). A page with many may be cut short: its figures are a lower bound.',
  '- Every figure is a cold load: no browser cache, where a repeat visit would revalidate.', '',
  table.provisional
    ? `**Latencies are provisional** (${table.date}): hand-set, not measured. ${table.calibrate || ''}`
    : `Latencies from the field record, ${table.date}: ${table.source}`, '',
  '| Page | API calls | Unanswered | Depth | Bytes | Transfer | Inferred | Simulated | Worst on inferred chain |',
  '|---|--:|--:|--:|--:|--:|--:|--:|---|',
  ...rows.filter(r => r.error || r.calls).map(r => r.error ? `| \`${cell(r.page)}\` | failed: ${cell(r.error)} | | | | | | | |`
    : `| \`${cell(r.page)}\`${r.capped || r.sim?.capped ? ' (cap)' : ''}${broke(r) ? ' (errors)' : ''} | ${r.calls} | ${r.unanswered} | ${r.depth} / ${r.sim ? r.sim.depth : '-'} | ` +
      `${kb(r.bytes)} | ${s(r.transferMs)} | ${s(r.estimateMs)} | ${r.sim ? '**' + s(r.sim.waitMs) + '**' : '-'} | ` +
      `${r.worst ? cell(`${r.worst.endpoint} ×${r.worst.onChain} (${s(r.worst.ms)})`) : ''} |`),
];
const short = ok.filter(r => r.unanswered).sort((a, b) => b.unanswered - a.unanswered).slice(0, 10);
if (short.length) lines.push('', '### What the unanswered calls were', '', '| Page | Unanswered, by endpoint |', '|---|---|',
  ...short.map(r => `| \`${cell(r.page)}\` | ${cell(Object.entries(r.missed).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ×${n}`).join(', '))} |`));
const broken = ok.filter(broke);
if (broken.length) lines.push('', '### Pages that failed as they loaded', '', 'Their figures may be of a page cut short.', '',
  ...broken.map(r => `- \`${r.page}\`: ${[r.loadErr && 'the load failed, ' + r.loadErr, ...r.errors].filter(Boolean).join('; ')}`));
if (quiet.length) lines.push('', `${quiet.length} page(s) made no API call: ${quiet.map(r => `\`${r.page}\``).join(', ')}.`);
// Endpoints across the run: where the calls go, and which the table does not list.
const across = {};
for (const r of ok) for (const [k, e] of Object.entries(r.byEndpoint || {})) {
  const a = across[k] ||= { calls: 0, pages: 0, bytes: 0, latencyMs: e.latencyMs, from: e.from };
  a.calls += e.calls; a.pages++; a.bytes += e.bytes;
}
const top = Object.entries(across).sort((a, b) => b[1].calls - a[1].calls).slice(0, 15);
if (top.length) lines.push('', '### Endpoints across the run', '', '| Endpoint | Calls | Pages | Bytes | Latency used |', '|---|--:|--:|--:|---|',
  ...top.map(([k, a]) => `| \`${k}\` | ${a.calls} | ${a.pages} | ${kb(a.bytes)} | ${a.latencyMs} ms${a.from === 'endpoint' ? '' : ` (${a.from})`} |`));
const both = ok.filter(r => r.sim && r.calls >= 5);
if (both.length) {
  const ratio = both.map(r => r.estimateMs ? r.sim.waitMs / r.estimateMs : 1).sort((a, b) => a - b);
  lines.push('', `Inferred against simulated, over ${both.length} page(s) with five calls or more: the simulated wait is ` +
    `${median(ratio).toFixed(2)}× the inferred at the median (range ${ratio[0].toFixed(2)}× to ${ratio.at(-1).toFixed(2)}×).`);
}
const later = ok.filter(r => r.sim?.later);
if (later.length) lines.push('', `Calls after the load went quiet for over ${P.maxGapMs} ms (a timer or a poll; left out of the simulated span): ` +
  later.map(r => `${r.page} ${r.sim.later}`).join(', ') + '.');
const off = ok.filter(r => r.unmatched || r.observed !== r.routed);
if (off.length) lines.push('', `Record check: ${off.length} page(s) where the browser's resource entries and the route's records ` +
  `disagree in count (${off.slice(0, 5).map(r => `${r.page} ${r.observed}/${r.routed}`).join(', ')}).`);
const capped = ok.filter(r => r.capped || r.sim?.capped);
if (capped.length) lines.push('', `${capped.length} page(s) still making requests at the ${capMs / 1000} s cap: ${capped.map(r => r.page).join(', ')}.`);
lines.push('', `render-api over the run: local=${tally.local} live-proxy=${tally['live-proxy']} live-anon=${tally['live-anon']} blocked=${tally.blocked}`);
if (leak) lines.push('', `**STOPPED: ${leak} API call(s) left this machine.** The estimate is void; find the rule that let them through.`);
const report = lines.join('\n') + '\n';

await writeFile(path.join(OUT, 'report.md'), report);
await writeFile(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), wall: +wall, jobs, signedIn, simulate,
  gitApi: process.env.SHOT_GIT_API || null, table: { path: path.relative(repoRoot, tablePath), provisional: table.provisional, date: table.date },
  tally, rows }, null, 1));
if (summary) await appendFile(summary, report);
console.log(report);
if (leak) process.exit(3);
