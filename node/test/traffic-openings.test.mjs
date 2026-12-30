// One opening as a timeline (lib/kits/traffic-openings.js) and its place on the
// Traffic pane's Live page (lib/alpineComponents/traffic-view.js). The ledgers are
// made up in the shape lib/gh-boot.js keeps them; what a page really records is
// content-marks.test.mjs's and kept-days.test.mjs's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, readerSees, runLib, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow({ html: '<!doctype html><html><body><div id="host" x-data="{}"></div></body></html>' });
const ORIGIN = 1_000_000, API = 'https://api.github.com/repos/me/store/';
const asked = [];
let refuse = true;
window.gh = { load: async (p) => { asked.push(p); if (refuse && /openings/.test(p)) throw new Error('offline'); runLib(window, 'lib/' + p); } };
const noted = []; window.__note = (e, at) => noted.push(at.why);
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/traffic.js', 'lib/alpineComponents/traffic-view.js']);

const drawn = (view, ask, ms, more = {}) => ({ view, kind: 'drawn', ask, at: ask + ms, ms, cold: ask === 0, hidden: false, ...more });
const content = (view, ask, ms, outcome = 'content', more = {}) => ({ ...drawn(view, ask, ms), kind: 'content', outcome, ...more });
const job = (id, name, from, to, more = {}) => ({ id, name, cause: 'arrival', t: ORIGIN + from, end: to == null ? 0 : ORIGIN + to, state: to == null ? 'running' : 'done', ...more });
let n = 0;
const call = (j, path, from, to, more = {}) => ({ n: ++n, url: API + 'contents/' + path + '?ref=main', method: 'GET', t: ORIGIN + from, ms: to == null ? 0 : to - from, status: to == null ? 0 : 200, error: null, wire: 1000, job: j, where: 'sessions', caller: 'kits/state-files.js', ...more });
// A page load whose first content waited on one read, among other work.
const page = () => ({
  origin: ORIGIN, now: 60000, sizes: { 'lib/kits/lists.js': { bytes: 2048 } }, load: { library: { from: 'network' } },
  nav: { responseEnd: 80, encodedBodySize: 5000 }, library: { name: 'https://x.io/dist/app.js?v=2', startTime: 60, responseEnd: 700, encodedBodySize: 8e6 },
  lt: { ran: 720, alpine: 900, views: [drawn('sessions', 0, 1100), content('sessions', 0, 2900), drawn('map', 10000, 50), content('floor: traffic', 20000, 60), content('page.html · x', 0, 5, 'content', { frame: 'page.html' })] },
  scripts: [{ path: 'gh-boot.js', t: ORIGIN + 725, endT: ORIGIN + 726, status: 'ok' }, { path: 'kits/lists.js', t: ORIGIN + 10020, endT: ORIGIN + 10030, status: 'ok' }],
  jobs: [job(1, 'Read sessions.json', 1000, 2850), job(2, 'Sessions: notes', 1200, 3500, { state: 'failed', error: 'GitHub Error 500' }), job(3, 'Repository mark', 950, 1500), job(4, 'Repository mark', 960, 1600), job(5, 'Read the map', 9000, 10040)],
  calls: [call(1, 'state/sessions.json', 1000, 2800, { wire: 2.6e6 }), call(2, 'notes/notes.jsonl', 1200, 3400, { status: 500, msg: 'Server Error' }), call(3, 'marks/a.svg', 950, 1500), call(4, 'marks/b.svg', 960, 1600), call(5, 'maps/m.json', 9000, 10035)],
  notes: [{ id: 1, where: 'estate.js', why: 'Rows may show no <findings>', message: 'GitHub Error 500', job: 'Sessions: notes', t: ORIGIN + 3500, last: ORIGIN + 3500, count: 1 }],
});
const brought = async () => { refuse = false; if (!window.TrafficOpenings) runLib(window, 'lib/kits/traffic-openings.js'); return window.TrafficOpenings; };
// What the kit answers with, as this file's own arrays.
const same = (a, b, say) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, say);
const markup = (h) => { const el = window.document.createElement('div'); el.innerHTML = h; return el; };
const laneOf = (m, name) => m.lanes.find((l) => l.name === name);

