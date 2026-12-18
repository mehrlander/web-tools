// The floor panel's Page tab, opened cold: how long until its first draw, and
// every GitHub read it makes on the way, with live data.
//
//   SHOT_LIVE_API=proxy SHOT_SIBLINGS=none FLOOR_SUBJECT=app/index.html \
//     npm run shot -- pages/walkthrough.html \
//     --script node/render/scenarios/fab-floor-page-cost.mjs
//
// The host page is a quiet one, so its own boot reads do not mix with the
// tab's; FLOOR_SUBJECT names the web-tools file the tab is about.
//
// The page boots with a placeholder token (the agent proxy supplies the real
// credential), the panel opens on the Page tab ('branches'), and the clock
// runs from that call. First draw is the moment the tab stops showing its
// loading dots and shows either Pending rows or its note. The script then
// waits for every read to settle, prints one JSON line `floor-cost:` with the
// first-draw time, the settled time, and the reads (count, bytes, per path
// kind), with FLOOR_SCROLL set scrolls the older expander into view, and, with FLOOR_EXPAND set, taps the older-branches expander and
// prints `floor-expand:` the same way. FLOOR_COST_LOG=<file> writes each
// read's path and size.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

// GitHub's GraphQL endpoint refuses this sandbox's credential, so the path
// scan (BranchesForPath) is answered from the activity shard in the sibling
// web-tools-private checkout: each branch the crawl kept, its tip and date,
// and a file id that differs from the default branch's unless the crawl
// marked the branch landed or read a path list that leaves the file out.
// FLOOR_GQL_MS delays each page by that many ms (default 0), so a reader can
// model GraphQL latency; the count of serial pages is printed either way.
async function graphqlFixture(page, repoRoot, subject) {
  const shard = JSON.parse(await readFile(path.join(repoRoot, '..', 'web-tools-private', 'state', 'activity', 'mehrlander__web-tools.json'), 'utf8'));
  const refs = (shard.scan.branches || []).slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  const same = 'main-oid', delay = +process.env.FLOOR_GQL_MS || 0;
  let pages = 0;
  await page.route('https://api.github.com/graphql', async (route) => {
    const body = JSON.parse(route.request().postData() || '{}');
    if (!/BranchesForPath/.test(body.query || '')) return route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":null}' });
    pages++;
    const start = body.variables.cursor ? +body.variables.cursor : 0, per = body.variables.per || 100;
    const nodes = refs.slice(start, start + per).map(b => ({ name: b.name, target: { oid: b.sha, committedDate: b.date, messageHeadline: b.subject || '',
      file: { oid: b.group === 'landed' || (Array.isArray(b.paths) && !b.paths.includes(subject)) ? same : 'x' + b.sha } } }));
    if (delay) await new Promise(r => setTimeout(r, delay));
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: { repository: {
      defaultBranchRef: { name: 'main', target: { file: { oid: same } } },
      refs: { pageInfo: { hasNextPage: start + per < refs.length, endCursor: String(start + per) }, nodes } } } }) });
  });
  return () => pages;
}

