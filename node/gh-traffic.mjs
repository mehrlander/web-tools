// node/gh-traffic.mjs — shared fetch meter and disk-persisted ETag cache for
// headless Node callers (Actions activity and sessions crawls).
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export function installTrafficMeter({ caller = 'node', GH = null, etagCachePath = '', tallyOutPath = '' } = {}) {
  const realFetch = globalThis.fetch;
  if (etagCachePath && GH?.importEtags && existsSync(etagCachePath)) {
    try {
      const saved = JSON.parse(readFileSync(etagCachePath, 'utf8'));
      GH.importEtags(saved);
    } catch { /* corrupt cache starts fresh */ }
  }

  const startedAt = new Date().toISOString();
  const counts = { ok2xx: 0, cached304: 0, err4xx: 0, graphql: 0, other: 0 };
  const rate = {};
  let finished = false;

  const isGitHubApi = (url) => typeof url === 'string' && url.startsWith('https://api.github.com/');
  const isGraphql = (url) => typeof url === 'string' && url.startsWith('https://api.github.com/graphql');

  const recordResponse = (url, res) => {
    if (!isGitHubApi(url) || !res) return;
    if (isGraphql(url)) counts.graphql++;
    const s = Number(res.status || 0);
    if (s === 304) counts.cached304++;
    else if (s >= 200 && s < 300) counts.ok2xx++;
    else if (s >= 400 && s < 500) counts.err4xx++;
    else counts.other++;

    const getH = (k) => res.headers?.get?.(k);
    const resource = getH('x-ratelimit-resource') || (isGraphql(url) ? 'graphql' : 'core');
    const used = getH('x-ratelimit-used');
    const rem = getH('x-ratelimit-remaining');
    const limit = getH('x-ratelimit-limit');
    const reset = getH('x-ratelimit-reset');
    if (used != null || rem != null || limit != null || reset != null) {
      rate[resource] = {
        used: used != null && used !== '' ? Number(used) : null,
        remaining: rem != null && rem !== '' ? Number(rem) : null,
        limit: limit != null && limit !== '' ? Number(limit) : null,
        reset: reset != null && reset !== '' ? Number(reset) : null,
      };
    }
  };

  globalThis.fetch = async function meteredFetch(input, init) {
    const url = typeof input === 'string' ? input : (input?.url || '');
    const res = await realFetch.call(this, input, init);
    try { recordResponse(url, res); } catch {}
    return res;
  };

  const summary = () => ({
    caller,
    startedAt,
    finishedAt: new Date().toISOString(),
    ...counts,
    rate,
  });

  const finish = () => {
    if (finished) return summary();
    finished = true;
    globalThis.fetch = realFetch;
    if (etagCachePath && GH?.exportEtags) {
      const tmp = `${etagCachePath}.tmp-${process.pid}`;
      try {
        mkdirSync(path.dirname(etagCachePath), { recursive: true });
        writeFileSync(tmp, JSON.stringify(GH.exportEtags()));
        renameSync(tmp, etagCachePath);
      } catch {
        try { rmSync(tmp, { force: true }); } catch {}
      }
    }
    const out = summary();
    const line = JSON.stringify(out);
    console.log('GH_TRAFFIC_TALLY ' + line);
    if (tallyOutPath) {
      try {
        mkdirSync(path.dirname(tallyOutPath), { recursive: true });
        appendFileSync(tallyOutPath, line + '\n');
      } catch {}
    }
    return out;
  };

  return { summary, finish };
}
