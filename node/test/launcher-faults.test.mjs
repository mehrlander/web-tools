// Faults a reader met in the launcher: a tossed page no tool could aim at until
// the sidebar had opened, a panel whose ring read less than it shows, and
// failures nobody was told of. Each kit's own page is another file's.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, until, withTraffic } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const HUB = 'mehrlander/web-tools';
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://mehrlander.github.io/web-tools/app/' });
withTraffic(window);
await startAlpine(window, ['lib/kits/csv.js', 'lib/kits/repo-address.js', 'lib/alpineComponents/fab.js']);
const FAB = `<div x-data="fab()" data-repo="${HUB}" data-path="app/index.html"></div>`;
let d, done, notes;
beforeEach(async () => {
  notes = []; window.__note = (e, o) => notes.push(o.why);
  window.GH = fakeGH().GH;
  ({ data: d, done } = await mount(window, FAB));
});
afterEach(() => { done(); delete window.__tossFrame; delete window.gh; window.localStorage.clear(); });

// A page inside the renderer's frame, as this window sees it.
const tossed = (extra = {}) => {
  const doc = window.document.implementation.createHTMLDocument('tossed');
  doc.body.innerHTML = '<p>The tossed page.</p>';
  const w = { document: doc, performance: { timeOrigin: 5, getEntriesByType: () => [] }, ...extra };
  window.__tossFrame = { contentWindow: w, contentDocument: doc };
  d.viaToss = true;
  return w;
};

test('the tossed page is in reach before the sidebar has been opened', () => {
  const w = tossed();
  assert.equal(d.subjectReached, false);
  assert.equal(d._subjectWin(), w);
  window.__tossFrame = { get contentWindow() { throw new Error('cross-origin'); } };
  assert.equal(d._subjectWin(), window, 'a frame it may not read leaves this page');
});

test('the header\'s ring reads the page shown and the one docked beside it, and the timer only those it keeps', () => {
  const read = [];
  for (const key of ['matters', 'standing']) d.floorParts[key] = { refresh: (auto) => read.push(key + (auto ? ' timer' : '')), busy: () => false };
  d.loadRecent = () => read.push('recent');
  d.bottom = 'matters'; d.floorDock = 'standing';
  d.floorRefresh();
  assert.deepEqual(read.splice(0), ['recent', 'matters', 'standing']);
  d.floorRefresh(true);
  assert.deepEqual(read, ['standing timer']);
});

test('the launcher stands clear of the panel after the window turns', () => {
  const was = window.innerHeight;
  d.bottom = 'new'; d.bottomPct = 50;
  window.innerHeight = 800; window.dispatchEvent(new window.Event('resize'));
  assert.equal(d.launchLift, 400);
  window.innerHeight = 400; window.dispatchEvent(new window.Event('resize'));
  assert.equal(d.launchLift, 200);
  window.innerHeight = was;
});

test('leaving the page ends the trail of a tap, so the next page reports no crash', () => {
  d._crumb('toggle:enter');
  assert.ok(window.localStorage.getItem('fab:step'));
  window.dispatchEvent(new window.Event('pagehide'));
  assert.equal(window.localStorage.getItem('fab:step'), null);
});

test('a trail is taken at boot, so a tap just after it is not reported as an earlier one', async () => {
  window.localStorage.setItem('fab:step', JSON.stringify({ steps: [{ stage: 'open' }], at: 1 }));
  const other = await mount(window, FAB);
  assert.equal(window.localStorage.getItem('fab:step'), null);
  // The trail's report has no page-report kit here to file it, and says so.
  await until(() => notes.includes('An unfinished tap was found and not reported'), 'the end of its report');
  other.done();
});

test('a page two folders deep finds the site\'s root', () => {
  const at = (page, own) => { window.history.replaceState(null, '', page); d.shellPath = own; return d._siteRoot(); };
  try {
    assert.equal(at('/web-tools/pages/demos/a.html', 'pages/demos/a.html'), 'https://mehrlander.github.io/web-tools/');
    assert.equal(at('/web-tools/pages/a.html', 'pages/a.html'), 'https://mehrlander.github.io/web-tools/');
    assert.equal(at('/web-tools/app/', 'app/index.html'), 'https://mehrlander.github.io/web-tools/');
  } finally { window.history.replaceState(null, '', '/web-tools/app/'); }
});

