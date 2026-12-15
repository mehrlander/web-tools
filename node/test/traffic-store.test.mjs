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

const load = (file, env) => {
  const src = readFileSync(path.join(repoRoot, file), 'utf8');
  new Function(...Object.keys(env), src)(...Object.values(env));
};
const w0 = {};
load('lib/kits/traffic-store.js', { window: w0 });
const S = w0.TrafficStore;
const MIN = 60000, DAY = 1440 * MIN;

test('an address is readable and carries no credential', () => {
  assert.equal(S.addr('https://api.github.com/repos/o/r/contents/lists/snag.json?ref=main'), 'gh:o/r:contents/lists/snag.json@main');
  assert.equal(S.addr('https://api.github.com/graphql', 'BranchesDated#abc'), 'gh:graphql:BranchesDated#abc');
  assert.equal(S.addr('https://api.github.com/rate_limit'), 'gh:rate_limit');
  assert.equal(S.addr('https://cdn.jsdelivr.net/npm/alpinejs@3/dist/cdn.min.js'), 'jsdelivr:npm/alpinejs@3/dist/cdn.min.js');
  assert.equal(S.addr('https://api.github.com/repos/o/r/commits?per_page=1&access_token=x'), 'gh:o/r:commits?per_page=1');
  assert.equal(S.addr('../pages/pages.csv', null, 'https://h.io/web-tools/app/index.html'), 'site:/web-tools/pages/pages.csv');
});

test('a tab keeps its settled calls in order, carries a pending one, and counts what was trimmed', () => {
  const now = 10 * MIN;
  const ledger = [
    { n: 1, t: now - 5000, url: 'https://api.github.com/rate_limit', method: 'GET', status: 200, ms: 40, wire: 300, job: 3 },
    { n: 2, t: now - 4000, url: 'https://api.github.com/repos/o/r/contents/a', method: 'PUT', status: 409, msg: 'sha mismatch', sent: 90, hidden: true, where: 'program' },
    { n: 3, t: now - 3000, url: 'https://api.github.com/repos/o/r/contents/b', method: 'GET', status: 0 },
    { n: 4, t: now - 2000, url: 'https://api.github.com/repos/o/r/contents/c', method: 'GET', status: 200 },
  ];
  const ctx = { tab: 'ab12', page: '/app/', opened: 0, now, job: id => id === 3 ? { name: 'Check repo configs', cause: 'timer' } : null };
  const { rows, after, pending } = S.keepRows(ledger, 0, ctx);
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
  const calls = [c(5000), c(6000, { addr: 'gh:o/r:contents/x', job: 'job:Poll (timer)', hidden: true, via: true, status: 502, err: 'Bad gateway' }), c(7000, { tab: 'b' })];
  const doc = S.encode(calls, [{ t: 0, used: 12, mine: 2 }, { t: MIN, used: null, mine: 0 }], { browser: 'zz', browserKind: 'Mac Chrome' });
  assert.equal(doc.from, new Date(5000).toISOString());
  assert.deepEqual(doc.addrs, ['gh:rate_limit', 'gh:o/r:contents/x']);
  assert.deepEqual(doc.callers, ['page load', 'job:Poll (timer)']);
  assert.deepEqual(doc.tabs.map(t => t.id), ['a', 'b']);
  assert.deepEqual(doc.rows[1], [1000, 0, 1, 1, 0, 0, 502, 5, 10, -1, 3]);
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
  let clock = now;
  const w = {
    TrafficStore: S, Traffic: { counterKey: t => new Date(Math.floor(t / MIN) * MIN).toISOString().slice(0, 16) },
    __traffic: [], __jobs: [{ id: 1, name: 'Poll', cause: 'timer' }],
    BrowserKind: { kind: () => 'Mac Chrome', note: () => '' },
    ghAuth: { resolve: () => store.ghToken || '' },
    __job: async (name, opts, fn) => { w.jobRuns = (w.jobRuns || []).concat([[name, opts.cause]]); return fn(); },
  };
  const env = {
    window: w,
    localStorage: { getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: k => { delete store[k]; } },
    location: { pathname: '/app/', search: '?view=traffic' },
    document: { hidden: false, addEventListener() {} },
    performance: { timeOrigin: now - MIN },
    matchMedia: () => ({ matches: false }),
    indexedDB: new IDBFactory(), IDBKeyRange,
    Date: class extends Date { constructor(...a) { a.length ? super(...a) : super(clock); } static now() { return clock; } },
    GH: function () { this.save = async (p, body, msg) => { saves.push({ p, body, msg }); }; },
  };
  load('lib/kits/traffic-log.js', env);
  let n = 0;
  const call = (o = {}) => { n++; w.__traffic.push({ n, t: clock - 1000, url: 'https://api.github.com/repos/o/r/contents/x', method: 'GET', status: 200, ms: 3, wire: 10, job: 1, ...o }); };
  return { w, U: w.TrafficLog, store, saves, call, tick: ms => { clock += ms; }, at: () => clock };
}

test('the log keeps calls, prunes past 7 days, and files each call once on a tap', async () => {
  const { U, store, saves, call, tick, w } = await boot();
  call(); call();
  assert.equal((await U.keep()).calls, 2);
  assert.equal((await U.keep()).calls, 0, 'a call is appended once');
  assert.equal((await U.store()).why, 'no token');
  store.ghToken = 'secret-tok';
  store['traffic:counter'] = JSON.stringify({ [new Date(30 * DAY - 3 * MIN).toISOString().slice(0, 16)]: { used: 40, mine: 2 } });
  const r = await U.store();
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(saves.length, 1);
  assert.match(saves[0].p, /^logs\/traffic-store\/\d{8}T\d{4}Z--\d{8}T\d{4}Z-[a-z0-9]+\.json$/);
  assert.deepEqual(w.jobRuns, [['Traffic store', 'tap']]);
  const doc = JSON.parse(saves[0].body);
  assert.equal(doc.rows.length, 2);
  assert.deepEqual(doc.callers, ['job:Poll (timer)', 'page load']);
  assert.equal(doc.minutes.rows.length, 1);
  assert.ok(!saves[0].body.includes('secret-tok'), 'the token never reaches the file');

  assert.equal((await U.store()).why, 'nothing new', 'nothing is filed twice');
  tick(MIN); call();
  const held = await U.held();
  assert.deepEqual([held.unstored, held.total], [0, 2], 'held counts what is appended');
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
