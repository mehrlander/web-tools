#!/usr/bin/env node
// Pixel sibling of node/render/preview.mjs: render a repo page to a real PNG with the
// pre-installed Chromium, headlessly, in this network-restricted sandbox.
//
//   node node/render/screenshot.mjs <page-path> [--build] [--ref <ref>]
//       [--query <k=v&...>] [--hash <fragment>] [--out <png>] [--width N]
//       [--height N] [--wait MS] [--full] [--touch] [--scale N] [--script <file>]
//       [--eval <js>] [--measure] [--clip <selector>] [--now <ISO time>]
//       [--fab]
//
// The floating button (the FAB) is left out of the picture, since a page keeps
// no room for it and need not be judged with it on top. --fab shows it. So does
// a page, --script or --clip that names it, which is a picture of the button.
//
// --now starts the page's clock at that time, and it runs on from there: two
// pictures of one page then show the same time, whenever each was taken.
//
// --eval runs a JS expression in the page after --script and before the shot,
// and prints its result as `eval: <json>`, as home's tools/screenshot.mjs does,
// so a caller can learn where something sits in the picture it gets back.
//
// --clip shoots one element instead of the window: the first visible match of
// the selector, whole, even where it runs past the window. It prints
// `clip: <box json>`, or `clip: none`, writes no PNG and exits 1 when nothing
// visible matches, so a caller can tell a missing element from a picture of it
// (node/build/diagram-shots.mjs shoots each [data-diagram] this way).
//
// The page is served from the on-disk working tree over loopback; every external
// request is intercepted and resolved by node/render/cdn.mjs — own code (entry.js
// via Pages, gh-api.js via raw, the rest via the contents API) to local files, third-party
// libs (Tailwind/daisyUI/Phosphor/Alpine) to node_modules. So the real gh.load
// chain runs unmodified against branch code, with no GitHub token.
//
// --build renders the page through its dist/<page>.js instead of the live
// gh.load chain (build it first with node/build/build.mjs): the page's entry.js
// import is rewritten to the local build. Used by node/build/verify-build.mjs
// to prove the two render identically.
//
// --measure reads the settled page after the shot (node/render/measure.mjs):
// overflow at desktop and phone width, blank icons, empty tables, unstyled
// text, house-style markup, and how far the shot moved from the page's
// committed thumbnail. Its findings print in the log; the full record lands in
// <png>.measures.json, and the phone-width view in <png>.phone.png.
//
// A GitHub API request cdn.mjs has no rule for is answered 404 here and never
// leaves, and the last line of the run says how many were. SHOT_LIVE_API=1 lets
// the reads out as the page sent them, with no budget guard (cdn.mjs's header
// says what that spends). A write is refused whatever the variable says.
//
// SHOT_LIVE_API=proxy answers those reads through the sandbox's agent proxy,
// which supplies credentials, so a private read works headless
// (node/render/live-proxy.mjs; reads only, TLS checked).
// It reads that credential's limit first and stops below the guard's floor (by
// default the limit less 3,500 calls; LIVE_FLOOR sets another count of calls
// left; node/render/live-budget.mjs).
// cdn.mjs answers a sibling repository's reads from its checkout beside this
// one, so a run that needs live web-tools-private data (the Sessions view's
// store) also sets SHOT_SIBLINGS=none.
//
// Output PNG + a render log land under node/.preview/ (gitignored) by default.
// `wrote: <png>` is printed for a picture this run made. A run that made none
// says so and exits 1, and leaves an earlier picture of that name as it was.

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { launch } from './chromium.mjs';
import { NO_FAB } from './no-fab.mjs';
import { inside, isWrite, relayLiveReads, resolveCdn, typeFor } from './cdn.mjs';
import { liveFetch } from './live-proxy.mjs';
import { budgetGuard } from './live-budget.mjs';
import { armTally, noteApi, watchPage } from './api-tally.mjs';
import { measure, findings, signals } from './measure.mjs';
import { repoRoot } from '../repo-root.mjs';


