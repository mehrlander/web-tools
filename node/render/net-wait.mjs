// How long a page waits on GitHub, estimated from one load's request log.
// The pure half of `npm run net-wait` (node/render/net-wait-sweep.mjs runs the
// pages; node/render/net-wait-calibrate.mjs derives the latency table). No
// browser and no file system here, so node/test/net-wait.test.mjs asserts it.
//
// THE PROBLEM. A headless render answers every api.github.com call from local
// files in a few milliseconds, so its own clock says nothing about the wait a
// reader sees. What it does show faithfully is the shape of the traffic: how
// many calls a page makes, to which endpoints, how many bytes, and which calls
// went out only after another had come back. The wait is rebuilt from that
// shape and a table of what each endpoint typically takes in the field.
//
// CHAIN DEPTH IS INFERRED FROM TIMING, NOT FROM CODE. Two calls are taken to
// be in sequence when the second started at or after the first ended (and
// strictly after the first started, so calls issued in one instant stay
// parallel however fast a local answer came back), and no more than
// `maxGapMs` after it (a later call is more likely a timer or a
// reader's idle than a dependency). Nothing here reads the code to learn that
// one call needed the other's answer. The inference errs both ways: a call
// that happened to start after an unrelated one finished is counted as a
// dependency, and two calls a loop awaits one by one are counted as a chain,
// which they are in the field too. Read the depth as an upper bound on the
// dependency structure the code imposes.
//
// THE ESTIMATE. estimate = (heaviest chain's latency) + (API bytes / bandwidth)
//   - heaviest chain: of all chains as above, the one whose endpoints' typical
//     latencies sum highest. `depth` is the longest chain by count; the two
//     usually coincide, and the heaviest is never lighter than the deepest.
//   - bytes: each body's gzipped size, which is what GitHub sends and what the
//     field record holds (content-length, kits/traffic-store.js), so the
//     calibrated bandwidth and these bytes are in one unit. The caller gzips.
//   Calls in parallel cost their slowest member, which the chain already
//   holds; calls off the chain are taken to overlap it.
//
// THE CHECK ON IT. Timing inference over-links dense traffic: with a few
// hundred calls in a few seconds, a call nearly always starts just after some
// other one ended. So the sweep also SIMULATES: it loads the page again with
// each API answer held back by its endpoint's latency from the table, lets the
// page's own code decide what waits on what, and measures how long the API
// stays busy (busySpan below). The simulated span plus the transfer term is a
// measurement under the table's latencies; the inferred chain is the cheap
// estimate it checks. Both leave out browser concurrency limits and the
// field's variance around each median.

export const API_HOST = 'api.github.com';

// A path segment after one of these names a thing, not a kind of call.
const NAMED_AFTER = new Set(['branches', 'compare', 'blobs', 'trees', 'refs', 'ref', 'matching-refs', 'tags',
  'users', 'orgs', 'labels', 'environments', 'workflows']);

/**
 * The endpoint a call hit, as `METHOD shape`, with repo, path, sha, number
 * and branch taken out, so calls of one kind share a key across repos and
 * files: "GET contents", "GET commits/{sha}/pulls", "GET git/trees?recursive",
 * "POST graphql", "GET user". Null for a URL off api.github.com.
 */
export function endpointOf(url, method = 'GET') {
  let u;
  try { u = new URL(String(url)); } catch { return null; }
  if (u.hostname !== API_HOST) return null;
  const m = String(method || 'GET').toUpperCase();
  let p = decodeURIComponent(u.pathname).replace(/\/+$/, '');
  const repo = /^\/repos\/[^/]+\/[^/]+(?:\/(.*))?$/.exec(p);
  let segs;
  if (repo) {
    if (!repo[1]) return `${m} repo`;
    segs = repo[1].split('/');
  } else segs = p.replace(/^\//, '').split('/');
  // contents/<path> and readme/<dir>: the path is the file's, not the endpoint's.
  if (segs[0] === 'contents' || segs[0] === 'readme') segs = [segs[0]];
  const out = [];
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i];
    if (i > 0 && NAMED_AFTER.has(segs[i - 1])) {
      // git/refs/heads/main, branches/a/b: the rest of the path is the name.
      out.push(segs[i - 1] === 'compare' ? '{range}' : segs[i - 1] === 'blobs' || segs[i - 1] === 'trees' ? '{sha}' : '{name}');
      if (['branches', 'refs', 'ref', 'matching-refs', 'compare', 'tags'].includes(segs[i - 1])) break;
      continue;
    }
    out.push(/^\d+$/.test(s) ? '{n}' : /^[0-9a-f]{7,40}$/i.test(s) ? '{sha}' : s);
  }
  const shape = out.join('/') || 'root';
  const flag = shape.startsWith('git/trees') && u.searchParams.has('recursive') ? '?recursive' : '';
  return `${m} ${shape}${flag}`;
}

