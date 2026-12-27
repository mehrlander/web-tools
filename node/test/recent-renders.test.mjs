// kits/recent-renders.js and the open half of the FAB floor panel's New page
// (inquiry fab-sidebar-state-y2oe6d, question 10, and PAGES_BODY in
// lib/kits/fab-new.js since 2026-12-08): rows from the activity
// cache's open PRs, newest push first, pages before documents before data,
// generated files left out; pages() merging them with merged PRs' pages, one
// row per page; and a tap that hands the file to the showing rules.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { loadKit, makeWindow, mount, repoRoot, runLib, startAlpine, tick, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const win = loadKit('recent-renders', { window: loadKit('csv') });
const R = win.RecentRenders;

const repos = {
  'mehrlander/web-tools': { openPRs: [
    { number: 2, head: 'claude/new', updatedAt: '2026-12-03T20:00:00Z', sessions: ['https://claude.ai/code/session_01AbCdEfGh'],
      pages: ['pages/index.html', 'pages/b.html'] },
    { number: 1, head: 'claude/old', updatedAt: '2026-12-01T10:00:00Z', sessions: [], pages: [] },
  ] },
  'mehrlander/budget-drs': { openPRs: [
    { number: 9, head: 'claude/mid', updatedAt: '2026-12-02T12:00:00Z', sessions: [], pages: ['cem/x.html'] },
  ] },
};

test('rows list open PRs newest first, and a PR with no viewable file lists nothing', () => {
  const rows = R.rows(repos);
  assert.deepEqual(rows.map(r => r.repo + '#' + r.number + ':' + r.path),
    ['mehrlander/web-tools#2:pages/b.html', 'mehrlander/budget-drs#9:cem/x.html']);
  assert.equal(rows[0].branch, 'claude/new');
  assert.equal(R.sessionShort(rows[0].session), '01AbCdEf');
  assert.equal(rows[0].fromCache, true);
});

test('a fetched file list adds documents and data after pages, capped per PR', () => {
  const pr = R.prs(repos)[0];
  const files = { [R.filesKey(pr)]: ['docs/x.md', 'data/y.csv', 'dist/web-tools.js', 'lib/z.js', 'docs/kits.csv', 'notes.md'] };
  const rows = R.rows(repos, { files, perPr: 3 }).filter(r => r.number === 2);
  assert.deepEqual(rows.map(r => r.path), ['pages/b.html', 'docs/x.md', 'notes.md']);
  assert.equal(rows[2].more, 1, 'the last row says how many it left');
  assert.equal(rows[0].fromCache, false);
});

test('every file docs/commit-rules.csv says the hook writes is a generated file to the kit', () => {
  const outputs = win.Csv.rows(readFileSync(path.join(repoRoot, 'docs/commit-rules.csv'), 'utf8')).flatMap(row => win.Csv.list(row.outputs));
  assert.ok(outputs.length > 5, 'the outputs column was read');
  // A hand-kept page whose marked regions a rule writes (node/build/
  // toss-inline.mjs) is still recent work when it changes.
  const REGIONS = new Set(['pages/toss-render.html']);
  for (const o of outputs.filter(o => !REGIONS.has(o))) {
    const probe = o.endsWith('/') || !/\.\w+$/.test(o) ? o.replace(/\/?$/, '/x.md') : o;
    assert.ok(R.GENERATED.test(probe), o + ' is written by the commit hook but would list as recent work');
  }
  assert.ok(!R.GENERATED.test('docs/showing-mechanisms.csv'), 'a hand-kept registry still lists');
});

