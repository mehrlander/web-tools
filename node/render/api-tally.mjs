// The GitHub API tally of a headless render: how many api.github.com requests
// a render made, by how each was answered, so a session's record can say
// which session spent the owner's API budget.
//
// Counted where requests are decided, not per entry point: resolveCdn in
// cdn.mjs, liveFetch in live-proxy.mjs, readBudget in live-budget.mjs,
// guardAndRecord in net-harness.mjs, and boot/capture.mjs's own relay.
//
// Dispositions:
//   local       answered here, from the working tree, a sibling checkout,
//               git evidence (SHOT_GIT_API) or a fixture. A local 404 counts.
//   live-proxy  sent to GitHub through the agent proxy, which adds the
//               session's credentials. Spends the owner's budget.
//   live-anon   passed to the network with no credentials (route.continue).
//               Spends the sandbox's anonymous limit, not the owner's.
//   blocked     refused here: a write, a SHOT_NO_LIVE_API 404, or a live
//               read refused once the live-budget guard tripped.
//
// THE LINE. A process prints one line to stdout at exit, even when every
// count is zero, and one more each time a multi-render run calls endRender():
//
//   render-api: renders=1 local=412 live-proxy=0 live-anon=3 blocked=2 rate=core:14463/15000 anon-rate=-
//
// - The line starts with `render-api: `. Fields are key=value, separated by
//   one space, always all present, in this order.
// - Counts are a delta: what happened since this process's previous line.
//   Summing every line of a session gives its total, with no double count.
// - rate is the last x-ratelimit-resource:remaining/limit seen on a
//   live-proxy answer, anon-rate the same for live-anon. `-` when none.
//   They are readings, not deltas: the latest line holds the latest one.
// - A parent that captures a child render's stdout passes it through
//   forwardTally(), which reprints the child's lines, so they still reach
//   the session's tool result.
//
// Under `node --test` (NODE_TEST_CONTEXT set) nothing is printed.

import { writeSync } from 'node:fs';

export const PREFIX = 'render-api: ';
export const KINDS = ['local', 'live-proxy', 'live-anon', 'blocked'];

const zero = () => Object.fromEntries(KINDS.map(k => [k, 0]));
const state = { counts: zero(), renders: 0, routed: false, ended: false, armed: false, printed: 0,
                rate: null, anonRate: null, passed: new Map() };

// url -> how many requests to it were counted live-anon and not yet answered.
const take = (url) => { const n = state.passed.get(url) || 0; if (!n) return false;
  if (n > 1) state.passed.set(url, n - 1); else state.passed.delete(url); return true; };

const isApi = (url) => { try { return new URL(url).hostname === 'api.github.com'; } catch { return false; } };

/** Count one api.github.com request. Other hosts are ignored. */
export function noteApi(url, kind) {
  if (!isApi(url) || !KINDS.includes(kind)) return;
  state.counts[kind]++;
  if (kind === 'live-anon') state.passed.set(url, (state.passed.get(url) || 0) + 1);
}

/**
 * A request first counted live-anon (resolveCdn let it pass) was then taken
 * by the proxy relay: move it to `kind` (live-proxy or blocked).
 */
export function reclassify(url, kind) {
  if (!isApi(url)) return;
  if (state.counts['live-anon'] > 0 && take(url)) state.counts['live-anon']--;
  noteApi(url, kind);
}

const reading = (headers) => {
  const h = (k) => typeof headers?.get === 'function' ? headers.get(k) : headers?.[k];
  const rem = h('x-ratelimit-remaining'), lim = h('x-ratelimit-limit');
  if (rem == null || rem === '' || lim == null || lim === '') return null;
  return { resource: h('x-ratelimit-resource') || 'core', remaining: Number(rem), limit: Number(lim) };
};

/** Keep a live-proxy answer's rate-limit reading (plain object or Headers). */
export function noteRate(headers) { const r = reading(headers); if (r) state.rate = r; }

/**
 * Watch a Playwright page for the answers to requests counted live-anon, and
 * keep their rate-limit reading. Fulfilled answers are skipped: their URL is
 * not in the passed set.
 */
export function watchPage(page) {
  page.on('response', resp => {
    const url = resp.url();
    if (!take(url)) return;
    const r = reading(resp.headers());
    if (r) state.anonRate = r;
  });
}

const fmtRate = (r) => r ? `${r.resource}:${r.remaining}/${r.limit}` : '-';

/** The line for a tally. Exported for the test and for the session builder's fixtures. */
export function formatLine({ renders = 0, counts = {}, rate = null, anonRate = null }) {
  return PREFIX + [`renders=${renders}`, ...KINDS.map(k => `${k}=${counts[k] || 0}`),
    `rate=${fmtRate(rate)}`, `anon-rate=${fmtRate(anonRate)}`].join(' ');
}

const RATE = /^([\w-]+):(\d+)\/(\d+)$/;
/** Parse one line back; null if it is not one. */
export function parseLine(line) {
  const s = String(line).trim();
  if (!s.startsWith(PREFIX)) return null;
  const f = Object.fromEntries(s.slice(PREFIX.length).split(/\s+/).map(t => t.split('=')));
  if (!('renders' in f) || KINDS.some(k => !/^\d+$/.test(f[k] || ''))) return null;
  const rate = (v) => { const m = RATE.exec(v || ''); return m ? { resource: m[1], remaining: +m[2], limit: +m[3] } : null; };
  return { renders: +f.renders, counts: Object.fromEntries(KINDS.map(k => [k, +f[k]])), rate: rate(f.rate), anonRate: rate(f['anon-rate']) };
}

const quiet = () => !!process.env.NODE_TEST_CONTEXT;

function print() {
  const line = formatLine({ renders: state.renders, counts: state.counts, rate: state.rate, anonRate: state.anonRate });
  state.counts = zero(); state.renders = 0; state.printed++;
  if (!quiet()) { try { writeSync(1, line + '\n'); } catch {} }
  return line;
}

function onExit() {
  if (state.routed && !state.ended) state.renders++;
  const pending = state.renders || KINDS.some(k => state.counts[k]);
  if (pending || !state.printed) print();
}

/**
 * Arm the exit line. `render: true` marks this process as one that renders
 * (it routes requests), so a run that never calls endRender() counts as one
 * render. Idempotent.
 */
export function armTally({ render = true } = {}) {
  if (render) state.routed = true;
  if (state.armed) return;
  state.armed = true;
  process.on('exit', onExit);
}

/** The end of one render in a multi-render process: print its line now. */
export function endRender() {
  armTally();
  state.ended = true;
  state.renders++;
  return print();
}

/**
 * A child render's captured output: reprint its tally lines to this process's
 * stdout, and return the output without them, so a parent that echoes the
 * output does not print them twice.
 */
export function forwardTally(text) {
  const keep = [];
  for (const l of String(text ?? '').split('\n')) {
    if (parseLine(l)) { if (!quiet()) { try { writeSync(1, l.trim() + '\n'); } catch {} } }
    else keep.push(l);
  }
  return keep.join('\n');
}

/** The pending tally, for tests. */
export function peekTally() {
  return { renders: state.renders, counts: { ...state.counts }, rate: state.rate, anonRate: state.anonRate };
}