/** The fallback key for an endpoint the table does not list: method and first segment. */
export const familyOf = (endpoint) => {
  const [m, shape = ''] = String(endpoint).split(' ');
  return `${m} ${shape.split(/[/?]/)[0]}`;
};

/** An endpoint's typical latency (ms) from a table: exact key, then family, then default. */
export function latencyOf(endpoint, table) {
  const e = table?.endpoints || {};
  if (endpoint in e) return { ms: e[endpoint], from: 'endpoint' };
  const fam = familyOf(endpoint);
  if (fam in e) return { ms: e[fam], from: 'family' };
  return { ms: table?.defaultMs ?? 250, from: 'default' };
}

/**
 * The longest and the heaviest chain of `calls` ({ start, end, w }, times in
 * ms, w the weight), where each next call starts at or after the previous
 * one's end, strictly after its start, and no more than `maxGapMs` after its end. Returns
 * { depth, deepest: [i...], weight, heaviest: [i...] }, indices into `calls`.
 * O(n²), which is fine for the few hundred calls a page makes.
 */
export function chains(calls, { maxGapMs = Infinity } = {}) {
  const n = calls.length;
  const order = [...calls.keys()].sort((a, b) => calls[a].start - calls[b].start || calls[a].end - calls[b].end);
  const cnt = new Array(n).fill(1), wt = calls.map(c => c.w || 0);
  const pc = new Array(n).fill(-1), pw = new Array(n).fill(-1);
  // A predecessor ends by the time its successor starts, and starts strictly
  // earlier: calls issued in one instant are parallel, however fast the local
  // answer came back. So looking only at calls earlier in start order misses
  // none, and no two calls can each precede the other.
  for (let p = 0; p < n; p++) {
    const i = order[p], ci = calls[i];
    let bc = -1, bw = -1;
    for (let q = 0; q < p; q++) {
      const j = order[q], gap = ci.start - calls[j].end;
      if (!(calls[j].start < ci.start) || gap < 0 || gap > maxGapMs) continue;
      if (bc < 0 || cnt[j] > cnt[bc] || (cnt[j] === cnt[bc] && wt[j] > wt[bc])) bc = j;
      if (bw < 0 || wt[j] > wt[bw]) bw = j;
    }
    pc[i] = bc; pw[i] = bw;
    cnt[i] = 1 + (bc >= 0 ? cnt[bc] : 0);
    wt[i] = (ci.w || 0) + (bw >= 0 ? wt[bw] : 0);
  }
  const back = (end, prev) => { const path = []; for (let k = end; k >= 0; k = prev[k]) path.unshift(k); return path; };
  let di = -1, hi = -1;
  for (let i = 0; i < n; i++) {
    if (di < 0 || cnt[i] > cnt[di] || (cnt[i] === cnt[di] && wt[i] > wt[di])) di = i;
    if (hi < 0 || wt[i] > wt[hi]) hi = i;
  }
  return n ? { depth: cnt[di], deepest: back(di, pc), weight: wt[hi], heaviest: back(hi, pw) }
           : { depth: 0, deepest: [], weight: 0, heaviest: [] };
}

export const DEFAULTS = { maxGapMs: 1500, bandwidthBytesPerSec: 1_000_000 };

/**
 * The first busy stretch of `calls` ({ start, end }): from the first call's
 * start until the moment nothing is in flight and no call starts for more
 * than `maxGapMs`. Calls after that are a later stretch (a timer, a poll),
 * not the load. Returns { ms, calls, later }: the stretch's length, how many
 * calls it holds, and how many came after it.
 */
