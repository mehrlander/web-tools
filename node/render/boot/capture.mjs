// Boot capture: filmstrip + request log for one URL at one viewport, a cold
// pass and a warm pass (PASSES=cold,warm) in one browser profile.
// usage: node node/render/boot/capture.mjs <label> <url> <phone|desktop> [maxSeconds]
// env: OUT (output root), LOCAL ("owner/repo=/checkout,..." serves those repos'
// Pages and contents-API reads from a checkout), DELAY_GH / DELAY_PAGES (ms added
// to local answers), GAP_S (virtual seconds between passes), USER_REPOS (a JSON
// file answering /user/repos, which a cloud session's GitHub scope refuses),
// BLOB_CACHE (folder keeping blob-by-sha reads across runs, so repeated captures
// do not spend the account's hourly API limit; a cold capture is ~1,300 calls
// without it, ~300 with it). Check the remaining limit between runs.
// GitHub API calls are relayed through Node (undici via the session proxy,
// which authenticates them); everything else goes through Chromium's own
// network stack via the proxy.
import { chromium, devices } from 'playwright';
import { ProxyAgent, fetch } from 'undici';
import fs from 'node:fs';
import path from 'node:path';

const [label, url, vp = 'desktop', maxS = '60'] = process.argv.slice(2);
const OUT = path.join(process.env.OUT || '.', label + '-' + vp);

