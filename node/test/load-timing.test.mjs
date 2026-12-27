// kits/load-timing.js and the ledger it reads (gh-boot.js, window.__loadTiming).
// What breaks: a view drawn twice for one ask counted twice, a reading taken
// while the tab was hidden counted as a load time, a warm switch timed from
// navigation start, a percentile that claims more precision than its buckets,
// or a day's digest that loses a view or adds one from another day.
//
// The recorder is gh-boot's own source, cut at its section markers and run
// against a stub window, so the rows are the ones a browser would hold.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const kit = readFileSync(path.join(repoRoot, 'lib/kits/load-timing.js'), 'utf8');
const traffic = readFileSync(path.join(repoRoot, 'lib/kits/traffic.js'), 'utf8');
const boot = readFileSync(path.join(repoRoot, 'lib/gh-boot.js'), 'utf8');
const ledger = boot.slice(boot.indexOf('// ── Framed pages'), boot.indexOf('// ── The job ledger'));

// A window whose clock and visibility the test moves by hand.
function recorder(extra = {}) {
  let now = 0, hidden = false;
  const listeners = {};
  const document = { get hidden() { return hidden; }, addEventListener: (t, f) => { (listeners[t] ||= []).push(f); } };
  const performance = { now: () => now, timeOrigin: 1_000_000 };
  const window = { ...extra };
  // The browser's paint reports, and the page's timers, as the test sends them.
  const watching = {}, timers = [];
  class PerformanceObserver { constructor(fn) { this.fn = fn; } observe({ type }) { watching[type] = this.fn; } }
  new Function('window', 'document', 'performance', 'PerformanceObserver', 'location', 'setTimeout',
    'const hiddenNow = () => !!document.hidden;\n' + ledger)(window, document, performance, PerformanceObserver, { pathname: '/web-tools/pages/toss-render.html' }, (fn) => timers.push(fn));
  return {
    window,
    at(t) { now = t; },
    paint(type, name, startTime) { watching[type]?.({ getEntries: () => [{ name, startTime }] }); },
    later() { for (const fn of timers.splice(0)) fn(); },
    hide(t) { now = t; hidden = true; (listeners.visibilitychange || []).forEach((f) => f()); },
    show(t) { now = t; hidden = false; (listeners.visibilitychange || []).forEach((f) => f()); },
  };
}

const load = () => {
  const window = {};
  new Function('window', traffic)(window);
  new Function('window', kit)(window);
  return window;
};

test('the ledger times the opening view from navigation start and a switch from its ask, once each', () => {
  const r = recorder(), w = r.window;
  r.at(900);
  assert.equal(w.__loadReady('map').ms, 900);
  r.at(950);
  assert.equal(w.__loadReady('map'), null, 'a second draw for the same ask is not another reading');
  r.at(5000); w.__loadAsk('traffic');
  r.at(5320);
  const warm = w.__loadReady('traffic');
  assert.deepEqual([warm.cold, warm.ask, warm.ms, warm.hidden], [false, 5000, 320, false]);
  r.at(9000); w.__loadAsk('map');
  r.at(9100);
  assert.equal(w.__loadReady('map').ms, 100, 'returning to a view is a new ask, and a new reading');
  assert.equal(w.__loadReady('map', 'data')?.kind, 'data', 'another kind for the same ask is its own reading');
  assert.deepEqual(w.__loadTiming.views.map((v) => v.n), [1, 2, 3, 4]);
});

test('a view drawn while or after the tab was hidden since its ask reads as hidden', () => {
  const r = recorder(), w = r.window;
  r.at(100); w.__loadAsk('sessions');
  r.hide(200); r.show(4000);
  r.at(4100);
  assert.equal(w.__loadReady('sessions').hidden, true);
  r.at(6000); w.__loadAsk('chats');
  r.at(6200);
  assert.equal(w.__loadReady('chats').hidden, false, 'hidden before the ask does not taint it');
  w.__loadAsk('branches'); r.hide(6300); r.show(6400);
  assert.equal(w.__loadReady('branches').hidden, true, 'a second hiding counts too');
  assert.equal(w.__loadTiming.hidden, 200, 'the first hiding is kept for the paints');
});

test('the ledger keeps the browser\'s paint times, the largest as it moves, and a frame hands its own up once', () => {
  const host = recorder({ __ledgerHost: true });
  const frame = recorder({ parent: host.window });
  frame.paint('paint', 'first-paint', 310.4);
  frame.paint('paint', 'first-contentful-paint', 420.2);
  frame.paint('largest-contentful-paint', '', 500);
  frame.paint('largest-contentful-paint', '', 1210.7);
  assert.deepEqual(frame.window.__loadTiming.paint, { 'first-paint': 310, 'first-contentful-paint': 420, 'largest-contentful-paint': 1211 });
  assert.equal(host.window.__loadTiming.views.length, 0, 'not before the largest has had time to land');
  frame.later();
  const [up, ...more] = host.window.__loadTiming.views;
  assert.deepEqual([up.page, up.frame, up.t, up.fcp, up.lcp, up.hidden], [true, 'toss-render.html', 1_000_420, 420, 1211, false]);
  assert.equal(more.length, 0);
});

test('a stat counts by bucket, and a percentile is the bucket edge that bounds it', () => {
  const L = load().LoadTiming;
  const s = L.stat();
  for (const ms of [120, 300, 300, 700, 1500, 9000]) L.addStat(s, ms);
  assert.deepEqual(s.h, [1, 2, 1, 1, 0, 0, 1]);
  assert.equal(L.quantile(s, 0.5), 500);
  assert.equal(L.quantile(s, 0.9), 9000, 'the open last bucket answers with the worst reading');
  assert.deepEqual(L.brief(s), { n: 6, mean: 1987, p50: 500, p90: 9000, max: 9000 });
  L.addStat(s, NaN); L.addStat(s, -1);
  assert.equal(s.n, 6, 'a reading that is not a time is not counted');
});

