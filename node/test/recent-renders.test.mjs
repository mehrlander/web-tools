// kits/recent-renders.js and the FAB bottom panel's Recent tab (inquiry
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
  const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>' });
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
  d.openBottom('recent');
  await until(() => d.recentAt, 'the Recent tab read the cache');
  assert.equal(d.bottom, 'recent');
  // One card per PR, newest push first; the fake lists docs/new.md for every PR.
  assert.deepEqual(d.recentCards.map(c => c.number + ':' + c.files.join(',')),
    ['2:pages/b.html,docs/new.md', '9:cem/x.html,docs/new.md', '1:docs/new.md']);
  assert.equal(d.recentNext.number, 2, 'up next is the newest card not yet rendered');
  assert.equal(calls.filter(c => c.includes('activity.json')).length, 1);
  assert.equal(calls.filter(c => c.includes('/files')).length, 3, 'one file list per PR, newest few only');
  await tick(3);
  assert.equal(host.querySelectorAll('[data-fab-recent-up-next]').length, 1);
  assert.equal(host.querySelectorAll('[data-fab-recent-card]').length, 2);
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
  assert.ok(ring && !ring.classList.contains('hidden'), 'the ring shows on the Recent tab');
  assert.ok(+ring.querySelector('[role=progressbar]').getAttribute('aria-valuenow') > 90, 'nearly full just after a read');
  assert.match(ring.getAttribute('data-title-tip'), /^Next read of the activity cache in \d min \d+ s$/);
  const reads = calls.filter(c => c.includes('activity.json')).length;
  d.recentAt -= d.RECENT_EVERY; d.clockTick(); await tick(4);
  assert.equal(calls.filter(c => c.includes('activity.json')).length, reads + 1, 'a due read happens on the tick');
  d.clockTick(); await tick(2);
  assert.equal(calls.filter(c => c.includes('activity.json')).length, reads + 1, 'and only once');
  d.recentCards = d.recentCards.filter(c => c.number !== 77);
  d.closeBottom(); await tick(2);
  assert.equal(host.querySelector('[data-fab-clock-tick]'), null, 'and stops when it is put away');

  // A second open within the minute reads nothing.
  d.closeBottom(); await tick(2); d.openBottom('recent'); await tick(3);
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

  // Inside the app, a document opens in the app's own file viewer at the
  // branch, and a page goes through the address a dropped render link takes.
  const pushed = [];
  const push = window.history.pushState.bind(window.history);
  window.history.pushState = (s, t, href) => { pushed.push(href); };
  let restored = 0, dropped = '';
  window.__app = { DEFAULT_REPO: 'mehrlander/web-tools', restoreFromUrl() { restored++; },
                   dropAddress(link) { dropped = link; return { href: '/app/?app=x', here: true }; } };
  try {
    await d.openRecentFile(card(2), 'docs/new.md');
    assert.match(pushed[0], /\?ref=claude\/new&file=docs\/new\.md$/);
    await d.openRecentFile(card(2), 'pages/b.html');
    assert.match(dropped, /toss-render\.html#gh=mehrlander\/web-tools@claude\/new:pages\/b\.html$/);
    assert.equal(pushed[1], '/app/?app=x');
    d.recentGoPage(d.recentBranchPage(card(2)));
    assert.match(dropped, /pages\/branch\.html#gh=mehrlander\/web-tools&pr=2$/);
    assert.equal(restored, 3);
    assert.equal(went.length, 2, 'none of these taps left the app');
  } finally { delete window.__app; window.history.pushState = push; }

  // The sidebar's footer carries a button for the tab, which a second tap puts away.
  d.closeBottom(); d.toggle(); await tick(3);
  const btn = host.querySelector('[data-fab-footer-recent]');
  assert.ok(btn, 'the footer has a Recent button');
  btn.click(); await tick(3);
  assert.equal(d.bottom, 'recent');
  btn.click(); await tick(3);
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
