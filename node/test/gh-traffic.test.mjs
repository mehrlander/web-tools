// node/gh-traffic.mjs: request counting (2xx, 304, 4xx, GraphQL), rate-limit
// header capture, and ETag persistence across runs.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { default: GH } = await import('../../lib/gh-api.js');
const { installTrafficMeter } = await import('../gh-traffic.mjs');

test('counts GitHub API 2xx/304/4xx/GraphQL responses, captures rate headers, and persists ETags', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'gh-traffic-'));
  const etagCachePath = path.join(dir, 'etags.json');
  const tallyOutPath = path.join(dir, 'tallies.jsonl');
  const summaryPath = path.join(dir, 'summary.md');   // by default, CI's own job summary
  const realFetch = globalThis.fetch;
  GH.memoClear();
  try {
    const hdrs = (map) => ({ get: (k) => map[String(k).toLowerCase()] ?? null });
    globalThis.fetch = async (url, init) => {
      if (url.endsWith('/graphql')) {
        return {
          ok: true, status: 200,
          headers: hdrs({ 'x-ratelimit-resource': 'graphql', 'x-ratelimit-used': '5', 'x-ratelimit-remaining': '4995', 'x-ratelimit-limit': '5000', 'x-ratelimit-reset': '1796662000' }),
          json: async () => ({ data: {} }),
        };
      }
      if (url.includes('missing')) {
        return {
          ok: false, status: 404,
          headers: hdrs({ 'x-ratelimit-resource': 'core', 'x-ratelimit-used': '12', 'x-ratelimit-remaining': '4988', 'x-ratelimit-limit': '5000', 'x-ratelimit-reset': '1796660000' }),
          json: async () => ({ message: 'Not Found' }),
        };
      }
      if (init?.headers?.['If-None-Match'] === '"etag-1"') {
        return {
          ok: false, status: 304,
          headers: hdrs({ 'x-ratelimit-resource': 'core', 'x-ratelimit-used': '12', 'x-ratelimit-remaining': '4988', 'x-ratelimit-limit': '5000', 'x-ratelimit-reset': '1796660000' }),
        };
      }
      return {
        ok: true, status: 200,
        headers: hdrs({ etag: '"etag-1"', 'content-type': 'application/json', 'x-ratelimit-resource': 'core', 'x-ratelimit-used': '11', 'x-ratelimit-remaining': '4989', 'x-ratelimit-limit': '5000', 'x-ratelimit-reset': '1796660000' }),
        text: async () => JSON.stringify({ hello: 'world' }),
      };
    };

    const m1 = installTrafficMeter({ caller: 'run-1', GH, etagCachePath, tallyOutPath, summaryPath });
    const gh1 = new GH({ token: 'tok', repo: 'o/r' });
    assert.deepEqual(await gh1.req('pulls?state=open', GH.FRESH), { hello: 'world' });
    await assert.rejects(() => gh1.req('missing', GH.FRESH), /GitHub Error 404/);
    await globalThis.fetch('https://api.github.com/graphql', { method: 'POST', body: '{}' });
    const s1 = m1.finish();
    assert.equal(s1.ok2xx, 2);
    assert.equal(s1.err4xx, 1);
    assert.equal(s1.graphql, 1);
    assert.equal(s1.rate.core.used, 12);
    assert.equal(s1.rate.graphql.used, 5);

    GH.memoClear();
    const m2 = installTrafficMeter({ caller: 'run-2', GH, etagCachePath, tallyOutPath, summaryPath });
    const gh2 = new GH({ token: 'tok', repo: 'o/r' });
    assert.deepEqual(await gh2.req('pulls?state=open', GH.FRESH), { hello: 'world' });
    const s2 = m2.finish();
    assert.equal(s2.cached304, 1);
    assert.equal(s2.ok2xx, 0);

    const lines = readFileSync(tallyOutPath, 'utf8').trim().split('\n').map(l => JSON.parse(l));
    assert.equal(lines.length, 2);
    assert.deepEqual(lines.map(l => l.caller), ['run-1', 'run-2']);
  } finally {
    globalThis.fetch = realFetch;
    GH.memoClear();
    rmSync(dir, { recursive: true, force: true });
  }
});
