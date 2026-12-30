// What a browser keeps past the page and files once a day (lib/gh-boot.js, "What
// is kept past the page"; kits/traffic-log.js, fileTiming; kits/load-timing.js,
// digest), the Traffic pane's week, and python/device-record.py, which reads the
// files. page-loads.mjs is the browser.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { makeWindow, mount, repoRoot, startAlpine, until } from './bootstrap.mjs';
import { browser, gh } from './page-loads.mjs';
import { put, scratch } from './scratch-git.mjs';

const DAY = 86400000, STORE = 'loadTiming:days';
const filed = () => gh.writes.splice(0).map((w) => ({ path: w.path, doc: w.value }));
const refused = (left) => new Error('GitHub Error 403: API rate limit exceeded (Rate Rem: ' + left + ')');

test('a failure met as the page is reloaded at once reaches the day\'s file, folded, with the view and the kind of visit', async (t) => {
  const b = browser(t, 5), at = { where: 'kits/lists.js', why: 'lists/a.json is left out' };
  const first = await b.boot(0);
  first.window.__note(refused(12), at);
  first.leave({ tidy: false });
  const again = await b.boot(1, { type: 'reload' });
  await b.time.advance(100);
  again.window.__note(refused(11), at);
  again.window.__note(refused(10), at);
  await again.window.__job('Read the lists', { cause: 'arrival' }, async () => { throw new TypeError('Load failed'); }).catch(() => {});
  await b.time.advance(1500);
  again.leave();
  await b.time.advance(DAY);
  const next = await b.boot(2);
  assert.equal((await next.window.TrafficLog.fileTiming('test')).ok, true);
  const [{ path: file, doc }, ...more] = filed();
  assert.equal(more.length, 0, 'one file a day');
  assert.match(file, new RegExp('^logs/load-timing/' + doc.day + '/' + doc.browserId + '\\.json$'));
  assert.deepEqual([doc.v, doc.paint, doc.views, doc.leftOut], [2, {}, {}, 0], 'a day with no timing is filed for its failures');
  const [f, job] = doc.failures;
  assert.deepEqual([doc.failures.length, f.where, f.why, f.count, f.views, f.visits], [2, at.where, at.why, 3, ['map'], { first: 1, refresh: 2 }]);
  assert.ok(f.last > f.first);
  assert.deepEqual([job.where, job.why, job.message, job.count], ['job', 'Read the lists', 'Load failed', 1]);
  assert.equal((await next.window.TrafficLog.fileTiming('test')).why, 'filed', 'and once');
  // Another browser, on a page that is not the app: a file of its own, with its own failure alone.
  b.kept = {};
  const other = await b.boot(3, { at: '/web-tools/pages/a.html', app: false });
  other.window.__note(refused(9), { ...at, why: 'another' });
  other.leave();
  await b.time.advance(DAY);
  await (await b.boot(4)).window.TrafficLog.fileTiming('test');
  const [two] = filed();
  assert.notEqual(two.doc.browserId, doc.browserId);
  assert.ok(two.path.endsWith('/' + two.doc.browserId + '.json'));
  assert.deepEqual(two.doc.failures.map((x) => [x.why, x.views[0]]), [['another', 'web-tools/pages/a.html']]);
});

test('a failure a caller noted is kept once, with its job, and one nothing caught is kept too', async (t) => {
  const b = browser(t, 1), { window, today } = await b.boot(0, { at: '/web-tools/pages/a.html?gh=o/r#secret', app: false });
  await window.__job('Read the lists', {}, async () => { throw new Error('gone'); }).catch((e) => window.__note(e, { where: 'a.js', why: 'No lists' }));
  const thrown = new ReferenceError('fab is not defined');
  window.dispatchEvent(new window.ErrorEvent('error', { error: thrown, message: thrown.message }));
  window.dispatchEvent(new window.ErrorEvent('error', { message: 'ResizeObserver loop completed' }));
  // Alpine throws what an expression did wrong, with the expression on it.
  const bound = Object.assign(new TypeError("Cannot read properties of undefined (reading 'name')"), { expression: 'row.owner.name' });
  for (let i = 0; i < 3; i++) window.dispatchEvent(new window.ErrorEvent('error', { error: bound, message: bound.message }));
  await b.time.advance(1500);
  assert.deepEqual(today().failures.map((f) => [f.where, f.why, f.message, f.job, f.count]),
    [['a.js', 'No lists', 'gone', 'Read the lists', 1], ['web-tools/pages/a.html', 'Nothing caught this error', 'fab is not defined', undefined, 1],
      ['web-tools/pages/a.html', 'Nothing caught this error, in row.owner.name', "Cannot read properties of undefined (reading 'name')", undefined, 1]]);
  assert.deepEqual(today().failures[0].views, ['web-tools/pages/a.html'], 'a page with no views is its own, without its query');
});

