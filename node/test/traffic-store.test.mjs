// The owner-filed traffic record: kits/traffic-store.js is the arithmetic
// (what a ledger row keeps, the file's format, what is stored and what is
// not), and kits/traffic-log.js keeps calls in IndexedDB and files them on a
// tap. The kit runs on its own; the log runs against a window stub over
// fake-indexeddb, so the keep, the prune and the store are executed.
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { withReads } from './bootstrap.mjs';

const load = (file, env) => {
  const src = readFileSync(path.join(repoRoot, file), 'utf8');
  new Function(...Object.keys(env), src)(...Object.values(env));
};
const w0 = {};
load('lib/kits/traffic.js', { window: w0 });
load('lib/kits/traffic-store.js', { window: w0 });
const S = w0.TrafficStore, T = w0.Traffic;
const MIN = 60000, DAY = 1440 * MIN;

test('an address is readable and carries no credential', () => {
  assert.equal(S.addr('https://api.github.com/repos/o/r/contents/lists/snag.json?ref=main'), 'gh:o/r:contents/lists/snag.json@main');
  assert.equal(S.addr('https://api.github.com/graphql', 'BranchesDated#abc'), 'gh:graphql:BranchesDated#abc');
  assert.equal(S.addr('https://api.github.com/rate_limit'), 'gh:rate_limit');
  assert.equal(S.addr('https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js'), 'jsdelivr:npm/alpinejs@3/dist/cdn.min.js');
  assert.equal(S.addr('https://api.github.com/repos/o/r/commits?per_page=1&access_token=x'), 'gh:o/r:commits?per_page=1');
  assert.equal(S.addr('https://cdn.jsdelivr.net/npm/50%off?v=1'), 'jsdelivr:npm/50%off?v=1', 'an address that does not decode stays as it is');
  assert.equal(S.addr('../pages/pages.csv', null, 'https://h.io/web-tools/app/index.html'), 'site:/web-tools/pages/pages.csv');
});

test('a tab keeps its settled calls in order, carries a pending one, and counts what was trimmed', () => {
  const now = 10 * MIN;
  const ledger = [
    { n: 1, t: now - 5000, url: 'https://api.github.com/rate_limit', method: 'GET', status: 200, ms: 40, wire: 300, job: 3, caller: 'kits/traffic-log.js' },
    { n: 2, t: now - 4000, url: 'https://api.github.com/repos/o/r/contents/a', method: 'PUT', status: 409, msg: 'sha mismatch', sent: 90, hidden: true, where: 'program' },
    { n: 3, t: now - 3000, url: 'https://api.github.com/repos/o/r/contents/b', method: 'GET', status: 0 },
    { n: 4, t: now - 2000, url: 'https://api.github.com/repos/o/r/contents/c', method: 'GET', status: 200 },
  ];
  const ctx = { tab: 'ab12', page: '/app/', opened: 0, now, job: id => id === 3 ? { name: 'Check repo configs', cause: 'timer' } : null };
  const { rows, after, pending } = S.keepRows(ledger, 0, ctx);
  assert.deepEqual(rows.map(r => r.code), ['kits/traffic-log.js', null, null], 'the code that made the call is kept');
  assert.deepEqual([after, pending], [4, [3]], 'the pending third call is carried, and the fourth is not held behind it');
  assert.deepEqual(rows.map(r => [r.job, r.view, r.method, r.in, r.out, r.hidden, r.err || null]), [
    ['job:Check repo configs (timer)', 'page load', 0, 300, -1, false, null],
    [null, 'view:program', 1, -1, 90, true, 'sha mismatch'],
    [null, 'page load', 0, -1, -1, false, null],
  ]);
  ledger[2].status = 200;
  const next = S.keepRows(ledger, 4, { ...ctx, pending: [3] });
  assert.deepEqual([next.rows.length, next.pending, next.after], [1, [], 4], 'the carried call goes once it settles');
  ledger[2].status = 0;
  assert.equal(S.keepRows(ledger, 4, { ...ctx, pending: [3], now: now + 5 * MIN }).rows.length, 1, 'a call pending for minutes goes as it is');
  assert.equal(S.keepRows(ledger.slice(2), 0, ctx).lost, 2, 'rows trimmed before they were looked at are counted');
});

