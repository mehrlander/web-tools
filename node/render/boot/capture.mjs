// Boot capture: filmstrip + request log for one URL at one viewport, a cold
// pass and a warm pass (PASSES=cold,warm) in one browser profile.
// usage: node node/render/boot/capture.mjs <label> <url> <phone|desktop> [maxSeconds]
// env: OUT (output root, default node/.preview/boot, which git ignores),
// LOCAL ("owner/repo=/checkout,..." serves those repos' Pages and contents-API
// reads from a checkout), DELAY_GH / DELAY_PAGES (ms added to local answers),
// GAP_S (virtual seconds between passes), USER_REPOS (a JSON file answering /user/repos, which a cloud session's GitHub scope refuses),
// BLOB_CACHE (folder keeping blob-by-sha reads across runs, so repeated captures
// do not spend the account's hourly API limit; a cold capture is ~1,300 calls
// without it, ~300 with it; default ~/.cache/web-tools-capture-blobs. The files
// come from the owner's private repositories, so a folder git would add is
// refused). The run reads the proxy credential's limit first
// and stops relaying below the guard's floor (by default the limit less 3,500
// calls; LIVE_FLOOR sets another; ../live-budget.mjs).
// VIEWS (a JSON file of [{key, to}]) records each view after the shell has
// booted: once the pass's first load settles, it navigates in the same
// document to each `to` in turn and writes <pass>/views/<key>/run.json with
// that view's requests and frames, timed from the navigation. NAV says how:
// `shell` (default) pushes `to` (a query, e.g. "?view=sessions") and fires
// popstate, the Web Tools shell's own restore; `framed` calls go(`to`) on the
// Alpine root of the deepest frame that has one, as a Budget DRS sidebar tap
// does. VIEW_MAX_S caps one view (default 40). Fidelity gap: a repository
// outside the session's GitHub scope answers 403, mapped here to 404.
// GitHub API calls are relayed through Node (undici via the session proxy,
// which authenticates them); everything else goes through Chromium's own
// network stack via the proxy.
import { devices } from 'playwright';
import { fetch } from 'undici';
import { launch } from '../chromium.mjs';
import { inside, isWrite } from '../cdn.mjs';
import { budgetGuard, proxyDispatcher } from '../live-budget.mjs';
import { keep, recall } from '../live-proxy.mjs';
import { armTally, noteApi, noteRate } from '../api-tally.mjs';
import { repoRoot } from '../../repo-root.mjs';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const [label, url, vp = 'desktop', maxS = '60'] = process.argv.slice(2);
const OUT = path.join(process.env.OUT || path.join(repoRoot, 'node/.preview/boot'), label + '-' + vp);
const BLOBS = path.resolve(process.env.BLOB_CACHE || path.join(os.homedir(), '.cache', 'web-tools-capture-blobs'));
// Asked of the nearest folder that exists, since the cache may not yet: inside
// a checkout, it must be one git ignores.
let near = BLOBS;
while (!fs.existsSync(near)) near = path.dirname(near);
const git = (...args) => spawnSync('git', ['-C', near, ...args], { encoding: 'utf8' });
if (git('rev-parse', '--is-inside-work-tree').stdout?.trim() === 'true' && git('check-ignore', '-q', path.join(BLOBS, 'x')).status !== 0) {
  console.error(`capture: git would add the private files kept in ${BLOBS}; name a BLOB_CACHE outside the checkout, or one it ignores`);
  process.exit(2);
}

