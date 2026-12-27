// The pieces netlog.mjs and hops.mjs share: the loopback static server over the
// working tree, and the request route that answers CDN and same-repo API calls
// from local files (cdn.mjs) and refuses every write to GitHub (isWrite,
// cdn.mjs). A GraphQL read is the one non-GET cdn.mjs is asked about, so a run
// can never write to any repo. A read cdn.mjs has no answer for is refused too, unless
// SHOT_LIVE_API allows it (cdn.mjs's header), and is recorded as `blocked`.
// Each request is recorded as { t, method, url, kind, bytes, type, status,
// frame } in the array the caller passes. `bytes` counts the body
// uncompressed. A locally answered api.github.com request also carries `body`,
// out of JSON.stringify's sight, so a caller can gzip it once the page is done.
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolveCdn as answerFor, typeFor, siblingRoot, siblingAllowed, inside, isWrite } from './cdn.mjs';
import { armTally, noteApi, watchPage } from './api-tally.mjs';

const keepBody = (rec, body) => Object.defineProperty(rec, 'body', { value: body, enumerable: false });

/** Serve `root` on 127.0.0.1 at a free port. Returns { origin, close }. */
export async function serveRepo(root) {
  const server = http.createServer(async (req, res) => {
    try {
      const reqPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      // A folder address serves its index.html, as GitHub Pages does (app/?view=…).
      const fp = inside(root, reqPath.endsWith('/') ? reqPath + 'index.html' : reqPath);
      if (!fp) { res.writeHead(403).end(); return; }
      const body = await readFile(fp);
      res.writeHead(200, { 'Content-Type': typeFor(fp) });
      res.end(body);
    } catch (e) { res.writeHead(404).end(String(e.message)); }
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() };
}

/** Open an address, and throw when the page is not there: a 404 would be measured as a fast page. */
export async function visit(page, url, options) {
  const res = await page.goto(url, options);
  if (res && res.status() >= 400) throw new Error(`the page answered ${res.status()}`);
  return res;
}

/** The number an option was given, `least` or more. Anything else ends the run, which would otherwise measure nothing. */
export function numberOf(name, value, least = 0) {
  const n = String(value ?? '').trim() === '' ? NaN : Number(value);
  if (!Number.isFinite(n) || n < least) { console.error(`${name} takes a number${least ? ` of ${least} or more` : ''}, not ${value}`); process.exit(2); }
  return n;
}

/**
 * A browser context through the session proxy (when set), with a token seeded
 * when given. Other options (isMobile, hasTouch, deviceScaleFactor) pass to
 * browser.newContext.
 */
export async function newContext(browser, { token = '', viewport = { width: 1280, height: 800 }, ...options } = {}) {
  const proxy = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ctx = await browser.newContext({ ...options, viewport, ignoreHTTPSErrors: true,
    ...(proxy ? { proxy: { server: proxy, bypass: '127.0.0.1,localhost' } } : {}) });
  if (token) await ctx.addInitScript(t => { try { localStorage.setItem('ghToken', t); } catch {} }, token);
  return ctx;
}

// A sibling checkout's recursive tree (`git/trees/<ref>?recursive=1`), as the
// paths git tracks in its working tree, each with the sha 'local'. cdn.mjs
// declines a sibling's recursive tree on purpose, since it serves blobs by sha
// and hashing a whole store is slow; a caller that only needs the paths, such
// as session.html resolving a short id to its record, opts in here and then
// reads each file through cdn.mjs's sibling contents rule.
export function siblingTree(url, root) {
  const m = /^https:\/\/api\.github\.com\/repos\/[^/]+\/([\w.-]+)\/git\/trees\/[^/?]+\?recursive=1$/.exec(url);
  if (!m || !siblingAllowed(m[1])) return null;
  const dir = siblingRoot(root, m[1]);
  if (dir === path.resolve(root) || !existsSync(path.join(dir, '.git'))) return null;
  const r = spawnSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 256 << 20 });
  if (r.status !== 0) return null;
  const tree = r.stdout.split('\0').filter(Boolean).map(p => ({ path: p, mode: '100644', type: 'blob', sha: 'local' }));
  return JSON.stringify({ sha: 'local', truncated: false, tree });
}

/**
 * Route every request of `page` (or a context): loopback passes, a write to
 * GitHub is answered 409 and marked WRITE-BLOCKED, the rest resolve through
 * cdn.mjs with the page's own headers. Not 403: the app reads that as a bad
 * token and opens its token view, as live-proxy.mjs explains. Records into `reqs`, timed from `t0`. With `siblingTrees`,
 * a sibling checkout's recursive tree is answered by siblingTree above. With
 * `live`, an api.github.com read no rule answered and SHOT_LIVE_API allowed is
 * handed to live(route, rec) instead of passing to the network
 * (route-audit.mjs, which sets the variable: the agent proxy or the machine's
 * own token, behind live-budget.mjs's guard).
 */
export async function guardAndRecord(page, { origin, root, reqs, t0 = Date.now(), siblingTrees = false, live = null }) {
  armTally();
  watchPage(page);
  await page.route('**/*', route => {
    const r = route.request();
    const url = r.url();
    let frame = null; try { frame = r.frame(); } catch {}
    const rec = { t: Date.now() - t0, method: r.method(), url, kind: '', bytes: 0, type: r.resourceType(),
      main: !!frame && frame === frame.page()?.mainFrame() };
    reqs.push(rec);
    if (url.startsWith(origin)) { rec.kind = 'local'; return route.continue(); }
    let host = ''; try { host = new URL(url).host; } catch {}
    // An answer's form follows the headers the page sent, as in a screenshot.
    const resolveCdn = (u, at, ref, more, post) => answerFor(u, at, ref, { ...r.headers(), ...more }, post);
    if (isWrite(r)) {
      rec.kind = 'WRITE-BLOCKED';
      noteApi(url, 'blocked');
      return route.fulfill({ status: 409, contentType: 'application/json', body: '{"message":"blocked by harness"}' });
    }
    const tree = siblingTrees && r.method() === 'GET' && siblingTree(url, root);
    if (tree) { noteApi(url, 'local'); rec.kind = 'fulfill'; rec.bytes = tree.length; keepBody(rec, tree); return route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: tree }); }
    const c = resolveCdn(url, root, null, {}, r.postData());
    rec.kind = c.refused ? 'blocked' : c.kind;
    if (c.kind === 'continue' && live && host === 'api.github.com') return live(route, rec);
    if (c.kind === 'continue') return route.continue();
    if (c.kind === 'empty') return route.fulfill({ status: 200, contentType: c.contentType, body: '' });
    rec.bytes = Buffer.byteLength(c.body);
    if (host === 'api.github.com') keepBody(rec, c.body);
    return route.fulfill({ status: c.status || 200, contentType: c.contentType, body: c.body });
  });
  page.on('response', async resp => {
    const rec = reqs.find(x => x.url === resp.url() && !x.status);
    if (!rec) return;
    rec.status = resp.status();
    if (rec.kind === 'continue' || rec.kind === 'local') {
      try { const b = await resp.body(); rec.bytes = b.length; } catch {}
    }
  });
  page.on('requestfailed', r => {
    const rec = reqs.find(x => x.url === r.url() && !x.status);
    if (rec) rec.status = 'FAIL:' + (r.failure()?.errorText || '?');
  });
}
