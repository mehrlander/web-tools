#!/usr/bin/env node
// How long the launcher's floor panel takes to open on each of its tabs,
// headless, on the app page.
//
//   node node/render/floor-timing.mjs [--tabs prompts,new] [--cpu 4] [--delay 250]
//       [--kbps 1500] [--width 1280] [--page 'app/index.html?view=inquiries']
//       [--runs 1] [--again [--edit <path>]] [--code <dir>] [--json]
//
// Each tab gets a page load of its own, since only a first opening builds the
// panel. The loads run side by side; once every page is quiet they are opened
// one at a time, so no opening shares the machine with another. With all tabs
// a run takes under a minute.
//
//   --cpu <n>    slow the page's processor n times (default 4; 1 for none)
//   --delay <ms> time each GitHub read takes before its body (default 250)
//   --kbps <n>   and the rate its body then arrives at, in KB a second, taking
//                the body to be a third of its size once compressed
//   --width <n>  the window's width; under 640 the page is a phone's
//   --runs <n>   openings of each tab, of which the median is given
//   --again      time a second visit: each tab is opened once untimed, and again
//                in a new page of the same browser, which keeps its storage
//   --edit <p>   with --again, the registry's file at <p> has moved in between
//   --code <dir> another checkout to measure, for a before and an after
//   --json       the figures as JSON, before the line every render prints at exit
//                (api-tally.mjs)
//
// One row a tab, in milliseconds from the tap:
//   panel    the frame that first shows the tab's page was drawn
//   content  the frame that first shows a row of its main list was drawn, or,
//            for a tab with no list or an empty one, what it says instead;
//            "none" when neither came
//   settled  the last change to the panel, the clock apart
//   longest  the longest task that kept the page from answering, "under 50"
//            when the browser reported none
//   added    the elements the launcher gained by then, `at content` of them
//            before the first row showed
//   reads    the GitHub reads the opening made, and the size of their answers
// The tap is the tab's own handler (openFloor) with nothing before it. A
// pointer that crosses the footer strip on its way starts the panel's build
// earlier (fab.js, floorPrebuild), so a reader's tap is at least this fast.
//
// No request reaches the network: every read resolves through cdn.mjs from the
// working tree and the sibling checkouts, and one nothing answers is a 404. The
// one GraphQL read answered is a folder's texts (gh-fetch.js, folderTexts).
// The figures compare two versions on one machine; they are no gate, and the
// suite does not run this.
import path from 'node:path';
import { launch } from './chromium.mjs';
import { serveRepo } from './net-harness.mjs';
import { resolveCdn, blobSha } from './cdn.mjs';
import { repoRoot } from '../repo-root.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : args[i + 1]; };
// A tab's main list, by one of its rows.
const ROWS = {
  branches: '[data-fab-floor-branch], [data-fab-floor-landed], [x-text="floorBranchesNote"]', new: '[data-fab-page-row]', search: '[data-fab-search-hit]',
  threads: '[data-fab-thread]', matters: '[data-fab-matter]', standing: '[data-fab-front-session]', prompts: '[data-fab-prompt]',
  finds: '[data-fab-find]', questions: '[data-fab-question]', stage: '[data-fab-stage-bar], [data-fab-stage-away]', traffic: '[data-fab-floor-traffic-view] > *',
};
const tabs = opt('tabs', Object.keys(ROWS).join(',')).split(',').filter(Boolean);
for (const t of tabs) if (!ROWS[t]) { console.error('no tab ' + t + '; the tabs are ' + Object.keys(ROWS).join(', ')); process.exit(2); }
const code = path.resolve(opt('code', repoRoot)), where = '/' + opt('page', 'app/index.html?view=inquiries').replace(/^\//, '');
const cpu = +opt('cpu', 4), delay = +opt('delay', 250), kbps = +opt('kbps', 1500), width = +opt('width', 1280), runs = +opt('runs', 1), phone = width < 640;
const again = args.includes('--again'), edit = opt('edit', '');

const { origin, close } = await serveRepo(code);
const browser = await launch({ args: ['--no-sandbox'] });
const answer = (url, headers) => {
  const r = resolveCdn(url, code, null, headers);
  return r.kind === 'continue' ? { status: 404, type: 'application/json', body: '{"message":"Not Found"}' } : { status: r.status || 200, type: r.contentType || 'application/json', body: r.kind === 'empty' ? '' : r.body };
};
// A folder's texts in one read, from the tree and the blobs cdn.mjs answers.
const folder = (post) => {
  let q; try { q = JSON.parse(post); } catch { return null; }
  if (!/^query FolderTexts\b/.test(q?.query || '')) return null;
  const at = 'https://api.github.com/repos/' + q.variables.owner + '/' + q.variables.name + '/git/', tree = answer(at + 'trees/' + q.variables.at, {});
  if (tree.status !== 200) return { status: 200, type: 'application/json', body: '{"data":{"repository":{"object":null}}}' };
  const entries = JSON.parse(tree.body).tree.map(e => ({ name: e.path, oid: e.sha, object: e.type === 'blob' ? { isTruncated: false, text: String(answer(at + 'blobs/' + e.sha, { accept: 'application/vnd.github.raw' }).body) } : {} }));
  return { status: 200, type: 'application/json', body: JSON.stringify({ data: { repository: { object: { entries } } } }) };
};

// The registry's file at `edit`, a newline longer: its own answer, its folder's
// tree and its new blob.
const REGISTRY = 'https://api.github.com/repos/mehrlander/web-tools-private/', cut = edit.lastIndexOf('/');
const edited = (url, r) => {
  const rest = url.startsWith(REGISTRY) ? url.slice(REGISTRY.length) : '';
  if (!edit || !rest) return r;
  const was = JSON.parse(answer(REGISTRY + 'contents/' + edit + '?ref=main', {}).body), bytes = Buffer.concat([Buffer.from(was.content, 'base64'), Buffer.from('\n')]);
  const now = { ...was, content: bytes.toString('base64'), sha: blobSha(bytes), size: bytes.length };
  if (rest.startsWith('contents/' + edit + '?')) return { ...r, body: JSON.stringify(now) };
  if (rest.startsWith('git/blobs/' + now.sha)) return { status: 200, type: 'application/vnd.github.raw', body: bytes };
  if (rest !== 'git/trees/main:' + edit.slice(0, cut)) return r;
  const tree = JSON.parse(r.body);
  for (const e of tree.tree) if (e.path === edit.slice(cut + 1)) Object.assign(e, { sha: now.sha, size: now.size });
  return { ...r, body: JSON.stringify(tree) };
};

async function load(tab, second) {
  const ctx = second?.ctx || await browser.newContext({ viewport: { width, height: phone ? 844 : 900 }, reducedMotion: 'reduce', isMobile: phone, hasTouch: phone });
  const page = await ctx.newPage(), at = { tab, ctx, page, slow: false, reads: 0, bytes: 0, flying: 0, moved: Date.now(), errors: [] };
  page.on('pageerror', e => at.errors.push(e.message.slice(0, 200)));
  await page.route('**/*', async route => {
    const rq = route.request(), url = rq.url();
    if (url.startsWith(origin)) return route.continue();
    at.flying++; at.moved = Date.now();
    let r = rq.method() === 'GET' ? answer(url, rq.headers()) : (/\/graphql$/.test(url) && folder(rq.postData())) || { status: 409, type: 'application/json', body: '{}' };
    if (second && rq.method() === 'GET') r = edited(url, r);
    if (at.slow && /^https:\/\/api\.github\.com\//.test(url) && !/\/rate_limit$/.test(url)) {
      const size = Buffer.byteLength(r.body);
      at.reads++; at.bytes += size;
      await new Promise(done => setTimeout(done, delay + size / 1024 * 0.3 / kbps * 1000));
    }
    at.flying--; at.moved = Date.now();
    return route.fulfill({ status: r.status, contentType: r.type, body: r.body }).catch(() => {});
  });
  await page.addInitScript(() => { try { localStorage.setItem('ghToken', 'ghp_fixture'); } catch {} });
  await page.goto(origin + where, { waitUntil: 'load' });
  await page.waitForFunction(() => window.Alpine && document.querySelector('[data-web-tools-fab]'), null, { timeout: 30000 });
  const quiet = async () => { for (const from = at.moved = Date.now(); Date.now() - from < 20000 && (at.flying || Date.now() - at.moved < 1500);) await page.waitForTimeout(150); };
  await quiet();
  if (!again || second) return at;
  await page.evaluate(tab => window.Alpine.$data(document.querySelector('[data-web-tools-fab]')).openFloor(tab), tab);
  await quiet();
  await page.close();
  return load(tab, at);
}

async function open(at) {
  const { page, ctx, tab } = at, cdp = await ctx.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
  await page.waitForTimeout(300);
  at.slow = true; at.reads = at.bytes = 0;
  const m = await page.evaluate(([tab, row, quiet]) => new Promise(done => {
    const root = document.querySelector('[data-web-tools-fab]'), f = window.Alpine.$data(root), n = () => root.getElementsByTagName('*').length, was = n();
    const key = tab === 'finds' || tab === 'questions' ? 'prompts' : tab, seen = e => !!e && e.checkVisibility();
    const box = () => root.querySelector('[data-fab-floor-page="' + key + '"]');
    const r = { panel: null, content: null, settled: 0, longest: 0, added: 0, atContent: null }, tasks = [];
    const long = new PerformanceObserver(l => tasks.push(...l.getEntries())); long.observe({ entryTypes: ['longtask'] });
    const t0 = performance.now(), since = () => performance.now() - t0;
    new MutationObserver(rs => { if (rs.some(x => !(x.target.nodeType === 1 ? x.target : x.target.parentElement)?.closest('[data-fab-panel-clock]'))) r.settled = since(); })
      .observe(root, { subtree: true, childList: true, attributes: true, characterData: true });
    f.openFloor(tab);
    const drawn = new MessageChannel(), mark = [];
    // A message sent from a frame's callback is answered once that frame is drawn.
    drawn.port1.onmessage = () => { for (const k of mark.splice(0)) r[k] = since(); };
    const frame = () => {
      const page = box();
      if (r.panel == null && !mark.includes('panel') && seen(page)) mark.push('panel');
      if (r.content == null && !mark.includes('content') && seen([...page?.querySelectorAll(row) || []].find(seen))) { mark.push('content'); r.atContent = n() - was; }
      if (mark.length) drawn.port2.postMessage(0);
      const t = since();
      if (t - r.settled > quiet && t > quiet || t > 15000) {
        long.disconnect(); r.added = n() - was; r.settled = Math.max(r.settled, r.panel || 0, r.content || 0);
        r.longest = Math.max(0, ...tasks.map(e => e.duration));
        return done(r);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }), [tab, ROWS[tab], Math.max(1200, delay * 2 + 700)]);
  return { tab, ...Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v == null ? null : Math.round(v)])), reads: at.reads, kb: Math.round(at.bytes / 1024), errors: at.errors };
}