test('a job\'s failure its caller notes later, or in words of its own, is still one failure', async (t) => {
  const b = browser(t, 1), { window, today } = await b.boot(0);
  // own way: the caller's own read between the failure and its note, on the faked clock
  const wait = (ms) => new Promise((r) => { window.setTimeout(r, ms); });
  const run = (name, say, slow) => window.__job(name, {}, async () => { throw new Error(name + ' refused (Rate Rem: 7)'); })
    .catch(async (e) => { await wait(slow); window.__note(say(e), { where: 'a.js', why: 'No ' + name }); });
  const both = [run('lists', (e) => e, 5000), run('notes', (e) => new Error(e.message.replace('7', '6')), 9000)];
  await b.time.advance(3000);
  assert.deepEqual(today().failures.map((f) => [f.where, f.why]), [['job', 'lists'], ['job', 'notes']], 'each is kept before its note');
  await b.time.advance(9000);
  await Promise.all(both);
  await window.__job('lists', {}, async () => { throw new Error('lists refused (Rate Rem: 5)'); }).catch(() => {});
  await b.time.advance(1500);
  assert.equal(JSON.stringify(today().failures.map((f) => [f.where, f.why, f.job, f.count, f.visits])),
    JSON.stringify([['a.js', 'No lists', 'lists', 1, { first: 1 }], ['a.js', 'No notes', 'notes', 1, { first: 1 }], ['job', 'lists', undefined, 1, { first: 1 }]]));
});

test('a kept record that is not in shape is dropped a day at a time, and the page goes on keeping', async (t) => {
  const b = browser(t, 1), at = { where: 'a.js', why: 'x' }, day = (n) => new Date(Date.now() - n * DAY).toLocaleDateString('sv');
  const good = { failures: [], leftOut: 0, loads: [], openings: [], pages: ['x'] };
  b.kept[STORE] = JSON.stringify({ [day(3)]: good, [day(2)]: { failures: [] }, [day(1)]: { ...good, failures: [null] }, [day(0)]: { ...good, loads: 'no' }, junk: good });
  const { window, today } = await b.boot(0), week = () => window.TrafficLog.week();
  assert.equal(week().failures.length, 0, 'and reading it is safe');
  window.__note(new Error('one'), at);
  window.__note(new Error('two'), at);
  assert.deepEqual(Object.keys(window.__keptDays()).sort(), [day(3), day(0)]);
  assert.equal(today().failures.length, 2);
  for (const bad of ['[1, 2', '7', '[]', '"x"', 'null']) {
    window.localStorage.setItem(STORE, bad);
    window.__note(new Error('three'), { ...at, why: 'after ' + bad });
    assert.equal(today().failures.length, 1, bad);
  }
  assert.ok(!window.__notes.some((n) => /not kept/.test(n.why)));
});

test('signing out also drops the failures not yet written', async (t) => {
  const b = browser(t, 1), { window } = await b.boot(0), at = { where: 'a.js', why: 'private.md is left out' };
  window.__note(new Error('gone'), at);
  window.__note(new Error('gone'), at);
  window.__keptForget();
  await b.time.advance(1500);
  assert.ok(!(window.localStorage.getItem(STORE) || '').includes('private.md'));
});

test('a token, a query and quoted file text are not in what is kept', async (t) => {
  const b = browser(t, 1), { window, today } = await b.boot(0);
  window.TOKEN = 'plain-secret-value';
  window.__note(new Error('https://api.github.com/x?access_token=ghp_0123456789abcdef refused Bearer abcdefghijkl'), { where: 'a.js', why: 'No state for https://x.test/a?key=typedwords' });
  await window.__job('Read https://x.test/b?q=typedwords', {}, async () => { throw new Error('sent plain-secret-value'); }).catch(() => {});
  try { JSON.parse('{"title": "A private list",}'); } catch (e) { window.__note(e, { where: 'a.js', why: 'b' }); }
  await b.time.advance(1500);
  assert.equal(today().failures.length, 3);
  const kept = window.localStorage.getItem(STORE);
  for (const no of ['ghp_', 'abcdefghijkl', 'access_token', 'typedwords', 'plain-secret', 'private list']) assert.ok(!kept.includes(no), no + ' was kept in ' + kept);
});

