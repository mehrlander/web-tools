// headlines.test.mjs — what newly works (inquiry reflect-progress-qskjlm,
// questions 6 and 7): kits/headlines.js checks a week file, groups lines by
// program and keeps acknowledged lines out of the open set. The FAB's floor
// panel leads with a New page whose unit is a page (PAGES_BODY in
// lib/alpineComponents/fab.js): the pull requests these lines cite are its
// merged source, a line rides under a page its pull request changed, the
// pill counts the shown lines not yet acknowledged, and a right-click
// acknowledges through the New badge's review store. The week files live in
// web-tools-private; where a checkout sits beside this one, each is checked
// too.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const win = { esc: s => String(s ?? '').replace(/[&<>"']/g, c => ESC[c]) };
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/headlines.js'), 'utf8'))(win);
const H = win.Headlines;

const WEEK = {
  schema: 'progress-headlines/1', week: '2026-W49', from: '2026-11-30', to: '2026-12-06',
  headlines: [
    { id: 'docs-view', program: 'content', date: '2026-12-06', line: 'A Docs view lists every document.', prs: ['mehrlander/web-tools#1860'] },
    { id: 'digest', program: 'sessions', date: '2026-12-03', line: 'A progress digest by `day`.', prs: ['mehrlander/web-tools#1743', 'mehrlander/web-tools-private#262'] },
    { id: 'dock', program: 'content', date: '2026-12-04', line: 'Any view can dock.', prs: ['mehrlander/web-tools#1779'], look: 'https://mehrlander.github.io/web-tools/app/?view=docs' },
    { id: 'wiki', program: 'zeta', date: '2026-12-01', line: 'An unlisted program sorts last.', prs: ['mehrlander/web-tools#1'] },
  ],
};

test('a sound week file has no problems, and each kind of fault is named', () => {
  assert.deepEqual(H.check(WEEK), []);
  const bad = H.check({ ...WEEK, headlines: [
    { id: 'Bad Id', program: 'content', date: '2026-12-06', line: 'Fine.', prs: ['mehrlander/web-tools#1'] },
    { id: 'late', program: 'content', date: '2026-12-09', line: 'Outside the week.', prs: ['mehrlander/web-tools#1'] },
    { id: 'dash', program: 'content', date: '2026-12-01', line: 'One idea — then another.', prs: ['mehrlander/web-tools#1'] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'No pull request', prs: [] },
    { id: 'nopr', program: 'content', date: '2026-12-01', line: 'Twice.', prs: ['web-tools 12'] },
  ] });
  for (const want of ['Bad Id: id is not a slug', 'late: date is outside the week', 'dash: line has an em dash',
    'nopr: line is not one sentence', 'nopr: no pull request', 'nopr: duplicate id', 'web-tools 12 is not owner/repo#n'])
    assert.ok(bad.some(b => b.includes(want)), `names "${want}" in ${JSON.stringify(bad)}`);
  assert.ok(H.check({}).length >= 3, 'an empty object fails schema, week and dates');
});