test('the file encodes rows against dictionaries, from the first call', () => {
  const c = (t, o = {}) => ({ t, tab: 'a', page: '/app/', opened: 1000, addr: 'gh:rate_limit', method: 0, status: 200, ms: 5, in: 10, out: -1, hidden: false, via: false, job: null, view: 'page load', ...o });
  const calls = [c(5000), c(6000, { addr: 'gh:o/r:contents/x', job: 'job:Poll (timer)', code: 'kits/lists.js', hidden: true, via: true, status: 502, err: 'Bad gateway' }), c(7000, { tab: 'b' })];
  const doc = S.encode(calls, [{ t: 0, used: 12, mine: 2 }, { t: MIN, used: null, mine: 0 }], { browser: 'zz', browserKind: 'Mac Chrome' });
  assert.equal(doc.from, new Date(5000).toISOString());
  assert.deepEqual(doc.addrs, ['gh:rate_limit', 'gh:o/r:contents/x']);
  assert.deepEqual(doc.callers, ['page load', 'job:Poll (timer)']);
  assert.deepEqual(doc.tabs.map(t => t.id), ['a', 'b']);
  assert.equal(doc.v, 2);
  assert.deepEqual(doc.codes, ['kits/lists.js']);
  assert.deepEqual(doc.rows[1], [1000, 0, 1, 1, 0, 0, 502, 5, 10, -1, 3, 0]);
  assert.equal(doc.rows[0][11], -1, 'a call no code was named for');
  assert.deepEqual(doc.errors, { 1: 'Bad gateway' });
  assert.deepEqual(doc.minutes.rows, [[-5000, 12, 2], [MIN - 5000, -1, 0]]);
  const back = JSON.parse(S.text(doc));
  assert.deepEqual(back, JSON.parse(JSON.stringify(doc)), 'the text is the document');
  assert.equal(S.fileName(doc), '19700101T0000Z--19700101T0000Z-zz.json');
});

test('the lane marks each store and the stretch not stored', () => {
  const iso = t => new Date(t).toISOString();
  const marks = S.laneMarks([{ from: iso(0), to: iso(25) }], 50, 0, 100);
  assert.deepEqual(marks.map(m => [m.kind, m.left, m.width]), [['stored', 0, 0.25], ['unstored', 0.5, 0.5]]);
});

async function boot({ now = 30 * DAY } = {}) {
  const store = {}, saves = [];
  let clock = now, full = false;
  const w = {
    TrafficStore: S, Traffic: { ...T },
    __traffic: [], __jobs: [{ id: 1, name: 'Poll', cause: 'timer' }],
    BrowserKind: { kind: () => 'Mac Chrome', note: () => '' },
    ghAuth: { resolve: () => store.ghToken || '' },
    __job: async (name, opts, fn) => { w.jobRuns = (w.jobRuns || []).concat([[name, opts.cause]]); return fn(); },
  };
  const env = {
    window: w,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { if (full) throw new Error('full'); store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    location: { pathname: '/app/', search: '?view=traffic' },
    document: { hidden: false, addEventListener() {} },
    performance: { timeOrigin: now - MIN },
    matchMedia: () => ({ matches: false }),
    indexedDB: new IDBFactory(), IDBKeyRange,
    Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(clock); } static now() { return clock; } },
    GH: function () {
      this.save = async (p, body, msg) => { saves.push({ p, body, msg }); };
      this.req = async (p, o) => w.answer(p, o);
    },
  };
  withReads(Object.assign(w, { GH: env.GH }));
  load('lib/kits/traffic-log.js', env);
  let n = 0;
  const call = (o = {}) => { n++; w.__traffic.push({ n, t: clock - 1000, url: 'https://api.github.com/repos/o/r/contents/x', method: 'GET', status: 200, ms: 3, wire: 10, job: 1, ...o }); };
  return { w, U: w.TrafficLog, store, saves, call, tick: ms => { clock += ms; }, at: () => clock, refuse: () => { full = true; } };
}

