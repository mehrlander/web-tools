// alpineComponents/token-usage.js, the Token usage tab of the app's Activity row, mounted
// with the real Alpine over a stand-in for the session store: the listing
// of sessions/usage, each file with its git blob sha, and a blob by that
// sha. The extracts are the made-up ones usage-readings.test.mjs works by
// hand; here the question is what reaches the page: which files are read and
// when, what the list and each card draw from a reading, and what a tap does.
// A tap picks, sorts or marks where it stands, so every scroll the page could
// make and every link a click would follow is recorded below. jsdom has no
// layout, so a chart's host is given its width by hand, and a row's one line is
// read off its grid: as many cells as its narrow template has tracks.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { makeWindow, startAlpine, tick, until, repoRoot, withBase64 } from './bootstrap.mjs';

const DIR = path.join(repoRoot, 'node/test/fixtures/usage');
const ROOT = 'sessions/usage';
const blobSha = (text) => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest('hex');
// The newest session's last step is 09:45; this is fifteen minutes on.
const NOW = Date.parse('2026-11-04T10:00:00.000Z');

const { window, problems } = makeWindow({ html: '<!doctype html><html><body><div id="host" x-data="tokenUsage(window.__cfg)"></div></body></html>' });
window.eval(readFileSync(path.join(repoRoot, 'lib/vanilla-bundle.js'), 'utf8'));
window.Date.now = () => NOW;

// The store: record name -> the file's text. `calls` lists every read made.
const store = new Map(readdirSync(DIR).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -5), readFileSync(path.join(DIR, f), 'utf8')]));
const calls = [];
const broken = new Set();
const LIST = `git/trees/main:${ROOT}?recursive=1`;
let refused = null;
// The weekly limit's two files: the stretches and the account's snapshot.
const limitFiles = {
  'sessions/limit/stretches.json': readFileSync(path.join(repoRoot, 'node/test/fixtures/limit/stretches.json'), 'utf8'),
  'state/account-usage.json': JSON.stringify({ providers: [{ provider: 'claude', status: 'available', observedAt: '2026-11-12T08:00:00Z', windows: [{ id: 'seven_day', usedPercent: 93, resetsAt: '2026-11-15T00:00:00Z' }] }] }),
};
class FakeGH {
  async get(p) {
    calls.push(p);
    const text = limitFiles[p];
    if (!text) throw Object.assign(new Error('GitHub Error 404'), { status: 404 });
    return { text };
  }
  async req(p) {
    calls.push(p);
    if (p === LIST) {
      if (refused) throw refused;
      const file = (name) => ({ type: 'blob', path: `${name.slice(0, 4)}/${name.slice(5, 7)}/${name}.json`, sha: blobSha(store.get(name)), size: 1 });
      return { truncated: false, tree: [{ type: 'blob', path: 'README.md', sha: 'x' }, { type: 'tree', path: '2026' }, ...[...store.keys()].sort().map(file)] };
    }
    const sha = /^git\/blobs\/([0-9a-f]{40})$/.exec(p)?.[1];
    const name = [...store.keys()].find((n) => blobSha(store.get(n)) === sha);
    if (!name || broken.has(name)) throw Object.assign(new Error('GitHub Error 404'), { status: 404 });
    return { sha, encoding: 'base64', content: FakeGH.toBase64(store.get(name)) };
  }
}
window.GH = withBase64(FakeGH);
window.TOKEN = 'fixture';
window.gh = { load: async (p) => { throw new Error('the pane loaded ' + p + ', which the page already had'); } };
// The title-tip kit, as far as the pane calls it: what a tap asked it to open.
const tips = [];
window.TitleTip = { open: (el) => tips.push(el), close: () => tips.push(null) };
// Every way the page could move the reader. jsdom implements none of these, so
// each is a recorder: a scroll of any element or of the window, by method or
// by setting an offset.
const scrolls = [];
for (const m of ['scrollIntoView', 'scrollTo', 'scrollBy', 'scroll']) window.Element.prototype[m] = function () { scrolls.push(m); };
for (const m of ['scrollTo', 'scrollBy', 'scroll']) window[m] = () => { scrolls.push('window.' + m); };
for (const k of ['scrollTop', 'scrollLeft']) Object.defineProperty(window.Element.prototype, k, { configurable: true, get() { return 0; }, set() { scrolls.push(k); } });
// The two ways out the app offers a row: a summary opened in the Compactions
// tab, and a session opened by the shell on this event.
const opened = [];
const sessions = [];
window.document.addEventListener('web-tools:open-session', (e) => sessions.push(JSON.parse(JSON.stringify(e.detail))));
window.__cfg = {
  label: (short) => (short === 'aaaa0001' ? 'A titled session' : ''),
  sessionHref: (short) => '?view=sessions&item=' + short,
  compactionHref: (name) => '?view=compactions&item=' + name,
  openCompaction: (name) => opened.push(name),
  shown: () => true,
};
const run = (rel) => new window.Function('window', readFileSync(path.join(repoRoot, rel), 'utf8'))(window);
run('lib/kits/panel-tip.js');
run('lib/kits/session-usage.js');
run('lib/kits/dated-store.js');
run('lib/kits/user-calls.js');
run('lib/kits/usage-chart.js');
run('lib/kits/usage-readings.js');
run('lib/kits/limit-rates.js');
run('lib/kits/traffic.js');
run('lib/kits/swipe-deck.js');
run('lib/kits/drag-splitter.js');
run('lib/kits/linked-swiper.js');