test('changes() keeps one row per pull request with its pages as items, a page or a walkthrough or neither, each with its diff', () => {
  const body = (walk) => '[//]: # (guide)\n\n## What this PR does\nX.\n' + (walk ? '👁️‍🗨️ [Walkthrough](' + walk + ')\n' : '') + '[//]: # (/guide)\n';
  const open = {
    'mehrlander/web-tools': { openPRs: [
      { number: 5, head: 'claude/a', updatedAt: '2026-12-07T10:00:00Z', pages: ['pages/b.html'] },
      { number: 6, head: 'claude/b', updatedAt: '2026-12-07T09:00:00Z', pages: [], body: body('https://mehrlander.github.io/web-tools/app/?view=map#look=m1') },
      { number: 7, head: 'claude/c', updatedAt: '2026-12-07T08:00:00Z', pages: [], body: body('') },
    ] },
  };
  const merged = [
    { repo: 'mehrlander/web-tools', number: 3, at: '2026-12-05T10:00:00Z', line: 'Older.', hkey: 'headline W/old',
      targets: [{ kind: 'page', id: 'page:pages/b.html', repo: 'mehrlander/web-tools', path: 'pages/b.html', label: 'Index' },
                { kind: 'view', id: 'view:docs', label: 'Docs', url: 'u' }] },
    { repo: 'mehrlander/web-tools', number: 4, at: '2026-12-08T10:00:00Z', targets: [], walk: '' },
    // Read twice, once before its last change: the later reading is the row.
    { repo: 'mehrlander/web-tools', number: 4, at: '2026-12-01T10:00:00Z', targets: [], walk: '' },
  ];
  const out = R.changes(open, { merged });
  const { rows } = out;
  assert.deepEqual(rows.map(r => r.id + '@' + r.state + ':' + r.items.map(t => t.id).join(',')),
    ['mehrlander/web-tools#4@main:',
     'mehrlander/web-tools#5@open:mehrlander/web-tools:pages/b.html', 'mehrlander/web-tools#6@open:', 'mehrlander/web-tools#7@open:',
     'mehrlander/web-tools#3@main:mehrlander/web-tools:pages/b.html,view:docs'],
    'one row per pull request, newest first, a PR with neither a page nor a walkthrough included; the page both #5 and #3 changed is an item of each');
  assert.equal(out.left, undefined, 'nothing is left out, so nothing is counted as left');
  assert.equal(rows[2].walk, 'https://mehrlander.github.io/web-tools/app/?view=map#look=m1', 'a change with no page and a walkthrough is a row with no items');
  assert.deepEqual(rows.map(r => r.diff), [4, 5, 6, 7, 3].map(n => 'https://mehrlander.github.io/web-tools/pages/branch.html#gh=mehrlander/web-tools&pr=' + n),
    'every row carries its diff on the branch page, where a row with no walkthrough opens');
  assert.equal(R.diffHref('a/b', 9, 'https://localhost/web-tools/'), 'https://localhost/web-tools/pages/branch.html#gh=a/b&pr=9', 'written against another site root');
  assert.equal(rows[4].headline, 'Older.');
  assert.deepEqual(rows.map(r => r.was), [
    ['main:walk:mehrlander/web-tools#4'],
    [R.filesKey(R.prs(open)[0]) + ':pages/b.html'], [R.filesKey(R.prs(open)[1]) + ':walk'], [R.filesKey(R.prs(open)[2]) + ':walk'],
    ['main:mehrlander/web-tools:pages/b.html', 'main:view:docs']], 'the page rows each change replaces, keyed as they were');
  assert.equal(R.walkthrough('no guide 👁️‍🗨️ [Walkthrough](pages/x.html#look=a1)'), 'pages/x.html#look=a1', 'without markers the whole body is read');
  assert.equal(R.walkthrough(body('')), '');
  assert.equal(R.walkthrough('[Walkthrough](pages/x.html)'), '', 'a link with no look id is no walkthrough');
  assert.equal(R.summary('[//]: # (guide)\n\n## What this PR does\n\nThe **New** page lists `x` [y](z).\n👁️‍🗨️ [Walkthrough](a#look=b)\n## Why\n[//]: # (/guide)'),
    'The New page lists x y.', 'the guide line, its emphasis, code and links read as text');
  assert.equal(R.summary('## What this PR does\n👁️‍🗨️ [Walkthrough](a#look=b)\n\nLine two.'), 'Line two.', 'the Walkthrough line is not the summary');
  assert.equal(R.summary('## What this PR does\n\n## Why\n'), '', 'an empty section has none');
  assert.equal(R.summary('no guide'), '');
});

