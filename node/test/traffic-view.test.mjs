// alpineComponents/traffic-view.js: opening the Traffic page a second time, the
// popup over a bar, and the figures that must not be older or fuller than they
// say. The arithmetic is traffic.test.mjs's and the failures list
// traffic-failures.test.mjs's.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, runLib, startAlpine, tick, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><div id="host" x-data="{}"></div></body></html>' });
const now = Date.now(), listed = [], tips = [];
let list = { ok: false, why: 'no token', files: [] }, flags = [], counter = [], failTip = true;
const quarters = {}, hours = {};
window.GH = { ago: () => '3d ago' };
window.TrafficLog = {
  stores: () => ({ quarters, hours }), flags: () => flags, counterStore: () => counter,
  held: async () => ({ ok: true, unstored: 0, history: [{ from: now - 4 * 864e5, to: new Date(now - 3 * 864e5).toISOString(), calls: 5, bytes: 10 }] }),
  storedList: async () => { listed.push(list.ok); return list; }, store: async () => ({ ok: true }), storedFile: async () => ({}),
};
window.TrafficStore = { decode() {}, laneMarks: () => [], covering: () => [] };
window.__jobs = [{ id: 1, name: 'Read', cause: 'tap', t: now, end: now, state: 'done' }];
window.__traffic = [{ n: 1, t: now, url: 'https://api.github.com/repos/a/b/pulls', method: 'GET', status: 200, where: 'map', job: 1, wire: 1 },
  { n: 2, t: now, url: 'https://api.github.com/repos/a/b/issues', method: 'GET', status: 200, where: 'map', job: null, wire: 1 }];
window.__trafficTotals = { calls: 2 };
window.gh = { load: async (f) => { if (f !== 'kits/panel-tip.js') return; if (failTip) throw new Error('offline');
  runLib(window, 'lib/' + f); const { wire } = window.PanelTip;
  window.PanelTip.wire = (el, o) => { const w = wire(el, o), t = { el, o, on: true }; tips.push(t); return { detach() { t.on = false; w.detach(); } }; }; } };
const noted = []; window.__note = (e, about) => noted.push(about.why);
await startAlpine(window, ['lib/kits/traffic.js', 'lib/alpineComponents/traffic-view.js']);
const T = window.Traffic, host = window.document.getElementById('host');
const open = async () => { const m = await mount(window, 'trafficView({ embedded: true })', { parent: host }); await until(() => m.el.querySelector('[data-traffic-pills]'), 'the pane'); return m; };
const page = async (m, k) => { m.data.setPage(k); await until(() => m.el.querySelector(`[data-traffic-page="${k}"]`), 'the page'); };

test('opened a second time it draws its figures at once, and goes on listening', async () => {
  const first = await open(), bins = first.data.bins.length;
  assert.ok(bins);
  window.dispatchEvent(new window.Event('traffic'));   // a redraw is waiting when the pane closes
  first.done();
  const again = await open();
  assert.equal(again.data.bins.length, bins, 'the lanes are drawn on the first read');
  window.__traffic.push({ n: 3, t: now, url: 'https://api.github.com/rate_limit', method: 'GET', status: 200, where: 'map', job: null, wire: 1 });
  window.dispatchEvent(new window.Event('traffic'));
  await until(() => again.data.calls.length === 3, 'the new call');
  assert.equal(again.data.routeCalls('map'), 3, 'a route counts the calls its jobs made too');
  again.done();
});

test('a bar opens its list once the kit is there, and each drawing of the page wires its own', async () => {
  const m = await open(); await page(m, 'history');
  const tap = () => m.data.tapLane({ clientX: 1 });
  await tap(); assert.equal(m.data.tip, null); assert.deepEqual(noted, ['a bar of the chart opens no list']);
  failTip = false; await tap(); assert.ok(m.data.tip, 'the next tap asks again');
  await until(() => /max-height/.test(m.data.tipAt), 'its place, with the height it may take');
  assert.equal(tips[0].o.stale, 'geometry', 'it was tapped open, so leaving it with the pointer does not close it');
  await page(m, 'live'); await page(m, 'history'); await tap();
  assert.deepEqual(tips.map((t) => t.on), [false, true]); assert.notEqual(tips[0].el, tips[1].el);
  await page(m, 'live'); m.done(); assert.equal(tips[1].on, false);
});

test('the stored list is asked for when History opens, and again after a refusal', async () => {
  listed.length = 0;
  const m = await open(); await tick(); assert.equal(listed.length, 0);
  await page(m, 'history'); await until(() => m.data.stored, 'the answer');
  assert.match(m.data.storedListFig(), /unavailable: no token/);
  assert.match(m.data.storedSummary(), /^last 3d ago/);
  list = { ok: true, files: [] };
  await page(m, 'live'); await page(m, 'history'); await until(() => m.data.stored.ok, 'the second answer');
  await page(m, 'live'); await page(m, 'history'); await tick();
  assert.equal(listed.length, 2, 'an answer is kept'); m.done();
});

test('a rate window that has ended is not shown as the one running, and a stop days ago says its day', async () => {
  const m = await open();
  const strip = (reset) => ({ sampled: 4, spent: 10, latest: { limit: 5000, used: 4200, reset: reset / 1000 }, mine: 0 });
  m.data.hourCounter = strip(Date.now() - 3600e3); assert.equal(m.data.budget(), null);
  m.data.hourCounter = strip(Date.now() + 3600e3); assert.equal(m.data.budget().used, 4200);
  const then = new Date(2026, 0, 5, 9, 30).getTime();
  window.localStorage.setItem('wt:navHistory', JSON.stringify([{ t: then, href: '/app/?view=map', label: 'Map', view: 'map' }]));
  await page(m, 'routes'); await until(() => m.el.querySelector('[data-route-item]'), 'the stop');
  assert.match(readerSees(m.el.querySelector('[data-route-item]')), /1\/5/);
  await page(m, 'history');
  assert.equal(m.data.inApp, false);
  assert.equal([...m.el.querySelectorAll('button')].filter((b) => b.textContent === m.data.browserName && b.style.display !== 'none').length, 0, 'outside the app the browser name is no button');
  assert.equal(T.fmtCount(12345), '12.3k'); m.data.dayCalls = 12345; assert.match(m.data.historyFig(), /^12\.3k/);
  m.done();
});