// This browser's kept copies, by sha: jsdom has no IndexedDB, so the store is a Map.
const keptTexts = window.UserCalls.shaStore('web-tools-usage').map;
const noted = [];
window.__note = (e, about) => noted.push(about.why);
const Alpine = await startAlpine(window, ['lib/alpineComponents/token-usage.js']);
const host = window.document.getElementById('host');
const data = Alpine.$data(host);
const settle = async () => { for (let i = 0; i < 8; i++) await tick(2); };
await until(() => !data.loading && data.r, 'the first reading');
await settle();
const $ = (sel) => host.querySelector(sel);
const $$ = (sel) => [...host.querySelectorAll(sel)];
const text = (el) => el.textContent.replace(/\s+/g, ' ').trim();
const widths = (el) => [...el.querySelectorAll('[data-usage-part]')].map((x) => +x.style.width.replace('%', ''));
const blobs = () => calls.filter((c) => c.startsWith('git/blobs/'));
// The page shows an instant as a date in the reader's zone, so what it should
// say for one is worked out here in the runner's own zone and language. A
// session's day is shown as its record writes it, in any zone.
const localDay = (iso, zone) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric', ...zone });
const dayOf = (day) => localDay(day, { timeZone: 'UTC' });
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// The pane keeps a clock running for Continue; without this the file never ends.
test.after(() => { data.destroy(); window.close(); });
const show = async (key) => {
  $(`[data-at="usage-tab-${key}"]`).click();
  // x-show reveals the pane an animation frame after the tab changes.
  await until(() => $(`[data-at="usage-${key}"]`).style.display === '', `the ${key} pane`);
  await settle();
};
// A link a click would follow: one on an `a[href]` that nothing prevented.
// jsdom cannot follow a link, so the page takes the click once the pane has
// had it.
const followed = [];
window.document.addEventListener('click', (e) => {
  const a = e.target instanceof window.Element ? e.target.closest('a[href]') : null;
  if (a && !e.defaultPrevented) { followed.push(a.getAttribute('href')); e.preventDefault(); }
});
const tap = (el, init = {}) => { const e = new window.MouseEvent('click', { bubbles: true, cancelable: true, ...init }); el.dispatchEvent(e); return e; };
const over = (el) => el.dispatchEvent(new window.Event('pointerover', { bubbles: true }));
// What the reader would have been moved by since the last call: scrolls, links
// followed, sessions and summaries opened.
const here = window.location.href;
const moved = () => {
  const m = [...scrolls.map((x) => 'scroll ' + x), ...followed.map((x) => 'link ' + x), ...sessions.map((x) => 'session ' + x.id),
             ...opened.map((x) => 'summary ' + x), ...(window.location.href === here ? [] : ['address ' + window.location.href])];
  scrolls.length = followed.length = sessions.length = opened.length = 0;
  return m;
};
// Everything in a row a tap can land on, the row itself included, but its way out.
const tappable = (row) => [row, ...row.querySelectorAll('*')].filter((x) => !x.closest('[data-usage-out]'));
// A row is one line where it has as many cells as its narrow grid has tracks:
// a cell that only a wider pane shows is `hidden` here.
const tracks = (el) => /(?:^|\s)grid-cols-\[([^\]]+)\]/.exec(el.className)[1].split('_').length;
const cells = (el) => [...el.children].filter((x) => x.tagName !== 'TEMPLATE' && !/(?:^|\s)hidden(?:\s|$)/.test(x.className));