test('the pane asks for the timeline when Live is shown, says when it did not come, and asks again', async () => {
  const L = page(), host = window.document.getElementById('host');
  Object.assign(window, { __loadTiming: L.lt, __jobs: L.jobs, __traffic: L.calls, __notes: L.notes, __loadedScripts: L.scripts, __trafficTotals: { calls: L.calls.length } });
  Object.defineProperty(window.performance, 'timeOrigin', { configurable: true, value: ORIGIN });
  const { data, el, done } = await mount(window, 'trafficView({ embedded: true })', { parent: host });
  const said = () => { const p = el.querySelector('[data-opening-said]'); return p ? readerSees(p) : ''; };
  try {
    await until(() => el.querySelector('[data-traffic-page="now"]'), 'the pane');
    assert.deepEqual(asked, [], 'nothing is asked for before Live is shown');
    data.setPage('live');
    await until(() => data.openingsErr, 'why it is not drawn');
    assert.match(el.textContent, /The openings are not drawn: offline/);
    assert.deepEqual(noted, ['The openings of this page are not drawn']);
    refuse = false;
    data.read();
    await until(() => said(), 'the sentence');
    assert.equal(data.openingsErr, '');
    // The pane's own opening is the newest and not the one drawn.
    assert.deepEqual([...el.querySelectorAll('[data-opening]')].map((b) => readerSees(b).replace(/\s+/g, ' ')), ['Floor: traffic 60 ms', 'Map 50 ms', 'Sessions 2.9 s']);
    assert.match(said(), /^Map showed its frame 50 ms after the tap\. Its first content is not timed\./);
    [...el.querySelectorAll('[data-opening]')].at(-1).click();
    await until(() => said().startsWith('Sessions'), 'the opening picked');
    const lane = [...el.querySelectorAll('[data-opening-lane]')].find((b) => b.dataset.openingLane === 'job:Read sessions.json');
    lane.querySelector('[data-opening-bar]').click();
    await until(() => el.querySelector('[data-opening-tip]'), 'what the bar is');
    const tip = readerSees(el.querySelector('[data-opening-tip]')).replace(/\s+/g, ' ');
    assert.match(tip, /^Read sessions\.json Began on ?arrival Asked by ?kits\/state-files\.js While on ?Sessions .*2\.5 MB state\/sessions\.json · store ?2\.5 MB · 1\.8 s/);
    assert.equal(lane.getAttribute('aria-expanded'), 'true');
    // The bar over the History chart keeps its own tap, and its own lane.
    assert.equal(data.lane(), null);
    lane.querySelector('[data-opening-bar]').click();
    await until(() => !data.laneTip, 'a second tap closes it');
  } finally { done(); }
});

test('an opening is one of the view, by when it was asked for, and a framed page\'s is not this page\'s', async () => {
  const O = await brought();
  const list = O.list({ views: [drawn('map', 0, 900), content('map', 0, 1500, 'failed'), content('map', 5000, 40, 'content', { hidden: true }), content('a · b', 0, 9, 'content', { frame: 'a' })] });
  same(list.map((o) => [o.view, o.ask, o.cold, o.frame, o.content, o.outcome, o.hidden]), [['map', 5000, false, null, 40, 'content', true], ['map', 0, true, 900, 1500, 'failed', false]]);
});

test('the sentence names the read that filled most of the wait and ended in it, or says there was none', async () => {
  const O = await brought(), L = page(), [, , sessions] = O.list(L.lt);
  const says = (o, ledgers = L) => O.said(o, O.model(o, ledgers), 'Sessions');
  assert.equal(says(sessions), 'Sessions showed its first content 2.9 s after the page was asked for; for 1.8 s of that sessions.json was being read.');
  // Still out when the content came: it was not what the content waited for.
  const late = { ...L, calls: L.calls.map((e) => (/sessions\.json/.test(e.url) ? { ...e, ms: 5000 } : e)) };
  assert.doesNotMatch(says(sessions, late), /sessions\.json/);
  assert.match(says(sessions, { ...L, calls: [], jobs: [], library: null }), /; for 2\.8 s of that nothing was being read\.$/);
  assert.match(says(sessions, { ...L, calls: [], jobs: [], library: { ...L.library, responseEnd: 2500 } }), /; for 2\.4 s of that the library was being fetched\.$/);
  // Of many reads at once, the one that took as long as all of them, else how many there were.
  const many = (ms) => ({ ...L, calls: [1200, 1100, 1000, 900, ms].map((d, i) => call(1, 'docs/' + i + '.csv', 1000 + i, 1000 + i + d)) });
  assert.match(says(sessions, many(1850)), /; for 1\.9 s of that 4\.csv was being read\.$/);
  same(laneOf(O.model(sessions, many(1850)), 'Read sessions.json').bars.map((b) => b.label), ['4 × docs', '4.csv']);
  const turns = { ...L, calls: [0, 1, 2, 3].map((i) => call(1, 'docs/' + i + '.csv', 1000 + i * 450, 1450 + i * 450)) };
  assert.match(says(sessions, turns), /; for 1\.8 s of that 4 files of docs were being read\.$/);
  assert.match(says({ ...sessions, outcome: 'failed' }), /^Sessions said it could not load 2\.9 s after/);
  assert.match(says({ ...sessions, hidden: true }), /The page was out of sight for part of it\.$/);
});

test('a tap\'s lanes are timed from the tap, with what was already under way and the files run since', async () => {
  const O = await brought(), L = page(), [, map] = O.list(L.lt), m = O.model(map, L);
  same(m.lanes.map((l) => l.name), ['Code', 'Read the map'], 'and nothing that ended before it');
  same([m.lanes[0].bars[0].label, m.lanes[0].bars[0].from, m.lanes[0].size], ['lists.js', 20, 2048]);
  same([laneOf(m, 'Read the map').from, laneOf(m, 'Read the map').to], [-1000, 40]);
  assert.ok(m.end <= 10000, 'and it ends before the next opening');
});