export function busySpan(calls, { maxGapMs = DEFAULTS.maxGapMs } = {}) {
  const list = [...(calls || [])].map(c => ({ start: +c.start || 0, end: Math.max(+c.end || 0, +c.start || 0) }))
    .sort((a, b) => a.start - b.start);
  if (!list.length) return { ms: 0, calls: 0, later: 0 };
  let until = list[0].end, n = 1;
  for (; n < list.length; n++) {
    if (list[n].start - until > maxGapMs) break;
    until = Math.max(until, list[n].end);
  }
  return { ms: Math.round(until - list[0].start), calls: n, later: list.length - n };
}

/**
 * One page load's GitHub wait. `records` are { start, end, url, method,
 * bytes } (ms from navigation; end may be missing for a call that never
 * settled, which then counts as ending where it started). `table` is the
 * latency table (data/net-wait/latency.json). Returns the counts, the chain and the
 * estimate, every figure a plain number so the report and the test read it
 * alike.
 */
export function estimateWait(records, table, opts = {}) {
  const o = { ...DEFAULTS, ...(table?.bandwidthBytesPerSec ? { bandwidthBytesPerSec: table.bandwidthBytesPerSec } : {}), ...opts };
  const api = [];
  for (const r of records || []) {
    const endpoint = endpointOf(r.url, r.method);
    if (!endpoint) continue;
    const start = +r.start || 0, end = Number.isFinite(+r.end) && r.end != null ? Math.max(+r.end, start) : start;
    const lat = latencyOf(endpoint, table);
    api.push({ start, end, endpoint, bytes: Math.max(0, +r.bytes || 0), w: lat.ms, from: lat.from, url: r.url });
  }
  const byEndpoint = {};
  for (const c of api) {
    const e = byEndpoint[c.endpoint] ||= { calls: 0, bytes: 0, latencyMs: c.w, from: c.from, onChain: 0 };
    e.calls++; e.bytes += c.bytes;
  }
  const ch = chains(api, { maxGapMs: o.maxGapMs });
  for (const i of ch.heaviest) byEndpoint[api[i].endpoint].onChain++;
  const bytes = api.reduce((s, c) => s + c.bytes, 0);
  const transferMs = Math.round(bytes / o.bandwidthBytesPerSec * 1000);
  const chainMs = ch.weight;
  // The endpoint that holds the most of the chain's latency: what to fix first.
  let worst = null;
  for (const [k, e] of Object.entries(byEndpoint)) {
    const ms = e.onChain * e.latencyMs;
    if (ms > 0 && (!worst || ms > worst.ms)) worst = { endpoint: k, onChain: e.onChain, ms };
  }
  return {
    calls: api.length,
    endpoints: Object.keys(byEndpoint).length,
    byEndpoint,
    bytes,
    depth: ch.depth,
    heaviestLength: ch.heaviest.length,
    chainMs,
    transferMs,
    estimateMs: chainMs + transferMs,
    serialMs: api.reduce((s, c) => s + c.w, 0),
    unlisted: Object.entries(byEndpoint).filter(([, e]) => e.from !== 'endpoint').map(([k]) => k),
    worst,
    chain: ch.heaviest.map(i => ({ start: api[i].start, end: api[i].end, endpoint: api[i].endpoint, ms: api[i].w, url: api[i].url })),
    params: { maxGapMs: o.maxGapMs, bandwidthBytesPerSec: o.bandwidthBytesPerSec },
  };
}

// ── Calibration: the owner's filed traffic record ──────────────────────────
// web-tools-private's logs/traffic-store/*.json (format v2, lib/kits/
// traffic-store.js) holds every call an app tab made, with its duration. An
// address there is readable rather than a URL ("gh:o/r:contents/p@ref"); the
// two functions below turn it back into a URL and the rows into a table.

const METHODS = ['GET', 'PUT', 'POST', 'DELETE', 'PATCH', 'HEAD'];