test('the first visit lists the store in one call, reads each file once, as a blob by its sha, and the weekly limit', () => {
  assert.deepEqual(calls.filter((c) => !c.startsWith('git/blobs/')), [LIST, ...Object.keys(limitFiles)], 'and the weekly limit\'s two files');
  assert.equal(blobs().length, 5);
  assert.deepEqual(blobs().sort(), [...store.keys()].map((n) => 'git/blobs/' + blobSha(store.get(n))).sort());
  assert.equal(data.loading, false);
  assert.equal(data.error, '');
  assert.deepEqual([...keptTexts.keys()].sort(), [...store.values()].map(blobSha).sort(), 'each read file is kept in this browser under its sha');
  assert.match(text($('[data-usage]')), new RegExp('4 sessions · ' + rx(dayOf('2026-11-01') + ' → ' + localDay('2026-11-04T09:45:00.000Z'))));
  assert.equal(data.store, 'mehrlander/web-tools-private');
  assert.deepEqual(problems, [], 'mounting is quiet');
});

const rows = () => $$('[data-tus]');
const ids = () => rows().map((x) => x.getAttribute('data-tus').slice(11));
const card = (id = data.sel) => $(`[data-usage-card="${id}"]`);
const row = (short) => rows().find((x) => x.getAttribute('data-tus').endsWith(short));
const press = async (sel) => { $(sel).click(); await settle(); };

test('two tabs, Sessions open: a week in percent of the limit first, and each pane a look anchor its tab opens', () => {
  const tabs = $$('[data-slot="frame:subtabs"] [role="tab"]');
  assert.deepEqual(tabs.map(text), ['Sessions', 'Rates']);
  assert.deepEqual(tabs.map((t) => t.getAttribute('aria-selected')), ['true', 'false']);
  for (const key of ['sessions', 'rates']) {
    const pane = $(`[data-at="usage-${key}"]`);
    assert.ok($(`[data-at="${pane.getAttribute('data-at-open')}"]`), key + ': its opener is on the page');
    assert.equal(pane.style.display === 'none', key !== 'sessions', key + ' shown');
  }
  assert.equal($('[data-at="usage-days-7"]').getAttribute('aria-pressed'), 'true');
  assert.equal($('[data-at="usage-unit-week"]').getAttribute('aria-pressed'), 'true');
  assert.equal(rows().length, 4, 'every session together, then the three priced ones of that week');
  assert.match(text(rows()[0]), /^All sessions [\d.]+%$/);
});

test('the unit: percent is dollars over the rate fitted to the limit, and $ is what was worked out from the tokens', async () => {
  await press('[data-at="usage-days-all"]');
  const { per } = window.LimitRates.fold(data.limit);
  const week = data.r.spend.total;
  await press('[data-at="usage-unit-usd"]');
  assert.ok(Math.abs(data.r.spend.total - 40.604) < 1e-9);
  const t = Date.parse('2026-11-02T00:00:00Z');
  const [opus, fable] = [per('claude-opus-5-5', t), per('claude-fable-5-2', t)];
  const byModel = data.r.sessions.reduce((a, s) => a + s.cost / (s.short === 'bbbb0002' ? fable : opus), 0);
  assert.ok(Math.abs(week - byModel) < 1e-9, 'each model at its own rate');
  assert.deepEqual([data.week(0), data.week(0.001), data.week(0.25), data.week(4.25), data.week(55.4)], ['0%', '<0.01%', '0.25%', '4.3%', '55%'].map((x, i) => (i === 3 ? (4.25).toFixed(1) + '%' : x)));
  assert.deepEqual([data.dollars(14961), data.dollars(5481), data.dollars(941.2)], ['$15k', '$5.5k', '$941']);
});

test('the list: all together, then a one-line row per session with its split, dearest first', () => {
  assert.deepEqual(ids(), ['', 'bbbb0002', 'aaaa0001', 'cccc0003', 'eeee0005'], 'the unpriced session has no row');
  assert.match(text(rows()[0]), /^All sessions \$40\.60$/);
  assert.match(text(row('aaaa0001')), new RegExp('^' + rx(dayOf('2026-11-01')) + ' A titled session \\$11\\.10$'), 'named by the sessions index');
  assert.match(text(row('bbbb0002')), /A made-up session on the dearer model.* \$26\.28$/, 'else by what it was first asked');
  assert.match(text(row('eeee0005')), / eeee0005 \$1\.50$/, 'else by its short id');
  for (const x of rows()) {
    assert.ok(Math.abs(widths(x).reduce((a, b) => a + b, 0) - 100) < 0.05, 'each bar is that row\'s own split');
    assert.equal(cells(x).length, tracks(x), 'one line');
    assert.equal(x.querySelector('a'), null, 'and no way off the page');
  }
  assert.deepEqual(rows().filter((x) => x.querySelector('[data-usage-warm]')).map((x) => x.getAttribute('data-tus').slice(11)), ['bbbb0002'], 'only a warm session is marked');
  assert.equal(row('bbbb0002').querySelector('[data-usage-warm]').getAttribute('data-title-tip'), 'Cache warm for 45 min: next message $0.10, then $8.00');
});

