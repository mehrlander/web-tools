// Which views are slow, by device and day (lib/kits/filed-times.js), from files in the
// shape kits/traffic-log.js writes, and the folder of them as a program's measure
// (lib/kits/program-measures.js, program-plots.js). The devices and times are made up.
import 'fake-indexeddb/auto';
import test from 'node:test';
import assert from 'node:assert/strict';
import { marked } from 'marked';
import createDOMPurify from 'dompurify';
import { makeWindow, mount, readerSees, runLib, startAlpine, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { PROGRAM_FILES } from './program-source.mjs';

const HOME = 'mehrlander/web-tools-private', DIR = 'logs/load-timing/', FOLDER = HOME + '@main:' + DIR;
const EDGES = [250, 500, 1000, 2000, 4000, 8000], MIN = 60000;
const stat = (...ms) => { const h = Array(7).fill(0); for (const v of ms) { const i = EDGES.findIndex((e) => v < e); h[i < 0 ? 6 : i]++; } return { n: ms.length, stat: { n: ms.length, sum: ms.reduce((a, b) => a + b, 0), max: Math.max(...ms), h } }; };
const day = (id, views, more = {}) => ({ v: 1, at: '2026-03-15T08:00:00Z', browserId: id, browser: id === 'aaaa' ? 'Phone' : 'Laptop', buckets: EDGES, views, hidden: 0, ...more });
const drawn = (cold, warm = {}) => ({ drawn: Object.fromEntries([...new Set([...Object.keys(cold), ...Object.keys(warm)])].map((v) => [v, { ...(cold[v] && { cold: stat(...cold[v]) }), ...(warm[v] && { warm: stat(...warm[v]) }) }])) });
const fail = (why, message, count, more = {}) => ({ where: 'a.js', why, message, count, first: 1, last: 2, after: 3, views: ['map'], visits: { first: count }, ...more });
const load = (ms, waits, longest, file) => ({ t: 1, page: 'app/index.html', view: 'map', ms, waits, longest, on: file ? { file, ms: 1 } : null, library: { from: 'network' }, visit: 'again' });
const files = () => ({
  '2026-03-14/aaaa.json': day('aaaa', drawn({ map: [3000, 5000], sessions: [1500] }, { map: [90] })),
  '2026-03-14/bbbb.json': day('bbbb', drawn({ map: [2500], tools: [52 * MIN] })),
  '2026-03-16/aaaa.json': day('aaaa', drawn({ map: [1200, 1300, 2100, 21000], files: [2800, 44 * MIN], docs: [9500] }), { hidden: 4 }),
});
const later = () => ({
  '2026-03-17/aaaa.json': day('aaaa', { ...drawn({ map: [700] }), content: { map: { cold: stat(2900) }, 'map: tests': { warm: stat(1800) } }, failed: { lists: { cold: stat(1200) } } },
    { v: 2, failures: [fail('No sizes', 'Rate Rem: 12', 3), fail('No <names>', 'gone', 9)], leftOut: 0, loads: [load(3000, { library: 2000, drawn: 700, content: 300, page: 'unknown' }, 'library', 'x app.js'), load(2000, { library: 400, drawn: 100, content: 1500 }, 'content'), load(50 * MIN, { library: 50 * MIN }, 'library')], openings: [{ t: 1, view: 'map: tests', ms: 2000, reads: 2, readMs: 1500 }] }),
  '2026-03-18/bbbb.json': day('bbbb', { content: { map: { cold: stat(1000) } } }, { v: 2, failures: [fail('No sizes', 'Rate Rem: 7', 1)], leftOut: 0, loads: [], openings: [] }),
});

const gh = fakeGH({ files: {}, answers: { '/user': { login: 'me' }, 'git/trees/*:inquiries': { tree: [] }, commits: [], 'git/ref/heads/main': { object: { sha: 'b'.repeat(40) } } } });
const { window } = makeWindow({ url: 'https://localhost/web-tools/app/' });
Object.assign(window, { marked, DOMPurify: createDOMPurify(window), TOKEN: 't', GH: gh.GH, indexedDB, IDBKeyRange });
window.gh = { load: async (p) => runLib(window, 'lib/' + p) };
const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/alpine-bundle.js', 'lib/kits/csv.js', 'lib/kits/map-ui.js', 'lib/kits/inquiry-records.js', 'lib/kits/user-calls.js', 'lib/kits/notes.js', 'lib/kits/load-timing.js', 'lib/kits/filed-times.js', ...PROGRAM_FILES]);
Alpine.store('toast', () => {});
const F = window.FiledTimes;
const same = (a, b, say) => assert.deepEqual(JSON.parse(JSON.stringify(a)), b, say);
const list = (o) => Object.entries(o).map(([p, d]) => ({ ...d, day: p.slice(0, 10) }));
const rows = (d) => d.rows.map((r) => [r.view, r.n, Math.round(r.usual), r.worst, r.about]);
const put = (o) => { for (const k of Object.keys(gh.files)) delete gh.files[k]; for (const [p, d] of Object.entries(o)) gh.files[HOME + ':' + DIR + p] = JSON.stringify(d); };
const seen = (el) => readerSees(el).replace(/\s+/g, ' ').trim();

test('a device\'s views are ranked by their usual time, exact where the file allows and marked where not', () => {
  const m = F.model(list(files())), [phone, laptop] = m.devices;
  assert.deepEqual([phone.name, laptop.name, m.kind, m.side], ['Phone', 'Laptop', 'drawn', 'cold']);
  // Map: 3000 and 5000 exactly, and four of which the largest is known and the rest add up
  // to what the file says of them, each in its step. Their true middle is 2550.
  const { values } = F.readings(stat(1200, 1300, 2100, 21000).stat);
  assert.deepEqual([Math.round(values.reduce((a, b) => a + b)), values[3], values.filter((v) => v >= 1000 && v <= 2000).length, values.filter((v) => v > 2000 && v <= 4000).length], [25600, 21000, 2, 1]);
  same(rows(phone), [['docs', 1, 9500, 9500, false], ['files', 1, 2800, 2800, false], ['map', 6, 2713, 21000, true], ['sessions', 1, 1500, 1500, false]]);
  same(rows(laptop), [['map', 1, 2500, 2500, false]]);
  same(m.days, ['2026-03-14', '2026-03-15', '2026-03-16'], 'a day nobody filed is still a day');
  assert.deepEqual([phone.filed.has('2026-03-15'), phone.filed.has('2026-03-16')], [false, true]);
  const box = window.document.createElement('div'); box.innerHTML = F.html(m);
  same([...box.querySelectorAll('[data-times-device="aaaa"]')].map(seen), ['Docs 9.5 Mar 16 9.5 9.5 1', 'Files 2.8 Mar 16 2.8 2.8 1', 'Map ~1.8 Mar 16 ~2.7 21 6', 'Sessions 1.5 Mar 14 1.5 1.5 1'], 'the last day it was opened, and no other in its place');
  // A column for a day it was opened, a dot for one it was not, and nothing for one with no file.
  same([...box.querySelectorAll('[data-times-row="sessions"] [data-times-day]')].map((c) => c.children.length && (c.firstChild.style.height || 'dot')), ['18.8%', 0, 'dot']);
  same(F.model(list(files()), { side: 'warm' }).devices[0].rows.map((r) => [r.view, r.usual]), [['map', 90]]);
  assert.equal(F.model(list(files()), { own: 'bbbb' }).devices[0].name, 'Laptop', 'the reader\'s own device comes first');
});

test('a reading on no screen is taken out of its count, sum and step, and said', () => {
  const m = F.model(list(files())), [phone, laptop] = m.devices, L = window.LoadTiming;
  same([phone.left, laptop.left].flat().map((x) => [x.view, x.ms, x.day]), [['files', 44 * MIN, '2026-03-16'], ['tools', 52 * MIN, '2026-03-14']]);
  const box = window.document.createElement('div'); box.innerHTML = F.html(m);
  same([...box.querySelectorAll('[data-times-left]')].map(seen), ['1 reading left out, 44 min for Files on Mar 16: the page was on no screen. 4 readings in a hidden tab left out.', '1 reading left out, 52 min for Tools on Mar 14: the page was on no screen.']);
  const { values, left } = F.readings(stat(L.MOST_MS).stat);
  same([values, left], [[L.MOST_MS], []], 'five minutes is still a wait');
  // One known largest, and one more the sum must hold: neither is a figure.
  same(F.readings(stat(900, 40 * MIN, 50 * MIN).stat).left, [50 * MIN, null]);
  same(F.readings(stat(900, 9000, 50 * MIN).stat).values.length, 2, 'a long one that is only slow stays');
});

test('the frame and the first content are never in one figure', () => {
  const all = list({ ...files(), ...later() }), m = F.model(all), old = F.model(all, { kind: 'drawn' });
  assert.equal(m.kind, 'content', 'every device has filed one');
  assert.equal(F.model(list({ ...files(), '2026-03-17/aaaa.json': later()['2026-03-17/aaaa.json'] })).kind, 'drawn', 'and not before');
  same(m.devices.map(rows), [[['map', 1, 2900, 2900, false]], [['map', 1, 1000, 1000, false]]]);
  assert.equal(old.devices[0].rows.find((r) => r.view === 'map').n, 7);
  assert.deepEqual([m.devices[0].filed.has('2026-03-14'), old.devices[0].filed.has('2026-03-14')], [false, true], 'an earlier day says nothing of content');
  const box = window.document.createElement('div');
  box.innerHTML = F.html(m); assert.match(seen(box), /To the frame ?To first content/);
  box.innerHTML = F.html(F.model(list(files()))); assert.match(seen(box), /To the view's frame/);
});

test('a sentence answers for the slowest, for a view picked, and for a day it was not opened', () => {
  const m = F.model(list(files())), [phone, laptop] = m.devices, pick = (view, day) => F.said(phone, m, { view, id: 'aaaa', day });
  assert.equal(F.said(phone, m), 'Slowest: Docs, 9.5 s the one time it opened. Of those opened more than once: Map, usually ~2.7 s over 6 openings, 21.0 s at worst.');
  assert.equal(pick('sessions'), 'Sessions was not opened on Mar 16. Last on Mar 14: 1.5 s to its frame.');
  assert.equal(pick('sessions', '2026-03-15'), 'Sessions was not opened on Mar 15, a day with no such time from this device. Last on Mar 14: 1.5 s to its frame.');
  assert.equal(pick('map', '2026-03-14'), 'Map on Mar 14 took 4.0 s over 2 openings, 5.0 s at worst to its frame.');
  assert.equal(F.said(laptop, F.model(list(files()), { kind: 'content' })), 'Slowest: Map, 2.5 s the one time it opened.');
  assert.deepEqual(['map: tests', 'web-tools:pages/inquiry.html · read', 'drs:app/view/app.html · today', 'here'].map((v) => F.label(v, (x) => ({ here: 'This browser' })[x])), ['Map: tests', 'inquiry · read', 'drs · today', 'This browser']);
});

test('what slow loads waited on adds up over their files, and failures go by the days that met them', () => {
  const m = F.model(list({ ...files(), ...later() })), w = m.devices[0].waits;
  same(w.rows.map((x) => [x.name, x.longest, x.usual, x.on]), [['library', 1, 1200, 'x app.js'], ['content', 1, 900, ''], ['drawn', 0, 400, '']]);
  assert.deepEqual([w.n, Math.round(w.rows[0].share * 100)], [2, 48], 'without the load on no screen');
  assert.equal(m.devices[0].opened.share, 0.75);
  same(m.failures.map((f) => [f.why, f.count]), [['No sizes', 4], ['No <names>', 9]], 'one met on two days is before one met more often on one');
  const met = (d, id, why) => ({ ...day(id, {}, { v: 2, failures: [fail(why, 'x', 1)] }), day: d });
  same(F.model([met('2026-03-17', 'aaaa', 'Once'), met('2026-03-17', 'bbbb', 'Once'), met('2026-03-17', 'aaaa', 'Twice'), met('2026-03-18', 'aaaa', 'Twice')]).failures.map((f) => f.why), ['Twice', 'Once'], 'and before one more devices met');
  const box = window.document.createElement('div'); box.innerHTML = F.html(m);
  assert.match(seen(box), /Longest wait of 2 slow page loads: the library, 48% of their time\./);
  assert.match(seen(box.querySelectorAll('[data-times-failure]')[1]), /^No <names> gone Phone · a\.js 1 day · 9×$/, 'as text');
  box.innerHTML = F.html(F.model(list(files())));
  assert.match(seen(box), /No file from this device says yet\./);
});

test('the files of the newest days are read once, and only what is new after', async () => {
  const many = Object.fromEntries(Array.from({ length: 20 }, (_, i) => ['2026-03-' + String(i + 1).padStart(2, '0') + '/aaaa.json', day('aaaa', drawn({ map: [1000 + i] }))]));
  put({ ...many, 'notes.txt': {} });
  const blobs = () => gh.requests.filter((r) => /git\/blobs/.test(r.path)).length, at = () => new gh.GH({ repo: HOME, ref: 'main' });
  const got = await F.read(at(), DIR);
  assert.deepEqual([got.length, blobs()], [F.DAYS, F.DAYS]);
  same([...new Set(got.map((f) => f.day))].sort().slice(0, 1), ['2026-03-07']);
  put({ ...many, '2026-03-21/aaaa.json': day('aaaa', drawn({ map: [9] })) });
  gh.GH._memo?.clear();
  await F.read(at(), DIR);
  assert.equal(blobs(), F.DAYS + 1);
});

test('a program\'s measure that is that folder is drawn on its tab, and in short on its plot\'s tile', async () => {
  put(files());
  Object.assign(gh.files, { [HOME + ':.web-tools.json']: { programs: [{ name: 'one', label: 'One', path: 'programs/one', watches: [], measures: [FOLDER], areas: [{ name: 'Speed', panels: [{ kind: 'measure' }] }] }] },
    [HOME + ':programs/one/README.md']: '# One\n\n## Plots\n\n| Plot | Covers |\n| --- | --- |\n| Speed | how fast |\n\n## Measures\n\n| Plot | Measure | Working means |\n| --- | --- | --- |\n| Speed | [`logs/load-timing/`](../../logs/load-timing/) | |\n',
    [HOME + ':programs/one/brief.json']: 404, [HOME + ':notes/notes.jsonl']: '', ['mehrlander/web-tools:docs/app-routes.csv']: 'key,label\nmap,Map\ndocs,Context\n' });
  window.localStorage.setItem('loadTiming:browser', 'bbbb');
  const went = [];
  const shell = window.__app = Alpine.reactive({ _authState: 'auth', programName: 'one', programTab: '', programArea: '', programBoard: '', programPick: '', estateConfigs: {}, estateHidden: [], REGISTRY_REPO: HOME,
    hasToken: () => true, goProgramTab(k) { went.push(k); this.programTab = k; } });
  const { el, done } = await mount(window, 'program()');
  const $ = (s) => el.querySelector(s), said = (id) => seen($(`[data-times-of="${id}"] [data-times-said]`));
  try {
    await until(() => $('[data-area-filed] [data-times-tile]'), 'the tile');
    // The phone's Context (9.5 s) and Files (2.8 s) opened once each, so neither is its usual slowest.
    same([...el.querySelectorAll('[data-times-tile]')].map(seen), ['Laptop Map 1× 2.5 s', 'Phone Map 6× ~2.7 s']);
    assert.equal(seen($('[data-area-filed] [data-times-caption]')), 'Slowest to open: times opened, usual time');
    $('[data-area-filed]').click();
    await until(() => $('[data-measure-filed] [data-times-row]'), 'the figure');
    assert.deepEqual(went, ['measures']);
    assert.equal(seen($('[data-measure-title]')), 'How long does each view take to open?');
    assert.equal(seen($('[data-measure-source]')), 'load-timing');
    assert.equal($('[data-measure-source]').getAttribute('href'), 'https://github.com/' + HOME + '/tree/main/logs/load-timing');
    $('[data-times-device="aaaa"][data-times-row="map"] [data-times-day="2026-03-14"]').click();
    await until(() => /^Map on Mar 14/.test(said('aaaa')), 'the day picked');
    assert.match(said('bbbb'), /^Slowest/, 'and the other device is as it was');
    $('[data-times-side="warm"]').click();
    await until(() => /90 ms/.test(said('aaaa')), 'the taps');
    assert.equal(said('bbbb'), 'No view was opened by a tap.');
  } finally { done(); }
});
