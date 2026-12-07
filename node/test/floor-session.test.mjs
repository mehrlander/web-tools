// The floor panel from an address: ?floor=<view>&floor.session=<id>&floor.only=pages
// (app/index.html, readFloorParams) opens the launcher's floor panel on Renders
// narrowed to one claude.ai session's work, open or merged, and to pages.
// Three layers: kits/recent-renders.js's sessionCards (pure), the launcher's
// filter and its reads (fab.js, under jsdom), and the shell's address (the
// shell harness). A headless shot of the app at such an address is the check
// on layout.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot, makeWindow, startAlpine, tick, until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

const win = {};
for (const f of ['repo-address.js', 'doc-kinds.js', 'recent-renders.js'])
  new Function('window', readFileSync(path.join(repoRoot, 'lib/kits', f), 'utf8'))(win);
const R = win.RecentRenders;

const ID = '01Ug8CXAtTdCAqhzUhcYETSa';
const URL_ = 'https://claude.ai/code/session_' + ID;
const repos = {
  'mehrlander/web-tools': { defaultBranch: 'main', openPRs: [
    { number: 5, head: 'claude/still-open', updatedAt: '2026-12-07T09:00:00Z', sessions: [URL_], pages: ['pages/open.html'] },
    { number: 4, head: 'claude/someone-else', updatedAt: '2026-12-07T08:00:00Z', sessions: ['https://claude.ai/code/session_01Other0000000'], pages: ['pages/other.html'] },
  ] },
  'mehrlander/budget-drs': { defaultBranch: 'master', openPRs: [] },
};
// The session's commits on main, newest first, and their files.
const commits = [
  { repo: 'mehrlander/web-tools', sha: 'c3', date: '2026-12-07T07:00:00Z', subject: 'Drop the old page' },
  { repo: 'mehrlander/budget-drs', sha: 'c2', date: '2026-12-06T12:00:00Z', subject: 'CEM view' },
  { repo: 'mehrlander/web-tools', sha: 'c1', date: '2026-12-05T12:00:00Z', subject: 'First pages' },
];
const details = {
  c3: [{ path: 'pages/gone.html', status: 'removed' }, { path: 'pages/landed.html', status: 'modified' }],
  c2: [{ path: 'cem/x.html', status: 'added' }, { path: 'cem/notes.md', status: 'added' }],
  c1: [{ path: 'pages/gone.html', status: 'added' }, { path: 'pages/landed.html', status: 'added' },
       { path: 'pages/open.html', status: 'added' }, { path: 'lib/x.js', status: 'added' }, { path: 'dist/app.js', status: 'modified' }],
};

test('sessionId takes the bare id, session_ and cse_ forms, and a claude.ai URL', () => {
  for (const s of [ID, 'session_' + ID, 'cse_' + ID, URL_, URL_ + '/']) assert.equal(R.sessionId(s), ID, s);
  assert.equal(R.sessionId('a5dce315'), '', 'eight characters are a local short id, not a cloud id');
  assert.equal(R.sessionId(''), '');
  assert.equal(R.sessionQuery(ID, ['mehrlander', 'mehrlander', 'acme']),
    `"session_${ID}" user:mehrlander user:acme`);
});

test('sessionCards: the open PR at its branch, everything else at the default branch, newest first', () => {
  const { cards } = R.sessionCards(repos, { session: URL_, commits, details });
  assert.deepEqual(cards.map(c => [c.repo.split('/')[1], c.branch, c.files.join(',')]), [
    ['web-tools', 'claude/still-open', 'pages/open.html'],
    ['web-tools', 'main', 'pages/landed.html'],
    ['budget-drs', 'master', 'cem/x.html,cem/notes.md'],
  ]);
  const landed = cards.filter(c => c.landed);
  assert.equal(landed.length, 2);
  assert.ok(landed.every(c => c.number === null && c.key.includes('@')), 'a landed card is keyed by its commit');
  assert.ok(!cards.some(c => c.files.includes('pages/other.html')), 'another session\'s PR is not this one\'s');
  assert.ok(!cards.some(c => c.files.includes('pages/gone.html')), 'a file whose newest touch removed it lists nowhere');
  assert.ok(!cards.some(c => c.files.some(f => /\.js$/.test(f))), 'code and generated files list nowhere');
  assert.equal(R.sessionCards(repos, { session: 'a5dce315', commits, details }).cards.length, 0, 'no cloud id, no cards');
});

test('only=pages keeps HTML pages, in the session view and in the full list', () => {
  const { cards } = R.sessionCards(repos, { session: ID, commits, details, only: 'pages' });
  assert.deepEqual(cards.flatMap(c => c.files), ['pages/open.html', 'pages/landed.html', 'cem/x.html']);
  const files = { [R.filesKey(R.prs(repos)[0])]: ['docs/a.md', 'pages/open.html'] };
  assert.deepEqual(R.cards(repos, { files, only: 'pages' }).cards.flatMap(c => c.files), ['pages/open.html', 'pages/other.html']);
});