test('the strip over the list is its legend and its order: a part sorts, shows its figure and fades the rest', async () => {
  const sorts = $$('[data-usage-sort]');
  assert.deepEqual(sorts.map(text), ['Reads', 'Re-loads', 'Writes', 'Output', 'Helpers', 'Next message', 'Total']);
  const faded = (key) => $$(`[data-usage-part="${key}"]`).map((x) => x.classList.contains('opacity-25'));
  await press('[data-usage-sort="read"]');
  assert.match(text(rows()[0]), /\$7\.10$/, 'all of it, of that part');
  const figs = rows().slice(1).map((x) => +/\$([\d.]+)$/.exec(text(x))[1]);
  assert.deepEqual(figs, [...figs].sort((a, b) => b - a), 'dearest in that part first');
  assert.ok(faded('read').every((x) => !x) && faded('write').every(Boolean), 'the part stands out wherever it is drawn');
  over($('[data-usage-sort="reload"] [data-usage-part]'));
  assert.ok(faded('reload').every((x) => !x) && faded('read').every(Boolean), 'pointing at another shows that one');
  $('[data-usage]').dispatchEvent(new window.Event('pointerleave'));
  assert.ok(faded('read').every((x) => !x), 'and leaving returns');
  await press('[data-usage-sort="read"]');
  assert.equal(data.sort, 'cost', 'a second tap goes back to the whole');
  assert.equal($$('.opacity-25').length, 0);
  tap(card().querySelector('[data-usage-split] [data-usage-part="reload"]')); await settle();
  assert.equal(data.sort, 'reload', 'a card\'s split sorts too');
  await press('[data-usage-sort="next"]');
  assert.deepEqual(ids().slice(1), ['aaaa0001', 'cccc0003', 'eeee0005', 'bbbb0002', 'dddd0004'], 'by what the next message costs, the unpriced last');
  assert.match(text(row('dddd0004')), /no price$/);
  await press('[data-usage-sort="cost"]');
});

test('the card of all the sessions: the split, each day, re-loads, calls and compactions', () => {
  const c = card('*');
  assert.deepEqual([...c.querySelector('[data-usage-split]').children].map(text), ['$7.10', '$13.28', '$14.80', '$5.42', ''], 'each part with room carries its figure');
  assert.match(text(c.querySelector('[data-usage-facts]')), /^\$40\.60 7 prompts 111 calls$/);
  assert.match(text(c), /No price: claude-haiku-4-5 \(1 session\)/);
  assert.match(text(c.querySelector('[data-usage-next]')), /Next message 1 warm session · 4 lapsed/);
  assert.deepEqual([...c.querySelectorAll('[data-usage-ender]')].map(text), ['Session 1 2 h $6.40', 'Owner 1 2 h $2.00', 'PR 1 5 h $2.00', 'Task 1 1.5 h $1.28', 'Unlisted 1 $1.60']);
  assert.deepEqual([...c.querySelectorAll('[data-usage-bin]')].map(text), ['1 14% 1 1.0% 1', '2-3 29% 2 4.8% 5', '4-7 29% 2 8.6% 9', '16-31 14% 1 19% 20', '64+ 14% 1 67% 70']);
  assert.match(text(c.querySelector('[data-usage-compactions]')), /^4 compactions ≈ \$19\.28 ?saved \$15\.50 ?1 \/ 2 paid back · break-even ≈ 8 calls/);
  assert.equal(c.querySelector('[data-usage-compaction]'), null, 'a dot each, and no row');
  const days = data.daily();
  assert.ok(Math.abs(days.reduce((a, d) => a + Object.values(d.parts).reduce((x, y) => x + y, 0), 0) - 40.604) < 1e-9, 'the days add up to the whole');
  assert.equal(new Set(days.map((d) => d.day)).size, days.length);
});