test('a launcher in a frame leaves by the renderer\'s handle', () => {
  const left = [];
  const outer = { __tossLeave: (u) => left.push(u), location: { set href(v) { throw new Error('sandbox'); } } };
  const go = new Function('window', 'location', 'return ' + 'function ' + d._go.toString().replace(/^function\s*|^_go/, ''));
  go({ top: outer, self: {} }, { href: 'blob:x' })('https://x.test/');
  assert.deepEqual(left, ['https://x.test/']);
});

test('a walkthrough whose kit does not load says so over the launcher, since the sidebar is shut', async () => {
  d._declaredWalks = () => ({ tour: [{ at: 'x' }] });
  d._lookIn = async () => null;
  await d.startWalk('tour');
  assert.match(d.doorNote, /did not load/);
});

test('a kit that does not load is noted by its name, and asked for again', async () => {
  let asked = 0;
  window.gh = { load: async (p, o) => { asked++; assert.equal(o.retry, true); throw new Error('dropped'); } };
  await assert.rejects(d._need('kits/none.js', 'None'), /kits\/none\.js did not load/);
  // Its own notes only: the crash report of the trail taken above is filed late, and can land here.
  assert.deepEqual(notes.filter(n => n.includes('none.js')), ['kits/none.js did not load']);
  await assert.rejects(d._need('kits/none.js', 'None'));
  assert.equal(asked, 4);
});

// ── The Text tab's match with the registries ─────────────────────────────
const csvs = (over) => ({ 'docs/docs.csv': 'path,subject,status\ndocs/fab.md,The launcher,\n', 'docs/tests-authored.csv': 'path,protects,kind\n',
  'docs/harness.csv': 'path,role,layer\n', 'docs/portable.csv': 'path,role,kind\n', 'pages/pages.csv': 'href,note\n', ...over });

test('a registry that failed is read again, and its files are found then', async () => {
  const gh = fakeGH({ files: csvs({ 'docs/docs.csv': 500 }) });
  window.GH = gh.GH;
  d.repo = HUB;
  d.textStats = { body: 'See docs/fab.md.' };
  window.EstateSearch = { tree: async () => ({ paths: [] }) };
  await d.textMatchRun();
  assert.deepEqual([...d.textMatch.failed], ['docs/docs.csv']);
  gh.files['docs/docs.csv'] = csvs()['docs/docs.csv'];
  await d.textMatchRun();
  assert.deepEqual([...d.textMatch.hits].map((h) => h.path), ['docs/fab.md']);
});

test('a match still being read when another text is picked draws nothing', async () => {
  let let_go;
  const gh = fakeGH({ files: csvs({ 'docs/docs.csv': () => new Promise((go) => { let_go = () => go(csvs()['docs/docs.csv']); }) }) });
  window.GH = gh.GH;
  d.repo = HUB; d._regCache = {};
  window.EstateSearch = { tree: async () => ({ paths: [] }) };
  d.textStats = { body: 'See docs/fab.md.' };
  const first = d.textMatchRun();
  await until(() => let_go, 'the first read');
  d.textStats = { body: '' };
  await d.textMatchRun();
  let_go();
  await first;
  assert.equal(d.textMatch, null);
  assert.equal(d.textMatchState, 'idle');
});

// ── The sidebar's Traffic tab ────────────────────────────────────────────
test('a write made before the ledger dropped its oldest calls is still counted, on this page and on a tossed one', async () => {
  window.__traffic = []; window.__trafficTotals = { calls: 410, wire: 9000, unknown: 0, errors: 1, ms: 5, trimmed: 10, writes: 2 };
  await d.refreshTraffic();
  assert.equal(d.trafTotals.writes, 2);
  assert.equal(d.trafTrimmed, 10);
  tossed({ __traffic: [], __trafficTotals: { calls: 3, wire: 10, writes: 1, trimmed: 0 }, __trafficRate: 4321 });
  await d.refreshTraffic();
  assert.equal(d.trafSubject, true);
  assert.equal(d.trafTotals.writes, 1);
  assert.equal(d.trafLive.calls, 3);
  assert.equal(d.trafRate, 4321);
});