const all = [];
for (let i = 0; i < runs; i++) {
  const pages = await Promise.all(tabs.map(tab => load(tab)));
  while (pages.some(at => at.flying || Date.now() - at.moved < 2500)) await pages[0].page.waitForTimeout(150);
  for (const at of pages) { all.push(await open(at)); await at.ctx.close(); }
}
await browser.close(); close();

const mid = v => { const s = v.filter(x => x != null).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };
const rows = tabs.map(tab => {
  const got = all.filter(r => r.tab === tab);
  return { ...Object.fromEntries(Object.keys(got[0]).filter(k => typeof got[0][k] !== 'string' && k !== 'errors').map(k => [k, mid(got.map(r => r[k]))])), tab, errors: [...new Set(got.flatMap(r => r.errors))] };
});
if (args.includes('--json')) console.log(JSON.stringify({ code, page: where, again, edit, cpu, delay, kbps, width, runs, tabs: rows }, null, 2));
else {
  console.log(`${where} at ${width}px, processor ${cpu}x slower, ${delay} ms a read${again ? ', a second visit' + (edit ? ' after ' + edit + ' moved' : '') : ''}${runs > 1 ? ', the median of ' + runs : ''}`);
  const line = c => c.map((x, i) => i ? String(x).padStart([0, 7, 9, 9, 10, 8, 12, 7, 9][i]) : x.padEnd(10)).join('');
  console.log(line(['tab', 'panel', 'content', 'settled', 'longest', 'added', 'at content', 'reads', 'KB']));
  for (const r of rows) {
    console.log(line([r.tab, r.panel ?? 'none', r.content ?? 'none', r.settled, r.longest || 'under 50', r.added, r.atContent ?? '', r.reads, r.kb]));
    for (const e of r.errors) console.log('  page error: ' + e);
  }
}
process.exit(0);