test('lines flatten with their week and key, group by program in the declared order, and leave the open set once acknowledged', () => {
  const list = H.flatten([WEEK]);
  assert.equal(list.length, 4);
  assert.equal(list[0].key, 'headline 2026-W49/docs-view');
  assert.equal(list[0].from + ' ' + list[0].to, '2026-11-30 2026-12-06', 'each line carries its week\'s bounds');
  assert.ok(!/^[\w.-]+\/[\w.-]+#\d+ /.test(list[0].key), 'a key cannot collide with a New badge row\'s "<pr> <unit>"');
  const groups = H.byProgram(list);
  assert.deepEqual(groups.map(g => g.program), ['content', 'sessions', 'zeta']);
  assert.equal(groups[0].label, 'Content');
  assert.deepEqual(groups[0].rows.map(h => h.id), ['docs-view', 'dock'], 'newest first within a program');
  const open = H.open(list, { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' });
  assert.deepEqual(open.map(h => h.id), ['docs-view', 'digest', 'wiki']);
  assert.equal(H.pull('mehrlander/web-tools#1743').url, 'https://github.com/mehrlander/web-tools/pull/1743');
  assert.equal(H.prLabel('mehrlander/web-tools#1743'), '#1743');
  assert.equal(H.prLabel('mehrlander/web-tools-private#262'), 'private#262');
  assert.equal(H.lineHtml('a `b` <c>'), 'a <code>b</code> &lt;c&gt;');
});

test('load reads the newest week files from the registry folder, and a missing folder is an empty list', async () => {
  const older = { ...WEEK, week: '2026-W48', from: '2026-11-23', to: '2026-11-29', headlines: [{ ...WEEK.headlines[0], date: '2026-11-25' }] };
  const files = { '2026-W49.json': WEEK, '2026-W48.json': older, '2026-W47.json': older };
  const gh = {
    async req(p) { assert.match(p, /^contents\/progress\/headlines\?ref=main$/); return [...Object.keys(files), 'README.md'].map(name => ({ name })); },
    async get(p) { return { text: JSON.stringify(files[p.split('/').pop()]) }; },
  };
  const list = await H.load({ gh, weeks: 2 });
  assert.deepEqual([...new Set(list.map(h => h.week))], ['2026-W49', '2026-W48'], 'the two newest, newest first');
  const missing = { async req() { const e = new Error('Not Found'); e.status = 404; throw e; } };
  assert.deepEqual(await H.load({ gh: missing }), []);
  assert.deepEqual(await H.load({}), []);
});

const SIBLING = path.join(repoRoot, '..', 'web-tools-private', 'progress', 'headlines');
test('each week file in a web-tools-private checkout beside this one is sound', { skip: !existsSync(SIBLING) && 'no web-tools-private checkout beside this one' }, () => {
  const names = readdirSync(SIBLING).filter(n => /^\d{4}-W\d{2}\.json$/.test(n));
  assert.ok(names.length);
  for (const n of names) {
    const doc = JSON.parse(readFileSync(path.join(SIBLING, n), 'utf8'));
    assert.deepEqual(H.check(doc), [], n);
    assert.equal(doc.week + '.json', n, `${n}: the week names the file`);
  }
});

// ── The floor panel's New page: the merged source ─────────────────────
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
const Alpine = await startAlpine(window, [
  'lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/peek.js', 'lib/kits/swipe-deck.js',
  'lib/kits/repo-address.js', 'lib/kits/doc-kinds.js', 'lib/kits/recent-renders.js', 'lib/kits/new-material.js', 'lib/kits/headlines.js',
  'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js',
]);

// The pull requests WEEK cites, and what each changed. #1860 reaches the Docs
// view and the Branch page; #1779 the Branch page too, but earlier; the
// registry's #262 no page, with a Walkthrough in its guide; #1743 and #1
// neither, so they are left out.
const FILES = {
  'mehrlander/web-tools#1860': ['lib/alpineComponents/docs-view.js', 'pages/branch.html', 'docs/fab.md', 'dist/app.js'],
  'mehrlander/web-tools#1779': ['pages/branch.html'],
  'mehrlander/web-tools#1743': ['python/progress-digest.py'],
  'mehrlander/web-tools-private#262': ['progress/README.md'],
  'mehrlander/web-tools#1': [],
};
const WALKS = { 'mehrlander/web-tools-private#262': 'https://mehrlander.github.io/web-tools/pages/branch.html#look=digest1' };
const stubMerged = (d) => {
  d._prFiles = async (pr) => FILES[pr] || [];
  d._prWalk = async (pr) => WALKS[pr] || '';
  d._routeManifest = async () => ({ shell: 'app/index.html', routes: [
    { key: 'docs', label: 'Docs', files: ['lib/alpineComponents/docs-view.js'], tabs: [] },
    { key: 'map', label: 'Map', files: ['lib/alpineComponents/map.js'], tabs: [] }] });
  window.routeActivity = {
    routesTouched: (m, paths) => ({ on: m.routes.filter(r => r.files.some(f => paths.includes(f))), near: [] }),
    viewUrl: (r) => 'https://mehrlander.github.io/web-tools/app/?view=' + r.key };
  d._repoTone = async (repo) => repo === 'mehrlander/budget-drs' ? 'emerald' : '';
  d._hubPageTitles = async () => ({ 'pages/branch.html': 'Branch' });
  d._repoPageTitles = async () => ({});
  d._needGuideKit = async () => {};
  // The open source is recent-renders.test.mjs's; here it reads empty.
  d.loadRecent = async () => { d._recentRepos = {}; d.recentAt = Date.now(); };
};
const mount = async () => {
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  return { host, d: Alpine.$data(host.firstElementChild) };
};

test('the New page lists the pages the cited pull requests changed, one row per page, a line under each, and leaves out a change with no page', async () => {
  const saved = [];
  let stored = { 'headline 2026-W49/dock': '2026-12-07T00:00:00Z' };
  window.GH = class {
    constructor(o) { this.o = o; }
    async req(p) { if (p.startsWith('contents/progress/headlines')) return [{ name: '2026-W49.json' }]; throw Object.assign(new Error('no'), { status: 404 }); }
    async get(p) {
      if (p === 'progress/headlines/2026-W49.json') return { text: JSON.stringify(WEEK) };
      if (p === 'reviews/new-material.json') return { text: JSON.stringify({ reviewed: stored }) };
      throw Object.assign(new Error('no'), { status: 404 });
    }
    async save(p, body, msg) { saved.push({ p, msg, o: this.o }); stored = { ...body.reviewed }; }
  };
  window.GH.FRESH = { cache: 'no-store' };
  const { host, d } = await mount();
  try {
    d._savedToken = () => 'tok';
    stubMerged(d);
    d.openFloor('new'); await tick(3);
    await d.loadPages(true); await d._mergedP; await tick(3);
    assert.equal(d.newsKind, 'shared', 'with a token, acknowledgements go to the registry');
    const page = host.querySelector('[data-fab-floor-page="new"]');
    const rows = [...page.querySelectorAll('[data-fab-page-row]')];
    const ids = [...d.pageRows.map(r => r.id)];
    assert.deepEqual(ids, ['view:docs', 'mehrlander/web-tools:pages/branch.html', 'walk:mehrlander/web-tools-private#262'],
      'a page two pull requests changed is one row, under the newer; a change with no page and a walkthrough is one row');
    assert.equal(rows.length, 3);
    assert.equal(d.pagesLeft, 2, 'the two changes with neither a page nor a walkthrough are counted, not shown');
    assert.deepEqual(rows.map(r => r.dataset.state), ['main', 'main', 'main']);
    assert.equal(page.querySelectorAll('[data-fab-news-row], [data-fab-news-program]').length, 0, 'no headline is a row any more');
    assert.equal(rows[0].querySelector('[data-fab-page-pill]').textContent.trim(), 'Docs');
    assert.equal(rows[1].querySelector('[data-fab-page-pill]').textContent.trim(), 'Branch', 'a page reads by its title');
    assert.match(rows[0].querySelector('[data-fab-page-state]').textContent, /12\/6/, 'a row on main shows its merge date');
    const line = rows[0].querySelector('[data-fab-page-headline]');
    assert.equal(line.textContent, 'A Docs view lists every document.', 'the citing headline rides under the page');
    assert.match(line.className, /\btruncate\b/); assert.match(line.className, /text-base-content\/50/);
    assert.equal(rows[2].querySelector('[data-fab-page-headline]').textContent, 'A progress digest by day.', 'code ticks drop from the muted line');
    const pill = host.querySelector('[data-fab-bottom-new]');
    assert.equal(pill.getAttribute('aria-selected'), 'true');
    assert.equal(host.querySelector('[data-fab-bottom-recent]'), null, 'Renders has no pill of its own');
    assert.equal(pill.querySelector('[data-fab-news-count]').textContent, '2', 'only the lines a row shows count');
    window.__app = { newsWaiting: 0 }; d._newsTell();
    assert.equal(window.__app.newsWaiting, 2, 'the FAB tells the app header how many lines wait');
    rows[0].dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await tick(3);
    await new Promise(r => window.setTimeout(r, 10)); await tick(2);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].p, 'reviews/new-material.json');
    assert.equal(saved[0].o.repo, 'mehrlander/web-tools-private');
    assert.ok(stored['headline 2026-W49/docs-view'], 'the line is in the store');
    assert.ok(stored['headline 2026-W49/dock'], 'and the earlier acknowledgement is kept');
    assert.equal(pill.querySelector('[data-fab-news-count]').textContent, '1');
    assert.equal(rows[0].className, rows[1].className, 'an acknowledged row is drawn as an open one is');
    await d.newsAck(d.newsOpen); await tick(3);
    await new Promise(r => window.setTimeout(r, 10)); await tick(2);
    assert.equal(d.newsOpen.length, 0, 'acknowledging the rest empties the open set');
    assert.equal(window.__app.newsWaiting, 0, 'and the header hears it');
  } finally { host.remove(); delete window.__app; }
});

test('a page pill is coloured by kind: a view the route chip\'s blue, a page of this app neutral, another repo\'s app its tone', async () => {
  const { host, d } = await mount();
  try {
    assert.match(d.newsPillClass({ kind: 'view' }), /bg-primary\/10 text-primary/);
    assert.match(d.newsPillClass({ kind: 'app', tone: 'emerald' }), /emerald/);
    assert.match(d.newsPillClass({ kind: 'page' }), /bg-base-200/);
    assert.match(d.newsPillClass({ kind: 'doc' }), /bg-base-200/);
    stubMerged(d);
    FILES['mehrlander/budget-drs#7'] = ['cem/x.html', 'data/b.csv'];
    d.newsList = [{ key: 'headline W/a', date: '2026-12-05', line: 'Budget.', prs: ['mehrlander/budget-drs#7'] }];
    await d._mergedLoad('tok');
    const r = d.pageRows.find(x => x.kind === 'app');
    assert.equal(r.label, 'budget-drs · cem/x', 'another repo\'s page keeps its slug without a title');
    assert.equal(r.tone, 'emerald');
  } finally { host.remove(); delete FILES['mehrlander/budget-drs#7']; }
});

test('a tap on a view row routes the app to it in place, and a page on main opens through its plan; the panel stays', async () => {
  const { host, d } = await mount();
  const pushed = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0;
  const rowsOpened = [];
  window.__app = { restoreFromUrl() { restored++; }, linkRoute() { return null; }, async openLinkRoute() {} };
  try {
    stubMerged(d);
    d.newsList = H.flatten([WEEK]);
    d.newsAt = Date.now(); d.recentAt = Date.now(); d._recentRepos = {};
    await d._mergedLoad('tok');
    d.openFloor('new'); await tick(3);
    d.openRecentRow = async (r, plan) => { rowsOpened.push(r); };
    const view = d.pageRows.find(r => r.kind === 'view');
    await d.pagesGo(view);
    assert.match(pushed[0], /\?view=docs$/);
    assert.equal(restored, 1);
    assert.equal(d.bottom, 'new', 'the panel stays up on its page');
    await d.pagesGo(d.pageRows.find(r => r.kind === 'page'));
    assert.deepEqual(rowsOpened.map(r => r.branch + ':' + r.path), ['main:pages/branch.html']);
  } finally { host.remove(); delete window.__app; window.history.pushState = push; }
});

test('without a token the New page says why it is empty', async () => {
  const { host, d } = await mount();
  try {
    d._savedToken = () => '';
    d.openFloor('new');
    await d.loadPages(true); await tick(2);
    assert.match(d.pagesError, /Save a GitHub token/);
    assert.match(host.querySelector('[data-fab-floor-page="new"]').textContent, /Save a GitHub token/);
  } finally { host.remove(); }
});
