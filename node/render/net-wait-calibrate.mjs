#!/usr/bin/env node
// Rewrite data/net-wait/latency.json from the owner's filed traffic record:
// the median duration per API endpoint over every call an app tab made in the
// foreground and got an answer to (node/render/net-wait.mjs, deriveTable).
//
//   npm run net-wait:calibrate [-- --from <dir>] [--min N] [--dry]
//
// <dir> defaults to logs/traffic-store/ in this machine's web-tools-private
// checkout (node/workspace-paths.mjs finds it). The files there are what the
// app's Traffic pane files on a Store tap (format: lib/kits/traffic-store.js). With no file there, or no
// endpoint with enough usable calls, nothing is written and the run exits 1, so
// the committed table stays as it is. Reads local files only; no network.

import { readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { deriveTable, storeCalls } from './net-wait.mjs';
import { numberOf } from './net-harness.mjs';
import { repoRoot } from '../repo-root.mjs';
import { findRepositoryCheckout } from '../workspace-paths.mjs';

const args = process.argv.slice(2);
const opt = (name, dflt = null) => { const i = args.indexOf(name); return i < 0 ? dflt : args.splice(i, 2)[1]; };
const store = findRepositoryCheckout(repoRoot, 'web-tools-private') || path.resolve(repoRoot, '../web-tools-private');
const dir = path.resolve(repoRoot, opt('--from', path.join(store, 'logs/traffic-store')));
const minCalls = numberOf('--min', opt('--min', 5), 1), dry = args.includes('--dry');
const OUT = path.join(repoRoot, 'data/net-wait/latency.json');

const files = existsSync(dir) ? (await readdir(dir)).filter(f => f.endsWith('.json')).sort() : [];
if (!files.length) {
  console.error(`net-wait:calibrate: no traffic-store file in ${dir}. Tap Store in the app's Traffic pane, ` +
    'pull web-tools-private, and run this again. The table is unchanged.');
  process.exit(1);
}
const calls = [], browsers = new Set();
let from = null, to = null;
for (const f of files) {
  const doc = JSON.parse(await readFile(path.join(dir, f), 'utf8'));
  calls.push(...storeCalls(doc));
  if (doc.browserKind) browsers.add(doc.browserKind);
  if (doc.from && (!from || doc.from < from)) from = doc.from;
  if (doc.to && (!to || doc.to > to)) to = doc.to;
}
const t = deriveTable(calls, { minCalls });
if (!Object.keys(t.endpoints).length) {
  console.error(`net-wait:calibrate: ${t.detail.calls} usable calls in ${files.length} file(s) in ${dir}, and no endpoint with ${minCalls} of them. The table is unchanged.`);
  process.exit(1);
}
const prev = existsSync(OUT) ? JSON.parse(await readFile(OUT, 'utf8')) : {};
const table = {
  provisional: false,
  date: new Date().toISOString().slice(0, 10),
  source: `Medians of ${t.detail.calls} foreground, answered API calls in ${files.length} traffic-store file(s) ` +
    `(web-tools-private logs/traffic-store/, ${from?.slice(0, 10)} to ${to?.slice(0, 10)}; ${[...browsers].join(', ') || 'browser not named'}). ` +
    `An endpoint is listed with at least ${minCalls} calls; one with fewer takes its family's median, then the overall median.`,
  calibrate: prev.calibrate || 'npm run net-wait:calibrate',
  defaultMs: t.defaultMs ?? prev.defaultMs ?? 250,
  bandwidthBytesPerSec: t.bandwidthBytesPerSec ?? prev.bandwidthBytesPerSec ?? 1000000,
  bandwidthFrom: t.bandwidthBytesPerSec ? `median of ${t.detail.bandwidthSamples} answers over 100 KB` : 'not enough large answers; kept the previous value',
  endpoints: t.endpoints,
  detail: t.detail,
};
const text = JSON.stringify(table, null, 2) + '\n';
if (dry) console.log(text); else { await writeFile(OUT, text); console.log(`net-wait:calibrate: wrote ${path.relative(repoRoot, OUT)} from ${t.detail.calls} calls.`); }