test('a day keeps 40 different failures and counts the rest, and an old or overlong record loses its oldest day first', async (t) => {
  const b = browser(t, 2), { window, today, leave } = await b.boot(0);
  for (let i = 0; i < 300; i++) window.__note(new Error('gone'), { where: 'file' + 'x'.repeat(i % 60) + '.js' });
  await b.time.advance(1500);
  assert.equal(today().failures.length, 40);
  assert.equal(today().leftOut + today().failures.reduce((n, f) => n + f.count, 0), 300, 'every one is counted');
  leave();
  const day = (n) => new Date(Date.now() - n * DAY).toLocaleDateString('sv'), long = (n) => ({ failures: [{ where: 'a', why: 'b'.repeat(n), message: '', count: 1, views: [], visits: {} }], leftOut: 0, loads: [], openings: [], pages: [] });
  await b.time.advance(DAY);
  b.kept[STORE] = JSON.stringify({ [day(9)]: long(1), [day(4)]: long(30000), [day(3)]: long(30000) });
  const later = await b.boot(1);
  later.window.__note(new Error('gone'), { where: 'a.js' });
  assert.deepEqual(Object.keys(later.window.__keptDays()).length, 2, 'nine days old goes, then the older of two that do not fit');
  assert.ok(later.window.__keptDays()[day(3)] && later.window.localStorage.getItem(STORE).length <= 60000);
});

test('a browser that refuses to keep anything says so once and the page goes on', async (t) => {
  const b = browser(t, 1), { window } = await b.boot(0, { refuse: true });
  for (const why of ['one', 'two', 'three']) window.__note(new Error('gone'), { where: 'a.js', why });
  await b.time.advance(5000);
  assert.equal(window.__notes.map((n) => n.why + ' ' + n.count).sort().join('; '), 'Failures and slow openings are not kept past this page 1; one 1; three 1; two 1');
});

const appJs = (o) => ({ name: 'https://mehrlander.github.io/web-tools/dist/app.js?v=2', startTime: 130, responseEnd: 9000, transferSize: 1200300, encodedBodySize: 1200000, decodedBodySize: 5000000, ...o });
const css = { name: 'https://cdn.jsdelivr.net/npm/x/typography.min.css?a=1', startTime: 150, responseEnd: 8900, transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 };

test('a slow load says what it waited on, and is in the day\'s file', async (t) => {
  const b = browser(t, 3);
  b.kept[STORE] = '{}';
  const { window, today, leave } = await b.boot(0, { resources: [css, appJs()] });
  await b.time.advance(9300);
  window.document.dispatchEvent(new window.Event('alpine:init'));
  // gh-boot ran as this window opened: on a page it runs once the library is in.
  window.__loadTiming.ran = 9100;
  await b.time.advance(500);
  window.__loadReady('map');
  await b.time.advance(2500);
  const [load] = today().loads;
  assert.deepEqual(load.waits, { 'first byte': 120, page: 60, library: 8820, code: 100, Alpine: 200, drawn: 500 });
  assert.deepEqual([load.ms, load.longest, load.on.file, load.page, load.view, load.visit], [9800, 'library', 'mehrlander.github.io app.js', 'web-tools/app/index.html', 'map', 'first']);
  assert.deepEqual(load.library, { bytes: 1200000, from: 'network' });
  // Safari moves the page's start by some milliseconds as it is asked again.
  Object.defineProperty(window.performance, 'timeOrigin', { value: window.performance.timeOrigin + 13 });
  window.__loadReady('map', 'content');
  await b.time.advance(2500);
  assert.deepEqual([...today().loads].map((l) => 'content' in l.waits), [true], 'the load is one row, now with its content');
  leave();
  await b.time.advance(DAY);
  await (await b.boot(1)).window.TrafficLog.fileTiming('test');
  assert.equal(filed()[0].doc.loads[0].longest, 'library');
});