test('rows go to the bins of the hour they happened, hidden ones counted apart', () => {
  const w = load(), L = w.LoadTiming, T = w.Traffic;
  const origin = Date.parse('2026-12-14T09:59:59.500Z');
  const reading = L.read({
    paint: { 'first-contentful-paint': 400, 'largest-contentful-paint': 1200 }, hidden: null,
    views: [
      { n: 1, view: 'map', kind: 'drawn', ask: 0, at: 800, ms: 800, cold: true, hidden: false },
      { n: 2, view: 'traffic', kind: 'drawn', ask: 3000, at: 3250, ms: 250, cold: false, hidden: false },
      { n: 3, view: 'chats', kind: 'drawn', ask: 4000, at: 9000, ms: 5000, cold: false, hidden: true },
    ],
  }, { responseStart: 90, domContentLoadedEventEnd: 300, loadEventEnd: 600, type: 'navigate' });
  assert.deepEqual(reading.nav, { ttfb: 90, dcl: 300, load: 600, type: 'navigate' });
  const list = L.rows(reading, origin, { page: true, after: 0 });
  assert.equal(list.length, 4);
  assert.equal(L.rows(reading, origin, { after: 2 }).length, 1, 'rows already added are not added again');

  const bins = {};
  L.addTiming(bins, list, { step: 60, offset: 0, bin: T.emptyBin });
  const nine = bins['2026-12-14T09'].load, ten = bins['2026-12-14T10'].load;
  assert.equal(nine.paint.fcp.n, 1, 'the page row bins at its first paint');
  assert.equal(nine.drawn, undefined);
  assert.equal(ten.drawn.cold.map.sum, 800);
  assert.equal(ten.drawn.warm.traffic.sum, 250);
  assert.equal(ten.drawn.warm.chats, undefined);
  assert.equal(ten.hidden, 1);
  assert.equal(bins['2026-12-14T10'].calls, 0, 'a bin this makes is one the Traffic pane can draw');
});

test('gh-boot.js and the kit put the same limit on a wait', () => {
  const kit = load().LoadTiming, most = +/mostMs: (\d+)/.exec(boot)[1];
  assert.equal(kit.MOST_MS, most);
  const page = (fcp) => kit.rows({ paint: { fcp, lcp: fcp + 10 }, hidden: null, views: [] }, 0, { page: true })[0].hidden;
  assert.deepEqual([page(most), page(most + 1)], [false, true]);
});

test('a digest folds one local day, and none for a day with no timing', () => {
  const w = load(), L = w.LoadTiming;
  const bins = {};
  const add = (key, view, ms, cold = false) => {
    const side = ((bins[key] ||= { load: { paint: {}, hidden: 0 } }).load.drawn ||= { cold: {}, warm: {} })[cold ? 'cold' : 'warm'];
    L.addStat(side[view] ||= L.stat(), ms);
  };
  add('2026-12-13T08', 'map', 600, true);
  add('2026-12-13T21', 'map', 1400, true);
  add('2026-12-13T21', 'traffic', 200);
  add('2026-12-14T07', 'sessions', 300);
  L.addStat(bins['2026-12-13T08'].load.paint.fcp = L.stat(), 350);
  const d = L.digest(bins, '2026-12-13');
  assert.deepEqual(Object.keys(d.views.drawn).sort(), ['map', 'traffic']);
  assert.deepEqual([d.views.drawn.map.cold.n, d.views.drawn.map.cold.mean, d.views.drawn.map.cold.max], [2, 1000, 1400]);
  assert.equal(d.paint.fcp.p50, 500);
  assert.equal(L.digest(bins, '2026-12-12'), null);
});

test('a framed window hands its drawn views up to the ledger host, on the frame\'s own clock', () => {
  const host = recorder({ __ledgerHost: true });
  const frame = recorder({ parent: host.window });
  frame.at(700);
  frame.window.__loadReady('summary');
  const up = host.window.__loadTiming.views[0];
  assert.deepEqual([up.frame, up.view, up.ms, up.t, up.n], ['toss-render.html', 'summary', 700, 1_000_700, 1]);
  host.at(50);
  host.window.__loadReady('app');
  assert.equal(host.window.__loadTiming.views.length, 2, 'the host keeps its own rows and hands none up');

  const w = load(), L = w.LoadTiming;
  host.window.__adoptTiming({ page: true, t: Date.parse('2026-12-14T10:05:00Z'), fcp: 900, lcp: 2100, hidden: false }, 'tenant:app/view/app.html');
  const list = L.rows(L.read(host.window.__loadTiming, {}), Date.parse('2026-12-14T10:00:00Z'), { after: 0 });
  const bins = {};
  L.addTiming(bins, list, { key: (t) => new Date(t).toISOString().slice(0, 13), bin: w.Traffic.emptyBin });
  const load10 = bins['2026-12-14T10'].load;
  assert.equal(load10.frames['tenant:app/view/app.html'].lcp.max, 2100);
  assert.equal(L.digest(bins, '2026-12-14').frames['tenant:app/view/app.html'].fcp.n, 1);
  assert.ok(bins['1970-01-01T00'].load.drawn.cold['toss-render.html · summary'], 'a frame\'s view is keyed by its frame');
});
