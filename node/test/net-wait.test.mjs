// node/render/net-wait.mjs: the GitHub wait a page load implies, from its
// request log. The sweep (node/render/net-wait-sweep.mjs) drives a browser and
// is not run here; this asserts the arithmetic it reports, and that the
// committed latency table is one the estimate can read.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { endpointOf, familyOf, latencyOf, chains, estimateWait, busySpan, addrToUrl, deriveTable, storeCalls }
  from '../render/net-wait.mjs';

const A = 'https://api.github.com';

test('endpoints drop repo, path, sha, number and branch', () => {
  const cases = [
    [`${A}/repos/o/r`, 'GET', 'GET repo'],
    [`${A}/repos/o/r/contents/lib/kits/a.js?ref=main`, 'GET', 'GET contents'],
    [`${A}/repos/o/r/contents/`, 'GET', 'GET contents'],
    [`${A}/repos/o/r/git/trees/main?recursive=1`, 'GET', 'GET git/trees/{sha}?recursive'],
    [`${A}/repos/o/r/git/trees/abc1234`, 'GET', 'GET git/trees/{sha}'],
    [`${A}/repos/o/r/git/blobs/0123456789abcdef0123456789abcdef01234567?media=raw`, 'GET', 'GET git/blobs/{sha}'],
    [`${A}/repos/o/r/commits?path=a&per_page=1`, 'GET', 'GET commits'],
    [`${A}/repos/o/r/commits/5ffada0d2272/pulls`, 'GET', 'GET commits/{sha}/pulls'],
    [`${A}/repos/o/r/branches/claude/some-branch`, 'GET', 'GET branches/{name}'],
    [`${A}/repos/o/r/compare/main...claude/x`, 'GET', 'GET compare/{range}'],
    [`${A}/repos/o/r/pulls/2144/files`, 'GET', 'GET pulls/{n}/files'],
    [`${A}/repos/o/r/git/refs/heads/main`, 'GET', 'GET git/refs/{name}'],
    [`${A}/graphql`, 'post', 'POST graphql'],
    [`${A}/user`, 'GET', 'GET user'],
    [`${A}/users/someone/repos`, 'GET', 'GET users/{name}/repos'],
    [`${A}/rate_limit`, 'GET', 'GET rate_limit'],
  ];
  for (const [url, m, want] of cases) assert.equal(endpointOf(url, m), want, url);
  assert.equal(endpointOf('https://raw.githubusercontent.com/o/r/main/a.js'), null, 'another host is not an API call');
  assert.equal(endpointOf('not a url'), null);
});

test('an unlisted endpoint falls back to its family, then the default', () => {
  const table = { defaultMs: 111, endpoints: { 'GET commits': 300, 'GET commits/{sha}': 222 } };
  assert.equal(familyOf('GET commits/{sha}/check-runs'), 'GET commits');
  assert.deepEqual(latencyOf('GET commits/{sha}', table), { ms: 222, from: 'endpoint' });
  assert.deepEqual(latencyOf('GET commits/{sha}/check-runs', table), { ms: 300, from: 'family' });
  assert.deepEqual(latencyOf('GET user', table), { ms: 111, from: 'default' });
});

test('a chain links a call to one that ended before it started', () => {
  // a → b → d in sequence; c runs beside b; e starts long after (a timer).
  const calls = [
    { start: 0, end: 10, w: 100 },    // a
    { start: 12, end: 20, w: 100 },   // b
    { start: 11, end: 40, w: 500 },   // c: overlaps b, follows a
    { start: 25, end: 30, w: 100 },   // d: follows b
    { start: 9000, end: 9010, w: 100 }, // e
  ];
  const r = chains(calls, { maxGapMs: 1500 });
  assert.equal(r.depth, 3, 'a, b, d');
  assert.deepEqual(r.deepest, [0, 1, 3]);
  assert.equal(r.weight, 600, 'a then c outweighs a, b, d');
  assert.deepEqual(r.heaviest, [0, 2]);
  assert.equal(chains(calls).depth, 4, 'with no gap limit the timer call joins the chain');
});

test('calls in parallel cost their slowest, calls in sequence add up', () => {
  const par = chains([0, 1, 2].map(() => ({ start: 0, end: 5, w: 100 })));
  assert.equal(par.depth, 1); assert.equal(par.weight, 100);
  const seq = chains([0, 1, 2].map(i => ({ start: i * 10, end: i * 10 + 5, w: 100 })));
  assert.equal(seq.depth, 3); assert.equal(seq.weight, 300);
  // Zero-length calls at one instant do not precede each other.
  const zero = chains([0, 1].map(() => ({ start: 7, end: 7, w: 50 })));
  assert.equal(zero.depth, 1, 'calls issued in one instant are parallel, however fast they came back');
  const quick = chains([{ start: 5, end: 5.2, w: 50 }, { start: 5, end: 6, w: 50 }, { start: 5.2, end: 6, w: 50 }]);
  assert.equal(quick.depth, 2, 'a call issued after another came back follows it');
  assert.equal(chains([]).depth, 0);
});