const agent = new ProxyAgent(process.env.HTTPS_PROXY);
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium', proxy: { server: process.env.HTTPS_PROXY } });
const ctxOpts = vp === 'phone' ? { ...devices['iPhone 13'] } : { viewport: { width: 1440, height: 900 } };
// iPhone 13 descriptor is webkit-flavored; keep its viewport/UA/touch on chromium
delete ctxOpts.defaultBrowserType;
const ctx = await browser.newContext({ ...ctxOpts, ignoreHTTPSErrors: true });
await ctx.addInitScript(() => {
  try { if (location.hostname === 'mehrlander.github.io' && !localStorage.getItem('ghToken')) localStorage.setItem('ghToken', 'proxy-injected'); } catch {}
});
const page = await ctx.newPage();
const T0 = { t: 0 };
const reqs = [];
let inflight = 0, lastActivity = Date.now();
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
  const f = path.join(root, decodeURIComponent(m[2]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) return null;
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

await ctx.route(/^https?:\/\//, async (route) => {
  const r = route.request();
  const u = r.url();
  const isGh = /^https:\/\/api\.github\.com\//.test(u);
  const rec = { url: u, type: r.resourceType(), start: now(), frame: r.frame()?.url?.().slice(0, 40) || '' };
  reqs.push(rec); inflight++; lastActivity = Date.now();
  const finish = async (status, headers, body, how) => {
    rec.status = status; rec.bytes = how === 'cache' ? 0 : (rec.bytes ?? body.length); rec.size = body.length; rec.how = how; rec.end = now();
    headers['access-control-allow-origin'] = '*';
    headers['access-control-expose-headers'] = 'ETag, Link, X-RateLimit-Remaining, X-RateLimit-Limit, Content-Type';
    try { await route.fulfill({ status, headers, body }); } catch {}
    inflight--; lastActivity = Date.now();
  };
  if (process.env.USER_REPOS && /^https:\/\/api\.github\.com\/user\/repos/.test(u)) {
    const pg = +(new URL(u).searchParams.get('page') || 1);
    const body = Buffer.from(pg > 1 ? '[]' : fs.readFileSync(process.env.USER_REPOS, 'utf8'));
    return finish(200, { 'content-type': 'application/json' }, body, 'stub');
  }
  const h = { ...r.headers() };
  if (isGh) { delete h.authorization; delete h.Authorization; }
  const key = r.method() + ' ' + u + ' ' + (h.accept || '');
  const noCache = /no-cache|no-store/.test(h['cache-control'] || '') || /no-cache/.test(h.pragma || '');
  const conditional = !!(h['if-none-match'] || h['if-modified-since']);
  const hit = r.method() === 'GET' && !noCache && !conditional ? cache.get(key) : null;
  if (hit && vnow() - hit.at < hit.maxAge) { stats.fresh++; return finish(hit.status, { ...hit.headers }, hit.body, 'cache'); }
  if (hit && (hit.headers.etag || hit.headers['last-modified'])) {
    if (hit.headers.etag) h['if-none-match'] = hit.headers.etag; else h['if-modified-since'] = hit.headers['last-modified'];
  }
  const local = r.method() === 'GET' ? localFor(u, r.headers()) : null;
  if (local) {
    await new Promise(res => setTimeout(res, isGh ? +(process.env.DELAY_GH || 300) : +(process.env.DELAY_PAGES || 80)));
    rec.local = true;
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
  const bfile = bm && path.join(process.env.BLOB_CACHE || 'blobcache', bm[1] + '-' + createHash('sha1').update(h.accept || '').digest('hex').slice(0, 8));
  if (bfile && fs.existsSync(bfile + '.body')) {
    const c = JSON.parse(fs.readFileSync(bfile + '.json', 'utf8'));
    rec.bytes = fs.statSync(bfile + '.body').size; rec.diskBlob = true;
    await new Promise(res => setTimeout(res, +(process.env.DELAY_GH || 300)));
    stats.network++;
    return finish(200, c, fs.readFileSync(bfile + '.body'), 'net');
  }
  try {
    const res = await fetch(u, { method: r.method(), headers: h, body: r.postDataBuffer() || undefined, dispatcher: agent, redirect: 'manual' });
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
    if (bfile && status === 200) { fs.mkdirSync(process.env.BLOB_CACHE || 'blobcache', { recursive: true }); fs.writeFileSync(bfile + '.body', body); fs.writeFileSync(bfile + '.json', JSON.stringify(hdrs)); }
    const cc = res.headers.get('cache-control') || '';
    if (r.method() === 'GET' && status === 200 && !/no-store/.test(cc)) {
      cache.set(key, { status, headers: hdrs, body, at: vnow(), maxAge: /no-cache/.test(cc) ? 0 : maxAgeOf(cc) });
    }
    return finish(status, hdrs, body, 'net');
  } catch (e) { rec.err = String(e); rec.end = now(); inflight--; lastActivity = Date.now(); await route.abort().catch(() => {}); }
});
const logs = [];
page.on('console', (m) => logs.push([now(), m.type(), m.text().slice(0, 300)]));
page.on('pageerror', (e) => logs.push([now(), 'pageerror', String(e).slice(0, 300)]));

const cdp = await ctx.newCDPSession(page);
let frames = [], fdir = '';
cdp.on('Page.screencastFrame', async (f) => {
  const t = now();
  const name = `f${String(frames.length).padStart(4, '0')}-${t}.jpg`;
  try { fs.writeFileSync(path.join(fdir, name), Buffer.from(f.data, 'base64')); frames.push({ t, name }); } catch {}
  await cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {});
});
const passes = (process.env.PASSES || 'cold,warm').split(',');
for (const pass of passes) {
  reqs.length = 0; logs.length = 0; frames = []; inflight = 0;
  if (pass !== passes[0]) CLOCK_SKEW += +(process.env.GAP_S || 300) * 1000;
  for (const k in stats) stats[k] = 0;
  const POUT = path.join(OUT, pass); fdir = path.join(POUT, 'frames'); fs.rmSync(fdir, { recursive: true, force: true }); fs.mkdirSync(fdir, { recursive: true });
  await page.goto('about:blank');
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 });
  T0.t = Date.now(); lastActivity = Date.now();
  page.goto(url, { waitUntil: 'commit', timeout: 0 }).catch(e => logs.push([now(), 'goto', String(e)]));
  while (true) {
    await new Promise(r => setTimeout(r, 250));
    const t = now();
    if (t > +maxS * 1000) break;
    if (t > 3000 && inflight <= 0 && Date.now() - lastActivity > 3000) break;
  }
  const settled = now();
  const paint = await page.evaluate(() => {
    const p = {}; for (const e of performance.getEntriesByType('paint')) p[e.name] = Math.round(e.startTime);
    const n = performance.getEntriesByType('navigation')[0];
    if (n) { p.domContentLoaded = Math.round(n.domContentLoadedEventEnd); p.load = Math.round(n.loadEventEnd); }
    return p;
  }).catch(e => ({ err: String(e) }));
  await cdp.send('Page.stopScreencast').catch(() => {});
  await page.screenshot({ path: path.join(POUT, 'final.png') });
  fs.writeFileSync(path.join(POUT, 'run.json'), JSON.stringify({ label, url, vp, pass, settled, paint, frames, reqs, logs }, null, 1));
  const tot = reqs.reduce((a, r) => a + (r.bytes || 0), 0);
  const gh = reqs.filter(r => r.url.startsWith('https://api.github.com/'));
  console.log(JSON.stringify({ label, vp, pass, settled, paint, requests: reqs.length, MB: +(tot / 1e6).toFixed(2), ghApi: gh.length, ghMB: +(gh.reduce((a, r) => a + (r.bytes || 0), 0) / 1e6).toFixed(2), frames: frames.length, cache: { ...stats }, errors: logs.filter(l => l[1] === 'pageerror').length }));
}
await browser.close();
