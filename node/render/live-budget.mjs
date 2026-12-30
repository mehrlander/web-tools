// The live-read budget guard for headless harnesses that relay GitHub API
// reads through the sandbox's agent proxy (node/render/live-proxy.mjs for
// screenshot.mjs with SHOT_LIVE_API=proxy, node/render/boot/capture.mjs).
//
// Why: those reads spend a credential of the owner's with 15,000 calls an
// hour, and GitHub counts all of a user's tokens together. The owner's daemon
// jobs and browser are limited to 5,000, so they are refused once the shared
// use passes that, while this credential still has thousands left. It
// happened on 2026-12-15, 12-22 and 12-25 (snag
// live-renders-spend-the-daemons-allowance in web-tools-private).
//
// The guard reads the credential's figure off one live repository read (see
// readBudget), prints it, and refuses to start below the floor. During the
// run, note() reads each live answer's x-ratelimit-remaining and trips once
// the core figure falls below the floor; a harness then answers further live
// reads locally. Every run reads the shared figure, so sessions that render at
// the same time are added up.
//
// The floor is a count of calls left: the credential's limit less SHARED_USE
// (3,500), so 11,500 of 15,000, and never under 1,000. LIVE_FLOOR sets another
// count. One below the usual floor is refused unless LIVE_FLOOR_REASON says
// why; both are then printed at the start and on the run's render-api line.

import { readFileSync, existsSync } from 'node:fs';
import { EnvHttpProxyAgent, fetch } from 'undici';
import { noteApi, noteFloor, noteRate } from './api-tally.mjs';

const CA = '/root/.ccr/ca-bundle.crt';
export const SHARED_USE = 3500;

// The floor for a credential of this limit: the calls left below which no
// live read is made.
export function floorFor(limit, env = process.env) {
  const usual = Math.max(1000, (Number(limit) || 0) - SHARED_USE);
  if (!env.LIVE_FLOOR) return usual;
  const floor = Number(env.LIVE_FLOOR), reason = (env.LIVE_FLOOR_REASON || '').trim();
  if (!Number.isFinite(floor)) throw new Error(`live-budget: LIVE_FLOOR=${env.LIVE_FLOOR} is not a number`);
  if (floor >= usual) return floor;
  if (!reason) throw new Error(`live-budget: LIVE_FLOOR=${floor} is below the usual floor of ${usual}, which keeps the owner's jobs and browser from being refused. ` +
    'Unset it, or say why this run needs it in LIVE_FLOOR_REASON');
  noteFloor({ floor, usual, reason });
  return floor;
}

let agent = null;
export function proxyDispatcher() {
  if (agent) return agent;
  const ca = existsSync(CA) ? readFileSync(CA, 'utf8') : undefined;
  agent = new EnvHttpProxyAgent(ca ? { connect: { ca }, requestTls: { ca }, proxyTls: { ca } } : {});
  return agent;
}

// The core figure of the credential the live reads spend, read off one live
// repository read (LIVE_PROBE_REPO, default mehrlander/web-tools; one call).
// Not GET /rate_limit: measured 2026-12-15, the proxy answered /rate_limit
// with 14,401 of 15,000 left while every repository read through it came back
// 403 with 0 left for user ID 39290383, so the proxy does not attach the
// repository reads' credential to /rate_limit. An exhausted credential's 403
// names its user ID, which is how the figure says whose it is.
export async function readBudget({ fetchImpl = fetch, dispatcher = proxyDispatcher(), repo = process.env.LIVE_PROBE_REPO || 'mehrlander/web-tools' } = {}) {
  const r = await fetchImpl('https://api.github.com/repos/' + repo, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'web-tools-live-budget' }, dispatcher, signal: AbortSignal.timeout(60000) });
  noteApi('https://api.github.com/repos/' + repo, 'live-proxy');
  noteRate(r.headers);
  const h = (k) => r.headers.get(k);
  const text = await r.text();
  if (h('x-ratelimit-remaining') == null) throw new Error(`live-budget: the probe of ${repo} answered ${r.status} with no rate-limit headers`);
  const id = /user ID (\d+)/.exec(text);
  return { remaining: Number(h('x-ratelimit-remaining')), limit: Number(h('x-ratelimit-limit')), reset: Number(h('x-ratelimit-reset')) * 1000,
           who: id ? { id: Number(id[1]) } : null, probe: repo };
}

export const describe = (b) => `${b.remaining.toLocaleString('en-US')} of ${b.limit.toLocaleString('en-US')} core calls left on ` +
  (b.who ? `user ID ${b.who.id}` : 'the credential') + ' the agent proxy attaches to repository reads' +
  (b.probe ? ` (read off ${b.probe})` : '') + ', resetting ' + new Date(b.reset).toISOString().slice(11, 16) + ' UTC';

// A run's guard: start() refuses below the floor; note(headers) trips when a
// live answer's core figure falls below it. `headers` is a plain object or a
// Headers instance. A floor passed in is kept; otherwise the floor is set
// from the limit the first reading reports (floorFor).
export function budgetGuard({ floor, log = (s) => console.error(s), read = readBudget } = {}) {
  const g = {
    floor: floor ?? null, tripped: false, remaining: null,
    async start() {
      const b = await read();
      g.remaining = b.remaining;
      log('live-budget: ' + describe(b));
      if (g.floor == null) g.floor = floorFor(b.limit);
      if (process.env.LIVE_FLOOR) log(`live-budget: LIVE_FLOOR sets the floor to ${g.floor}` + (process.env.LIVE_FLOOR_REASON ? `, reason: ${process.env.LIVE_FLOOR_REASON}` : ''));
      if (b.remaining < g.floor) throw new Error(`live-budget: ${b.remaining} remaining is below the floor of ${g.floor}; refusing to start`);
      return b;
    },
    note(headers) {
      const h = (k) => typeof headers?.get === 'function' ? headers.get(k) : headers?.[k];
      const rem = h('x-ratelimit-remaining'), res = h('x-ratelimit-resource');
      if (rem == null || rem === '' || (res && res !== 'core')) return g.tripped;
      g.remaining = Number(rem);
      if (g.floor == null) g.floor = floorFor(h('x-ratelimit-limit'));
      if (!g.tripped && g.remaining < g.floor) {
        g.tripped = true;
        log(`live-budget: ${g.remaining} remaining is below the floor of ${g.floor}; live reads stop for the rest of this run`);
      }
      return g.tripped;
    },
  };
  return g;
}
