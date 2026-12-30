// Live GitHub API reads for a headless render, through the sandbox's agent
// proxy, which supplies the credentials. Used by screenshot.mjs when
// SHOT_LIVE_API=proxy, for the api.github.com reads no rule in cdn.mjs answers,
// by route-audit.mjs, which sets that variable itself, and by
// walkthrough-run.mjs, which renders the published site and always reads live.
//
// Why: Chromium in a render reaches the network directly and carries no usable
// token, so a private read fails, and a 401 or 403 sends the app to its token
// view. Node can reach the same API through the agent proxy (HTTPS_PROXY), with
// TLS checked against the proxy's CA bundle (/root/.ccr/ca-bundle.crt), and the
// proxy adds the session's credentials. The page's own Authorization header is
// dropped, so a fixture token set in localStorage never reaches GitHub.
//
// Reads only: GET, HEAD, and a POST to /graphql whose body is a query, not a
// mutation (isLiveRead, cdn.mjs). Anything else is answered 409 locally and never leaves the sandbox:
// not 403, which the app reads as a bad token and answers with its token view.

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { proxyDispatcher } from './live-budget.mjs';
import { gitReader } from './git-reads.mjs';
import { reclassify, noteRate } from './api-tally.mjs';
import { isLiveRead } from './cdn.mjs';

const DROP = new Set(['authorization', 'host', 'cookie', 'origin', 'referer', 'content-length']);

// Returns { status, headers, body } for route.fulfill. `guard` is a
// live-budget.mjs budgetGuard: once it trips, reads are answered 404 here and
// never leave, as a refused read is, so the run finishes on what it has.
// Each call moves its request in the API tally from live-anon, where
// resolveCdn counted it, to local, live-proxy or blocked (api-tally.mjs).
// A file, folder or tree that a checkout here holds comes from git, at the
// commit GitHub has, and spends nothing (git-reads.mjs).
const fromGit = gitReader();

// What GitHub answered last time, kept on disk under its ETag. The next read
// sends the ETag, and a 304 spends nothing, so a second run of the same page
// costs only what changed. Bodies come from the owner's private repositories:
// the folder is outside every checkout. What no run has read for a week goes.
const KEPT = path.join(os.homedir(), '.cache', 'web-tools-live-reads');
const keptAt = (url, accept) => path.join(KEPT, createHash('sha1').update(accept + ' ' + url).digest('hex'));
const WEEK = 7 * 864e5;
let pruned = false, unkept = false;
function prune() {
  pruned = true;
  try {
    for (const name of readdirSync(KEPT)) {
      const file = path.join(KEPT, name);
      if (Date.now() - statSync(file).mtimeMs > WEEK) rmSync(file, { force: true });
    }
  } catch { /* no folder yet, or another run took the file first */ }
}
/** What keep() left at `file`, marked as read now, or null. */
export function recall(file) {
  if (!pruned) prune();
  try {
    const buf = readFileSync(file), cut = buf.indexOf(10), now = new Date();
    utimesSync(file, now, now);
    return { ...JSON.parse(buf.subarray(0, cut)), body: buf.subarray(cut + 1) };
  } catch { return null; }
}
/** Keep an answer in one file, put in place whole, so a run stopped midway leaves none by halves. */
export function keep(file, headers, body) {
  try {
    mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
    const part = file + '.' + process.pid;
    writeFileSync(part, Buffer.concat([Buffer.from(JSON.stringify({ headers }) + '\n'), body]));
    renameSync(part, file);
  } catch (e) {   // the next run spends a read on it
    if (!unkept) console.error(`live-proxy: could not keep an answer in ${path.dirname(file)}: ${e.message}`);
    unkept = true;
  }
}
export async function liveFetch(method, url, headers, body, guard = null) {
  if (!isLiveRead(method, url, body)) {
    reclassify(url, 'blocked');
    return { status: 409, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: 'Refused by live-proxy.mjs: reads only' }) };
  }
  const accept = Object.entries(headers || {}).find(([k]) => k.toLowerCase() === 'accept')?.[1] || '';
  const held = method === 'GET' ? await fromGit(url, accept) : null;
  if (held) { reclassify(url, 'local'); return held; }
  if (guard?.tripped) {
    reclassify(url, 'blocked');
    return { status: 404, budget: true, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: 'Not Found (live-proxy: below the live-read floor)' }) };
  }
  const h = {};
  for (const [k, v] of Object.entries(headers || {})) if (!DROP.has(k.toLowerCase())) h[k] = v;
  const file = method === 'GET' && !Object.keys(h).some(k => /^if-/i.test(k)) ? keptAt(url, accept) : null;
  const last = file && recall(file);
  if (last) h['if-none-match'] = last.headers.etag;
  const res = await fetch(url, { method, headers: h, body: method === 'POST' ? body : undefined, dispatcher: proxyDispatcher(),
    signal: AbortSignal.timeout(60000) });
  reclassify(url, last && res.status === 304 ? 'local' : 'live-proxy');
  noteRate(res.headers);
  guard?.note(res.headers);
  if (last && res.status === 304) return { status: 200, headers: last.headers, body: last.body };
  // The proxy's credential covers only the session's repositories, so a read
  // of another repository or of /user/repos comes back 401 or 403. Passed on,
  // that sends the app to its token view, which a drift check would report as
  // a move. Answer it 404, as cdn.mjs answers a refused read: missing data, not a
  // failed sign-in. The caller logs the original status.
  if (res.status === 401 || res.status === 403) {
    return { status: 404, refused: res.status, headers: { 'content-type': 'application/json' },
             body: JSON.stringify({ message: `Not Found (live-proxy: GitHub answered ${res.status})` }) };
  }
  const out = {};
  res.headers.forEach((v, k) => { if (!/^(content-encoding|content-length|transfer-encoding)$/i.test(k)) out[k] = v; });
  const bytes = Buffer.from(await res.arrayBuffer());
  if (file && res.status === 200 && out.etag) keep(file, out, bytes);
  return { status: res.status, headers: out, body: bytes };
}