function parseArgs(argv) {
  const o = { fab: false, full: false, touch: false, build: false, measure: false, scale: 0, width: 1280, height: 800, wait: 2500, ref: null, query: null, hash: null, out: null, script: null, eval: null, clip: null };
  const rest = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--fab') o.fab = true;
    else if (a === '--full') o.full = true;
    else if (a === '--touch') o.touch = true;
    else if (a === '--build') o.build = true;
    else if (a === '--measure') o.measure = true;
    else if (a === '--ref') o.ref = argv[++i];
    else if (a === '--query') o.query = argv[++i];
    else if (a === '--hash') o.hash = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--width') o.width = +argv[++i];
    else if (a === '--height') o.height = +argv[++i];
    else if (a === '--wait') o.wait = +argv[++i];
    else if (a === '--scale') o.scale = +argv[++i];
    else if (a === '--script') o.script = argv[++i];
    else if (a === '--eval') o.eval = argv[++i];
    else if (a === '--clip') o.clip = argv[++i];
    else if (a === '--now') { o.now = Date.parse(argv[++i]); if (Number.isNaN(o.now)) { console.error('--now takes an ISO time, such as 2026-01-02T03:04:00Z'); process.exit(2); } }
    else if (a.startsWith('--')) { console.error(`screenshot: no option ${a}`); process.exit(2); }
    else rest.push(a);
  }
  o.page = rest[0];
  return o;
}

const opts = parseArgs(process.argv.slice(2));
if (!opts.page) {
  console.error('Usage: node node/render/screenshot.mjs <page-path> [--build] [--ref <ref>] [--query <k=v&...>] [--script <file>] [--out <png>] [--full] [--measure]');
  process.exit(2);
}
const pageAbs = path.join(repoRoot, opts.page);
if (!existsSync(pageAbs)) {
  console.error(`Page not found: ${pageAbs}`);
  process.exit(2);
}

// Whether the picture shows the floating button (--fab in the header).
const scriptText = opts.script ? await readFile(path.resolve(repoRoot, opts.script), 'utf8').catch(() => '') : '';
const ofFab = opts.fab || [opts.page, opts.script, scriptText, opts.clip].some(s => /fab/i.test(s || ''));
const style = ofFab ? undefined : NO_FAB;

const baseName = path.basename(opts.page, path.extname(opts.page));
const outDir = path.join(repoRoot, 'node', '.preview');
await mkdir(outDir, { recursive: true });
const scriptName = opts.script ? '.' + path.basename(opts.script, path.extname(opts.script)) : '';
const suffix = (opts.build ? '.build' : '') + scriptName;
const pngPath = opts.out ? path.resolve(repoRoot, opts.out) : path.join(outDir, `${baseName}${suffix}.png`);
const logPath = path.join(outDir, `${baseName}${suffix}.shot.log`);