/** A traffic-store address back to an api.github.com URL, or null for another host. */
export function addrToUrl(addr) {
  const s = String(addr || '');
  if (!s.startsWith('gh:')) return null;
  const rest = s.slice(3);
  if (rest === 'graphql' || rest.startsWith('graphql:')) return `https://${API_HOST}/graphql`;
  const m = /^([^/:]+\/[^/:]+):(.*)$/.exec(rest);
  let p = m ? `repos/${m[1]}/${m[2]}` : rest;
  // `@ref` and `?query` trail the path (traffic-store.js addr()).
  let q = '';
  const qi = p.indexOf('?'); if (qi >= 0) { q = p.slice(qi + 1); p = p.slice(0, qi); }
  const at = p.lastIndexOf('@'); let ref = null;
  if (at >= 0 && !p.slice(at).includes('/')) { ref = p.slice(at + 1); p = p.slice(0, at); }
  const params = new URLSearchParams(q);
  if (ref != null) params.set('ref', ref);
  const qs = params.toString();
  return `https://${API_HOST}/${p.split('/').map(encodeURIComponent).join('/')}${qs ? '?' + qs : ''}`;
}

const quantile = (sorted, q) => {
  if (!sorted.length) return null;
  const at = (sorted.length - 1) * q, lo = Math.floor(at), hi = Math.ceil(at);
  return Math.round(sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo));
};

/**
 * Field calls ({ url, method, status, ms, bytes, hidden }) to a latency
 * table: per endpoint the median, p75 and count of settled, foreground calls,
 * kept where at least `minCalls` were seen, and the families likewise. A
 * hidden tab's calls are dropped (the browser throttles them), as are
 * failures with no answer (status 0) and zero durations.
 */
export function deriveTable(calls, { minCalls = 5 } = {}) {
  const groups = new Map(), fams = new Map(), all = [];
  const add = (map, k, v) => { if (!map.has(k)) map.set(k, []); map.get(k).push(v); };
  const large = [];
  for (const c of calls || []) {
    if (c.hidden || !(c.status > 0) || !(c.ms > 0)) continue;
    const e = endpointOf(c.url, c.method);
    if (!e) continue;
    add(groups, e, c.ms); add(fams, familyOf(e), c.ms); all.push(c.ms);
    if (c.bytes > 100_000) large.push({ e, ms: c.ms, bytes: c.bytes });
  }
  const summarize = (map) => Object.fromEntries([...map].filter(([, v]) => v.length >= minCalls)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => { const s = v.sort((a, b) => a - b); return [k, { median: quantile(s, 0.5), p75: quantile(s, 0.75), n: s.length }]; }));
  const ep = summarize(groups), fam = summarize(fams);
  const endpoints = {};
  for (const [k, v] of Object.entries(fam)) if (!(k in ep)) endpoints[k] = v.median;
  for (const [k, v] of Object.entries(ep)) endpoints[k] = v.median;
  // Bandwidth from the large answers: bytes over the time past the endpoint's typical latency.
  const rates = large.map(({ e, ms, bytes }) => {
    const base = ep[e]?.median ?? fam[familyOf(e)]?.median ?? 0;
    return ms - base > 50 ? bytes / ((ms - base) / 1000) : null;
  }).filter(Boolean).sort((a, b) => a - b);
  const sortedAll = all.sort((a, b) => a - b);
  return {
    defaultMs: quantile(sortedAll, 0.5),
    bandwidthBytesPerSec: rates.length >= minCalls ? quantile(rates, 0.5) : null,
    endpoints,
    detail: { endpoints: ep, families: fam, calls: sortedAll.length, bandwidthSamples: rates.length },
  };
}

/** A traffic-store file (v1 or v2) to the calls deriveTable reads. */
export function storeCalls(doc) {
  const cols = doc?.cols || [];
  const at = Object.fromEntries(cols.map((c, i) => [c, i]));
  return (doc?.rows || []).map(r => ({
    url: addrToUrl(doc.addrs?.[r[at.addr]]),
    method: METHODS[r[at.method]] || 'GET',
    status: r[at.status], ms: r[at.ms], bytes: r[at.in],
    hidden: !!(r[at.flags] & 1),
  })).filter(c => c.url);
}
