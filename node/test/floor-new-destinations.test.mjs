// The floor panel's New list says where each row opens and opens it above
// the panel in place (inquiry floor-consolidation-i43015, question 5, the
// owner's message of 2026-12-10): a destination chip on every row
// (PAGES_BODY in lib/alpineComponents/fab.js), a walkthrough's stops as
// buttons, an open pull request's page framed at its branch rather than the
// whole app reloaded at it (kits/recent-renders.js walkHref), and the
// panel's place carried across any reload that remains (_floorCarry,
// app/index.html readFloorParams).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, tick, until } from './bootstrap.mjs';

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-address.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/doc-kinds.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/recent-renders.js'), 'utf8'))(win);
const R = win.RecentRenders;

const HUB = 'mehrlander/web-tools';
const SITE = 'https://mehrlander.github.io/web-tools/';
const steps = [
  { at: 'css:.x', say: 'the start page' },
  { at: 'pages/branch.html#gh=a/b@c!files', say: 'another page' },
  { at: 'app/?view=calls&item=x!', say: 'an app view' },
  { say: 'a note' },
];

test('walkShape lists each stop with its place, and a kind chip names its places', () => {
  const s = R.walkShape(steps, 'pages/index.html');
  assert.deepEqual(s.stops.map(t => [t.n, t.kind, t.page, t.label]), [
    [1, 'page', 'pages/index.html', 'index'],
    [2, 'page', 'pages/branch.html#gh=a/b@c', 'branch'],
    [3, 'view', 'app/?view=calls&item=x', 'Calls view'],
    [4, 'note', '', 'Note'],
  ]);
  assert.deepEqual(s.kinds.map(R.walkKindWords), ['2 pages: index, branch', '1 app view: Calls view', '1 note card']);
  assert.equal(R.walkPlaceLabel('app/?app=mehrlander/budget-drs@x:app/view/app.html'), 'app');
  assert.equal(R.walkPlaceLabel('app/?repo=a/b&file=docs/fab.md'), 'fab.md');
  assert.equal(R.walkPlaceLabel('app/'), 'Web Tools');
});