test('a tap on a row opens its card beside the list and goes nowhere', async () => {
  moved();
  tap(row('aaaa0001').querySelector('span')); await settle();
  assert.equal(data.sel, '2026-11-01-aaaa0001');
  assert.equal(row('aaaa0001').getAttribute('aria-selected'), 'true');
  assert.deepEqual(moved().filter((x) => !/^scroll scroll(To|Left|Top)?$/.test(x)), [], 'only the strip of cards moves');
  const c = card();
  assert.deepEqual([...c.querySelectorAll('[data-usage-split] > *')].map((x) => x.getAttribute('data-title-tip').split(' · ')[0]), ['Reads $2.60', 'Re-loads $2.00', 'Writes $5.20', 'Output $1.30', 'Helpers $0.00']);
  assert.match(text(c.querySelector('[data-usage-facts]')), /^\$11\.10 3 prompts 24 calls$/);
  assert.match(text(c.querySelector('[data-usage-next]')), /Next message \$3\.20 · idle 2d$/);
  assert.deepEqual([...c.querySelectorAll('[data-usage-ender]')].map(text), ['Owner 1 2 h $2.00']);
  const comp = c.querySelector('[data-usage-compaction]');
  assert.match(text(comp), /800k → 100k 100 \$1\.16 \$14\.00$/);
  assert.equal(comp.querySelector('a').getAttribute('href'), '?view=compactions&item=2026-11-01-aaaa0001-20261101T104500Z');
});

test('the ways out: a session\'s arrow to its Cost tab, a compaction\'s to its summary', async () => {
  const head = $('[data-ls="head"]');
  assert.match(text(head), /^A titled session/);
  const out = head.querySelector('a[data-usage-out]');
  assert.equal(out.getAttribute('href'), '?view=sessions&item=aaaa0001&itemtab=cost');
  moved();
  tap(out);
  assert.deepEqual(sessions, [{ id: 'aaaa0001', day: '2026-11-01', pane: 'cost' }]);
  assert.deepEqual(moved(), ['session aaaa0001']);
  tap(out, { ctrlKey: true });
  assert.deepEqual(moved(), ['link ?view=sessions&item=aaaa0001&itemtab=cost'], 'a modified click is the browser\'s');
  tap(card().querySelector('[data-usage-compaction] a'));
  assert.deepEqual(moved(), ['summary 2026-11-01-aaaa0001-20261101T104500Z']);
});

test('a card\'s charts: one session\'s prompts and compactions; all the sessions\' days and a dot per compaction that opens its session', async () => {
  const sized = (host) => { Object.defineProperty(host, 'clientWidth', { value: 600, configurable: true }); data.chart(host); return host; };
  const chart = sized(card().querySelector('[data-usage-draw="session"]'));
  assert.equal(chart.querySelectorAll('rect[data-k]').length, 4, 'a hit area a prompt');
  moved();
  tap(chart.querySelector('[data-cost-compaction]'));
  assert.deepEqual(moved(), ['summary 2026-11-01-aaaa0001-20261101T104500Z'], 'its mark is a way to the summary');
  tap(rows()[0]); await settle();
  const all = card('*');
  const days = sized(all.querySelector('[data-usage-draw="days"]'));
  assert.equal(days.querySelectorAll('[data-usage-day]').length, data.daily().length);
  const plot = sized(all.querySelector('[data-usage-draw="scatter"]'));
  const dots = [...plot.querySelectorAll('[data-usage-dot]')];
  assert.deepEqual(dots.map((d) => d.getAttribute('data-usage-dot')).sort(), ['2026-11-01-aaaa0001-20261101T104500Z', '2026-11-02-bbbb0002-20261103T150000Z', '2026-11-02-bbbb0002-20261104T094400Z'], 'those whose calls are counted');
  const dot = dots.find((d) => d.getAttribute('data-usage-dot').includes('aaaa0001'));
  assert.equal(dot.getAttribute('data-title-tip-lead'), 'A titled session');
  assert.equal(dot.getAttribute('data-title-tip'), localDay('2026-11-01T10:45:00.000Z') + ' · 800k → 100k · 100 calls · cost ≈ $1.16 · saved $14.00');
  assert.ok(plot.querySelector('[data-usage-even]'), 'over the break-even curve');
  tap(dot); await settle();
  assert.equal(data.sel, '2026-11-01-aaaa0001');
  assert.ok(card());
  tap(rows()[0]); await settle();
});

