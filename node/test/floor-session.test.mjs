// The floor panel from an address: ?floor=new&floor.session=<id>
// (app/index.html, readFloorParams) opens the launcher's floor panel on its
// Pages list narrowed to one claude.ai session's work, open or merged. Three
// layers: kits/recent-renders.js's session narrowing (pure), the launcher's
// filter and its reads (fab.js, under jsdom), and the shell's address (the
// shell harness). A headless shot of the app at such an address is the check
// on layout.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

const kit = {};
for (const f of ['repo-address.js', 'doc-kinds.js', 'recent-renders.js'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', f), 'utf8'))(kit);
const R = kit.RecentRenders;

const ID = '01Ug8CXAtTdCAqhzUhcYETSa';
const URL_ = 'https://claude.ai/code/session_' + ID;
const repos = {
  'mehrlander/web-tools': { defaultBranch: 'main', openPRs: [
    { number: 5, head: 'claude/still-open', updatedAt: '2026-12-07T09:00:00Z', sessions: [URL_], pages: ['pages/open.html'] },
    { number: 4, head: 'claude/someone-else', updatedAt: '2026-12-07T08:00:00Z', sessions: ['https://claude.ai/code/session_01Other0000000'], pages: ['pages/other.html'] },
  ] },
  'mehrlander/budget-drs': { defaultBranch: 'main', openPRs: [] },
};
// The session's commits on main, newest first, as the commit search answers;
// the merged pull requests each came in by; and what those changed. c3 and c2
// came in by #1901, c1 by budget-drs#12, and c0 by no pull request at all.
const commits = [
  { repo: 'mehrlander/web-tools', sha: 'c3', at: '2026-12-07T07:00:00Z', subject: 'Polish the landed page' },
  { repo: 'mehrlander/web-tools', sha: 'c2', at: '2026-12-06T12:00:00Z', subject: 'Land a page' },
  { repo: 'mehrlander/budget-drs', sha: 'c1', at: '2026-12-05T12:00:00Z', subject: 'CEM view' },
  { repo: 'mehrlander/web-tools', sha: 'c0', at: '2026-12-04T12:00:00Z', subject: 'Straight to main' },
];
const guide = '[//]: # (guide)\n\n## What this PR does\nThe landed page.\n👁️‍🗨️ [Walkthrough](https://mehrlander.github.io/web-tools/pages/landed.html#look=l1)\n[//]: # (/guide)\n';
const PULLS = {
  c3: [{ number: 1901, title: 'Landed', merged_at: '2026-12-07T08:00:00Z', body: guide }],
  c2: [{ number: 1901, title: 'Landed', merged_at: '2026-12-07T08:00:00Z', body: guide }],
  c1: [{ number: 12, title: 'CEM', merged_at: '2026-12-05T13:00:00Z', body: '' }],
  c0: [],
};
const FILES = {
  'mehrlander/web-tools#1901': ['pages/landed.html', 'docs/landed.md', 'lib/x.js', 'dist/app.js'],
  'mehrlander/budget-drs#12': ['cem/x.html', 'cem/notes.md'],
};
const COMMIT_FILES = { c0: [{ filename: 'pages/direct.html', status: 'added' }, { filename: 'tools/elsewhere.html', status: 'added' }, { filename: 'pages/gone.html', status: 'removed' }] };

test('sessionId takes the bare id, session_ and cse_ forms, and a claude.ai URL; sessionQuery names every owner once', () => {
  for (const s of [ID, 'session_' + ID, 'cse_' + ID, URL_, URL_ + '/']) assert.equal(R.sessionId(s), ID, s);
  assert.equal(R.sessionId('a5dce315'), '', 'eight characters are a local short id, not a cloud id');
  assert.equal(R.sessionId(''), '');
  assert.equal(R.sessionQuery(ID, ['mehrlander', 'mehrlander', 'acme']),
    `"session_${ID}" user:mehrlander user:acme`);
  assert.equal(R.sessionQuery('a5dce315', ['mehrlander']), '');
});

test('landed: one change per merged pull request, a commit no pull request brought in on its own, newest first', () => {
  const pulls = Object.fromEntries(Object.entries(PULLS).map(([sha, l]) => [sha,
    l.map(p => ({ number: p.number, title: p.title, at: p.merged_at, walk: R.walkthrough(p.body), summary: R.summary(p.body) }))]));
  const { prs, loose } = R.landed(commits, pulls);
  assert.deepEqual(prs.map(p => [p.pr, p.at]), [['mehrlander/web-tools#1901', '2026-12-07T08:00:00Z'], ['mehrlander/budget-drs#12', '2026-12-05T13:00:00Z']],
    'two commits of one pull request are one change, under its merge time');
  assert.equal(prs[0].summary, 'The landed page.');
  assert.match(prs[0].walk, /#look=l1$/);
  assert.deepEqual(loose.map(c => c.sha), ['c0']);
  assert.deepEqual(R.landed(commits, { c3: pulls.c3 }).prs.length, 1, 'a commit not read yet makes no change');
});

test('changes(session): only the session\'s open pull requests, beside the merged changes passed in', () => {
  const merged = [{ repo: 'mehrlander/web-tools', number: 1901, at: '2026-12-07T08:00:00Z',
    targets: [{ id: 'page:pages/landed.html', kind: 'page', repo: 'mehrlander/web-tools', path: 'pages/landed.html' }] }];
  const paths = (out) => out.rows.flatMap(r => r.items.map(t => r.state + ':' + t.path));
  assert.deepEqual(paths(R.changes(repos, { merged, renderable: true })), ['open:pages/open.html', 'open:pages/other.html', 'main:pages/landed.html']);
  for (const session of [ID, URL_]) {
    assert.deepEqual(paths(R.changes(repos, { merged, renderable: true, session })), ['open:pages/open.html', 'main:pages/landed.html'], session);
  }
  assert.deepEqual(paths(R.changes(repos, { merged, renderable: true, session: 'a5dce315' })), ['main:pages/landed.html'],
    'a filter that names no cloud id keeps no open pull request');
});

test('the launcher: floorAddress opens New narrowed to the session, from one commit search and one pull request read per commit', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  window.localStorage.setItem('ghToken', 'test-token');
  const calls = [];
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get(p) { calls.push(this.repo + ' get ' + p); throw Object.assign(new Error('404'), { status: 404 }); }
    async req(p) {
      calls.push(this.repo + ' req ' + p);
      if (p.startsWith('/search/commits')) return { items: commits.map(c => ({ sha: c.sha, repository: { full_name: c.repo },
        commit: { message: c.subject + '\n\nClaude-Session: ' + URL_, committer: { date: c.at } } })) };
      if (p.startsWith('/search/issues')) return { total_count: 0, items: [] };
      let m = /^commits\/(\w+)\/pulls$/.exec(p);
      if (m) return PULLS[m[1]];
      m = /^commits\/(\w+)$/.exec(p);
      if (m) return { files: COMMIT_FILES[m[1]] || [] };
      throw Object.assign(new Error('404'), { status: 404 });
    }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
    'lib/kits/repo-address.js', 'lib/kits/doc-kinds.js', 'lib/kits/recent-renders.js',
    'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  window.GH = FakeGH;
  const told = [];
  window.__app = { floorMoved: () => told.push(1) };
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  // The open source and the page labels are other tests'; here the cache
  // holds the repos above, and a merged pull request's files are FILES.
  d._savedToken = () => 'tok';
  d.loadRecent = async () => { d._recentRepos = repos; d.recentAt = Date.now(); };
  d.loadNews = async () => {};
  d._needGuideKit = async () => {};
  d._prFiles = async (pr) => { calls.push('files ' + pr); return FILES[pr] || []; };
  d._routeManifest = async () => ({ shell: 'app/index.html', routes: [] });
  window.routeActivity = { routesTouched: () => ({ on: [], near: [] }), viewUrl: () => '' };
  d._hubPageTitles = async () => ({});
  d._repoPageTitles = async () => ({});
  d._repoTone = async () => '';
  const read = async () => { for (let i = 0; i < 50 && !(d.pagesAt && !d.pagesLoading); i++) await new Promise(r => window.setTimeout(r, 10)); await tick(3); };
  try {
    d.floorAddress({ session: URL_ });
    await read();
    assert.equal(d.bottom, 'new', 'a filter alone opens New, the Pages list');
    assert.equal(d.pagesSession, ID);
    const search = calls.filter(c => c.includes('/search/commits'));
    assert.equal(search.length, 1, 'one commit search');
    assert.match(decodeURIComponent(search[0]), new RegExp(`"session_${ID}" user:mehrlander`));
    assert.equal(calls.filter(c => c.includes('/search/issues')).length, 0, 'narrowed, the two-week merged search is not read');
    assert.equal(calls.filter(c => / req commits\/c\d\/pulls$/.test(c)).length, 4, 'one pull request read per commit');
    assert.deepEqual(calls.filter(c => c.startsWith('files ')), ['files mehrlander/web-tools#1901', 'files mehrlander/budget-drs#12'],
      'each merged pull request\'s files once, however many of its commits the session made');
    assert.deepEqual(calls.filter(c => / req commits\/c\d$/.test(c)).map(c => c.split(' ').pop()), ['commits/c0'],
      'a commit no pull request brought in is read at the commit');
    assert.deepEqual([...d.pageItems.map(r => r.state + ':' + r.repo.split('/')[1] + ':' + r.path)], [
      'open:web-tools:pages/open.html',
      'main:web-tools:pages/landed.html',
      'main:budget-drs:cem/x.html',
      'main:web-tools:pages/direct.html',
    ], 'the session\'s open pull request and its landed pages, newest first; another session\'s open pull request and the non-pages are left out');
    const landedRow = d.pageRows[1];
    assert.equal(landedRow.summary, 'The landed page.', 'a landed row carries its pull request\'s guide line');
    assert.match(landedRow.walk, /#look=l1$/, 'and its Walkthrough');
    const strip = host.querySelector('[data-fab-pages-filter]');
    assert.notEqual(strip.style.display, 'none');
    assert.match(strip.textContent, /One session's work, open and merged/);
    assert.match(strip.textContent, /All work/);
    assert.ok(told.length > 0, 'the launcher tells the app, which keeps the address');

    // A second read of the same session asks no commit for its pull request twice.
    const before = calls.filter(c => / req commits\//.test(c)).length;
    await d.loadPages(true); await tick(3);
    assert.equal(calls.filter(c => / req commits\//.test(c)).length, before, 'a landed commit\'s pull request is read once');

    // The strip's clear goes back to every session's work.
    d.pagesFilterClear();
    await read();
    assert.equal(d.pagesSession, '');
    await until(() => strip.style.display === 'none', 'the strip goes with the filter');
    assert.ok(d.pageItems.some(r => r.path === 'pages/other.html'), 'every session\'s open pull requests list again');
    assert.ok(calls.some(c => c.includes('/search/issues')), 'and the merged search is read again');
    assert.equal(d.FLOOR_ALIAS.renders, 'new', 'floor=renders names the Pages list');
  } finally { delete window.__app; d.closeFloor(); }
});

test('the shell: ?floor= is read beside the view, kept by every stamp, and moved by the launcher with replaceState', async () => {
  const search = `?view=pages&floor=renders&floor.session=${ID}`;
  const { shell, history } = makeShell({ search });
  assert.deepEqual({ ...shell.floorSpec }, { tab: 'new', session: ID }, 'seeded from the address, an old name read as New');
  let p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('floor'), 'new', 'kept by the stamp before the launcher mounts');
  assert.equal(p.get('floor.session'), ID);
  const routeFor = shell.routeFor;
  shell.routeFor = () => ({ key: 'pages' });
  const keys = [...shell.deepLinkParams(new URLSearchParams('floor=new&view=pages')).keys()];
  shell.routeFor = routeFor;
  assert.ok(keys.includes('view') && keys.indexOf('view') < keys.indexOf('floor'), 'the view comes before the floor keys: ' + keys.join('&'));

  const fab = { bottom: '', pagesSession: '', got: [], FLOOR_SUBJECTS: ['new', 'branches', 'topics', 'standing'],
                floorAddress(spec) { this.got.push(spec); this.bottom = spec.tab; this.pagesSession = spec.session; } };
  shell._fabData = () => fab;
  const calls = [];
  history.pushState = (...a) => calls.push(['push', a[2]]);
  history.replaceState = (...a) => calls.push(['replace', a[2]]);

  await shell.readFloorParams(new URLSearchParams('floor.session=' + ID));
  assert.deepEqual(fab.got.at(-1), { tab: 'new', session: ID }, 'a filter alone names New');

  // An address without the keys leaves the panel as it is: a tap on a page
  // pushes an address of its own and the panel stays up.
  await shell.readFloorParams(new URLSearchParams('view=pages'));
  assert.equal(fab.got.length, 1);
  assert.equal(fab.bottom, 'new');

  // The launcher moves: the address follows, in place.
  fab.pagesSession = '';
  shell.floorMoved();
  assert.deepEqual(calls.map(c => c[0]), ['replace']);
  assert.match(calls[0][1], /floor=new/);
  assert.doesNotMatch(calls[0][1], /floor\.session/, 'the filter cleared, its key goes');
  fab.bottom = 'console';
  shell.floorMoved();
  assert.doesNotMatch(calls[1][1], /floor/, 'a tool view is not addressed');
  shell.floorMoved();
  assert.equal(calls.length, 2, 'no move, no stamp');
  p = shell.deepLinkParams(new URLSearchParams('floor=new&floor.session=x'));
  assert.equal(p.has('floor') || p.has('floor.session'), false, 'a panel put away clears its keys');
  assert.equal(new URLSearchParams(shell._dockKeys('view=pages&floor=new&floor.session=x')).toString(), '', 'a dropped address keeps no floor keys for the dock');

  // A reload a New row caused (kits/fab-links.js _floorCarry) names the row it left
  // from: handed to the launcher once, then taken out of the address.
  calls.length = 0;
  await shell.readFloorParams(new URLSearchParams('floor=new&floor.at=k1'));
  assert.deepEqual(fab.got.at(-1), { tab: 'new', session: '', at: 'k1' });
  assert.deepEqual({ ...shell.floorSpec }, { tab: 'new', session: '' }, 'the row is not kept as panel state');
  assert.ok(calls.length && calls.every(c => !/floor\.at/.test(c[1])), 'the address drops floor.at');
  p = shell.deepLinkParams(new URLSearchParams('floor=new&floor.at=k1'));
  assert.equal(p.has('floor.at'), false, 'and no stamp carries it on');
});


test('the shell restores retired floor Calls addresses as New with their session filter', async () => {
  const { shell } = makeShell({ search: '?view=calls&floor=calls&floor.session=' + ID });
  assert.deepEqual({ ...shell.floorSpec }, { tab: 'new', session: ID });
  const p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('floor'), 'new', 'a rewritten address uses the retained floor page');
  assert.equal(p.get('floor.session'), ID);
  const got = [];
  shell._fabData = () => ({ floorAddress: spec => got.push(spec), bottom: 'new', pagesSession: ID, FLOOR_SUBJECTS: ['new'] });
  await shell.readFloorParams(new URLSearchParams('floor=calls&floor.session=' + ID));
  assert.deepEqual(got, [{ tab: 'new', session: ID }]);
});