test('walkHref frames an open pull request\'s page at its branch, and keeps ?use= only for app code', () => {
  const { stops } = R.walkShape(steps, 'pages/index.html');
  const open = { stops, state: 'open', repo: HUB, branch: 'claude/x' };
  const W = SITE + 'pages/index.html#look=261210-abcdef';
  // A hub page: framed at the branch, the reader's build kept, no ?use= of the link's.
  assert.equal(R.walkHref(W, null, open), SITE + 'app/?app=mehrlander/web-tools@claude/x:pages/index.html#look=261210-abcdef');
  assert.equal(R.walkHref(W, null, { ...open, use: 'mine' }), SITE + 'app/?app=mehrlander/web-tools@claude/x:pages/index.html&use=mine#look=261210-abcdef');
  // A stop on another page: that page, its own fragment first, then the keys and the stop.
  assert.equal(R.walkHref(W, 1, open), SITE + 'app/?app=mehrlander/web-tools@claude/x:pages/branch.html#gh=a/b@c&look=261210-abcdef&stop=2');
  // A stop on the start page keeps the start page's fragment.
  assert.equal(R.walkHref(W, 0, open), SITE + 'app/?app=mehrlander/web-tools@claude/x:pages/index.html#look=261210-abcdef&stop=1');
  // A note card has no page of its own: it opens where the walkthrough starts.
  assert.match(R.walkHref(W, 3, open), /pages\/index\.html#look=261210-abcdef&stop=4$/);
  // An app address: the link's ?use= stays while the PR changes app code, or its files are unread.
  const A = SITE + 'app/?view=map&use=claude%2Fx#look=261209-whgyrj';
  assert.equal(R.walkHref(A, null, { ...open, appCode: true }), SITE + 'app/?view=map&use=claude/x#look=261209-whgyrj');
  assert.equal(R.walkHref(A, null, { ...open, appCode: null }), SITE + 'app/?view=map&use=claude/x#look=261209-whgyrj');
  assert.equal(R.walkHref(A, null, { ...open, appCode: false }), SITE + 'app/?view=map#look=261209-whgyrj', 'no app code: the app\'s own build');
  assert.equal(R.walkHref(A, 2, { ...open, appCode: false, use: 'mine' }), SITE + 'app/?view=calls&item=x&use=mine#look=261209-whgyrj&stop=3');
  // Merged: the branch has landed, so an app address runs the reader's build; a page is left at main.
  assert.equal(R.walkHref(A, null, { state: 'main' }), SITE + 'app/?view=map#look=261209-whgyrj');
  assert.equal(R.walkHref(W, 1, { stops, state: 'main' }), SITE + 'pages/branch.html#gh=a/b@c&look=261210-abcdef&stop=2');
  // Another repository's pull request, or a link that is not a walkthrough, is left alone.
  assert.equal(R.walkHref(W, null, { ...open, repo: 'mehrlander/budget-drs' }), W);
  assert.equal(R.walkHref('pages/x.html#walkthrough=tour', 0, open), 'pages/x.html#walkthrough=tour');
});

test('changes() marks an open pull request that changes the app\'s own code, null until its files are read', () => {
  const repos = { [HUB]: { openPRs: [
    { number: 3, head: 'claude/app', updatedAt: '2026-12-10T02:00:00Z', pages: ['pages/a.html'] },
    { number: 2, head: 'claude/page', updatedAt: '2026-12-10T01:00:00Z', pages: ['pages/b.html'] },
    { number: 1, head: 'claude/unread', updatedAt: '2026-12-10T00:00:00Z', pages: ['pages/c.html'] },
  ] } };
  const [p3, p2] = R.prs(repos);
  const files = { [R.filesKey(p3)]: ['pages/a.html', 'lib/kits/x.js'], [R.filesKey(p2)]: ['pages/b.html', 'docs/y.md'] };
  const rows = R.changes(repos, { files, renderable: true }).rows;
  assert.deepEqual(rows.map(r => r.number + ':' + r.appCode), ['3:true', '2:false', '1:null']);
  assert.ok(R.APP_CODE.test('dist/app.js') && R.APP_CODE.test('app/index.html') && !R.APP_CODE.test('pages/app.html'));
});

test('the New list says where each row opens, expands a walkthrough into stops, and keeps the panel\'s place across a reload', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/?view=map' });
  window.localStorage.setItem('ghToken', 'test-token');
  window.RecentRenders = R;
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get() { throw new Error('404'); }
    async req() { return []; }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
    'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  window.GH = FakeGH;
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/link-route.js'), 'utf8'))();
  const opened = [], went = [];
  window.__app = { DEFAULT_REPO: HUB, restoreFromUrl() {},
    linkRoute(text, gesture) { return window.LinkRoute.resolve(text, { loc: window.location, hub: HUB, appViews: [], estate: [], branches: {}, gesture }); },
    async openLinkRoute(r) { opened.push(r); return true; } };
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  try {
    d.loadPages = async () => {};
    d._go = (u) => went.push(u);
    const body = (walk) => '[//]: # (guide)\n## What this PR does\nX.\n👁️‍🗨️ [Walkthrough](' + walk + ')\n[//]: # (/guide)\n';
    d._recentRepos = { [HUB]: { openPRs: [
      // A page change with a walkthrough that pins the branch's build: framed at the branch instead.
      { number: 7, head: 'claude/page', updatedAt: '2026-12-10T03:00:00Z', pages: ['pages/standing.html'], body: body(SITE + 'pages/index.html?use=claude%2Fpage#look=261210-aaaaaa') },
      // An app code change whose walkthrough needs the branch's build: it reloads, the panel kept.
      { number: 6, head: 'claude/app', updatedAt: '2026-12-10T02:00:00Z', pages: [], body: body(SITE + 'app/?view=map&use=claude%2Fapp#look=261210-bbbbbb') },
    ] }, 'mehrlander/budget-drs': { openPRs: [
      { number: 9, head: 'claude/mid', updatedAt: '2026-12-10T01:00:00Z', pages: ['cem/x.html'] },
    ] } };
    const pr = (n) => R.prs(d._recentRepos).find(p => p.number === n);
    d._recentFiles = { [R.filesKey(pr(7))]: ['pages/standing.html'], [R.filesKey(pr(6))]: ['lib/kits/x.js', 'dist/app.js'], [R.filesKey(pr(9))]: ['cem/x.html'] };
    const shape = R.walkShape(steps, 'pages/index.html');
    d.walkShapes = { [SITE + 'pages/index.html?use=claude%2Fpage#look=261210-aaaaaa']: shape,
                     [SITE + 'app/?view=map&use=claude%2Fapp#look=261210-bbbbbb']: R.walkShape([{ at: 'css:.y', say: 'map' }], 'app/?view=map') };
    d.recentPlans = { 'mehrlander/budget-drs#9@2026-12-10T01:00:00Z:cem/x.html':
      { stays: true, open: 'route', where: 'the page area above',
        route: { kind: 'app', here: true, href: '/web-tools/app/?app=mehrlander/budget-drs@claude/mid:app/view/app.html#view=cem' } } };
    d.openFloor('new'); await tick(4);
    const rows = () => [...host.querySelectorAll('[data-fab-page-row]')];
    const row = (n) => rows().find(e => e.dataset.key.includes('#' + n + '@'));
    await until(() => rows().length === 3, 'three rows');
    const dest = (n) => row(n).querySelector('[data-fab-page-dest]');
    // Destination on the surface: the Web Tools app, or a reload. #9's guide
    // has no walkthrough, so its row opens its diff on the branch page, in
    // the Web Tools app, and says so; its pill opens budget-drs's page.
    assert.equal(dest(7).dataset.dest, 'app'); assert.equal(dest(7).textContent.trim(), 'Web Tools');
    assert.equal(dest(9).dataset.dest, 'app'); assert.equal(dest(9).textContent.trim(), 'Web Tools');
    assert.equal(dest(6).dataset.dest, 'reload'); assert.equal(dest(6).textContent.trim(), 'Reloads');
    assert.match(row(6).querySelector('button').className, /border-dashed/, 'a reload is drawn as leaving');
    assert.equal(row(9).querySelector('button').dataset.titleTip, 'Opens in the page area above: the diff of budget-drs#9');
    assert.notEqual(row(9).querySelector('[data-fab-page-diff]').style.display, 'none', 'a row with no walkthrough is marked as opening its diff');
    assert.equal(row(7).querySelector('[data-fab-page-diff]').style.display, 'none', 'a walkthrough row is not');
    assert.equal(row(9).querySelector('[data-fab-page-pill]').dataset.fabStays, 'yes', 'the page itself is its pill');
    row(9).querySelector('button').click(); await tick(2);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].href, '/web-tools/app/?app=mehrlander/web-tools:pages/branch.html#gh=mehrlander/budget-drs&pr=9', 'the row opens its diff in place');
    opened.length = 0;
    // The page row with a walkthrough opens framed at its branch, in place.
    row(7).querySelector('button').click(); await tick(2);
    assert.equal(opened.length, 1);
    assert.equal(opened[0].href, '/web-tools/app/?app=mehrlander/web-tools@claude/page:pages/index.html#look=261210-aaaaaa');
    assert.equal(opened[0].here, true);
    // Its stops, expanded, are buttons; each opens its place above the panel.
    const toggle = row(7).querySelector('[data-fab-walk-toggle]');
    assert.equal(toggle.getAttribute('aria-expanded'), 'false');
    toggle.click(); await tick(3);
    const stops = [...row(7).querySelectorAll('[data-fab-walk-stop]')];
    assert.deepEqual(stops.map(b => b.textContent.replace(/\s+/g, ' ').trim()), ['1 index', '2 branch', '3 Calls view', '4 Note']);
    assert.match(stops[2].dataset.titleTip, /^Opens in the page area above: stop 3 of the walkthrough of #7.*: an app view$/);
    stops[1].click(); await tick(2);
    assert.equal(opened[1].href, '/web-tools/app/?app=mehrlander/web-tools@claude/page:pages/branch.html#gh=a/b@c&look=261210-aaaaaa&stop=2');
    stops[2].click(); await tick(2);
    assert.equal(opened[2].href, '/web-tools/app/?view=calls&item=x#look=261210-aaaaaa&stop=3', 'a page change runs the app\'s own build');
    assert.equal(row(7).dataset.kind, 'change');
    assert.ok(row(7).querySelectorAll('[data-fab-walk-kind]').length > 0, 'a row whose tap opens a walkthrough says what it shows');
    assert.equal(row(7).querySelectorAll('[data-fab-page-pill]').length, 1, 'and keeps a pill per page, which opens the page itself');
    // The app-code walkthrough reloads at the branch's build, carrying the panel's place.
    row(6).querySelector('button').click(); await tick(2);
    assert.equal(went.length, 1);
    const u = new URL(went[0]);
    assert.equal(u.searchParams.get('use'), 'claude/app');
    assert.equal(u.searchParams.get('floor'), 'new');
    assert.equal(u.searchParams.get('floor.at'), row(6).dataset.key);
    assert.equal(u.hash, '#look=261210-bbbbbb');
    // A walkthrough row's kind chips name their places.
    assert.equal(row(6).querySelector('[data-fab-walk-kind]').dataset.titleTip, '1 app view: Map view');
    // Arriving with &floor.at=, the panel rings that row.
    d.recentOpened = '';
    d.floorAddress({ tab: 'new', at: row(6).dataset.key }); await tick(3);
    assert.equal(d.recentOpened, row(6).dataset.key);
    assert.match(row(6).querySelector('button').className, /ring-1/);
  } finally { delete window.__app; host.remove(); }
});
