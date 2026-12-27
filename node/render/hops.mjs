#!/usr/bin/env node
// Hop count: how many document loads a handed-out address costs before it
// lands. Reads docs/hop-addresses.csv, loads each row's address headless over
// the loopback server netlog.mjs uses (net-harness.mjs: cdn.mjs resolution,
// writes refused), and prints one line per row: top-level document loads, the
// final address, total requests, and the time until the page went quiet.
// A row is flagged when it costs more loads than `expect_loads` or lands
// somewhere other than `expect_final`. Advisory: it exits 0 unless --strict.
//
//   npm run hops [-- --only <id,id>] [--token] [--strict] [--quiet MS] [--max MS]
//                   [--json] [--verbose]
//
// No token is seeded unless --token is given, which seeds $GITHUB_TOKEN the way
// netlog.mjs does. An API read no local rule answers gets a 404 (cdn.mjs,
// SHOT_LIVE_API), so no token is tested against GitHub. A landing behind the
// app's token gate (app/?view=here&next=<landing>) counts as the landing,
// marked `gate`.
// Reads of web-tools-private resolve from a checkout beside this one (cdn.mjs,
// the sibling rule, plus net-harness.mjs's sibling tree), and branch, compare
// and pull reads from git (SHOT_GIT_API=siblings, set unless already set).
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { serveRepo, newContext, guardAndRecord, visit } from './net-harness.mjs';
import { endRender } from './api-tally.mjs';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

export const CSV = 'docs/hop-addresses.csv';
const SITE = /^https:\/\/mehrlander\.github\.io\/web-tools\//;

export const readRows = (root = repoRoot) => parseCsv(readFileSync(path.join(root, CSV), 'utf8'));

// A loaded URL as a repo-relative address: the loopback origin and the
// deployed site both drop away; anything else stays absolute.
export function relative(url, origin) {
  if (url.startsWith(origin + '/')) return url.slice(origin.length + 1);
  if (SITE.test(url)) return url.replace(SITE, '');
  return url;
}

// The app's token gate keeps the address it was asked for in `next`.
export function ungate(address) {
  const m = /^app\/(?:index\.html)?\?view=here&next=([^&#]*)/.exec(address);
  return m ? { address: 'app/' + decodeURIComponent(m[1]), gate: true } : { address, gate: false };
}

// Expected and actual compare on path and query; on the fragment too only
// when the expectation names one.
export function lands(actual, expected) {
  const split = s => { const i = s.indexOf('#'); return i < 0 ? [s, null] : [s.slice(0, i), s.slice(i + 1)]; };
  const [ap, ah] = split(actual), [ep, eh] = split(expected);
  return ap === ep && (eh === null || ah === eh);
}

async function measure(browser, row, o, origin) {
  const ctx = await newContext(browser, { token: o.token });
  const page = await ctx.newPage();
  const reqs = [], navs = [];
  const t0 = Date.now();
  let last = t0;
  await guardAndRecord(page, { origin, root: repoRoot, reqs, t0, siblingTrees: true });
  page.on('request', () => { last = Date.now(); });
  const notes = [];
  page.on('console', m => { if (/error|warn/.test(m.type())) notes.push(`[${m.type()}] ${m.text().slice(0, 160)}`); });
  page.on('pageerror', e => notes.push(`[pageerror] ${e.message.slice(0, 160)}`));
  page.on('framenavigated', f => { if (f === page.mainFrame()) { navs.push(f.url()); last = Date.now(); } });
  let err = '';
  await visit(page, `${origin}/${row.address}`, { waitUntil: 'commit', timeout: 60000 }).catch(e => { err = e.message.split('\n')[0]; });
  while (Date.now() - last < o.quiet && Date.now() - t0 < o.max) await new Promise(r => setTimeout(r, 200));
  const settled = Math.min(last, t0 + o.max) - t0;
  const docs = reqs.filter(r => r.type === 'document' && r.main);
  const { address: final, gate } = ungate(relative(page.url(), origin));
  await ctx.close();
  endRender();
  const loads = docs.length;
  const want = +(row.expect_loads || 1);
  const why = [];
  if (loads > want) why.push(`${loads} loads > ${want}`);
  if (row.expect_final && !lands(final, row.expect_final)) why.push('lands elsewhere');
  if (err) why.push('error: ' + err);
  return { id: row.id, loads, want, final, gate, requests: reqs.length, settled, capped: Date.now() - t0 >= o.max,
    chain: docs.map((d, i) => ({ url: relative(d.url, origin),
      requests: reqs.filter(x => x.t >= d.t && (i + 1 === docs.length || x.t < docs[i + 1].t)).length })), writes: reqs.filter(r => r.kind === 'WRITE-BLOCKED').length, why,
    failed: reqs.filter(r => typeof r.status === 'string' || r.status >= 400).map(r => `${r.status} ${relative(r.url, origin)}`), notes };
}

async function main() {
  const argv = process.argv.slice(2);
  const o = { strict: false, json: false, only: null, quiet: 2500, max: 25000, token: '' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--strict') o.strict = true;
    else if (a === '--json') o.json = true;
    else if (a === '--verbose') o.verbose = true;
    else if (a === '--token') o.token = process.env.GITHUB_TOKEN || '';
    else if (a === '--only') o.only = new Set(argv[++i].split(','));
    else if (a === '--quiet') o.quiet = +argv[++i];
    else if (a === '--max') o.max = +argv[++i];
  }
  process.env.SHOT_GIT_API ??= 'siblings';
  const every = readRows(), rows = every.filter(r => !o.only || o.only.has(r.id));
  const unknown = [...o.only || []].filter(id => !every.some(r => r.id === id));
  if (unknown.length) { console.error(`hops: no row ${unknown.join(', ')} in ${CSV}`); process.exit(2); }
  const { origin, close } = await serveRepo(repoRoot);
  const { launch } = await import('./chromium.mjs');
  const browser = await launch({ args: ['--no-sandbox'] });
  const out = [];
  for (const row of rows) out.push(await measure(browser, row, o, origin));
  await browser.close(); close();

  if (o.json) console.log(JSON.stringify(out, null, 2));
  else {
    const cut = (s, n) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
    console.log(`hops: ${rows.length} addresses from ${CSV}, token ${o.token ? 'seeded' : 'absent'}`);
    console.log(['id'.padEnd(22), 'loads', 'reqs'.padStart(5), 'settle'.padStart(7), ' final'].join(' '));
    for (const r of out) {
      console.log([cut(r.id, 22).padEnd(22), `${r.loads}/${r.want}`.padStart(5), String(r.requests).padStart(5),
        ((r.settled / 1000).toFixed(1) + 's' + (r.capped ? '+' : '')).padStart(7), ' ' + (r.gate ? '[gate] ' : '') + cut(r.final, 90)].join(' ')
        + (r.why.length ? `   FLAG: ${r.why.join('; ')}` : ''));
      if (r.loads > 1) console.log(' '.repeat(23) + 'via ' + r.chain.map(c => `${cut(c.url, 60)} (${c.requests} req)`).join(' -> '));
      if (r.writes) console.log(' '.repeat(23) + `${r.writes} write(s) attempted and refused`);
      if (o.verbose) for (const l of [...r.failed, ...r.notes].slice(0, 20)) console.log(' '.repeat(23) + cut(l, 150));
    }
    const flagged = out.filter(r => r.why.length).length;
    console.log(`${flagged} flagged${o.strict ? '' : ' (advisory; --strict exits nonzero on a flag)'}`);
  }
  if (o.strict && out.some(r => r.why.length)) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) await main();