test('the log keeps calls, prunes past 7 days, and files each call once on a tap', async () => {
  const { U, store, saves, call, tick, w } = await boot();
  call(); call();
  assert.equal((await U.keep()).calls, 2);
  assert.equal((await U.keep()).calls, 0, 'a call is appended once');
  assert.equal((await U.store()).why, 'no token');
  store.ghToken = 'secret-tok';
  call({ url: 'https://api.github.com/repos/o/r/commits?access_token=secret-tok' });
  store['traffic:counter'] = JSON.stringify({ [new Date(30 * DAY - 3 * MIN).toISOString().slice(0, 16)]: { used: 40, mine: 2 } });
  const r = await U.store();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(saves.length, 1);
  assert.match(saves[0].p, /^logs\/traffic-store\/\d{8}T\d{4}Z--\d{8}T\d{4}Z-[a-z0-9]+\.json$/);
  assert.deepEqual(w.jobRuns, [['Traffic store', 'tap']]);
  const doc = JSON.parse(saves[0].body);
  assert.equal(doc.rows.length, 3);
  assert.deepEqual(doc.callers, ['job:Poll (timer)', 'page load']);
  assert.equal(doc.minutes.rows.length, 1);
  assert.ok(!saves[0].body.includes('secret-tok'), 'the token never reaches the file');

  assert.equal((await U.store()).why, 'nothing new', 'nothing is filed twice');
  tick(MIN); call();
  const held = await U.held();
  assert.deepEqual([held.unstored, held.total], [0, 3], 'held counts what is appended');
  await U.keep();
  assert.equal((await U.held()).unstored, 1);
  const r2 = await U.store();
  assert.equal(JSON.parse(saves[1].body).rows.length, 1, 'the second store starts after the first');
  assert.equal(r2.ok, true);

  tick(8 * DAY); call();
  await U.keep();
  assert.equal((await U.held()).total, 1, 'calls older than 7 days are pruned');

  U.disable();
  assert.equal((await U.store()).why, 'off');
});

test('with the kept calls cleared, what is unstored is what a store files', async () => {
  const { U, store, saves, call, tick } = await boot();
  store.ghToken = 'secret-tok';
  store['trafficStore:history'] = JSON.stringify([{ at: '', from: '', to: new Date(30 * DAY - 5 * MIN).toISOString(), path: 'p', seq: 900, minuteTo: null, calls: 900 }]);
  call(); call();
  await U.keep();
  assert.equal((await U.held()).unstored, 2);
  assert.equal((await U.store()).ok, true);
  assert.equal(JSON.parse(saves[0].body).rows.length, 2);
  tick(MIN);
  assert.equal((await U.held()).unstored, 0);
});

test('a call in flight is added to the stores once, when it has settled', async () => {
  const { U, store, call, w } = await boot();
  call({ status: 0, ms: 0, wire: null, job: null });
  call({ job: null });
  const calls = () => Object.values(U.stores().quarters).reduce((n, b) => [n[0] + b.calls, n[1] + b.wire], [0, 0]);
  assert.deepEqual(calls(), [1, 10], 'the call still out is passed over');
  Object.assign(w.__traffic[0], { status: 200, wire: 500 });
  assert.deepEqual(calls(), [2, 510]);
  assert.deepEqual(calls(), [2, 510]);
  assert.ok(store['traffic:quarters']);
});