// In --build mode, rewrite the page's entry.js import to the local dist build
// so the page boots offline from cache instead of the gh.load chain.
function transformPage(html) {
  if (!opts.build) return html;
  const buildRel = `/dist/${baseName}.js`;
  if (!existsSync(path.join(repoRoot, 'dist', `${baseName}.js`))) {
    throw new Error(`--build: dist/${baseName}.js not found; run: node node/build/build.mjs ${opts.page}`);
  }
  // Replace the entry.js import with the build.
  const re = /(['"`])https:\/\/mehrlander\.github\.io\/web-tools\/lib\/entry\.js\1/g;
  if (!re.test(html)) throw new Error('--build: no entry.js import found in page to rewrite');
  return html.replace(re, JSON.stringify(buildRel));
}

// Does this page boot from the pre-build rather than the gh.load chain? Read
// from the page's own source, since that is what decides which code runs, and
// it is the precondition for the staleness warning built after the render.
// Which pre-build, if any: the app imports its walked build (dist/app.js),
// other pre-build pages the whole library (dist/web-tools.js, by lib/start.js).
const pageSrcText = await readFile(pageAbs, 'utf8');
const preBuildPage = pageSrcText.includes('dist/app.js') ? 'app' : /lib\/start\.js|dist\/web-tools\.js/.test(pageSrcText) ? 'lib' : '';

// Loopback static server rooted at the repo. The target page is transformed in
// flight; every other path is served raw from disk (lets dist/<page>.js and any
// page-relative asset resolve same-origin).
const pageUrlPath = '/' + opts.page.split(path.sep).join('/');
const server = http.createServer(async (req, res) => {
  try {
    const reqPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const fp = inside(repoRoot, reqPath);
    if (!fp) { res.writeHead(403).end(); return; }
    let body = await readFile(fp);
    if (reqPath === pageUrlPath) body = Buffer.from(transformPage(body.toString('utf8')));
    res.writeHead(200, { 'Content-Type': typeFor(fp) });
    res.end(body);
  } catch (e) {
    res.writeHead(404, { 'Content-Type': 'text/plain' }).end(String(e.message || e));
  }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const log = [];
const tally = { fulfill: 0, empty: 0, continue: 0 };
const consoleLines = [];
const errorLines = [];

// A live run reads the agent proxy's credential first and refuses below the
// floor; during the run the guard stops live reads below it (live-budget.mjs).
const liveGuard = process.env.SHOT_LIVE_API === 'proxy' ? budgetGuard() : null;
if (liveGuard) relayLiveReads();
if (liveGuard) {
  try { await liveGuard.start(); } catch (e) { console.error(e.message); process.exit(2); }
}

const browser = await launch({ args: ['--no-sandbox', '--ignore-certificate-errors'] });
// `--touch` emulates a FINGER, not a narrow window: hasTouch flips the
// `pointer: coarse` / `hover: none` media queries, which a width alone never
// does. Without it a coarse-pointer rule is invisible to this tool and a
// change written for a phone renders identically to the desktop, which is
// exactly how one ships unverified (measured 2026-08-19 on diff-tool's touch
// type scale: the before and after shots were byte-identical).
const ctx = await browser.newContext({
  viewport: { width: opts.width, height: opts.height },
  ...(opts.touch ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}),
  // `--scale` sets pixel density alone, for an image meant to be shared, such
  // as a poster: --touch also doubles it, but brings phone emulation with it.
  ...(opts.scale ? { deviceScaleFactor: opts.scale } : {}),
});
// SHOT_TOKEN=1 opens the page as a signed-in reader: a stand-in token in
// localStorage before any script runs, so a view that reads a private
// repository draws it from the sibling checkout cdn.mjs answers with. The
// stand-in is no credential, and nothing here sends it anywhere real unless
// SHOT_LIVE_API=1 lets the page's own requests out.
if (process.env.SHOT_TOKEN) await ctx.addInitScript(() => {
  try { if (!localStorage.getItem('ghToken')) localStorage.setItem('ghToken', 'ghp_' + 'f'.repeat(36)); } catch {}
});
if (opts.now != null) await ctx.addInitScript((from) => {
  // The date alone: Playwright's own clock takes over timers and frames too.
  const Real = Date, now = () => Math.floor(from + performance.now());
  window.Date = class extends Real { constructor(...a) { super(...(a.length ? a : [now()])); } static now() { return now(); } };
}, opts.now);
const page = await ctx.newPage();

// Intercept every request. Same-origin (loopback) goes to the static server;
// everything else is classified by the shared resolver, which also keeps the
// GitHub API tally this process prints at exit (api-tally.mjs).
armTally();
watchPage(page);
await page.route('**/*', route => {
  const url = route.request().url();
  // A save is refused, as net-harness.mjs refuses one: the read's own body in
  // answer would tell the page it had saved, and SHOT_LIVE_API=1 would send it.
  if (isWrite(route.request())) {
    noteApi(url, 'blocked');
    log.push(`write refused ${route.request().method()} ${new URL(url).pathname}`);
    return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"no save from a local render"}' });
  }
  if (url.startsWith(`http://127.0.0.1:${port}`)) return route.continue();
  const r = resolveCdn(url, repoRoot, opts.ref, route.request().headers(), route.request().postData());
  tally[r.kind]++;
  if (r.tag) log.push(r.tag);
  // SHOT_LIVE_API=proxy answers the api.github.com reads no rule took from
  // the live API through the agent proxy (node/render/live-proxy.mjs).
  if (r.kind === 'continue' && process.env.SHOT_LIVE_API === 'proxy' && new URL(url).hostname === 'api.github.com') {
    const q = route.request();
    log.push(`live ${q.method()} ${new URL(url).pathname}`);
    return liveFetch(q.method(), url, q.headers(), q.postData(), liveGuard)
      .then(({ refused, budget, ...f }) => {
        if (f.status >= 400) log.push(`live ${refused ? refused + ' as ' : budget ? 'budget ' : ''}${f.status} ${new URL(url).pathname}`);
        return route.fulfill(f);
      })
      .catch(e => { errorLines.push(`[live-proxy] ${url} ${e.message}`); return route.abort(); });
  }
  if (r.kind === 'continue') return route.continue();
  if (r.kind === 'empty') return route.fulfill({ status: 200, contentType: r.contentType, body: '' });
  return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.body });
});