test('a load names its library\'s source where the browser says, and says unknown where it does not', async (t) => {
  const b = browser(t, 6), of = async (i, o) => {
    b.kept = {};
    const p = await b.boot(i, o);
    p.window.__loadReady('map'); await b.time.advance(2500);
    return p.today().loads[0];
  };
  assert.equal((await of(0, { resources: [appJs({ transferSize: 0 })] })).library.from, 'cache');
  assert.equal((await of(1, { resources: [appJs({ transferSize: 300 })] })).library.from, 'checked');
  // What WebKit reports of a file of this site it held, and any browser of one from another.
  const none = { transferSize: 0, encodedBodySize: 0, decodedBodySize: 0 };
  assert.deepEqual((await of(2, { resources: [appJs(none)] })).library, { bytes: 'unknown', from: 'cache' });
  const blind = await of(4, { resources: [appJs({ ...none, name: 'https://raw.githubusercontent.com/o/r/abc/dist/app.js' })], nav: { responseStart: 0 } });
  assert.deepEqual([blind.library, blind.waits['first byte']], [{ bytes: 'unknown', from: 'unknown' }, 'unknown']);
  // A pre-build of one page, and a package's own dist/, which is none of ours.
  const dictate = [{ ...css, name: 'https://unpkg.com/alpinejs@3.17.6/dist/cdn.min.js' }, appJs({ name: 'https://mehrlander.github.io/web-tools/dist/dictate.js' })];
  assert.deepEqual((await of(5, { resources: dictate })).library, { bytes: 1200000, from: 'network' });
  // A page with no pre-build: the files it loaded, one by one.
  b.kept = {};
  const chain = await b.boot(3, { at: '/web-tools/pages/a.html', app: false });
  await b.time.advance(100);
  chain.window.__loadedScripts = [{ path: 'gh-api.js', status: 'ok', endT: Date.now() }, { path: 'kits/a.js', status: 'ok', endT: Date.now() + 3900 }, { path: 'kits/b.js', status: 'error', endT: Date.now() + 9000 }];
  await b.time.advance(4000);
  chain.window.document.dispatchEvent(new chain.window.Event('alpine:init'));
  chain.window.__loadReady('page'); await b.time.advance(2500);
  const l = chain.today().loads[0];
  assert.deepEqual([l.library, l.longest, l.waits.library], [{ files: 2, bytes: 'unknown', from: 'unknown' }, 'library', 3820]);
});

test('a load the reader left is kept with how long they waited, and one opened out of sight is not', async (t) => {
  const b = browser(t, 3), p = await b.boot(0, { resources: [appJs()] });
  await b.time.advance(12000);
  p.leave();
  const [load] = p.today().loads;
  assert.deepEqual([load.ms, load.longest, load.waits.left], [12000, 'library', 3000]);
  // Drawn, and still without its content.
  b.kept = {};
  const w = await b.boot(2);
  await b.time.advance(500);
  w.window.__loadReady('map');
  w.window.__loadPlace('map', () => w.window.document.body, { asked: true });
  await b.time.advance(7500);
  w.leave();
  assert.deepEqual([w.today().loads[0].waits.left, w.today().loads[0].longest], [7500, 'left']);
  b.kept = {};
  Object.defineProperty(b.all[1].window.document, 'hidden', { value: true });
  const q = await b.boot(1);
  await b.time.advance(4000);
  q.window.__loadReady('map');
  await b.time.advance(2500);
  assert.equal(q.today()?.loads.length ?? 0, 0);
});

test('a page that marks nothing is not taken for one the reader gave up on', async (t) => {
  const b = browser(t, 4);
  // The page as the reader leaves it, eight seconds in.
  const leftAt = async (i, html, paint = 240) => {
    b.kept = {};
    const p = await b.boot(i, { at: '/web-tools/pages/links.html', app: false }), { document: doc } = p.window;
    if (paint) p.window.__loadTiming.paint['largest-contentful-paint'] = paint;
    doc.dispatchEvent(new p.window.Event('alpine:init'));
    doc.body.innerHTML = html;
    await b.time.advance(8000);
    p.leave();
    return p.today().loads[0];
  };
  const read = await leftAt(0, '<main>the board</main><i class="loading" style="display: none"></i>');
  assert.deepEqual([read.ms, read.waits.painted, read.open, 'left' in read.waits], [240, 60, 8000, false], 'a board read for eight seconds was up at once');
  for (const [i, html, paint] of [[1, '<span class="loading loading-dots"></span>', 240], [2, '', 0]]) {
    const gone = await leftAt(i, html, paint);
    assert.deepEqual([gone.ms, gone.longest, 'open' in gone], [8000, 'left', false], 'and one left on its three dots, or on nothing, was given up on');
  }
  // Blank until Alpine starts, whatever was painted before.
  b.kept = {};
  const p = await b.boot(3, { at: '/web-tools/pages/links.html', app: false });
  p.window.__loadTiming.paint['largest-contentful-paint'] = 240;
  p.window.document.body.innerHTML = '<main x-data></main>';
  await b.time.advance(8000);
  p.leave();
  assert.equal(p.today().loads[0].longest, 'left');
});