test('the estimate is the heaviest chain plus bytes over bandwidth', () => {
  const table = { defaultMs: 250, bandwidthBytesPerSec: 1000, endpoints: { 'GET repo': 200, 'GET contents': 300 } };
  const recs = [
    { start: 0, end: 5, url: `${A}/repos/o/r`, method: 'GET', bytes: 500 },
    { start: 6, end: 9, url: `${A}/repos/o/r/contents/a.js`, method: 'GET', bytes: 1000 },
    { start: 6, end: 9, url: `${A}/repos/o/r/contents/b.js`, method: 'GET', bytes: 500 },
    { start: 1, end: 2, url: 'https://cdn.jsdelivr.net/npm/x', method: 'GET', bytes: 99999 },
  ];
  const r = estimateWait(recs, table);
  assert.equal(r.calls, 3, 'only api.github.com counts');
  assert.equal(r.bytes, 2000);
  assert.equal(r.depth, 2);
  assert.equal(r.chainMs, 500);
  assert.equal(r.transferMs, 2000);
  assert.equal(r.estimateMs, 2500);
  assert.equal(r.serialMs, 800);
  assert.deepEqual(r.worst, { endpoint: 'GET contents', onChain: 1, ms: 300 });
  assert.equal(r.byEndpoint['GET contents'].calls, 2);
  assert.deepEqual(estimateWait([], table).estimateMs, 0);
  const open = estimateWait([{ start: 3, url: `${A}/user`, method: 'GET' }], table);
  assert.equal(open.chainMs, 250, 'a call that never settled still counts, at the default');
  assert.deepEqual(open.unlisted, ['GET user']);
});

test('the busy span ends where the API goes quiet', () => {
  const calls = [{ start: 0, end: 300 }, { start: 100, end: 900 }, { start: 1000, end: 1200 }, { start: 5000, end: 5100 }];
  assert.deepEqual(busySpan(calls, { maxGapMs: 1500 }), { ms: 1200, calls: 3, later: 1 }, 'the call at 5 s is a later stretch');
  assert.deepEqual(busySpan(calls, { maxGapMs: 50 }), { ms: 900, calls: 2, later: 2 });
  assert.deepEqual(busySpan([]), { ms: 0, calls: 0, later: 0 });
  assert.deepEqual(busySpan([{ start: 10, end: 20 }, { start: 0, end: 50 }]), { ms: 50, calls: 2, later: 0 }, 'order of the input does not matter');
});

test('a traffic-store address turns back into the URL it was', () => {
  assert.equal(addrToUrl('gh:o/r:contents/lib/a.js@main'), `${A}/repos/o/r/contents/lib/a.js?ref=main`);
  assert.equal(addrToUrl('gh:o/r:git/trees/main?recursive=1'), `${A}/repos/o/r/git/trees/main?recursive=1`);
  assert.equal(addrToUrl('gh:graphql:Branches#ab12'), `${A}/graphql`);
  assert.equal(addrToUrl('gh:rate_limit'), `${A}/rate_limit`);
  assert.equal(addrToUrl('jsdelivr:npm/x'), null);
  assert.equal(endpointOf(addrToUrl('gh:o/r:commits/5ffada0d2272/pulls')), 'GET commits/{sha}/pulls');
});

test('a field record becomes medians per endpoint, foreground and settled only', () => {
  const doc = {
    v: 2, cols: ['t', 'tab', 'addr', 'job', 'view', 'method', 'status', 'ms', 'in', 'out', 'flags', 'code'],
    addrs: ['gh:o/r:contents/a.js@main', 'gh:graphql:Q', 'jsdelivr:npm/x'],
    rows: [
      ...[100, 200, 300, 400, 500].map(ms => [0, 0, 0, -1, 0, 0, 200, ms, 1000, -1, 0, -1]),
      [0, 0, 0, -1, 0, 0, 200, 9000, 1000, -1, 1, -1],   // hidden tab: dropped
      [0, 0, 0, -1, 0, 0, 0, 800, -1, -1, 0, -1],        // no answer: dropped
      ...[400, 600].map(ms => [0, 0, 1, -1, 0, 2, 200, ms, 10, 50, 0, -1]),
      [0, 0, 2, -1, 0, 0, 200, 50, 10, -1, 0, -1],       // another host: dropped
    ],
  };
  const calls = storeCalls(doc);
  assert.equal(calls.length, 9);
  const t = deriveTable(calls, { minCalls: 2 });
  assert.equal(t.endpoints['GET contents'], 300);
  assert.equal(t.endpoints['POST graphql'], 500);
  assert.equal(t.detail.endpoints['GET contents'].n, 5);
  assert.equal(t.detail.calls, 7);
  assert.equal(deriveTable(calls).endpoints['POST graphql'], undefined, 'below five calls an endpoint is not kept');
});

test('the committed latency table is readable and says where it came from', () => {
  const t = JSON.parse(readFileSync(path.join(repoRoot, 'data/net-wait/latency.json'), 'utf8'));
  assert.equal(typeof t.provisional, 'boolean');
  assert.match(t.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(t.source && t.source.length > 20, 'a table names its source');
  assert.ok(t.defaultMs > 0 && t.bandwidthBytesPerSec > 0);
  for (const [k, v] of Object.entries(t.endpoints)) {
    assert.match(k, /^(GET|POST|PUT|PATCH|DELETE|HEAD) \S+$/, k);
    assert.ok(v > 0, k);
  }
});