test('the counter is read as a job through the client, and a failed read is noted', async () => {
  const { U, store, call, w, tick } = await boot();
  const notes = [];
  w.__note = (e, about) => notes.push([e.message, about.why]);
  store.ghToken = 'secret-tok';
  w.answer = (p, o) => { assert.deepEqual([p, o.quiet], ['/rate_limit', true], 'quiet: a refused token does not move the reader off the view'); return { resources: { core: { used: 7, limit: 5000, reset: 9 } } }; };
  call({ status: 0 }); call();
  await U.counter();
  assert.deepEqual(w.jobRuns, [['Traffic counter', 'timer']]);
  const minutes = Object.values(U.counterStore());
  assert.deepEqual([minutes.find(m => m.used)?.used, minutes.reduce((n, m) => n + (m.mine || 0), 0)], [7, 1], 'a call still out is not counted yet');
  tick(MIN);
  w.answer = () => { throw new Error('offline'); };
  await U.counter();
  assert.deepEqual(notes, [['offline', 'A minute has no reading of the call counter']]);
});

test('a refused write and a failed keep are noted once', async () => {
  const { U, w, call, refuse } = await boot();
  const notes = [];
  w.__note = (e, about) => notes.push(about.why);
  refuse();
  call({ job: null });
  U.stores(); call({ job: null }); U.stores();
  assert.deepEqual(notes, ['localStorage traffic:quarters is not kept', 'localStorage traffic:hours is not kept']);
  w.TrafficStore = { ...S, keepRows() { throw new Error('broken'); } };
  assert.equal((await U.keep()).why, 'broken');
  await U.keep();
  assert.deepEqual(notes.slice(2), ['Calls are not kept for the 7 days']);
});

// Reading stored files back. The fixture is hand-written from the format in
// traffic-store.js's header.
const FIX = 'node/test/fixtures/traffic-store/20261214T2326Z--20261214T2329Z-quiet-fox.json';

test('a stored file name gives its span and browser', () => {
  assert.deepEqual(S.parseName('logs/traffic-store/20261214T2326Z--20261215T0102Z-quiet-fox.json'),
    { from: Date.UTC(2026, 11, 14, 23, 26), to: Date.UTC(2026, 11, 15, 1, 2), browser: 'quiet-fox' });
  assert.equal(S.parseName('README.md'), null);
  assert.equal(S.parseName('20261214T2326Z-quiet-fox.json'), null);
});

const TREE = [
  { path: '20261210T0100Z--20261210T0300Z-amber-owl.json', type: 'blob', sha: 'a1', size: 900 },
  { path: 'README.md', type: 'blob', sha: 'r' },
  { path: 'old', type: 'tree', sha: 't' },
  { path: '20261214T2326Z--20261214T2329Z-quiet-fox.json', type: 'blob', sha: 'b2', size: 1200 },
];

test('a tree listing becomes the stored files, newest first', () => {
  const list = S.files(TREE);
  assert.deepEqual(list.map(f => f.sha), ['b2', 'a1']);
  assert.equal(list[0].path, 'logs/traffic-store/20261214T2326Z--20261214T2329Z-quiet-fox.json');
  assert.equal(list[0].browser, 'quiet-fox');
});

test('a span finds the stored files covering it, the last minute through its end', () => {
  const list = S.files(TREE);
  const h = (d, H, M) => Date.UTC(2026, 11, d, H, M);
  assert.deepEqual(S.covering(list, h(14, 23, 29) + 30000, h(14, 23, 45)).map(f => f.sha), ['b2']);
  assert.deepEqual(S.covering(list, h(14, 23, 30), h(14, 23, 45)), []);
  assert.deepEqual(S.covering(list, h(10, 0, 0), h(15, 0, 0)).map(f => f.sha), ['b2', 'a1']);
});