test('a renderer that shows a page in a frame was not left waiting: the framed page keeps its own load', async (t) => {
  const b = browser(t, 2);
  for (const [i, paint] of [[0, 0], [1, 240]]) {
    b.kept = {};
    // pages/toss-render.html inside a view of the app: it starts no Alpine there.
    const p = await b.boot(i, { at: '/web-tools/pages/toss-render.html', app: false });
    if (paint) p.window.__loadTiming.paint['largest-contentful-paint'] = paint;
    p.window.document.body.innerHTML = '<div x-data="tossRender"></div><iframe></iframe>';
    await b.time.advance(90000);
    p.leave();
    assert.deepEqual((p.today()?.loads || []).filter((l) => l.ms > 1000), []);
  }
});

test('a page on no screen is no time anybody waited, though the browser never called it hidden', async (t) => {
  const b = browser(t, 5), here = (w) => () => w.document.body;
  // What a page says of its opening view, `ms` after it was asked for.
  const drawn = async (p, ms) => {
    await b.time.advance(ms);
    const { hidden } = p.window.__loadReady('map');
    await b.time.advance(2500);
    const load = Object.values(p.window.TrafficLog.stores().hours).at(-1).load;
    return { hidden, kept: p.today()?.loads.length ?? 0, counted: load.hidden, timed: load.drawn?.cold.map?.n ?? 0, load: !!p.window.__loadOf() };
  };
  const fine = { hidden: false, kept: 1, counted: 0, timed: 1, load: true }, unseen = { hidden: true, kept: 0, counted: 1, timed: 0, load: false };
  // Behind a locked screen no frame is drawn, and timers run on time.
  const noFrames = async (i, late = 0) => {
    b.kept = {};
    const p = await b.boot(i), { setTimeout: set } = p.window;
    p.window.requestAnimationFrame = () => 0;
    if (late) p.window.setTimeout = (fn, ms, ...a) => set(fn, ms + late, ...a);
    p.window.__loadPlace('map', here(p.window), { asked: true });
    return drawn(p, 20000);
  };
  assert.deepEqual(await noFrames(0), unseen);
  assert.deepEqual(await noFrames(1, 500), fine, 'a page too busy to draw is late with its timers too, and is waited for');
  // Shown again before the library ran, which Chrome tells and Safari does not.
  b.kept = {};
  assert.deepEqual(await drawn(await b.boot(2, { seen: [{ name: 'visible', startTime: 0 }, { name: 'hidden', startTime: 400 }, { name: 'visible', startTime: 9000 }] }), 9500), unseen);
  b.kept = {};
  assert.deepEqual(await drawn(await b.boot(3), 30 * 60000), unseen, 'and the clock alone says it past five minutes');
  b.kept = {};
  assert.deepEqual(await drawn(await b.boot(4), 4 * 60000), fine);
});

