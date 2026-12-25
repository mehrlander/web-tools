// Which code spends the GitHub budget, and the patterns a runaway leaves.
// The ledger (gh-boot.js) names the code that made each call; the kit
// (traffic.js) files callers into the stores' bins and reads tripwires off a
// tab's ledger; the log (traffic-log.js) reports each tripwire once; and the
// pollers ask __ghRateWait before calling while the counter is spent. Every
// part runs here against a window stub, without a browser or the network.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { RealGH, repoRoot } from './bootstrap.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const w0 = {};
new Function('window', read('lib/kits/traffic.js'))(w0);
const T = w0.Traffic;
const MIN = 60e3, H = 60 * MIN, D = 24 * H;
const API = 'https://api.github.com/repos/o/r/contents/x.json';

test('a bin counts API calls by caller, with 304s and failures, and folds callers past the cap into other', () => {
  const at = (t, o = {}) => ({ t, method: 'GET', url: API, status: 200, job: null, where: 'lists', ...o });
  const rows = [
    at(10 * H, { caller: 'kits/user-calls.js' }),
    at(10 * H + MIN, { caller: 'kits/user-calls.js', status: 304 }),
    at(10 * H + 2 * MIN, { caller: 'kits/user-calls.js', status: 403 }),
    at(10 * H + 3 * MIN),
    at(10 * H + 4 * MIN, { url: 'https://cdn.jsdelivr.net/npm/x', caller: 'kits/cm6.js' }),
  ];
  const b = T.addBins({}, rows, { step: 60 })['1970-01-01T10'];
  assert.deepEqual(b.callers, { 'kits/user-calls.js': [3, 1, 1], '(view lists)': [1, 0, 0] }, 'a CDN fetch is not a GitHub call');
  const many = Array.from({ length: T.CALLER_CAP + 3 }, (_, i) => at(10 * H, { caller: 'kits/k' + i + '.js' }));
  const c = T.addBins({}, many, { step: 60 })['1970-01-01T10'].callers;
  assert.equal(Object.keys(c).length, T.CALLER_CAP + 1);
  assert.deepEqual(c.other, [3, 0, 0]);
  // A caller the bin already names keeps its own count once the cap is reached.
  T.addBins({ '1970-01-01T10': { calls: 0, hidden: 0, wire: 0, errors: 0, by: {}, callers: c } }, [at(10 * H, { caller: 'kits/k0.js' })], { step: 60 });
  assert.deepEqual(c['kits/k0.js'], [2, 0, 0]);
  assert.deepEqual(T.addBins({}, rows, { step: 60, callers: false })['1970-01-01T10'].callers, undefined);
});

test('callerRows sums a range busiest first, and the hours store prunes past 7 days', () => {
  const h = {};
  const at = (t, caller, status = 200) => ({ t, url: API, status, caller });
  T.addBins(h, [at(20 * D, 'a.js'), at(20 * D + H, 'b.js'), at(20 * D + H, 'b.js', 304), at(15 * D, 'mid.js'), at(10 * D, 'old.js')], { step: 60 });
  const now = 20 * D + 2 * H;
  assert.deepEqual(T.callerRows(h, now, 'day'), [{ who: 'b.js', calls: 2, n304: 1, failed: 0 }, { who: 'a.js', calls: 1, n304: 0, failed: 0 }]);
  assert.deepEqual(T.callerRows(h, now, 'week').map(r => r.who), ['b.js', 'a.js', 'mid.js'], 'five days back is within a week');
  T.pruneBins(h, now, { step: 60, keep: T.keepFor('hours'), callersKeep: T.CALLERS_KEEP });
  assert.equal(h['1970-01-11T00'], undefined, 'ten days back is pruned from the 7-day hours store');
  assert.ok(h['1970-01-16T00'].callers, 'five days back keeps its callers');
  assert.ok(h['1970-01-21T00'].callers);
  T.pruneBins(h, now, { step: 60, keep: T.keepFor('hours'), callersKeep: 3 * D });
  assert.equal(h['1970-01-16T00'].callers, undefined, 'a bin past callersKeep loses its callers');
  assert.equal(h['1970-01-16T00'].calls, 1, 'and keeps its count');
});