test('a hand-written v1 file, which has no code column, decodes to calls with the live list\'s columns and minute rows', () => {
  const dec = S.decode(readFileSync(path.join(repoRoot, FIX), 'utf8'));
  const from = Date.parse('2026-12-14T23:26:05Z');
  assert.equal(dec.browser, 'quiet-fox');
  assert.equal(dec.browserKind, 'iPhone Safari');
  assert.equal(dec.calls.length, 5);
  assert.deepEqual(dec.calls[0], { i: 0, t: from, tab: 'ab12cd', page: '/web-tools/app/?view=program',
    addr: 'jsdelivr:npm/alpinejs@3/dist/cdn.min.js', job: null, view: 'page load', code: null, method: 'GET', status: 200,
    ms: 120, in: 46000, out: null, hidden: false, via: true, err: null });
  assert.equal(dec.calls[1].job, 'job:Count open calls (boot)');
  assert.equal(dec.calls[2].method, 'POST');
  assert.equal(dec.calls[2].out, 180);
  assert.deepEqual([dec.calls[3].status, dec.calls[3].in, dec.calls[3].hidden, dec.calls[3].err], [401, null, true, 'Bad credentials']);
  assert.deepEqual([dec.calls[4].method, dec.calls[4].job, dec.calls[4].view], ['PUT', 'job:Traffic store (tap)', 'view:program']);
  // No rise across the gap at 23:28 or the reset at 23:29.
  assert.deepEqual(dec.minutes.map(m => [m.tokenUsed, m.mine, m.rise, m.other]),
    [[100, 2, null, null], [104, 2, 4, 2], [null, 0, null, null], [3, 1, null, null], [9, 1, 6, 5]]);
  assert.equal(dec.minutes[0].t, Date.parse('2026-12-14T23:26:00Z'));
});

test('a span of a decoded file holds its calls and minutes newest first', () => {
  const dec = S.decode(JSON.parse(readFileSync(path.join(repoRoot, FIX), 'utf8')));
  const t0 = Date.parse('2026-12-14T23:27:00Z'), t1 = Date.parse('2026-12-14T23:28:00Z');
  const w = S.within(dec, t0, t1);
  assert.deepEqual(w.calls.map(c => c.i), [3, 2]);
  assert.deepEqual(w.minutes.map(m => m.tokenUsed), [104]);
  assert.equal(S.within(dec).calls[0].i, 4);
});

test('what encode files, decode reads back', () => {
  const t = Date.UTC(2026, 11, 14, 12, 0, 30);
  const calls = [
    { t, tab: 'x1', page: '/app/', opened: t - 1000, addr: 'gh:rate_limit', method: 0, status: 200, ms: 9, in: 300, out: -1, hidden: true, via: false, job: 'job:Poll (timer)', view: 'view:map', code: 'kits/traffic-log.js' },
    { t: t + 5000, tab: 'x1', page: '/app/', opened: t - 1000, addr: 'gh:o/r:contents/a', method: 1, status: 409, ms: 30, in: -1, out: 50, hidden: false, via: false, job: null, view: 'view:map', err: 'sha mismatch' },
  ];
  const dec = S.decode(S.text(S.encode(calls, [{ t: t - 30000, used: 7, mine: 2 }], { browser: 'b' })));
  assert.deepEqual(dec.calls.map(c => [c.t, c.addr, c.method, c.status, c.in, c.out, c.hidden, c.job, c.view, c.code, c.err]), [
    [t, 'gh:rate_limit', 'GET', 200, 300, null, true, 'job:Poll (timer)', 'view:map', 'kits/traffic-log.js', null],
    [t + 5000, 'gh:o/r:contents/a', 'PUT', 409, null, 50, false, null, 'view:map', null, 'sha mismatch'],
  ]);
  assert.deepEqual(dec.minutes.map(m => [m.t, m.tokenUsed, m.mine]), [[t - 30000, 7, 2]]);
  assert.throws(() => S.decode({ v: 3, rows: [] }));
});

test('a frame paint is stored once and leaves a later host paint eligible', async () => {
  const { w, U, at } = await boot();
  load('lib/kits/load-timing.js', { window: w });
  Object.assign(w.Traffic, { addBins() {}, pruneBins() {}, keepFor: () => 1,
    binKey: () => 'slot', emptyBin: () => ({}) });
  w.__loadTiming = { paint: {}, views: [{ page: true, frame: 'Bills', n: 1, fcp: 32, t: at() }] };
  U.stores();
  U.stores();
  w.__loadTiming.paint['first-contentful-paint'] = 56;
  U.stores();
  for (const { slot } of Object.values(U.stores())) {
    assert.equal(slot.load.frames.Bills.fcp.n, 1);
    assert.equal(slot.load.paint.fcp.n, 1);
  }
});