test('the clock: a warm session read again later has lapsed, and the open card stays', async () => {
  tap(row('bbbb0002')); await settle();
  assert.match(text(card().querySelector('[data-usage-next]')), /\$0\.10 · 45 min → \$8\.00$/);
  window.Date.now = () => NOW + 50 * 60000;
  data.refold(); await settle();
  assert.equal(data.sel, '2026-11-02-bbbb0002');
  assert.equal($('[data-usage-warm]'), null);
  assert.match(text(card().querySelector('[data-usage-next]')), /\$8\.00 · idle 1h$/);
  window.Date.now = () => NOW;
  data.refold(); await settle();
  tap(rows()[0]); await settle();
});

test('the first read reports in the line the count then takes', () => {
  const was = [data.done, data.of];
  data.of = 198;
  assert.equal(new Set([0, 7, 42, 198].map((n) => { data.done = n; return data.progress.length; })).size, 1, 'padded, so the line does not creep');
  data.of = 0;
  assert.equal(data.progress, 'Listing sessions');
  [data.done, data.of] = was;
});

test('a period that spans a reset says how many weekly limits it drew on', async () => {
  const was = [data.limit, data.days, data.unit];
  data.days = 7; data.unit = 'week';
  const at = (d, percent) => ({ at: new Date(data.r.now - d * 864e5).toISOString(), percent });
  const count = (...readings) => { data.limit = { ...was[0], readings }; return data.limits(); };
  assert.equal(count(at(9, 80), at(6, 41), at(5, 63), at(4, 3), at(3, 63), at(2, 0), at(1, 90)), 3, 'a fall from before the period is not known to be in it');
  assert.equal(count(at(9, 10), at(1, 30)), 1);
  assert.equal(count(at(3, 60), at(1, 0)), 0, 'readings that begin inside the period cannot say');
  count(at(9, 10), at(3, 60), at(1, 0));
  assert.match(data.cardHtml('*'), /across 2 weekly limits/);
  [data.limit, data.days, data.unit] = was; await settle();
});

test('Current: since the limit last reset, beside what Claude reports; seven days where no reset is known', async () => {
  const was = [data.limit, data.live, data.days, data.unit], chip = $('[data-at="usage-days-now"]');
  assert.equal(chip.style.display, 'none', 'no reset is known in the last week');
  const now = NOW, day = 864e5, at = (d, percent) => ({ at: new Date(now - d * day).toISOString(), percent });
  data.limit = { ...was[0], readings: [at(9, 10), at(3, 60)] };
  data.live = { percent: 42.4, at: now, resets: now + 5 * day };
  await settle();
  await until(() => chip.style.display !== 'none', 'the Current chip');
  await press('[data-at="usage-days-now"]');
  assert.equal(data.since(), now - 2 * day, 'a week before the next reset');
  assert.equal(data.r.sessions.length, 3);
  data.unit = 'week';
  assert.match(data.cardHtml('*'), /Claude reports 42%/);
  assert.doesNotMatch(data.cardHtml('*'), /weekly limits/);
  data.limit = { ...was[0], readings: [at(9, 10), at(3, 60), at(1, 0)] };
  assert.equal(data.since(), now - day, 'an extra reset since then');
  data.live = { percent: 90, at: now - day, resets: now - day / 2 };
  assert.equal(data.since(), now - day / 2, 'a snapshot from before the reset still dates it');
  data.live = null; data.limit = { ...was[0], readings: [] };
  assert.deepEqual([data.chosen, data.since()], [7, now - 7 * day]);
  [data.limit, data.live, data.days, data.unit] = was; data.refold(); await settle();
});

test('the period narrows every figure', async () => {
  const total = data.r.spend.total;
  await press('[data-at="usage-days-7"]');
  assert.equal(data.r.sessions.length, 4, 'the session of Oct 20 is out');
  assert.ok(data.r.spend.total < total);
  assert.equal(rows().length, 4);
  await press('[data-at="usage-days-all"]');
  assert.equal(data.r.spend.total, total);
});

test('reading again fetches only what changed, and forgets a file the store dropped', async () => {
  calls.length = 0;
  const changed = JSON.parse(store.get('2026-11-03-eeee0005'));
  changed.unowned.models['claude-opus-5-5'].output = 501000;
  store.set('2026-11-03-eeee0005', JSON.stringify(changed));
  store.delete('2026-10-20-cccc0003');
  await data.refresh();
  await settle();
  assert.deepEqual(blobs(), ['git/blobs/' + blobSha(store.get('2026-11-03-eeee0005'))], 'one changed file, one read');
  assert.deepEqual([...keptTexts.keys()].sort(), [...store.values()].map(blobSha).sort(), 'the dropped file and the older copy leave this browser too');
  assert.deepEqual(ids().slice(1), ['bbbb0002', 'eeee0005', 'aaaa0001']);
  assert.match(text(rows()[2]), /\$11\.50$/, 'ten dollars of output more');
  assert.match(text($('[data-usage]')), new RegExp('4 sessions · ' + rx(dayOf('2026-11-01') + ' → ' + localDay('2026-11-04T09:45:00.000Z'))));
});