const kind = (u) => {
  const p = new URL(u).pathname.replace(/^\/repos\/[^/]+\/[^/]+/, '');
  if (u.includes('/graphql')) return 'graphql';
  if (/^\/contents\/state\/activity/.test(p)) return 'activity shard';
  if (/^\/pulls\/\d+\/files/.test(p)) return 'pulls/N/files';
  if (/^\/pulls\/\d+/.test(p)) return 'pulls/N';
  if (/^\/pulls/.test(p)) return 'pulls (list)';
  if (/^\/compare\//.test(p)) return 'compare';
  if (/^\/commits\/[^/]+\/pulls/.test(p)) return 'commits/sha/pulls';
  if (/^\/commits/.test(p)) return 'commits?path';
  if (/^\/branches/.test(p)) return 'branches';
  if (/^\/contents/.test(p)) return 'contents';
  return p.split('/').slice(0, 2).join('/') || p;
};

export default async function (page, { repoRoot }) {
  await page.evaluate(() => { localStorage.setItem('ghToken', 'proxy-supplied'); });
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('[x-data*="fab()"]', { state: 'attached', timeout: 20000 });
  await page.waitForTimeout(8000);
  // Loopback serving gives the FAB no repo or path; name the subject, and
  // keep detect() from clearing it.
  const subject = process.env.FLOOR_SUBJECT || 'app/index.html';
  await page.evaluate((path) => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    d._fromPagesUrl = () => ({ repo: 'mehrlander/web-tools', path });
    d.detect = () => {}; d.refreshLayers = () => {};
    d.repo = 'mehrlander/web-tools'; d.path = path;
  }, subject);
  const gqlPages = await graphqlFixture(page, repoRoot, subject);

  let reads = [], counting = false;
  page.on('requestfinished', async (r) => {
    if (!counting || !/api\.github\.com/.test(r.url())) return;
    const row = { at: Date.now(), method: r.method(), url: r.url(), kind: kind(r.url()), bytes: 0 };
    reads.push(row);
    try { row.bytes = (await (await r.response()).body()).length; } catch (e) {}
  });
  const sum = (t0) => {
    const by = {};
    for (const r of reads) { const k = by[r.kind] ||= { n: 0, bytes: 0 }; k.n++; k.bytes += r.bytes; }
    return { reads: reads.length, bytes: reads.reduce((a, r) => a + r.bytes, 0), by };
  };

  counting = true;
  const t0 = Date.now();
  await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).openFloor('branches'));
  // The dots first give way (`dotsMs`), and the Pending list is first
  // complete (`firstDrawMs`): the read that decides which branches touch the
  // page has answered for this page, and nothing is loading. Before that,
  // the tab can show a note that is not yet true.
  await page.waitForFunction(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return !d.pageBranchesLoading && !d.floorTouchLoading && !d.floorFirstLoading;
  }, null, { timeout: 120000, polling: 20 });
  const dots = Date.now() - t0;
  const early = await page.evaluate(() => Alpine.$data(document.querySelector('[x-data*="fab()"]')).floorBranchesNote);
  await page.waitForFunction(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return !d.pageBranchesLoading && !d.floorTouchLoading && !d.floorFirstLoading
      && d.floorTouchFor === d.repo + '|' + d.path;
  }, null, { timeout: 120000, polling: 20 });
  const first = Date.now() - t0;
  const atFirst = reads.length;
  await page.waitForFunction(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return !d.pageBranchesLoading && !d.floorTouchLoading && !d.floorLandedBusy && !d.floorActLoading && !d.floorFirstLoading;
  }, null, { timeout: 120000, polling: 100 });
  await page.waitForTimeout(1500);
  const state = await page.evaluate(() => {
    const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
    return { repo: d.repo, path: d.path, pending: d.floorBranches.map(b => b.name), older: d.floorOlder.length,
             olderLabel: (document.querySelector('[data-fab-floor-older]') || {}).textContent?.trim() || '',
             landed: d.floorLanded.length, scanned: d.pageBranches.length };
  });
  console.log('floor-cost: ' + JSON.stringify({ dotsMs: dots, noteAtDots: early, firstDrawMs: first, graphqlPages: gqlPages(), readsAtFirstDraw: atFirst, settledMs: Date.now() - t0 - 1500, ...sum(), state }));
  if (process.env.FLOOR_COST_LOG) await writeFile(process.env.FLOOR_COST_LOG, reads.map(r => `${r.at - t0}\t${r.method}\t${r.bytes}\t${r.url}`).join('\n') + '\n');

  // FLOOR_SCROLL brings the older expander into view for the harness's shot.
  if (process.env.FLOOR_SCROLL && !process.env.FLOOR_EXPAND) await page.evaluate(() => document.querySelector('[data-fab-floor-older]')?.scrollIntoView({ block: 'end' }));
  if (process.env.FLOOR_EXPAND) {
    reads = [];
    const t1 = Date.now();
    await page.click('[data-fab-floor-older]');
    await page.waitForFunction(() => {
      const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
      return d.floorOlderOpen && !d.pageBranchesLoading && !d.floorTouchLoading;
    }, null, { timeout: 120000, polling: 50 });
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => {
      const d = Alpine.$data(document.querySelector('[x-data*="fab()"]'));
      return { pending: d.floorBranches.length, older: d.floorOlder.length };
    });
    console.log('floor-expand: ' + JSON.stringify({ ms: Date.now() - t1 - 1500, graphqlPagesTotal: gqlPages(), ...sum(), after }));
  }
}
