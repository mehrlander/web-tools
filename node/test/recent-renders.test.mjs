// kits/recent-renders.js and the FAB floor panel's Recent tab (inquiry
// fab-sidebar-state-y2oe6d, question 10): rows from the activity cache's open
// PRs, newest push first, pages before documents before data, generated files
// left out; and a tap that hands the file to the showing rules.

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
  const csv = readFileSync(path.join(repoRoot, 'docs/commit-rules.csv'), 'utf8').trim().split('\n').slice(1);
  const outputs = csv.flatMap(line => (line.match(/^(?:[^,]*,){5}([^,]*)/) || [])[1]?.split(';') || []).filter(Boolean);
  assert.ok(outputs.length > 5, 'the outputs column was read');
  for (const o of outputs) {
    const probe = o.endsWith('/') || !/\.\w+$/.test(o) ? o.replace(/\/?$/, '/x.md') : o;
    assert.ok(R.GENERATED.test(probe), o + ' is written by the commit hook but would list as recent work');
  }
  assert.ok(!R.GENERATED.test('docs/showing-mechanisms.csv'), 'a hand-kept registry still lists');
});

test('the Recent tab reads the cache on opening, and a tap opens the showing rule\'s target', async () => {
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://localhost/web-tools/app/' });
  window.localStorage.setItem('ghToken', 'test-token');
  window.RecentRenders = R;
  const calls = [];
  const Real = window.GH;
  class FakeGH {
    constructor(o) { this.repo = o.repo; }
    static ago() { return '1h ago'; }
    async get(p) {
      calls.push(this.repo + ' get ' + p);
      if (p === 'state/activity.json') return { text: JSON.stringify({ repos }) };
      if (p === '.web-tools.json') return { text: JSON.stringify(this.repo === 'mehrlander/budget-drs'
        ? { showing: { app: 'app/view/app.html', app_dir: 'app/', views: { cem: 'cem/' } } } : {}) };
      throw new Error('404');
    }
    async req(p) { calls.push(this.repo + ' req ' + p); return [{ filename: 'docs/new.md', status: 'added' }]; }
  }
  FakeGH.FRESH = { cache: 'no-store' };
  window.GH = FakeGH;
  const Alpine = await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js',
    'lib/alpineComponents/path-picker.js', 'lib/alpineComponents/fab.js']);
  window.GH = FakeGH;
  const host = window.document.createElement('div');
  host.innerHTML = '<div x-data="fab()" data-repo="mehrlander/web-tools" data-path="pages/index.html"></div>';
  window.document.body.appendChild(host);
  Alpine.initTree(host);
  await tick(3);
  const d = Alpine.$data(host.firstElementChild);
  d.openFloor('recent');
  await until(() => d.recentAt, 'the Recent tab read the cache');
  assert.equal(d.bottom, 'recent');
  // One card per PR, newest push first; the fake lists docs/new.md for every PR.
  assert.deepEqual(d.recentCards.map(c => c.number + ':' + c.files.join(',')),
    ['2:pages/b.html,docs/new.md', '9:cem/x.html,docs/new.md', '1:docs/new.md']);
  assert.equal(d.recentNext.number, 2, 'up next is the newest card not yet rendered');
  assert.equal(calls.filter(c => c.includes('activity.json')).length, 1);
  assert.equal(calls.filter(c => c.includes('/files')).length, 3, 'one file list per PR, newest few only');
  await tick(3);
  // On screen, a row per file and no pull request: no card, no strip.
  const rows = d.recentBands.flatMap(b => b.rows);
  assert.equal(new Set(rows.map(r => r.card.repo + ':' + r.path)).size, rows.length, 'a file changed on two branches is one row');
  assert.equal(rows.map(r => r.at).join(), [...rows.map(r => r.at)].sort().reverse().join(), 'newest change first');
  assert.equal(host.querySelectorAll('[data-fab-recent-row]').length, rows.length);
  assert.equal(host.querySelectorAll('[data-fab-recent-card], [data-fab-recent-strip], [data-fab-recent-up-next]').length, 0);
  assert.ok(host.querySelector('[data-fab-recent-band] h3'), 'the rows sit under a band heading');
  assert.ok(!/session_|01AbCdEf/.test(host.querySelector('[data-fab-recent]').textContent), 'no session id on screen');

  // The panel header's clock: the time, and the newest push's age, ticking
  // only while the panel is up.
  const clock = host.querySelector('[data-fab-panel-clock]');
  assert.ok(host.querySelector('[data-fab-clock-tick]'), 'the clock ticks while the panel is up');
  assert.match(clock.textContent, /last push \d+ (min|h|d) ago/);
  assert.match(clock.textContent, /\d{1,2}:\d{2}/);
  // Under five minutes the age counts seconds, and the ring drains toward
  // the next read, which the tick starts once RECENT_EVERY has passed.
  d.recentCards = [...d.recentCards, { ...d.recentCards[0], number: 77, updatedAt: new Date(Date.now() - 134000).toISOString() }];
  d.clockNow = Date.now(); await tick(2);
  assert.match(clock.textContent, /last push 2 min 1[34] s ago/);
  const ring = host.querySelector('[data-fab-recent-ring]');
  assert.ok(ring && !ring.classList.contains('invisible'), 'the ring shows on the Recent view');
  assert.ok(+ring.querySelector('[role=progressbar]').getAttribute('aria-valuenow') > 90, 'nearly full just after a read');
  assert.match(ring.getAttribute('data-title-tip'), /^Next read of the activity cache in \d min \d+ s$/);
  const reads = calls.filter(c => c.includes('activity.json')).length;
  d.recentAt -= d.RECENT_EVERY; d.clockTick(); await tick(4);
  assert.equal(calls.filter(c => c.includes('activity.json')).length, reads + 1, 'a due read happens on the tick');
  d.clockTick(); await tick(2);
  assert.equal(calls.filter(c => c.includes('activity.json')).length, reads + 1, 'and only once');
  d.recentCards = d.recentCards.filter(c => c.number !== 77);
  d.closeFloor(); await tick(2);
  assert.equal(host.querySelector('[data-fab-clock-tick]'), null, 'and stops when it is put away');

  // A second open within the minute reads nothing.
  d.closeFloor(); await tick(2); d.openFloor('recent'); await tick(3);
  assert.equal(calls.filter(c => c.includes('activity.json')).length, reads + 1);

  // A tap renders through the showing rules, and marks its card seen, so up
  // next moves on to the newest card still unseen.
  const went = [];
  d.goTarget = (t) => went.push(t);
  const card = (n) => d.recentCards.find(c => c.number === n);
  await d.openRecentFile(card(9), 'cem/x.html');
  assert.equal(went[0].addr, 'mehrlander/budget-drs@claude/mid:app/view/app.html?view=cem');
  assert.equal(card(9).seen, true);
  await d.openRecentFile(card(2), 'docs/new.md');
  assert.equal(went[1].url.includes('#data=mehrlander/web-tools@claude/new:docs/new.md'), true);
  assert.equal(d.recentOpened, card(2).key);
  assert.equal(d.recentNext.number, 1, 'with 2 and 9 rendered, 1 is up next');

  // INSIDE THE APP NOTHING LEAVES, and each button says so before the tap.
  // The app answers where a link goes with the resolver a dropped link takes
  // (kits/link-route.js, wired as app/index.html's linkRoute) and opens it
  // with openLinkRoute, so the panel stays. One assertion per target kind:
  // a document or data file, a page, a page declared as an app view, and a
  // page off the app, which must leave and is drawn dashed with an arrow.
  new window.Function(readFileSync(path.join(repoRoot, 'lib/kits/link-route.js'), 'utf8'))();
  const pushed = [], opened = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0;
  window.__app = { DEFAULT_REPO: 'mehrlander/web-tools', restoreFromUrl() { restored++; },
                   linkRoute(text, gesture) { return window.LinkRoute.resolve(text, { loc: window.location, hub: 'mehrlander/web-tools',
                     appViews: [], estate: [], branches: {}, gesture }); },
                   async openLinkRoute(r) { opened.push(r); return true; } };
  const button = (f) => [...host.querySelectorAll('[data-fab-recent-row] button')].find(b => (b.getAttribute('data-title-tip') || '').endsWith(': ' + f));
  try {
    d.recentPlans = {}; await d._recentPlan(); await tick(3);
    const plan = (n, f) => d.recentPlans[card(n).key + ':' + f];
    // A document: the app's file view.
    assert.equal(plan(2, 'docs/new.md').open, 'file');
    assert.equal(button('docs/new.md').getAttribute('data-fab-stays'), 'yes');
    await d.openRecentFile(card(2), 'docs/new.md');
    assert.match(pushed[0], /\?ref=claude\/new&file=docs\/new\.md$/);
    // A page: framed in the page area at its branch.
    assert.equal(plan(2, 'pages/b.html').stays, true);
    assert.equal(button('pages/b.html').getAttribute('data-fab-stays'), 'yes');
    assert.equal(button('pages/b.html').querySelector('[data-fab-recent-leaves]').style.display, 'none', 'no arrow on a button that stays');
    await d.openRecentFile(card(2), 'pages/b.html');
    assert.match(opened[0].href, /\?app=mehrlander\/web-tools@claude\/new:pages\/b\.html$/);
    // A page a repo declares as an app view (budget-drs's showing block).
    assert.equal(plan(9, 'cem/x.html').stays, true);
    await d.openRecentFile(card(9), 'cem/x.html');
    assert.match(opened[1].href, /\?app=mehrlander\/budget-drs@claude\/mid:app\/view\/app\.html#view=cem$/);
    // A hub page (the branch page) also opens through the resolver.
    assert.equal(d.recentGoStays(d.recentBranchPage(card(2))), true);
    d.recentGoPage(d.recentBranchPage(card(2)));
    assert.match(opened[2].href, /\?app=mehrlander\/web-tools:pages\/branch\.html#gh=mehrlander\/web-tools&pr=2$/);
    assert.equal(restored, 1, 'only the file view routed through restoreFromUrl');
    assert.equal(went.length, 2, 'none of these taps left the app');
  } finally { delete window.__app; window.history.pushState = push; }
  // Off the app, a page with no renderer to re-address must leave: dashed,
  // with the arrow, and a tip naming where it goes.
  d.recentPlans = {}; await d._recentPlan(); await tick(3);
  const leaving = button('pages/b.html');
  assert.equal(leaving.getAttribute('data-fab-stays'), 'no');
  assert.ok(leaving.classList.contains('border-dashed'));
  assert.notEqual(leaving.querySelector('[data-fab-recent-leaves]').style.display, 'none');
  assert.match(leaving.getAttribute('data-title-tip'), /^Leaves for another page/);
  assert.equal(d.recentGoStays(d.recentBranchPage(card(2))), false);

  // The header's Recent pill opens the view.
  d.closeFloor(); await tick(2); d.openFloor('front'); await tick(3);
  host.querySelector('[data-fab-bottom-recent]').click(); await tick(3);
  assert.equal(d.bottom, 'recent');
  d.closeFloor(); await tick(2);
  assert.equal(d.bottom, '');
  window.GH = Real;
});

test('cards follow one session: only the PRs whose commits name it', () => {
  const { cards } = R.cards(repos, { follow: 'https://claude.ai/code/session_01AbCdEfGh' });
  assert.deepEqual(cards.map(c => c.number), [2]);
  assert.deepEqual(R.cards(repos, { follow: 'https://claude.ai/code/session_none' }).cards, []);
});

test('label names SKILL.md and README.md by their folder, and anything else by its name', () => {
  assert.equal(R.label('skills/user-calls/SKILL.md'), 'user-calls skill');
  assert.equal(R.label('plugins/h/skills/tasks/SKILL.md'), 'tasks skill');
  assert.equal(R.label('docs/envelopes/README.md'), 'envelopes README');
  assert.equal(R.label('README.md'), 'README.md');
  assert.equal(R.label('pages/index.html'), 'index.html');
});