test('a copy this browser kept under the listed sha is not read again', async () => {
  window.TokenUsage.EXTRACTS.clear();
  calls.length = 0;
  await data.refresh();
  await settle();
  assert.deepEqual(blobs(), [], 'four files, all kept');
  assert.equal(rows().length - 1, 3);
});

test('one file that cannot be read is left out and said so; the rest still draw', async () => {
  window.TokenUsage.EXTRACTS.clear();
  keptTexts.clear(); noted.length = 0;
  broken.add('2026-11-01-aaaa0001');
  await data.refresh();
  await settle();
  assert.equal(data.missed, 1);
  assert.equal(data.error, '');
  assert.match(text($('[data-usage]')), /1 file unread, left out/);
  assert.deepEqual(noted, ['the usage of 2026-11-01-aaaa0001 is not up to date']);
  assert.equal(rows().length - 1, 2);
  broken.clear();
  await data.refresh();
  await settle();
  assert.equal(data.missed, 0);
  assert.equal(rows().length - 1, 3);
});

test('a changed file that cannot be read stays as it was last read, and is said to', async () => {
  const name = '2026-11-03-eeee0005', was = store.get(name), said = () => text(row('eeee0005')), before = said();
  store.set(name, was.replace('501000', '9501000')); broken.add(name);
  await data.refresh(); await settle();
  assert.match(text($('[data-usage-unread]')), /^1 file unread, shown as last read$/);
  assert.equal(said(), before);
  store.set(name, was); broken.clear();
  await data.refresh(); await settle();
});

test('reading again after a mark leaves nothing faded, and a client of this pane is not left on the shell', async () => {
  over($('[data-usage-part="read"]')); assert.ok($$('.opacity-25').length);
  data.refresh();
  await until(() => !data.loading, 'the reading'); await settle();
  assert.equal($$('.opacity-25').length, 0);
  assert.deepEqual(Object.keys(data).filter((k) => k.startsWith('_') || k === 'gh'), []);
});

test('a listing that fails is the pane\'s error, with what was drawn left in place', async () => {
  refused = new Error('GitHub Error 404: Not Found');
  await data.refresh();
  await settle();
  assert.equal(data.error, 'sessions/usage: GitHub Error 404: Not Found');
  assert.equal(data.loading, false);
  assert.equal(rows().length - 1, 3);
  refused = null;
  await data.refresh();
  await settle();
  assert.equal(data.error, '');
});

test('without a token nothing is read, and the pane says where usage comes from', async () => {
  window.TokenUsage.EXTRACTS.clear();
  data.r = null;
  window.TOKEN = '';
  calls.length = 0;
  await data.refresh();
  await settle();
  assert.deepEqual(calls, []);
  assert.equal(data.r, null);
  const note = [...host.querySelectorAll('p')].find((p) => /private registry/.test(p.textContent));
  // The note was hidden while a token was set; x-show reveals it a frame
  // after the token clears, which settle()'s count of turns can beat.
  await until(() => note.style.display !== 'none', 'the no-token note');
  assert.notEqual(note.style.display, 'none');
  window.TOKEN = 'fixture';
  assert.deepEqual(problems, [], 'no expression failed along the way');
});

// Run apart, each under its own TZ: a date on the page is the reader's local
// date for an instant, and the day a record writes for a session's day.
test('an instant is shown as the reader\'s local date, a session\'s day as written, in any zone', () => {
  const file = path.join(repoRoot, 'lib/alpineComponents/token-usage.js');
  const script = `const w = {}; new Function('window', 'document', require('fs').readFileSync(${JSON.stringify(file)}, 'utf8'))(w, { addEventListener() {} });`
    + `console.log(JSON.stringify(['2026-11-03', '2026-11-03T15:00:00.000Z', '2026-11-01T10:45:00.000Z'].map(w.TokenUsage.day)));`;
  const days = (tz) => JSON.parse(execFileSync(process.execPath, ['-e', script], { env: { ...process.env, TZ: tz, LC_ALL: 'en_US.UTF-8' }, encoding: 'utf8' }));
  assert.deepEqual(days('UTC'), ['Nov 3', 'Nov 3', 'Nov 1']);
  assert.deepEqual(days('Asia/Tokyo'), ['Nov 3', 'Nov 4', 'Nov 1'], 'nine hours ahead, the afternoon instant is already the next day');
  assert.deepEqual(days('Pacific/Pago_Pago'), ['Nov 3', 'Nov 3', 'Oct 31'], 'eleven hours behind, the morning instant is still the day before');
  assert.equal(window.TokenUsage.day('2026-11-03T15:00:00.000Z'), localDay('2026-11-03T15:00:00.000Z'), 'and in this runner\'s own zone');
});

