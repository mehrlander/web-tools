#!/usr/bin/env node
// How long a page takes to boot in headless Chromium: the boot-time section of
// the page-measures report (node/render/page-measures.mjs), and a command of
// its own.
//
//   node node/render/boot-timing.mjs <page...> [--runs N] [--summary <file>]
//       [--cpu N] [--against <checkout>]
//
// A page may carry its own query ('app/index.html?view=activity'); with none,
// its shot-query is used. --cpu slows the page's CPU N times. --against times
// each page from another checkout of this repo as well, the two sides
// alternating load by load, so a change is read against its base on the same
// machine in the same minutes.
//
// Each page is loaded --runs times (default 3; the reference page, the app, at
// least 3), one load at a time, after one discarded warm-up load, each in a
// fresh browser context so no load is served from another's cache. Loads run
// one at a time because two pages booting side by side share the CPU, and the
// figure would then measure the neighbour too. The page is served from the
// working tree over loopback and every external request is answered from local
// files by node/render/cdn.mjs, through the same route netlog.mjs uses
// (net-harness.mjs), so no figure includes a network round trip: what is timed
// is the page's own parse, script and render work, including its gh.load chain.
//
// Four moments are read off each load, in milliseconds from navigation start:
// DOMContentLoaded, the load event, alpine:initialized (null for a page that
// runs no Alpine), and settled, when the last request finished before the
// network went quiet for QUIET ms, bounded by CAP ms. node/render/boot-stats.mjs
// takes the median per page and writes the table.
//
// Beside the marks, each load reports main-thread blocking before settled: the
// long frames the browser observed (long-animation-frame, or longtask where it
// lacks that), counted and summed by frameStats in boot-stats.mjs.
//
// Report only, like the pass it belongs to: no figure sets the exit code.
// Drives a browser, so it is named without `.test.` and stays out of npm test.

import os from 'node:os';
import path from 'node:path';
import { readFile, appendFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { launch } from './chromium.mjs';
import { serveRepo, guardAndRecord, visit, numberOf } from './net-harness.mjs';
import { endRender } from './api-tally.mjs';
import { summarize, bootTable, frameStats } from './boot-stats.mjs';
import { repoRoot } from '../repo-root.mjs';

export const REFERENCE = 'app/index.html';
const QUIET = 500, CAP = 15000, POLL = 100;

/** A short description of the machine, for the report's first line. */
export function runnerName(browserVersion) {
  const cpus = os.cpus();
  const where = process.env.GITHUB_ACTIONS ? `GitHub Actions ${process.env.ImageOS || process.env.RUNNER_OS || 'runner'}` : os.hostname();
  return `${where}, ${cpus.length} × ${cpus[0]?.model?.trim() || 'unknown CPU'}, Chromium ${browserVersion}`;
}

// The page's declared shot-query, as pages-shots and page-measures read it, so
// a page that needs one to boot identity-free is timed in the state it is shot in.
async function shotQuery(page, root = repoRoot) {
  const html = await readFile(path.join(root, page), 'utf8');
  return html.match(/<meta\s+name="shot-query"\s+content="([^"]*)"/)?.[1] || '';
}

async function loadOnce(browser, { origin, root = repoRoot }, page, query, cpu = 1) {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 625 } });
  try {
    const tab = await ctx.newPage();
    if (cpu > 1) await (await ctx.newCDPSession(tab)).send('Emulation.setCPUThrottlingRate', { rate: cpu });
    await tab.addInitScript(() => {
      document.addEventListener('alpine:initialized', () => { window.__bootAlpine = performance.now(); }, { once: true });
      // Long frames from the first script on, for the blocking figures.
      const types = PerformanceObserver.supportedEntryTypes || [];
      const type = ['long-animation-frame', 'longtask'].find(t => types.includes(t)) || null;
      window.__bootFrameType = type;
      window.__bootFrames = [];
      if (type) {
        const keep = list => { for (const e of list.getEntries()) window.__bootFrames.push({ start: e.startTime, duration: e.duration }); };
        window.__bootFrameObs = new PerformanceObserver(keep);
        window.__bootFrameObs.observe({ type, buffered: true });
      }
    });
    const reqs = [];
    await guardAndRecord(tab, { origin, root, reqs });
    // In flight and last finish, in page time, so settled shares the clock of
    // the navigation marks. requestfinished fires for fulfilled routes too.
    let inflight = 0, lastChange = Date.now();
    const done = () => { inflight--; lastChange = Date.now(); };
    tab.on('request', () => { inflight++; lastChange = Date.now(); });
    tab.on('requestfinished', done);
    tab.on('requestfailed', done);
    const url = `${origin}/${page.split(path.sep).join('/')}${query ? '?' + query : ''}`;
    await visit(tab, url, { waitUntil: 'load', timeout: 30000 });
    const start = Date.now();
    let capped = true;
    while (Date.now() - start < CAP) {
      if (inflight <= 0 && Date.now() - lastChange >= QUIET) { capped = false; break; }
      await tab.waitForTimeout(POLL);
    }
    const marks = await tab.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0];
      const ends = performance.getEntriesByType('resource').map(r => r.responseEnd);
      return {
        dcl: nav?.domContentLoadedEventEnd || null,
        load: nav?.loadEventEnd || null,
        alpine: window.__bootAlpine ?? null,
        settled: Math.max(nav?.loadEventEnd || 0, window.__bootAlpine || 0, ...ends),
        frameType: window.__bootFrameType ?? null,
        frames: [...(window.__bootFrames || []),
          ...(window.__bootFrameObs?.takeRecords() || []).map(e => ({ start: e.startTime, duration: e.duration }))],
      };
    });
    const { frames, frameType, ...rest } = marks;
    const blocking = frameType ? frameStats(frames, rest.settled) : { longFrames: null, blockingMs: null, worstFrame: null };
    return { ...rest, ...blocking, frameType, capped };
  } finally {
    await ctx.close();
    endRender();
  }
}

