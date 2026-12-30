#!/usr/bin/env node
// Which views, tabs and pages never say when their first content showed, so
// that the record a phone keeps of its load times (python/device-record.py)
// cannot time them.
//
//   node node/render/first-content.mjs [name...] [--width 390] [--wait 12000] [--workers 4]
//
// Every view and tab of docs/app-routes.csv, and the pages in PAGES, is opened
// once in a browser that already holds what the last one read. A name picks some
// of them: map, docs/classes, page/inquiry. Printed for each: the outcome and its
// time (lib/gh-boot.js, __loadPlace), or NONE with the words on screen when
// --wait has passed; and any page error. Exits 1 when one says nothing and
// docs/unmarked-content.csv does not list it, or when a page throws.
//
// Served from the working tree. A read of GitHub is answered from the working
// tree and the checkouts beside it (cdn.mjs), else 404, so a run makes no live
// call, and a place whose data is in neither says that it failed. The times are
// of this machine and no measure of a phone.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { launch } from './chromium.mjs';
import { resolveCdn } from './cdn.mjs';
import { serveRepo } from './net-harness.mjs';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args.splice(i, 2)[1]; };
const width = +opt('width', 390), wait = +opt('wait', 12000), workers = +opt('workers', 4), only = args;
const read = (f) => parseCsv(readFileSync(path.join(repoRoot, 'docs', f), 'utf8'));

// What a view's address needs beside its key.
const HUB = 'mehrlander/web-tools', STORE = 'mehrlander/web-tools-private';
const NEEDS = { landing: '?repo=' + STORE, config: '?view=config&repo=' + HUB, files: '?view=files&repo=' + HUB, branches: '?view=branches&repo=' + HUB,
  atlas: '?view=atlas&repo=' + HUB, program: '?view=program&program=code', tools: '?view=tools', docs: '?view=docs', app: '?view=app&app=' + HUB + ':pages/walkthrough.html' };
const PAGES = { inquiry: '#id=code-and-tests-2634a4', 'user-call': '#src=' + STORE + ':user-calls/029d8a99-own-commits.json', matter: '#id=94', branch: '#gh=' + HUB + '&pr=2725',
  turn: '#id=05d6b03a&turn=1', session: '#id=05d6b03a', standing: '', links: '', entities: '', 'repo-atlas': '?repo=' + HUB };
const places = [
  ...read('app-routes.csv').filter((r) => !['shell', 'project'].includes(r.key)).flatMap((r) => {
    const at = 'app/index.html' + (NEEDS[r.key] || '?view=' + r.key);
    return [[r.key, at], ...(r.tabs || '').split(';').filter(Boolean).map((t) => [r.key + '/' + t, at + '&tab=' + t])];
  }),
  ...Object.entries(PAGES).map(([p, at]) => ['page/' + p, 'pages/' + p + '.html' + at]),
].filter(([name]) => !only.length || only.some((o) => name === o || name.startsWith(o + '/')));
const known = new Set(read('unmarked-content.csv').map((r) => (r.tab === '*' ? r.view : r.view + '/' + r.tab)));

const { origin, close } = await serveRepo(repoRoot), browser = await launch(), bad = [], lines = new Map();
async function run(mine) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, isMobile: width < 800, hasTouch: width < 800 }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message.slice(0, 160)));
  await ctx.addInitScript(() => { try { localStorage.setItem('ghToken', 'ghp_fixture'); } catch { /* a frame with no storage */ } });
  await ctx.route((url) => !url.href.startsWith(origin), (route) => {
    const q = route.request();
    if (q.method() !== 'GET') return route.fulfill({ status: 409, contentType: 'application/json', body: '{}' });
    const r = resolveCdn(q.url(), repoRoot, null, q.headers());
    if (r.kind === 'continue') return route.fulfill({ status: 404, contentType: 'application/json', body: '{"message":"Not Found"}' });
    return route.fulfill({ status: r.status || 200, contentType: r.contentType, body: r.kind === 'empty' ? '' : r.body });
  });
  for (const [name, at] of mine) {
    await page.goto('about:blank');
    errors.length = 0;
    await page.goto(origin + '/' + at, { waitUntil: 'commit' });
    const said = await page.waitForFunction(() => {
      const r = window.__loadTiming?.views.find((v) => v.kind === 'content' && !v.frame && v.view !== 'file');
      return r && r.outcome.padEnd(8) + String(r.ms).padStart(6) + ' ms  ' + r.view;
    }, null, { timeout: wait }).then((h) => h.jsonValue(), () => '');
    const shows = said ? '' : await page.evaluate(() => (document.querySelector('main') || document.body).innerText.replace(/\s+/g, ' ').slice(0, 200)).catch(() => '');
    if ((!said && !known.has(name)) || errors.length) bad.push(name);
    lines.set(name, name.padEnd(24) + (said || 'NONE' + (known.has(name) ? ', as listed' : '') + '  ' + shows) + [...new Set(errors)].map((e) => '\n    error: ' + e).join(''));
  }
}
await Promise.all(Array.from({ length: Math.min(workers, places.length) }, (_, w) => run(places.filter((_, i) => i % workers === w))));
for (const [name] of places) console.log(lines.get(name));
console.log(`${places.length} opened, ${bad.length} to look at${bad.length ? ': ' + bad.join(' ') : ''}`);
await browser.close(); await close();
process.exit(bad.length ? 1 : 0);
