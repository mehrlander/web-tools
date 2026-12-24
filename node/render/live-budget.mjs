// The live-read budget guard for headless harnesses that relay GitHub API
// reads through the sandbox's agent proxy (node/render/live-proxy.mjs for
// screenshot.mjs with SHOT_LIVE_API=proxy, node/render/boot/capture.mjs).
//
// Why: those reads leave with no Authorization header, so the proxy attaches
// its own credential, which the owner's daemon jobs also spend. `gh api
// rate_limit` reports another credential's figure, so it does not guard this
// one. On 2026-12-15 measurement runs spent this credential's hourly core
// limit and the daemon jobs failed with 403 until it reset.
//
// The guard reads that credential's figure off one live repository read (see
// readBudget), prints it and whose credential it is, and refuses to start
// below the floor. During the run, note() reads each live answer's
// x-ratelimit-remaining and trips once the core figure falls below the floor;
// a harness then answers further live reads locally.
//
// LIVE_FLOOR sets the floor (default 1,000 remaining).

import { readFileSync, existsSync } from 'node:fs';
import { EnvHttpProxyAgent, fetch } from 'undici';
import { noteApi, noteRate } from './api-tally.mjs';

const CA = '/root/.ccr/ca-bundle.crt';
export const FLOOR = Number(process.env.LIVE_FLOOR || 1000);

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
  const r = await fetchImpl('https://api.github.com/repos/' + repo, { headers: { accept: 'application/vnd.github+json', 'user-agent': 'web-tools-live-budget' }, dispatcher });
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
// Headers instance.
export function budgetGuard({ floor = FLOOR, log = (s) => console.error(s), read = readBudget } = {}) {
  const g = {
    floor, tripped: false, remaining: null,
    async start() {
      const b = await read();
      g.remaining = b.remaining;
      log('live-budget: ' + describe(b));
      if (b.remaining < floor) throw new Error(`live-budget: ${b.remaining} remaining is below the floor of ${floor}; refusing to start (LIVE_FLOOR sets it)`);
      return b;
    },
    note(headers) {
      const h = (k) => typeof headers?.get === 'function' ? headers.get(k) : headers?.[k];
      const rem = h('x-ratelimit-remaining'), res = h('x-ratelimit-resource');
      if (rem == null || rem === '' || (res && res !== 'core')) return g.tripped;
      g.remaining = Number(rem);
      if (!g.tripped && g.remaining < floor) {
        g.tripped = true;
        log(`live-budget: ${g.remaining} remaining is below the floor of ${floor}; live reads stop for the rest of this run`);
      }
      return g.tripped;
    },
  };
  return g;
}