/**
 * Time each page `runs` times. Returns { runner, rows: [{ page, loads,
 * summary } | { page, error }] }. With `reference`, that page is timed first,
 * `referenceRuns` times, and listed first, whether or not it is among `pages`.
 * One discarded load of the first page comes before any timed one, so no
 * figure carries the browser's first navigation or a cold read from disk (an
 * untimed first load of the app once took 15 s against 4 s for the next).
 * With `against`, another checkout, each page gives two rows, that checkout's
 * first, and the loads alternate between the two.
 */
export async function timeBoots(pages, { runs = 3, reference = REFERENCE, referenceRuns = Math.max(runs, 3), cpu = 1, against = null, log = () => {} } = {}) {
  const list = reference ? [reference, ...pages.filter(p => p !== reference)] : [...pages];
  const sides = [{ root: repoRoot, note: '' }];
  if (against) { sides[0].note = ' (this checkout)'; sides.unshift({ root: path.resolve(against), note: ' (against)' }); }
  for (const side of sides) Object.assign(side, await serveRepo(side.root));
  const browser = await launch({ args: ['--no-sandbox'] });
  const rows = [];
  const query = async (page, side) => page.includes('?') ? page.slice(page.indexOf('?') + 1) : shotQuery(page, side.root);
  const file = page => page.split('?')[0];
  try {
    if (list.length) for (const side of sides) await loadOnce(browser, side, file(list[0]), await query(list[0], side), cpu).catch(() => {});
    for (const page of list) {
      try {
        const loads = sides.map(() => []);
        const n = page === reference ? referenceRuns : runs;
        for (let i = 0; i < n; i++)
          for (const [k, side] of sides.entries()) loads[k].push(await loadOnce(browser, side, file(page), await query(page, side), cpu));
        for (const [k, side] of sides.entries()) {
          const summary = summarize(loads[k]);
          rows.push({ page: page + side.note, loads: loads[k], summary });
          log(`boot ${page}${side.note}: load ${Math.round(summary.load)} ms, settled ${Math.round(summary.settled)} ms, ` +
            `${summary.longFrames ?? '?'} long frame(s), blocking ${Math.round(summary.blockingMs ?? NaN)} ms (${loads[k][0]?.frameType || 'no frame entries'})`);
        }
      } catch (e) {
        rows.push({ page, error: String(e.message || e).split('\n')[0].slice(0, 160) });
        log(`boot ${page}: failed, ${e.message}`);
      }
    }
    return { runner: runnerName(browser.version()) + (cpu > 1 ? `, CPU slowed ${cpu} times` : ''), reference, rows };
  } finally {
    await browser.close();
    for (const side of sides) side.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  const opt = name => { const i = args.indexOf(name); return i < 0 ? null : args.splice(i, 2)[1]; };
  const runs = numberOf('--runs', opt('--runs') ?? 3, 1), summaryFile = opt('--summary'), cpu = numberOf('--cpu', opt('--cpu') ?? 1, 1), against = opt('--against');
  // Against another checkout the pair is the comparison, so no reference page.
  const result = await timeBoots(args, { runs, cpu, against, ...(against ? { reference: null } : {}), log: m => console.error(m) });
  const md = bootTable(result.rows, result);
  if (summaryFile) await appendFile(summaryFile, md);
  console.log(md);
}