test('tripwires flag a repeated URL, a failure streak and a burst, each naming its caller', () => {
  const now = 100 * H;
  const call = (i, o = {}) => ({ n: i + 1, t: now - 30e3 + i, url: API, method: 'GET', status: 200, caller: 'kits/doc-releases.js', ...o });
  const quiet = Array.from({ length: 9 }, (_, i) => call(i));
  assert.deepEqual(T.tripwires(quiet, now), [], 'nine is under the threshold');
  const loop = Array.from({ length: T.TRIPWIRES.repeat.n }, (_, i) => call(i));
  const [rep] = T.tripwires(loop, now);
  assert.equal(rep.kind, 'repeat');
  assert.equal(rep.caller, 'kits/doc-releases.js');
  assert.match(rep.detail, /^10× repos\/o\/r\/contents\/x\.json in a minute$/);
  assert.deepEqual(T.tripwires(loop.map((e, i) => ({ ...e, url: API + '?i=' + i })), now), [], 'different URLs are not a repeat');

  const fails = Array.from({ length: 5 }, (_, i) => call(i, { url: API + i, status: i % 2 ? 403 : 502 }));
  const [f] = T.tripwires(fails, now);
  assert.equal(f.kind, 'failing');
  assert.equal(f.key, 'failing 1', 'the key stays put while the streak grows');
  assert.equal(T.tripwires([...fails, call(5, { url: API + 5, error: 'offline', status: 0 })], now)[0].key, 'failing 1');
  assert.deepEqual(T.tripwires([...fails, call(5, { url: API + 5 })], now), [], 'a success ends the streak');
  assert.deepEqual(T.tripwires(fails.map(e => ({ ...e, status: 404 })), now), [], 'a 404 is an answer, not a failure');

  const many = Array.from({ length: 100 }, (_, i) => call(i, { url: API + i, caller: i < 70 ? 'kits/waiting.js' : 'kits/inquiries.js' }));
  const [b] = T.tripwires(many, now, { baseline: 20 });
  assert.equal(b.kind, 'burst');
  assert.equal(b.caller, 'kits/waiting.js');
  assert.match(b.detail, /100 calls in a minute against 20 a minute .*kits\/waiting\.js 70, kits\/inquiries\.js 30/);
  assert.deepEqual(T.tripwires(many, now, { baseline: 30 }), [], 'a busy hour raises the bar');
  assert.deepEqual(T.tripwires(many.map(e => ({ ...e, t: e.t - 2 * MIN })), now), [], 'only the last minute counts');
});

test('counterBaseline is the mean of the browser\'s own calls a minute over the hour before', () => {
  const now = 10 * H + 30e3, store = {};
  for (let m = 1; m <= 60; m++) store[T.counterKey(now - m * MIN - MIN)] = { mine: 3 };
  store[T.counterKey(now)] = { mine: 500 };
  assert.ok(Math.abs(T.counterBaseline(store, now) - 3) < 0.11);
});

// ── The ledger ───────────────────────────────────────────────────────────

async function boot(extra = {}) {
  class FakeGH { async load() {} async get() { return { text: 'x', sha: 's', size: 1 }; } async read() {} }
  const store = {};
  const win = {
    gh: new FakeGH(),
    fetch: async () => ({ status: 200, headers: { get: () => null } }),
    location: { hash: '' }, addEventListener() {}, dispatchEvent() {},
    ...extra,
  };
  const ls = { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); } };
  const fn = new Function('gh', 'window', 'CustomEvent', 'performance', 'setTimeout', 'clearTimeout', 'document', 'console', 'localStorage', read('lib/gh-boot.js'));
  await fn(win.gh, win, CustomEvent, performance, setTimeout, clearTimeout, undefined, console, ls);
  return { win, store };
}

test('the ledger reads the calling file off the stack, in Chrome\'s and Safari\'s frame forms', async () => {
  const { win } = await boot();
  const of = win.__trafficCallerOf;
  const chrome = [
    'Error',
    '    at window.fetch (https://x.github.io/web-tools/lib/gh-boot.js:640:20)',
    '    at GH._send (https://x.github.io/web-tools/lib/gh-api.js:520:40)',
    '    at Object.poll (https://x.github.io/web-tools/lib/kits/user-calls.js?v=3:88:12)',
    '    at https://x.github.io/web-tools/app/index.html:900:3',
  ].join('\n');
  assert.equal(of(chrome), 'kits/user-calls.js');
  const safari = ['fetch@lib/gh-boot.js:640:20', 'poll@https://x.github.io/web-tools/lib/alpineComponents/lists-view.js:3180:9', ''].join('\n');
  assert.equal(of(safari), 'alpineComponents/lists-view.js');
  assert.equal(of('    at check (https://x.github.io/web-tools/app/index.html:8460:11)'), 'app/index.html');
  assert.equal(of('    at x (https://x.github.io/web-tools/dist/app.js:1:2)\n    at y (<anonymous>:3:4)'), '', 'anonymous frames name nobody');
});

test('a call is filed under the caller it names, or the file on its stack', async () => {
  const { win } = await boot();
  await win.fetch(API);
  assert.equal(win.__traffic.at(-1).caller, null, 'a call from this test file has no lib frame');
  win.__ghCaller = 'kits/waiting.js';
  await win.fetch(API);
  delete win.__ghCaller;
  assert.equal(win.__traffic.at(-1).caller, 'kits/waiting.js');
  // A loaded file runs with a sourceURL (gh-api.js, load()); V8 names its frames by it.
  const poll = new Function('window', 'return window.fetch(' + JSON.stringify(API) + ')\n//# sourceURL=https://h.io/web-tools/lib/kits/inquiries.js');
  await poll(win);
  assert.equal(win.__traffic.at(-1).caller, 'kits/inquiries.js');
});

test('calls made before the ledger existed are adopted as its first rows', async () => {
  const { win } = await boot({ __preTraffic: [{ url: 'https://api.github.com/repos/o/r/commits/b', method: 'GET', t: 1, ms: 40, status: 200, caller: 'app/index.html' }] });
  assert.equal(win.__traffic[0].caller, 'app/index.html');
  assert.equal(win.__traffic[0].n, 1);
  assert.equal(win.__trafficTotals.calls, 1);
  assert.deepEqual(win.__preTraffic, []);
});