// The relayed reads spend the agent proxy's credential: read its limit first,
// refuse below the guard's floor (by default the limit less 3,500 calls), and
// stop relaying below it mid-run
// (node/render/live-budget.mjs).
const guard = budgetGuard();
try { await guard.start(); } catch (e) { console.error(e.message); process.exit(2); }
const browser = await launch(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {});
const ctxOpts = vp === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } };
// iPhone 13 descriptor is webkit-flavored; keep its viewport/UA/touch on chromium
delete ctxOpts.defaultBrowserType;
const ctx = await browser.newContext({ ...ctxOpts, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => {
  try { if (location.hostname === 'mehrlander.github.io' && !localStorage.getItem('ghToken')) localStorage.setItem('ghToken', 'proxy-injected'); } catch {}
});
// The app's activity crawl runs on an Activity view once a minute has passed
// since the last. Without GraphQL (refused in a cloud session) it takes the
// REST fallback, which classifies every branch as older and scans 30 a repo:
// a cost the owner's browser does not pay. CRAWL=1 lets it run; by default the
// crawl's floor is stamped as just checked on every document.
if (process.env.CRAWL !== '1') await ctx.addInitScript(() => {
  try { if (location.hostname === 'mehrlander.github.io') localStorage.setItem('wt:activityCacheCheckedAt', String(Date.now() + 864e5)); } catch {}
});
const page = await ctx.newPage();
const T0 = { t: 0 };
const reqs = [];
// The requests under way. A set, since an answer to one pass can land in the next.
const flying = new Set();
let lastActivity = Date.now();
const now = () => Date.now() - T0.t;

// ── Emulated HTTP cache ─────────────────────────────────────────────────────
// Playwright routing disables Chromium's HTTP cache, so the relay keeps one:
// fresh within max-age, revalidated by ETag/Last-Modified once stale, keyed by
// URL plus Accept (GitHub varies on Accept). A request carrying no-cache
// (fetch cache:'no-store'/'reload') bypasses it; a request carrying its own
// If-None-Match is passed through untouched. CLOCK is virtual time, advanced
// between passes to stand for the gap between two visits.
const cache = new Map();
let CLOCK_SKEW = 0;
const vnow = () => Date.now() + CLOCK_SKEW;
const maxAgeOf = (cc) => { const m = /max-age=(\d+)/.exec(cc || ''); return m ? +m[1] * 1000 : 0; };
const HOP = ['content-encoding', 'content-length', 'transfer-encoding', 'connection'];
const stats = { fresh: 0, revalidated: 0, network: 0 };

// ── Local overrides (the after-state) ───────────────────────────────────────
// LOCAL="owner/repo=/checkout,..." answers Pages and contents-API reads of
// those repos at main (or no ref) from the checkout's working tree.
import { createHash } from 'node:crypto';
const LOCAL = Object.fromEntries((process.env.LOCAL || '').split(',').filter(Boolean).map(x => x.split('=')));
const mime = (f) => /\.js$/.test(f) ? 'application/javascript' : /\.html$/.test(f) ? 'text/html' : /\.css$/.test(f) ? 'text/css' : /\.json$/.test(f) ? 'application/json' : /\.svg$/.test(f) ? 'image/svg+xml' : /\.csv$/.test(f) ? 'text/csv' : 'application/octet-stream';
function localFor(u, hdrs) {
  const url = new URL(u);
  if (url.hostname === 'mehrlander.github.io') {
    const m = /^\/([^/]+)\/(.*)$/.exec(url.pathname); if (!m) return null;
    const root = LOCAL['mehrlander/' + m[1]]; if (!root) return null;
    let f = path.join(root, m[2] || 'index.html'); if (f.endsWith('/')) f += 'index.html';
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
    if (!fs.existsSync(f)) return null;
    const body = fs.readFileSync(f);
    return { headers: { 'content-type': mime(f), 'cache-control': 'max-age=600', etag: '"' + createHash('sha1').update(body).digest('hex') + '"' }, body };
  }
  const m = /^\/repos\/([^/]+\/[^/]+)\/contents\/(.+)$/.exec(url.pathname);
  if (url.hostname !== 'api.github.com' || !m) return null;
  const root = LOCAL[m[1]]; const ref = url.searchParams.get('ref') || 'main';
  if (!root || ref !== 'main') return null;
  const f = inside(root, decodeURIComponent(m[2]));
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return null;
  const body = fs.readFileSync(f);
  const sha = createHash('sha1').update(`blob ${body.length}\0`).update(body).digest('hex');
  const accept = hdrs.accept || '';
  if (/raw/.test(accept) || url.searchParams.has('media')) return { headers: { 'content-type': 'text/plain; charset=utf-8', etag: '"' + sha + '"', 'cache-control': 'private, max-age=60' }, body };
  const rel = decodeURIComponent(m[2]);
  const j = { name: path.basename(rel), path: rel, sha, size: body.length, type: 'file', encoding: 'base64',
    content: body.length > 1e6 ? '' : body.toString('base64'),
    html_url: `https://github.com/${m[1]}/blob/main/${rel}`, download_url: null, url: u };
  return { headers: { 'content-type': 'application/json; charset=utf-8', etag: '"' + sha + '"', 'cache-control': 'private, max-age=60' }, body: Buffer.from(JSON.stringify(j)) };
}

// Each GitHub API request is also counted for the run's tally line
// (../api-tally.mjs): relayed is live-proxy; cache, disk and checkout answers
// are local; a dropped write or a read past the budget floor is blocked.
armTally();
await ctx.route(/^https?:\/\//, async (route) => {
  const r = route.request();
  const u = r.url();
  const isGh = /^https:\/\/api\.github\.com\//.test(u);
  const rec = { url: u, method: r.method(), type: r.resourceType(), start: now(), frame: r.frame()?.url?.().slice(0, 40) || '' };
  reqs.push(rec); flying.add(rec); lastActivity = Date.now();
  // A capture reads; it never writes. Any GitHub API write (a crawl's commit,
  // a log append) is dropped before it leaves, GraphQL queries excepted, as a
  // failed connection: a 403 would send the shell to This browser (?view=here)
  // and take the view being measured with it.
  if (isWrite(r)) {
    rec.status = 0; rec.blockedWrite = true; rec.end = now(); flying.delete(rec); noteApi(u, 'blocked');
    return route.abort('failed').catch(() => {});
  }
  const finish = async (status, headers, body, how) => {
    rec.status = status; rec.bytes = how === 'cache' ? 0 : (rec.bytes ?? body.length); rec.size = body.length; rec.how = how; rec.end = now();
    headers['access-control-allow-origin'] = '*';
    headers['access-control-expose-headers'] = 'ETag, Link, X-RateLimit-Remaining, X-RateLimit-Limit, Content-Type';
    try { await route.fulfill({ status, headers, body }); } catch {}
    flying.delete(rec); lastActivity = Date.now();
  };
  if (process.env.USER_REPOS && /^https:\/\/api\.github\.com\/user\/repos/.test(u)) {
    const pg = +(new URL(u).searchParams.get('page') || 1);
    const body = Buffer.from(pg > 1 ? '[]' : fs.readFileSync(process.env.USER_REPOS, 'utf8'));
    noteApi(u, 'local');
    return finish(200, { 'content-type': 'application/json' }, body, 'stub');
  }
  const h = { ...r.headers() };
  if (isGh) { delete h.authorization; delete h.Authorization; }
  const key = r.method() + ' ' + u + ' ' + (h.accept || '');
  const noCache = /no-cache|no-store/.test(h['cache-control'] || '') || /no-cache/.test(h.pragma || '');
  const conditional = !!(h['if-none-match'] || h['if-modified-since']);
  const hit = r.method() === 'GET' && !noCache && !conditional ? cache.get(key) : null;
  if (hit && vnow() - hit.at < hit.maxAge) { stats.fresh++; noteApi(u, 'local'); return finish(hit.status, { ...hit.headers }, hit.body, 'cache'); }
  if (hit && (hit.headers.etag || hit.headers['last-modified'])) {
    if (hit.headers.etag) h['if-none-match'] = hit.headers.etag; else h['if-modified-since'] = hit.headers['last-modified'];
  }
  const local = r.method() === 'GET' ? localFor(u, r.headers()) : null;
  if (local) {
    await new Promise(res => setTimeout(res, isGh ? +(process.env.DELAY_GH || 300) : +(process.env.DELAY_PAGES || 80)));
    rec.local = true; noteApi(u, 'local');
    const inm = r.headers()['if-none-match'];
    if (inm && inm === local.headers.etag) { rec.bytes = 0; return finish(304, { ...local.headers }, Buffer.alloc(0), 'net'); }
    if (hit && hit.headers.etag === local.headers.etag) { stats.revalidated++; hit.at = vnow(); rec.bytes = 0; return finish(hit.status, { ...hit.headers }, hit.body, '304'); }
    stats.network++;
    if (!noCache) cache.set(key, { status: 200, headers: local.headers, body: local.body, at: vnow(), maxAge: maxAgeOf(local.headers['cache-control']) });
    return finish(200, { ...local.headers }, local.body, 'net');
  }
  // Blobs by sha never change: kept on disk across runs, so repeated captures
  // do not spend the account's hourly API limit on them again.
  const bm = /^https:\/\/api\.github\.com\/repos\/[^/]+\/[^/]+\/git\/blobs\/([0-9a-f]{40})/.exec(u);
  const bfile = bm && path.join(BLOBS, bm[1] + '-' + createHash('sha1').update(h.accept || '').digest('hex').slice(0, 8));
  const kept = bfile && recall(bfile);
  if (kept) {
    const { headers: c, body } = kept;
    rec.bytes = body.length; rec.diskBlob = true; noteApi(u, 'local');
    await new Promise(res => setTimeout(res, +(process.env.DELAY_GH || 300)));
    stats.network++;
    // Held in the emulated HTTP cache as the network answer would have been,
    // so a repeat read inside max-age is a cache hit here as in Chromium.
    if (r.method() === 'GET' && !noCache) cache.set(key, { status: 200, headers: c, body, at: vnow(), maxAge: /no-cache/.test(c['cache-control'] || '') ? 0 : maxAgeOf(c['cache-control']) });
    return finish(200, { ...c }, body, 'net');
  }
  if (isGh && guard.tripped) {
    rec.status = 0; rec.budget = true; rec.end = now(); flying.delete(rec); noteApi(u, 'blocked');
    return route.abort('failed').catch(() => {});
  }
  try {
    const res = await fetch(u, { method: r.method(), headers: h, body: r.postDataBuffer() || undefined, dispatcher: proxyDispatcher(), redirect: 'manual' });
    if (isGh) { noteApi(u, 'live-proxy'); noteRate(res.headers); guard.note(res.headers); }
    let body = Buffer.from(await res.arrayBuffer());
    rec.bytes = body.length;
    let status = res.status;
    const hdrs = {}; res.headers.forEach((v, k) => { if (!HOP.includes(k)) hdrs[k] = v; });
    if (status === 403 && /not enabled for this session|sessions are bound/.test(body.toString())) { status = 404; rec.scope = true; body = Buffer.from('{"message":"Not Found"}'); }
    if (status === 304 && hit) {
      stats.revalidated++; hit.at = vnow();
      return finish(hit.status, { ...hit.headers }, hit.body, '304');
    }
    stats.network++;
    if (bfile && status === 200) keep(bfile, hdrs, body);
    const cc = res.headers.get('cache-control') || '';
    if (r.method() === 'GET' && status === 200 && !/no-store/.test(cc)) {
      cache.set(key, { status, headers: hdrs, body, at: vnow(), maxAge: /no-cache/.test(cc) ? 0 : maxAgeOf(cc) });
    }
    return finish(status, hdrs, body, 'net');
  } catch (e) { rec.err = String(e); rec.end = now(); flying.delete(rec); lastActivity = Date.now(); await route.abort().catch(() => {}); }
});
const logs = [];
page.on('console', (m) => logs.push([now(), m.type(), m.text().slice(0, 300)]));
page.on('pageerror', (e) => logs.push([now(), 'pageerror', String(e).slice(0, 300)]));