test('the launcher: floorAddress opens Renders narrowed to the session, from one search and a read per commit', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  window.localStorage.setItem('ghToken', 'test-token');
  window.RecentRenders = R;
  const calls = [];
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get(p) {
      calls.push(this.repo + ' get ' + p);
      if (p === 'state/activity.json') return { text: JSON.stringify({ repos }) };
      if (p === '.web-tools.json') return { text: '{}' };
      throw new Error('404');
    }
    async req(p) {
      calls.push(this.repo + ' req ' + p);
      if (p.startsWith('/search/commits')) return { items: commits.map(c => ({ sha: c.sha, repository: { full_name: c.repo },
        commit: { message: c.subject + '\n\nClaude-Session: ' + URL_, committer: { date: c.date } } })) };
      const m = /^commits\/(\w+)$/.exec(p);
      if (m) return { files: details[m[1]].map(f => ({ filename: f.path, status: f.status })) };
      return [{ filename: 'pages/open.html', status: 'added' }];
    }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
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
  try {
    d.floorAddress({ session: URL_, only: 'pages' });
    await until(() => d.recentAt, 'the Renders list read');
    assert.equal(d.bottom, 'recent', 'a filter alone opens Renders');
    assert.equal(d.recentSession, ID);
    assert.equal(d.recentOnly, 'pages');
    const search = calls.filter(c => c.includes('/search/commits'));
    assert.equal(search.length, 1, 'one search');
    assert.match(decodeURIComponent(search[0]), new RegExp(`"session_${ID}" user:mehrlander`));
    assert.equal(calls.filter(c => / req commits\/c\d$/.test(c)).length, 3, 'one read per commit');
    await tick(3);
    const rows = d.recentBands.flatMap(b => b.rows).map(r => r.card.branch + ':' + r.path);
    assert.equal([...rows].sort().join(), 'claude/still-open:pages/open.html,main:pages/landed.html,master:cem/x.html');
    const chip = host.querySelector('[data-fab-recent-filter]');
    assert.notEqual(chip.style.display, 'none');
    assert.match(chip.textContent, /One session's work, open and merged, pages only/);
    assert.ok(told.length > 0, 'the launcher tells the app, which keeps the address');

    // A second read of the same session reads no commit twice.
    const before = calls.filter(c => / req commits\//.test(c)).length;
    await d.loadRecent(true);
    assert.equal(calls.filter(c => / req commits\//.test(c)).length, before, 'a commit is read once');

    // The chip's clear goes back to every session's work.
    d.recentFilterClear();
    await until(() => d.recentAt && !d.recentSession, 'the full list read');
    await tick(3);
    assert.equal(d.recentSession, '');
    assert.equal(chip.style.display, 'none');
    assert.ok(d.recentCards.some(c => c.number === 4), 'every session\'s open PRs list again');
    assert.equal(d.FLOOR_ALIAS.renders, 'recent', 'floor=renders names the same view');
  } finally { delete window.__app; d.closeFloor(); }
});

test('the shell: ?floor= is read beside the view, kept by every stamp, and moved by the launcher with replaceState', async () => {
  const search = `?view=pages&floor=renders&floor.session=${ID}&floor.only=pages`;
  const { shell, history } = makeShell({ search });
  assert.deepEqual({ ...shell.floorSpec }, { tab: 'recent', session: ID, only: 'pages' }, 'seeded from the address');
  let p = shell.deepLinkParams(new URLSearchParams());
  assert.equal(p.get('floor'), 'recent', 'kept by the stamp before the launcher mounts');
  assert.equal(p.get('floor.session'), ID);
  assert.equal(p.get('floor.only'), 'pages');
  assert.deepEqual({ ...shell.floorSpecOf?.(new URLSearchParams('floor.session=' + ID)) || {} }, {}, 'floorSpecOf is the page\'s, not the shell\'s');

  const fab = { bottom: '', recentSession: '', recentOnly: '', got: [],
                floorAddress(spec) { this.got.push(spec); this.bottom = spec.tab; this.recentSession = spec.session; this.recentOnly = spec.only; } };
  shell._fabData = () => fab;
  const calls = [];
  history.pushState = (...a) => calls.push(['push', a[2]]);
  history.replaceState = (...a) => calls.push(['replace', a[2]]);

  await shell.readFloorParams(new URLSearchParams('floor.session=' + ID));
  assert.deepEqual(fab.got.at(-1), { tab: 'recent', session: ID, only: '' }, 'a filter alone names Renders');

  // An address without the keys leaves the panel as it is: a tap in Renders
  // pushes an address of its own and the panel stays up.
  await shell.readFloorParams(new URLSearchParams('view=pages'));
  assert.equal(fab.got.length, 1);
  assert.equal(fab.bottom, 'recent');

  // The launcher moves: the address follows, in place.
  fab.recentOnly = 'pages';
  shell.floorMoved();
  assert.deepEqual(calls.map(c => c[0]), ['replace']);
  assert.match(calls[0][1], new RegExp(`floor=recent&floor.session=${ID}&floor.only=pages`));
  fab.bottom = 'console';
  shell.floorMoved();
  assert.doesNotMatch(calls[1][1], /floor/, 'a tool view is not addressed');
  shell.floorMoved();
  assert.equal(calls.length, 2, 'no move, no stamp');
  p = shell.deepLinkParams(new URLSearchParams('floor=recent&floor.session=x'));
  assert.equal(p.has('floor') || p.has('floor.session'), false, 'a panel put away clears its keys');
  assert.equal(new URLSearchParams(shell._dockKeys('view=pages&floor=recent&floor.only=pages')).toString(), '', 'a dropped address keeps no floor keys for the dock');
});