page.on('console', m => consoleLines.push(`[${m.type()}] ${m.text()}`));
page.on('pageerror', e => errorLines.push(`[pageerror] ${e.message}`));
page.on('requestfailed', r => {
  const f = r.failure();
  if (f && !/ERR_ABORTED/.test(f.errorText)) errorLines.push(`[requestfailed] ${r.url()} ${f.errorText}`);
});

// --query appends page-level params (e.g. repo=/file= for identity-free boots).
// --hash appends a fragment, for pages that route on it (toss-render's own
// #gh=/#gz=/#data= modes, and any page reached through them).
const qs = [opts.ref ? `use=${encodeURIComponent(opts.ref)}` : '', opts.query || '']
  .filter(Boolean).join('&');
const frag = opts.hash ? '#' + opts.hash.replace(/^#/, '') : '';
const target = `http://127.0.0.1:${port}${pageUrlPath}${qs ? '?' + qs : ''}${frag}`;
let loadedScripts = [];
let measures = null, made = false;
try {
  await page.goto(target, { waitUntil: 'load', timeout: 30000 });
  // Let the gh.load chain + Alpine settle.
  await page.waitForTimeout(opts.wait);
  loadedScripts = await page.evaluate(() =>
    (window.__loadedScripts || []).map(s => ({ path: s.path, status: s.status }))).catch(() => []);
  // Optional interaction step: drive the page into a state (open a drawer, toggle,
  // resize) before shooting. The script default-exports async (page, ctx) => {}.
  if (opts.script) {
    const scriptAbs = path.resolve(repoRoot, opts.script);
    if (!existsSync(scriptAbs)) throw new Error(`--script not found: ${opts.script}`);
    const mod = await import(pathToFileURL(scriptAbs).href);
    const fn = mod.default;
    if (typeof fn !== 'function') throw new Error(`--script ${opts.script} must default-export an async (page) => {} function`);
    await fn(page, { repoRoot });
    log.push(`script ${opts.script}`);
  }
  if (opts.eval) console.log('eval:', JSON.stringify(await page.evaluate(opts.eval)));
  if (opts.clip) {
    const all = page.locator(opts.clip);
    let el = null;
    for (let i = 0, n = await all.count(); i < n && !el; i++) {
      const b = await all.nth(i).boundingBox().catch(() => null);
      if (b && b.width >= 8 && b.height >= 8 && await all.nth(i).isVisible()) el = all.nth(i);
    }
    if (el) { await el.screenshot({ path: pngPath, style }); made = true; console.log('clip:', JSON.stringify(await el.boundingBox())); }
    else console.log('clip: none');
  } else { await page.screenshot({ path: pngPath, fullPage: opts.full, style }); made = true; }
  if (opts.measure && made) measures = await measure(page, { repoRoot, pagePath: opts.page, pngPath,
    phonePng: pngPath.replace(/\.png$/, '.phone.png'), style });
} catch (e) {
  errorLines.push(`[fatal] ${e.message}`);
} finally {
  await browser.close();
  server.close();
}

const okScripts = loadedScripts.filter(s => s.status === 'ok').map(s => s.path);
const badScripts = loadedScripts.filter(s => s.status !== 'ok');

// ── Why a screenshot can be evidence about code that is not running ────────
//
// Twice, one week apart, a shot was read as proof about a change it did not
// contain, and BOTH times the page rendered perfectly. That is the whole
// difficulty: the failure mode of this tool is a correct-looking picture.
//
//   1. A lib file failed to load (a syntax error, a fetch miss). gh.load warns
//      and rejects, and the pre-build's inlined copy of that component stays
//      registered, so the page runs the PREVIOUS build of the file being
//      changed. Recorded as a NOT-ok row in loadedScripts.
//      (snags: silent-fallback-old-build, 2026-08-14)
//   2. dist/web-tools.js is behind lib/. A page that boots from the pre-build
//      loads no lib files at all, so nothing fails and nothing is recorded:
//      the shot is simply of the last build. Nothing in the run detects this,
//      which is why it is checked here rather than inferred.
//      (web-tools PR #419, chasing an image module that was working)
//
// Both were already discoverable from this log, at the bottom, after the
// intercept list. Being present is not the same as being read, so anything
// that means "these pixels may not be your code" is hoisted to the TOP and
// labeled. Warnings do not fail the run: a stale pre-build is often exactly
// what you meant to shoot.
const warnings = [];
if (badScripts.length) {
  warnings.push(`${badScripts.length} lib file(s) did NOT load: ${badScripts.map(s => s.path).join(', ')}`);
  warnings.push('  a page that boots the pre-build keeps running its inlined copy, so these pixels may be the last build');
}
if (preBuildPage) {
  const builder = preBuildPage === 'app' ? 'build-app' : 'build-lib';
  const artifact = preBuildPage === 'app' ? 'dist/app.js' : 'dist/web-tools.js';
  const check = spawnSync(process.execPath, [path.join(repoRoot, `node/build/${builder}.mjs`), '--check'],
                          { cwd: repoRoot, encoding: 'utf8' });
  if (check.status !== 0) {
    warnings.push(`${artifact} is BEHIND lib/, and this page boots from it: these pixels are the last build`);
    warnings.push(`  run: npm run ${builder.replace('-', ':')}`);
  }
}
// Thrown JS only. A failed or refused request is NOT warned on: nearly every
// shot of the app has GitHub API requests this run refuses, and a warning
// block that fires every time is a block nobody reads. They stay listed below
// (`api off` for a refused one), and the render-api line counts them.
const thrown = errorLines.filter(l => /^\[(pageerror|fatal)\]/.test(l));
if (thrown.length) warnings.push(`${thrown.length} thrown error(s): ${thrown[0].slice(0, 120)}`);

const found = measures ? findings(measures) : [];
const summary = [
  `=== screenshot: ${opts.page}${opts.build ? ' [build]' : ''}${opts.ref ? ` @ ${opts.ref}` : ''} ===`,
  ...(warnings.length ? ['', '!!! WARNINGS !!!', ...warnings.map(w => `  ${w}`), ''] : []),
  `png: ${made ? path.relative(repoRoot, pngPath) : 'none'}`,
  `requests: fulfill=${tally.fulfill} empty=${tally.empty} continue=${tally.continue}`,
  ...(measures ? ['', `--- measures (${measures.ms} ms) ---`,
    ...(found.length ? found.map(f => `  ${f}`) : ['  no findings']), `  ${signals(measures)}`] : []),
  '',
  `--- loadedScripts ok (${okScripts.length}) ---`,
  ...okScripts.map(s => `  ${s}`),
  ...(badScripts.length ? ['', `--- loadedScripts NOT ok (${badScripts.length}) ---`, ...badScripts.map(s => `  ${s.path} [${s.status}]`)] : []),
  '',
  `--- intercepts (${log.length}) ---`,
  ...log,
  '',
  `--- console (${consoleLines.length}) ---`,
  ...consoleLines,
  '',
  `--- errors (${errorLines.length}) ---`,
  ...errorLines,
].join('\n');

await writeFile(logPath, summary);
console.log(summary);
if (made) console.log(`\nwrote: ${path.relative(repoRoot, pngPath)}`);
else console.error(`\nno picture was made${opts.clip && !thrown.length ? `: nothing visible matches ${opts.clip}` : ''}` +
  (existsSync(pngPath) ? `; ${path.relative(repoRoot, pngPath)} is from an earlier run` : ''));
console.log(`wrote: ${path.relative(repoRoot, logPath)}`);
if (measures) {
  const json = pngPath.replace(/\.png$/, '.measures.json');
  await writeFile(json, JSON.stringify({ ...measures, warnings, thrown: thrown.length }, null, 1));
  console.log(`wrote: ${path.relative(repoRoot, json)}`);
}
process.exit(!made || errorLines.some(l => /\[fatal\]/.test(l)) ? 1 : 0);