test('__ghRateWait is the time to the reset while the counter reads 0, from this tab or the shared sample', async () => {
  const { win, store } = await boot();
  assert.equal(win.__ghRateWait(), 0);
  const now = Date.now();
  win.__trafficRates = { core: { remaining: 0, reset: now + 60e3, at: now } };
  const w = win.__ghRateWait();
  assert.ok(w > 60e3 && w <= 61.5e3, String(w));
  win.__trafficRates = { core: { remaining: 0, reset: now - 1, at: now } };
  assert.equal(win.__ghRateWait(), 0, 'a past reset waits for nothing');
  win.__trafficRates = {};
  store['traffic:counter'] = JSON.stringify({ '2026-12-15T00:37': { used: 5000, limit: 5000, reset: Math.floor(now / 1000) + 120, at: now } });
  assert.ok(win.__ghRateWait() > 100e3, 'another tab\'s reading counts');
  store['traffic:counter'] = JSON.stringify({ '2026-12-15T00:37': { used: 4000, limit: 5000, reset: Math.floor(now / 1000) + 120, at: now } });
  assert.equal(win.__ghRateWait(), 0);
});

test('gh-api names loaded files with a sourceURL, and an explicit caller lasts only for the fetch call', async (t) => {
  const gh = new RealGH({ repo: 'o/r' });
  gh.get = async () => ({ text: "throw new Error('inside')" });
  for (const how of ['load', 'read']) {
    await assert.rejects(gh[how]('lib/kits/a.js?v=3'), (e) => /\(lib\/kits\/a\.js:\d+:\d+\)/.test(e.stack), how);
  }
  const win = globalThis.window = { __ghCaller: 'outer' }, seen = [];
  t.after(() => { delete globalThis.window; });
  t.mock.method(globalThis, 'fetch', async (url, init) => { seen.push([win.__ghCaller, 'caller' in init]); return new Response('{}', { headers: { 'content-type': 'application/json' } }); });
  const asked = gh.req('commits', { caller: 'kits/waiting.js' });
  assert.deepEqual(seen, [['kits/waiting.js', false]]);
  assert.equal(win.__ghCaller, 'outer', 'put back before the answer comes');
  await asked;
});

// ── The log reports each tripwire once ───────────────────────────────────

test('the log warns once per tripwire, names the caller, and keeps the flag for the page', () => {
  let clock = 50 * H;
  const store = {}, warned = [], events = [];
  const w = { Traffic: T, __traffic: [], __jobs: [], dispatchEvent: (e) => events.push(e.type) };
  const env = {
    window: w,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    location: { pathname: '/app/', search: '' },
    document: { hidden: false, addEventListener() {} },
    performance: { timeOrigin: clock - MIN },
    matchMedia: () => ({ matches: false }),
    console: { warn: (m) => warned.push(m), log() {}, error() {} },
    CustomEvent: class { constructor(type) { this.type = type; } },
    Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(clock); } static now() { return clock; } },
  };
  new Function(...Object.keys(env), read('lib/kits/traffic-log.js'))(...Object.values(env));
  const L = w.TrafficLog;
  for (let i = 0; i < 12; i++) w.__traffic.push({ n: i + 1, t: clock - 5000, url: API, method: 'GET', status: 200, caller: 'kits/user-calls.js' });
  assert.equal(L.watch(clock).length, 1);
  assert.deepEqual(warned, ['[traffic tripwire] repeat: 12× repos/o/r/contents/x.json in a minute · caller kits/user-calls.js']);
  assert.deepEqual(events, ['traffic-flag']);
  clock += 3000;
  assert.deepEqual(L.watch(clock), [], 'the same pattern is not reported again');
  assert.equal(warned.length, 1);
  assert.equal(L.flags().length, 1);
  assert.equal(L.flags()[0].caller, 'kits/user-calls.js');
});

test('callerRows reads the last hour for the Now tab, and dayBaseline averages the whole days before the last 24 hours', () => {
  const H = 3600000, now = Date.UTC(2026, 11, 15, 12, 30);
  const q = {};
  T.addBins(q, [{ t: now - 10 * 60000, url: 'https://api.github.com/x', caller: 'a.js', status: 200 },
                { t: now - 3 * H, url: 'https://api.github.com/x', caller: 'b.js', status: 200 }], { step: 15 });
  assert.deepEqual(T.callerRows(q, now, 'hour').map(r => r.who), ['a.js'], 'three hours back is outside the hour');
  assert.equal(T.dayBaseline({}, now), null, 'no record, no baseline');
  const h = {};
  // Three whole days before the last 24 hours, 10 calls each, plus the last day.
  for (let d = 1; d <= 4; d++) T.addBins(h, Array.from({ length: 10 }, () => ({ t: now - d * 24 * H, url: '' })), { step: 60 });
  const b = T.dayBaseline(h, now);
  assert.equal(b.days, 3);
  assert.equal(b.mean, 10);
});