test('a page load\'s first lane is its document, its library and what they started', async () => {
  const O = await brought(), L = page(), m = O.model(O.list(L.lt)[2], L), code = m.lanes[0];
  same(code.bars.map((b) => [b.label, b.from, b.to]), [['the page', 0, 80], ['the library', 60, 700], ['its code', 720, 900], ['Alpine, to the frame', 900, 1100]]);
  same(O.detail(code, 1).rows.map((r) => [r.path, r.came, r.size]), [['/dist/app.js', 'from the network', '7.6 MB']]);
  assert.equal(O.detail(code, 2).rows[0].path, '1 file run');
  assert.equal(laneOf(m, 'Repository mark').n, 2, 'jobs of one name share a lane');
  same(laneOf(m, 'Repository mark').spans, [[950, 1500], [960, 1600]]);
});

test('many reads of one folder are one bar with their count, and none is lost', async () => {
  const O = await brought(), L = page();
  L.jobs = [job(9, 'Inquiry titles', 1000, 2800)];
  L.calls = [...Array.from({ length: 149 }, (_, i) => call(9, 'inquiries/' + i + '.md', 1000 + i, 2000 + i)), call(9, 'sessions/2026/12/a.json', 1000, 1100), call(9, 'sessions/2026/11/b.json', 1000, 1200),
    ...['x', 'y', 'z'].map((d, i) => call(9, d + '/1.json', 1000, 1300 + i))];
  const lane = laneOf(O.model(O.list(L.lt)[2], L), 'Inquiry titles');
  same(lane.bars.map((b) => b.label).sort(), ['1.json', '1.json', '149 × inquiries', '3 × other reads']);
  assert.equal(lane.items.length, 154);
  same([lane.bars.find((b) => b.n === 149).from, lane.bars.find((b) => b.n === 149).to], [1000, 2148]);
  L.calls = L.calls.slice(0, 3);
  same(laneOf(O.model(O.list(L.lt)[2], L), 'Inquiry titles').bars.map((b) => b.label), ['0.md', '1.md', '2.md'], 'three are told apart');
});

test('a failure stands in its job\'s lane at the time it came, with what is missing', async () => {
  const O = await brought(), L = page();
  L.notes.push({ id: 2, where: 'app/index.html', why: 'No sizes', message: 'x', job: '', t: ORIGIN + 1450, last: ORIGIN + 1450, count: 1 }, { id: 3, where: 'later.js', why: 'Another page', message: 'y', job: '', t: ORIGIN + 50000, last: ORIGIN + 50000, count: 1 });
  const m = O.model(O.list(L.lt)[2], L), el = markup(O.html(m));
  same(m.fails.map((f) => [f.lane, f.why, f.at]), [['Sessions: notes', 'Rows may show no <findings>', 3500], ['Failed outside a job', 'No sizes', 1450]]);
  const lane = el.querySelector('[data-opening-lane="job:Sessions: notes"]');
  assert.equal(readerSees(lane.querySelector('[data-opening-fail]')).trim(), 'Rows may show no <findings>', 'as text');
  const place = (sel) => +/left:([\d.]+)%/.exec(lane.querySelector(sel).getAttribute('style'))[1];
  assert.ok(Math.abs(place('.bg-error') - 3500 / m.end * 100) < 0.1 && Math.abs(place('.bg-base-content') - 2900 / m.end * 100) < 0.1);
  assert.match(readerSees(el.querySelector('[data-opening-marks]')).replace(/\s+/g, ' '), /frame 1\.1 s.*first content 2\.9 s.*2 failed/);
  assert.equal(O.detail(laneOf(m, 'Sessions: notes'), 0).rows[0].failed, 'Server Error');
});

test('with more lanes than fit, the read waited for is among those shown', async () => {
  const O = await brought(), L = page();
  for (let i = 0; i < 20; i++) { L.jobs.push(job(20 + i, 'Long work ' + i, 5, 2900)); L.notes.push({ id: 20 + i, where: 'w.js', why: 'Left out ' + i, message: 'm', job: 'Long work ' + i, t: ORIGIN + 100, last: ORIGIN + 100, count: 1 }); }
  const m = O.model(O.list(L.lt)[2], L), lanes = (o) => [...markup(O.html(m, o)).querySelectorAll('[data-opening-lane]')].map((b) => b.dataset.openingLane);
  assert.equal(lanes().length, 8);
  assert.ok(lanes().includes('job:Read sessions.json') && lanes()[0] === 'code', String(lanes()));
  assert.equal(readerSees(markup(O.html(m)).querySelector('[data-opening-more]')), 'Show 12 more of 24');
  assert.equal(lanes({ limit: 40 }).length, m.lanes.length);
});