test('Rates: a graph over the cards of its weeks, a day or stretch worked through, and what a figure rests on', async () => {
  await data.refresh(); await settle();
  const reads = () => calls.filter((c) => c in limitFiles).length;
  const shown = (id) => $(`[data-limit-card="${id}"]`), pop = () => window.document.querySelector('[data-limit-source]');
  await show('rates');
  await until(() => $('[data-limit-row]'), 'the weeks');
  const n = reads();
  await show('sessions'); await show('rates');
  assert.equal(reads(), n, 'opening it reads nothing');
  assert.equal($('[data-slot="frame:period"]').style.display, 'none', 'no period to choose: the rates come from every reading');
  const rows = $$('[data-limit-row]');
  assert.equal(rows.at(-1).getAttribute('aria-selected'), 'true', 'the newest week is open');
  tap(rows[0]); await settle();
  const week = rows.at(-1).getAttribute('data-limit-row');
  tap(rows.at(-1)); await settle();
  await until(() => shown(week), "the week's card");
  moved();
  const sheet = () => shown(week).querySelector('[data-limit-sheet]');
  assert.equal(sheet().getAttribute('data-limit-sheet'), week, 'the whole week first');
  const stretch = () => shown(week).querySelector('[data-limit-stretch="2026-11-10T00:00:00Z"]');
  tap(stretch()); await settle();
  assert.equal(sheet().getAttribute('data-limit-sheet'), '2026-11-10T00:00:00Z');
  assert.match(text(sheet()), /Calculated\s*30%\s*Reported\s*30%/);
  const mark = () => sheet().querySelector('[data-limit-tip="calc"]');
  tap(mark()); assert.match(text(pop()), /^Calculated .*Tokens used.*at API prices.*of a full week.*A full week/);
  tap(mark()); assert.equal(pop(), null, 'a second tap closes it');
  tap(sheet().querySelector('[data-limit-tip="read"]')); assert.match(text(pop()), /^Reported .*Used between/);
  await show('sessions'); assert.equal(pop(), null, 'and leaving the tab closes it');
  await show('rates');
  tap(sheet().querySelector('[data-limit-basis="plan"]'));
  assert.equal(sheet().getAttribute('data-limit-sheet'), '2026-11-10T00:00:00Z', 'the other dollars keep the stretch');
  assert.equal(sheet().querySelector('[data-limit-basis="plan"]').getAttribute('aria-pressed'), 'true');
  assert.match(text(sheet()), /of \$46.*Calculated\s*30%/);
  tap(stretch()); await settle();
  assert.equal(sheet().getAttribute('data-limit-sheet'), week, 'a second tap goes back to the week');
  assert.deepEqual(moved(), [], 'no tap in the card goes anywhere');
  const pressed = () => $$('[data-limit-day][aria-pressed="true"]').map((el) => el.getAttribute('data-limit-day'));
  const day = $$('[data-limit-day]')[0], id = day.getAttribute('data-limit-day');
  tap(day); await settle();
  assert.deepEqual(pressed(), [id]);
  assert.ok($(`[data-limit-card="${data.limitSel}"] [data-limit-sheet="${id}"]`), 'a day opens in the card of its own week');
  tap($(`[data-limit-sheet="${id}"] [data-limit-stretch=""]`)); await settle();
  assert.deepEqual(pressed(), [], 'its x goes back to the week');
});

test('Rates: a file that cannot be read is said to, and the other readings stay', async () => {
  const kept = limitFiles['sessions/limit/stretches.json'];
  delete limitFiles['sessions/limit/stretches.json'];
  await data.readLimit(); await settle();
  assert.match(text($('[data-limit-error]')), /sessions\/limit\/stretches\.json: GitHub Error 404/);
  limitFiles['sessions/limit/stretches.json'] = kept;
  await data.readLimit(); await settle();
  await show('sessions');
  assert.equal(data.limitError, '');
  assert.equal(data.error, '');
});