const cdp = await ctx.newCDPSession(page);
// Who asked: the initiator's JavaScript stack for each request (CDP Network),
// joined to the request log by URL in order at save time. Top document and
// same-process frames only.
const inits = [];
// Per-document milestones (CDP lifecycle events: DOMContentLoaded, load,
// firstPaint, firstContentfulPaint), keyed by each frame's URL, so a nested
// page (app -> toss-render -> blob frame) times each document separately.
const frameUrl = new Map(), lifecycle = [];
await cdp.send('Page.enable').catch(() => {});
await cdp.send('Page.setLifecycleEventsEnabled', { enabled: true }).catch(() => {});
cdp.on('Page.frameNavigated', (e) => frameUrl.set(e.frame.id, e.frame.url.slice(0, 90)));
cdp.on('Page.lifecycleEvent', (e) => { if (/DOMContentLoaded|^load$|firstPaint|firstContentfulPaint/.test(e.name)) lifecycle.push([now(), e.name, frameUrl.get(e.frameId) || e.frameId]); });
await cdp.send('Network.enable').catch(() => {});
cdp.on('Network.requestWillBeSent', (e) => {
  const fr = [];
  for (let st = e.initiator?.stack; st && fr.length < 6; st = st.parent)
    for (const c of st.callFrames || []) if (fr.length < 6) fr.push((c.functionName || '(anon)') + '@' + c.url.replace(/^.*\/(web-tools|budget-drs)\//, '').replace(/[?#].*$/, '').slice(-48) + ':' + (c.lineNumber + 1));
  inits.push([e.request.url, fr]);
});
let frames = [], fdir = '';
cdp.on('Page.screencastFrame', async (f) => {
  const t = now();
  const name = `f${String(frames.length).padStart(4, '0')}-${t}.jpg`;
  try { fs.writeFileSync(path.join(fdir, name), Buffer.from(f.data, 'base64')); frames.push({ t, name }); } catch {}
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
const passes = (process.env.PASSES || 'cold,warm').split(',');
const VIEWS = process.env.VIEWS ? JSON.parse(fs.readFileSync(process.env.VIEWS, 'utf8')) : [];
// When the page went quiet, and whether the wait ended at its limit instead.
const settle = async (maxMs, minMs = 1500, quietMs = 2500) => {
  let capped = false;
  while (true) {
    await new Promise(r => setTimeout(r, 250));
    const t = now();
    if (t > maxMs) { capped = true; break; }
    if (t > minMs && !flying.size && Date.now() - lastActivity > quietMs) break;
  }
  return { settled: now(), capped };
};
const save = async (dir, meta, { settled, capped }, paint) => {
  const used = new Set();
  for (const r of reqs) { const i = inits.findIndex((x, k) => !used.has(k) && x[0] === r.url); if (i >= 0) { used.add(i); r.init = inits[i][1]; } }
  inits.length = 0;
  fs.writeFileSync(path.join(dir, 'run.json'), JSON.stringify({ ...meta, settled, capped, paint, frames, reqs, logs, lifecycle: lifecycle.splice(0) }, null, 1));
  const tot = reqs.reduce((a, r) => a + (r.bytes || 0), 0);
  const gh = reqs.filter(r => r.url.startsWith('https://api.github.com/'));
  console.log(JSON.stringify({ ...meta, settled, capped, paint, requests: reqs.length, MB: +(tot / 1e6).toFixed(2), ghApi: gh.length, ghMB: +(gh.reduce((a, r) => a + (r.bytes || 0), 0) / 1e6).toFixed(2), frames: frames.length, cache: { ...stats }, errors: logs.filter(l => l[1] === 'pageerror').length }));
};
const segment = (dir) => {
  reqs.length = 0; logs.length = 0; frames = [];
  for (const k in stats) stats[k] = 0;
  fdir = path.join(dir, 'frames'); fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });
  T0.t = Date.now(); lastActivity = Date.now();
};
// The frame a view-navigation runs in: the top document for the shell, the
// deepest frame holding an Alpine root with go() for a framed app.
const navigate = async (to) => {
  if ((process.env.NAV || 'shell') === 'shell') {
    return page.evaluate((q) => { history.pushState(null, '', q); dispatchEvent(new PopStateEvent('popstate')); }, to);
  }
  for (const f of page.frames().reverse()) {
    const ok = await f.evaluate((k) => {
      if (!window.Alpine) return false;
      for (const el of document.querySelectorAll('[x-data]')) { const d = Alpine.$data(el); if (d && typeof d.go === 'function' && d.views) { d.go(k); return true; } }
      return false;
    }, to).catch(() => false);
    if (ok) return;
  }
  logs.push([now(), 'nav', 'no frame took ' + to]);
};
for (const pass of passes) {
  flying.clear();
  if (pass !== passes[0]) CLOCK_SKEW += +(process.env.GAP_S || 300) * 1000;
  const POUT = path.join(OUT, pass); fs.mkdirSync(POUT, { recursive: true });
  await page.goto('about:blank');
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
  segment(POUT);
  page.goto(url, { waitUntil: 'commit', timeout: 0 }).catch(e => logs.push([now(), 'goto', String(e)]));
  const settled = await settle(+maxS * 1000, 3000, 3000);
  const paint = await page.evaluate(() => {
    const p = {}; for (const e of performance.getEntriesByType('paint')) p[e.name] = Math.round(e.startTime);
    const n = performance.getEntriesByType('navigation')[0];
    if (n) { p.domContentLoaded = Math.round(n.domContentLoadedEventEnd); p.load = Math.round(n.loadEventEnd); }
    return p;
  }).catch(e => ({ err: String(e) }));
  await page.screenshot({ path: path.join(POUT, 'final.png') });
  await save(POUT, { label, url, vp, pass }, settled, paint);
  for (const v of VIEWS) {
    const VOUT = path.join(POUT, 'views', v.key); fs.mkdirSync(VOUT, { recursive: true });
    segment(VOUT);
    await navigate(v.to);
    const vs = await settle(+(process.env.VIEW_MAX_S || 40) * 1000);
    await page.screenshot({ path: path.join(VOUT, 'final.png') }).catch(() => {});
    await save(VOUT, { label, url, vp, pass, view: v.key, to: v.to }, vs, {});
  }
  await cdp.send('Page.stopScreencast').catch(() => {});
}
await browser.close();