test('the Traffic pane\'s Live page lists the week, a failure once over its days', async (t) => {
  const { window } = makeWindow();
  const f = (o) => ({ where: 'kits/lists.js', why: 'lists/a.json is left out', message: 'GitHub Error 403 (Rem: 1)', count: 2, first: Date.now() - DAY, last: Date.now() - DAY, after: 5, views: ['map'], visits: { first: 2 }, ...o });
  const day = (o) => ({ failures: [], leftOut: 0, loads: [], openings: [], pages: [], ...o }), key = (n) => new Date(Date.now() - n * DAY).toLocaleDateString('sv');
  const week = { [key(1)]: day({ failures: [f()], leftOut: 3 }), [key(0)]: day({
    failures: [f({ message: 'GitHub Error 403 (Rem: 0)', count: 1, last: Date.now(), visits: { refresh: 1 } })],
    loads: [{ t: 5, page: 'web-tools/app/index.html', view: 'map', ms: 28485, waits: { 'first byte': 400, library: 21000, drawn: 7085 }, longest: 'library', on: { file: 'mehrlander.github.io app.js', ms: 20900 }, library: { from: 'network', bytes: 1200000 }, visit: 'again' }] }) };
  window.__keptDays = () => week;
  window.__trafficWantPage = 'live';
  await startAlpine(window, ['lib/kits/traffic-log.js', 'lib/alpineComponents/traffic-view.js']);
  const { el, done } = await mount(window, 'trafficView({ embedded: true })');
  const says = (sel) => [...el.querySelectorAll(sel)].map((r) => r.textContent.replace(/\s+/g, ' ').trim());
  await until(() => says('[data-week-failure]').length, 'the week');
  assert.equal(says('[data-week-failure]').length, 1);
  assert.match(says('[data-week-failure]')[0], /^lists\/a\.json is left out GitHub Error 403 \(Rem: 0\) .*3 times on 2 days · first visit 2, after a refresh · kits\/lists\.js · map$/);
  assert.match(says('[data-week-slow]')[0], /^28s page load longest: library 21s, mehrlander\.github\.io app\.js \(network\) .*a later visit · web-tools\/app\/index\.html$/);
  assert.ok(says('[data-part="group"]').includes('Failures, 7 days 1, and 3 not listed'));
  done();
});

test('device-record.py adds up two browsers\' days, and reads the files from before failures were kept', () => {
  const dir = scratch('device-record-'), f = { where: 'job', why: 'Read the lists', first: Date.UTC(2026, 11, 26, 9), last: Date.UTC(2026, 11, 26, 9), views: ['map'], visits: { first: 1 } };
  const file = (o) => ({ v: 2, browser: 'iPhone Safari', offset: 480, paint: {}, views: {}, failures: [], leftOut: 0, loads: [], openings: [], ...o });
  put(dir, {
    '2026-12-20/aaa.json': file({ failures: [{ ...f, why: 'too old', message: 'x', count: 1 }] }),
    '2026-12-25/aaa.json': { v: 1, browser: 'iPhone Safari', offset: 480, paint: { lcp: { n: 4, max: 28485 } }, views: { drawn: { map: { cold: { n: 3, max: 27922 } } } } },
    '2026-12-26/aaa.json': file({ failures: [{ ...f, message: 'left 12', count: 2 }], leftOut: 7,
      loads: [{ t: f.last, page: 'web-tools/app/index.html', view: 'map', visit: 'first', ms: 30000, waits: { library: 29000, code: 'unknown', drawn: 1000 }, longest: 'library', on: null, library: { from: 'network', bytes: 1258291 } }],
      openings: [{ t: f.last, page: 'web-tools/app/index.html', view: 'floor: prompts', outcome: 'content', ms: 4200, reads: 1, readMs: 3900, visit: 'first' }] }),
    '2026-12-26/bbb.json': file({ browser: 'Windows Chrome', failures: [{ ...f, message: 'left 3', count: 1, visits: { refresh: 1 } }] }),
    '2026-12-26/ccc.json': '{ cut short',
  });
  const run = (...args) => execFileSync('python3', [path.join(repoRoot, 'python/device-record.py'), '--store', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).replace(/ +/g, ' ');
  const out = run('--days', '2');
  assert.match(out, /^2026-12-25 to 2026-12-26: 3 files from 2 browsers; 1 in the earlier format/);
  assert.match(out, /30\.0 s page load, web-tools\/app\/index\.html \(map\), first visit\n 2026-12-26 01:00 iPhone Safari aaa\n longest: library 29\.0 s\n library 29\.0 s, code unknown, drawn 1\.0 s\n library: from the network, 1\.2 MB\n/);
  assert.match(out, /28\.5 s largest paint, worst of 4\n 2026-12-25 iPhone Safari aaa\n not recorded/);
  assert.match(out, /4\.2 s floor: prompts, first visit\n .*\n 1 read under way for 3\.9 s of it/);
  assert.match(out, /1 different ones; 7 more times/);
  assert.match(out, /1 day, 2 browsers, 3 times: Read the lists\n left \d+\n where: job; view: map; first visit 1, after a refresh 1; last 2026-12-26 01:00/);
  assert.doesNotMatch(out, /too old/);
});