test('one reading of a guide gives the change its sentence, walkthrough, look and session', () => {
  const body = 'Intro #look=outside\n[//]: # (guide)\n## What this PR does\n👁️‍🗨️ [Walkthrough](https://x/pages/a.html#look=abc-12)\n\nThe Render tab lists the page\'s changes.\n## Why\n[//]: # (/guide)\nhttps://claude.ai/code/session_01AbC';
  const { text, ...read } = R.readGuide(body);
  assert.deepEqual(read, { sentence: 'The Render tab lists the page\'s changes.', walk: 'https://x/pages/a.html#look=abc-12', look: 'abc-12', session: 'session_01AbC' },
    'the Walkthrough line is not the sentence');
  assert.match(text, /^## What this PR does[^]*## Why$/, 'the text between the markers');
  assert.deepEqual(R.readGuide('## What this PR does\n\nOne line.'), { text: '## What this PR does\n\nOne line.', sentence: 'One line.', walk: '', look: '', session: '' }, 'no markers: the whole body is read');
  assert.deepEqual(R.readGuide(null), { text: '', sentence: '', walk: '', look: '', session: '' });
});

test('changes() keeps every commit no pull request brought in as its own row, with the commit it opens at', () => {
  const loose = (sha, at) => ({ pr: 'a/b@' + sha, repo: 'a/b', number: null, sha, at, title: sha, targets: [] });
  const { rows } = R.changes({}, { merged: [loose('c1', '2026-12-08T10:00:00Z'), loose('c2', '2026-12-08T09:00:00Z')] });
  assert.deepEqual(rows.map(r => [r.id, r.sha]), [['a/b@c1', 'c1'], ['a/b@c2', 'c2']]);
});

test('the New page reads the cache on opening, and a tap opens the showing rule\'s target', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  window.localStorage.setItem('ghToken', 'test-token');
  window.RecentRenders = R;
  const gh = fakeGH({
    files: {
      'state/activity.json': { repos },
      'mehrlander/budget-drs:.web-tools.json': { showing: { app: 'app/view/app.html', app_dir: 'app/', views: { cem: 'cem/' } } },
      'mehrlander/web-tools:.web-tools.json': {},
    },
    answers: { '/search/issues': { total_count: 0, items: [] }, 'commits': [], 'pulls': [], 'pulls/*/files': [{ filename: 'docs/new.md', status: 'added' }] },
  });
  const filesRead = () => gh.reads.filter(p => p.endsWith(':state/activity.json')).length;
  // Once the file is held, a read asks only whether it moved.
  const cacheReads = () => filesRead() + gh.requests.filter(r => r.path === 'git/trees/main:state').length;
  window.GH = gh.GH;
  await startAlpine(window, ['lib/vanilla-bundle.js', ...STATE_FILES, 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/repo-mark.js',
    'lib/kits/user-calls.js', 'lib/kits/pulls.js', 'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  const { el: host, data: d } = await mount(window, '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>');
  d.openFloor('recent');
  await until(() => d.recentAt, 'the New page read the cache');
  assert.equal(d.bottom, 'new', 'Recent, the Renders page\'s name, opens New');
  // One card per PR, newest push first; the fake lists docs/new.md for every PR.
  assert.deepEqual(d.recentCards.map(c => c.number + ':' + c.files.join(',')),
    ['2:pages/b.html,docs/new.md', '9:cem/x.html,docs/new.md', '1:docs/new.md']);
  assert.equal(cacheReads(), 1);
  assert.equal(gh.requests.filter(r => r.path.endsWith('/files')).length, 3, 'one file list per PR, newest few only');
  await tick(3);
  // On screen, those rows and nothing else that names a pull request.
  const rows = d.pageBands.flatMap(b => b.rows);
  assert.equal(rows.map(r => r.number).join(), '2,9,1', 'one row per pull request, newest change first');
  await until(() => host.querySelectorAll('[data-fab-page-row]').length === rows.length, 'a row drawn for each pull request');
  assert.ok(host.querySelector('[data-fab-pages-band] h3'), 'the rows sit under a band heading');
  assert.ok(!/session_|01AbCdEf/.test(host.querySelector('[data-fab-pages]').textContent), 'no session id on screen');
  const pr2 = [...host.querySelectorAll('[data-fab-page-row][data-state="open"] [data-fab-page-state]')].map(e => e.textContent.trim());
  assert.deepEqual(pr2, ['#2', 'budget-drs#9', '#1'], 'an open row names its pull request');
  const rest = host.querySelector('[data-fab-pages]').cloneNode(true);
  for (const r of rest.querySelectorAll('[data-fab-page-row]')) r.remove();
  assert.doesNotMatch(rest.textContent, /#\d/, 'and nothing outside the rows does');
  const pills = [...host.querySelectorAll('[data-fab-page-row] [data-fab-page-pill]')].map(e => e.textContent.trim());
  assert.ok(pills.includes('budget-drs · cem/x.html'), 'another repo\'s file says its repo and path: ' + pills.join());
  assert.ok(pills.includes('pages/b.html'), 'a file of this repo says its path: ' + pills.join());
  assert.ok(!pills.includes('docs/new.md'), 'a document is not a row of New: renderables only');

  // The panel header's clock: the time, and the newest push's age, ticking
  // only while the panel is up.
  const clock = host.querySelector('[data-fab-panel-clock]');
  assert.ok(host.querySelector('[data-fab-clock-tick]'), 'the clock ticks while the panel is up');
  // The age is compact (the owner, 2026-12-08): 42m, 3h, 2d.
  assert.match(clock.querySelector('[data-fab-push-age]').textContent.trim(), /^\d+(m|h|d)$/);
  assert.match(clock.textContent, /\d{1,2}:\d{2}/);
  // Under five minutes the age counts seconds, and the ring drains toward
  // the next read, which the tick starts once RECENT_EVERY has passed.
  d.recentCards = [...d.recentCards, { ...d.recentCards[0], number: 77, updatedAt: new Date(Date.now() - 121000).toISOString() }];
  d.clockNow = Date.now(); await tick(2);
  assert.match(clock.querySelector('[data-fab-push-age]').textContent.trim(), /^2m \d+s$/);
  // A hover tip says what the age is and that a tap opens more (the owner,
  // 2026-12-08: the icon and age alone did not say).
  const latest = d.recentCards.find(c => c.number === 77);
  assert.match(clock.querySelector('[data-fab-push-age]').getAttribute('data-title-tip'),
    new RegExp('^Newest push, 2 min \\d+ s ago: ' + latest.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\. Tap for details\\.$'));
  const ring = host.querySelector('[data-fab-recent-ring]');
  assert.ok(ring && !ring.classList.contains('invisible'), 'the ring shows on the Recent view');
  assert.ok(+ring.querySelector('[role=progressbar]').getAttribute('aria-valuenow') > 90, 'nearly full just after a read');
  // The ring is the refresh (the owner, 2026-12-08): a button whose tip
  // names the read a tap makes and when the clock makes it on its own.
  assert.equal(ring.tagName, 'BUTTON');
  assert.match(ring.getAttribute('data-title-tip'), /^Read .+ again\. Next read in \d min \d+ s$/);
  // The seconds dot turns a tenth of a turn a tick, forward only, so the ring
  // visibly moves while the drain does not.
  const dot = ring.querySelector('[data-fab-recent-seconds]');
  d._clockFrom = d.clockNow - 3000; await tick(2);
  assert.match(dot.getAttribute('style'), /rotate\(108deg\)/);
  d._clockFrom = d.clockNow - 13000; await tick(2);
  assert.match(dot.getAttribute('style'), /rotate\(468deg\)/, 'past a full turn it keeps going forward');
  // A tap on the age pins a panel-tip on the newest push, from the cards
  // already read: its title, number, repository, branch, summary, age and a
  // link to its branch page.
  d.recentCards = d.recentCards.map(c => c.number === 77 ? { ...c, summary: 'Ships the thing.' } : c);
  runLib(window, 'lib/kits/panel-tip.js');
  const age = clock.querySelector('[data-fab-push-age]');
  age.click(); await tick(4);
  const tip = window.document.querySelector('[data-fab-push-tip]');
  // x-show reveals the tip an animation frame after the tap; tick(4) covers
  // it only while loading the panel-tip kit happens to take longer. Wait.
  await until(() => tip && tip.style.display !== 'none', 'the push panel-tip');
  assert.ok(tip && tip.style.display !== 'none', 'the panel-tip opens');
  assert.equal(tip.querySelector('[data-part="pr"]').textContent.trim(), d.recentCards.find(c => c.number === 77).repo + '#77');
  assert.equal(tip.querySelector('[data-part="summary"]').textContent, 'Ships the thing.');
  assert.match(tip.querySelector('[data-part="ago"]').textContent, /^Pushed 2 min \d+ s ago$/);
  assert.match(tip.querySelector('[data-part="open"]').getAttribute('href'), /pages\/branch\.html#gh=.+&pr=77$/);
  assert.equal(tip.querySelector('[data-wt-panel-tip-close]'), null, 'pinned, it draws no ✕');
  assert.equal(tip.querySelector('.pr-9'), null, 'and keeps no column for one');
  age.click(); await tick(2);
  assert.equal(d.pushTip, null, 'a second tap puts it away');
  const reads = cacheReads();
  d.recentAt -= d.RECENT_EVERY; d.clockTick(); await tick(4);
  assert.equal(cacheReads(), reads + 1, 'a due read happens on the tick');
  d.clockTick(); await tick(2);
  assert.equal(cacheReads(), reads + 1, 'and only once');
  assert.equal(filesRead(), 1, 'the cache has not moved, so its file is not read again');
  // A due read that fails starts the wait over: the next second asks nothing.
  const { req } = window.GH.prototype;
  let asked = 0;
  window.GH.prototype.req = async (path) => { if (/state/.test(path)) asked++; throw new Error('offline'); };
  d.recentAt -= d.RECENT_EVERY; d._recentTry = 0;
  d.clockTick();
  await until(() => asked && !d.recentLoading, 'the read that fails');
  const tried = asked;
  assert.ok(+ring.querySelector('[role=progressbar]').getAttribute('aria-valuenow') > 90, 'the ring is full again');
  d.clockTick();
  assert.deepEqual([d.recentLoading, asked], [false, tried]);
  window.GH.prototype.req = req;
  d.recentAt += d.RECENT_EVERY;
  d.recentCards = d.recentCards.filter(c => c.number !== 77);
  d.closeFloor(); await tick(2);
  assert.ok(host.querySelector('[data-fab-clock-tick]'), 'and keeps ticking in the standing footer when it is put away');
  d.footerOn = false; d.panelClock(false); await tick(2);
  assert.equal(host.querySelector('[data-fab-clock-tick]'), null, 'and stops with no footer');

  // A second open within the minute reads nothing.
  d.closeFloor(); await tick(2); d.openFloor('recent'); await tick(3);
  assert.equal(cacheReads(), reads + 1);

  // A tap renders through the showing rules, and marks its card seen.
  const went = [];
  d.goTarget = (t) => went.push(t);
  const card = (n) => d.recentCards.find(c => c.number === n);
  const openFile = (c, path) => d.openRecentRow({ key: c.key, repo: c.repo, branch: c.branch, path });
  await d.pagesGo(d.pageItems.find(t => t.path === 'cem/x.html'));
  assert.equal(went[0].addr, 'mehrlander/budget-drs@claude/mid:app/view/app.html?view=cem');
  assert.equal(card(9).seen, true);
  await openFile(card(2), 'docs/new.md');
  assert.equal(went[1].url.includes('#data=mehrlander/web-tools@claude/new:docs/new.md'), true);
  assert.equal(d.recentOpened, card(2).key);

  // INSIDE THE APP NOTHING LEAVES, and each button says so before the tap.
  // The app answers where a link goes with the resolver a dropped link takes
  // (kits/link-route.js, wired as app/index.html's linkRoute) and opens it
  // with openLinkRoute, so the panel stays. One assertion per target kind:
  // a document or data file, a page, a page declared as an app view, and a
  // page off the app, which must leave and is drawn dashed with an arrow.
  runLib(window, 'lib/kits/link-route.js');
  const pushed = [], opened = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0;
  window.__app = { DEFAULT_REPO: 'mehrlander/web-tools', restoreFromUrl() { restored++; },
                   linkRoute(text, gesture) { return window.LinkRoute.resolve(text, { loc: window.location, hub: 'mehrlander/web-tools',
                     appViews: [], estate: [], branches: {}, gesture }); },
                   async openLinkRoute(r) { opened.push(r); return true; } };
  const button = (f) => [...host.querySelectorAll('[data-fab-page-row] button')].find(b => (b.getAttribute('data-title-tip') || '').endsWith(': ' + f));
  try {
    d.recentPlans = {}; await d._recentPlan(); await tick(3);
    const plan = (n, f) => d._planOf({ key: card(n).key, repo: card(n).repo, branch: card(n).branch, path: f });
    // A document: the app's file view.
    assert.equal((await plan(2, 'docs/new.md')).open, 'file');
    await openFile(card(2), 'docs/new.md');
    assert.match(pushed[0], /\?ref=claude\/new&file=docs\/new\.md$/);
    // A page: framed in the page area at its branch.
    assert.equal((await plan(2, 'pages/b.html')).stays, true);
    assert.equal(button('pages/b.html').getAttribute('data-fab-stays'), 'yes');
    assert.ok(button('pages/b.html').hasAttribute('data-fab-page-pill'), 'the page\'s pill, not its row: the row opens the diff');
    await until(() => button('pages/b.html').querySelector('[data-fab-recent-leaves]').style.display === 'none', 'no arrow on a button that stays');
    await openFile(card(2), 'pages/b.html');
    assert.match(opened[0].href, /\?app=mehrlander\/web-tools@claude\/new:pages\/b\.html$/);
    // A page a repo declares as an app view (budget-drs's showing block).
    assert.equal((await plan(9, 'cem/x.html')).stays, true);
    await openFile(card(9), 'cem/x.html');
    assert.match(opened[1].href, /\?app=mehrlander\/budget-drs@claude\/mid:app\/view\/app\.html#view=cem$/);
    // A hub page (the branch page) also opens through the resolver.
    assert.equal(d._routeStays(d._pageRoute(d.recentBranchPage(card(2)))), true);
    d.recentGoPage(d.recentBranchPage(card(2)));
    assert.match(opened[2].href, /\?app=mehrlander\/web-tools:pages\/branch\.html#gh=mehrlander\/web-tools&pr=2$/);
    // A row with no walkthrough opens its pull request's diff on the branch
    // page, in place; #1 changed no page, so its row has no pill and still
    // goes somewhere.
    const row1 = d.pageRows.find(r => r.number === 1);
    assert.equal(row1.items.length, 0, 'a PR with no page is a row with no pills');
    assert.match(d.pageWhere(row1), /: the diff of #1$/);
    await d.pagesGo(row1);
    assert.match(opened[3].href, /\?app=mehrlander\/web-tools:pages\/branch\.html#gh=mehrlander\/web-tools&pr=1$/, 'the row opens its diff');
    const r2 = d.pageRows.find(r => r.number === 2);
    await d.pagesGo(r2);
    assert.match(opened[4].href, /pages\/branch\.html#gh=mehrlander\/web-tools&pr=2$/, 'a row with pages but no walkthrough opens its diff too, not its first page');
    assert.equal(restored, 1, 'only the file view routed through restoreFromUrl');
    assert.equal(went.length, 2, 'none of these taps left the app');
  } finally { delete window.__app; window.history.pushState = push; }
  // Off the app, a page with no renderer to re-address must leave: dashed,
  // with the arrow, and a tip naming where it goes.
  d.recentPlans = {}; await d._recentPlan(); await tick(3);
  const leaving = button('pages/b.html');
  assert.equal(leaving.getAttribute('data-fab-stays'), 'no');
  assert.ok(leaving.classList.contains('border-dashed'));
  // x-show clears the arrow's display a tick after the attributes update, so
  // wait for it rather than read it at once (this was intermittent).
  await until(() => leaving.querySelector('[data-fab-recent-leaves]').style.display !== 'none', 'the arrow shows on a button that leaves');
  assert.match(leaving.getAttribute('data-title-tip'), /^Leaves for another page/);
  assert.equal(d._routeStays(d._pageRoute(d.recentBranchPage(card(2)))), false);

  // The header's New pill opens the view; Renders has none of its own.
  d.closeFloor(); await tick(2); d.openFloor('branches'); await tick(3);
  const tabs = [...host.querySelectorAll('[data-fab-bottom-tabs] [role=tab]')].map(e => e.textContent.trim());
  assert.ok(tabs.includes('New') && !tabs.some(t => /Recent|Renders/.test(t)), tabs.join());
  host.querySelector('[data-fab-bottom-new]').click(); await tick(3);
  assert.equal(d.bottom, 'new');
  d.closeFloor(); await tick(2);
  assert.equal(d.bottom, '');
});

test('cards follow one session: only the PRs whose commits name it', () => {
  const { cards } = R.cards(repos, { follow: 'https://claude.ai/code/session_01AbCdEfGh' });
  assert.deepEqual(cards.map(c => c.number), [2]);
  assert.deepEqual(R.cards(repos, { follow: 'https://claude.ai/code/session_none' }).cards, []);
});

test('walkShape counts a walkthrough\'s steps by the kind of place each lands on', () => {
  const steps = [
    { at: 'files', say: 'start page' },
    { at: 'pages/branch.html#gh=a/b@c!files' },
    { at: 'app/?view=calls&call=x!', say: 'a view, with no anchor' },
    { at: 'app/?repo=a/b&view=files&file=tracker/x.md!text:Y' },
    { at: 'pages/data-view.html?src=a/b@main:data/x.csv!css:table' },
    { at: 'app/?view=files&file=lib/x.js!line' },
    { say: 'just words' },
    null, {},
  ];
  const s = R.walkShape(steps, 'app/?view=repos&floor=new');
  assert.equal(s.steps, 7, 'a step with neither a target nor words is not one');
  assert.deepEqual(s.kinds.map(k => k.id + k.n), ['page1', 'view2', 'doc1', 'data1', 'code1', 'note1']);
  assert.equal(R.walkWords(s), '7 steps: 1 page, 2 app views, 1 document, 1 data file, 1 source file, 1 note card');
  assert.equal(R.walkWords(R.walkShape([{ at: 'x' }], 'https://mehrlander.github.io/web-tools/pages/x.html')), '1 step: 1 page');
  assert.equal(R.walkWords(null), '');
});

test('walkRef reads a stored walkthrough\'s id or a carried one\'s steps from its link', () => {
  assert.deepEqual(R.walkRef('https://mehrlander.github.io/web-tools/app/?view=repos#look=261208-abc123'), { page: 'app/?view=repos', id: '261208-abc123' });
  assert.equal(R.walkPath('261208-abc123'), 'looks/2026/12/261208-abc123.json');
  // gh-api.js owns base64 (base64-one-owner.test.mjs); a stand-in decodes here.
  win.GH = { decode: v => Buffer.from(v, 'base64url').toString('utf8') };
  const enc = Buffer.from(JSON.stringify([{ at: 'a' }, { say: 'b' }])).toString('base64url');
  const ref = R.walkRef('pages/x.html#steps=' + enc);
  assert.equal(ref.page, 'pages/x.html');
  assert.equal(R.walkShape(ref.steps, ref.page).steps, 2);
  assert.equal(R.walkRef('pages/x.html#walkthrough=tour'), null, 'a page\'s declared walkthrough is only the page\'s to count');
  assert.equal(R.walkRef('pages/x.html#look=nope'), null);
});

test('label names SKILL.md and README.md by their folder, and anything else by its name', () => {
  assert.equal(R.label('skills/user-calls/SKILL.md'), 'user-calls skill');
  assert.equal(R.label('plugins/h/skills/tasks/SKILL.md'), 'tasks skill');
  assert.equal(R.label('docs/envelopes/README.md'), 'envelopes README');
  assert.equal(R.label('README.md'), 'README.md');
  assert.equal(R.label('pages/index.html'), 'index.html');
});
