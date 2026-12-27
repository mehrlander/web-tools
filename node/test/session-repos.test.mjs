// alpineComponents/session-repos.js, the Sessions pane's Repos tab: the
// session rows folded per repo, and where each companion sits in a repo's
// orbit. An owner-qualified name and a bare one are one repo; a repo's
// companions count the sessions it shares with each other repo, with that
// repo's own total beside them; a companion sits nearer the hub the larger
// the share of the hub's sessions it was in, and the nearest and largest
// leads from twelve o'clock. A repo's sessions per day are counted over the
// span of every session's days.
//
// The tab itself is mounted twice at the end, since it is torn down when another
// tab is picked: what it keeps is its own, and a store that could not be read is
// not one still being drawn.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { deckGeometry, makeWindow, repoRoot, startAlpine, until } from './bootstrap.mjs';

const { window } = makeWindow();
window.Alpine = { data: () => {} };
window.esc = (s) => String(s);
new window.Function(readFileSync(path.join(repoRoot, 'lib/alpineComponents/session-repos.js'), 'utf8'))();
// Results come from the jsdom realm; copied out so deepEqual compares values.
const own = (x) => JSON.parse(JSON.stringify(x));
const { model, orbit, span, ALL } = window.SessionRepos;

const row = (id, day, repos) => ({ id, day, repos: repos.map(([name, branch]) => ({ name, branch })) });
const ROWS = [
  row('a1', '2026-11-01', [['home', 'claude/x'], ['web-tools', 'claude/x'], ['mehrlander/web-tools', 'claude/y']]),
  row('b1', '2026-11-03', [['mehrlander/home', 'main'], ['home', null]]),
  row('c1', '2026-11-02', [['web-tools', 'claude/z'], ['home', 'claude/z']]),
  row('d1', '2026-11-04', []),
  row('e1', '2026-11-05', [['fun', 'claude/f']]),
];

test('an owner-qualified name and a bare one are one repo', () => {
  const m = model(ROWS);
  assert.deepEqual(own(m.repos.map(e => [e.name, e.sessions])), [['home', 3], ['web-tools', 2], ['fun', 1]]);
  assert.equal(m.all.sessions, 4, 'a session naming no repo is not counted');
});

test('branches count only work off the default branch, and alone counts sessions in one repo', () => {
  const m = model(ROWS);
  const home = m.repos.find(e => e.name === 'home');
  assert.equal(m.repos.find(e => e.name === 'web-tools').branches, 3);
  assert.equal(home.branches, 2);
  assert.equal(home.alone, 1, 'b1 worked in home only, on its default branch');
  assert.equal(m.all.branches, 6);
  assert.equal(home.first, '2026-11-01');
  assert.equal(home.last, '2026-11-03');
});

test('companions count the sessions shared, beside their own total', () => {
  const m = model(ROWS);
  assert.deepEqual(own(m.repos.find(e => e.name === 'home').with), [{ name: 'web-tools', n: 2, own: 2 }]);
  assert.deepEqual(own(m.all.with.map(w => [w.name, w.n])), [['home', 3], ['web-tools', 2], ['fun', 1]]);
  assert.equal(ALL, '*');
});

test('a companion in more of the hub sessions sits nearer, and the nearest leads', () => {
  const hub = { sessions: 10, with: [{ name: 'a', n: 9, own: 9 }, { name: 'b', n: 5, own: 20 }, { name: 'c', n: 1, own: 1 }] };
  const pts = own(orbit(hub));
  const dist = pts.map(p => Math.hypot(p.x, p.y));
  assert.ok(dist[0] < dist[1] && dist[1] < dist[2], 'distance grows as the share falls');
  assert.ok(pts[0].size > pts[1].size && pts[1].size > pts[2].size, 'size grows with sessions shared');
  assert.ok(Math.atan2(pts[0].y, pts[0].x) < 0 && pts[0].x > 0, 'the first sits just clockwise of twelve');
});

test('sessions are counted per day, and the span holds every day between', () => {
  const m = model(ROWS);
  assert.deepEqual(own(m.repos.find(e => e.name === 'home').days), { '2026-11-01': 1, '2026-11-02': 1, '2026-11-03': 1 });
  assert.equal(m.all.days['2026-11-05'], 1);
  assert.deepEqual(own(span('2026-10-30', '2026-11-02')), ['2026-10-30', '2026-10-31', '2026-11-01', '2026-11-02']);
  assert.deepEqual(own(span('', '2026-11-02')), []);
});

test('a branch worked in two sessions is one branch, and the sessions naming no repo are counted by assistant', () => {
  const m = model([
    row('a', '2026-12-01', [['home', 'claude/x']]), row('b', '2026-12-02', [['home', 'claude/x']]),
    { ...row('c', '2026-12-02', []), assistant: 'codex' }, { ...row('d', '2026-12-03', []), assistant: 'gemini' }, { ...row('e', '2026-12-03', []), assistant: 'codex' },
  ]);
  assert.equal(m.repos[0].branches, 1);
  assert.equal(m.all.branches, 1);
  assert.deepEqual(own(m.none), { codex: 2, gemini: 1 });
  assert.equal(m.all.sessions + 3, 5, 'the repos and the rest account for every row');
});

test('a checkout on no branch is no branch', () => {
  assert.equal(model([row('a', '2026-12-01', [['home', 'HEAD'], ['web-tools', 'master']])]).all.branches, 0);
});

test('the tab draws again on a second visit, and says nothing is being drawn once the read is over', async () => {
  const { window: w } = makeWindow({ html: '<!doctype html><body x-data="{}"><div id="host"></div></body>' });
  w.gh = { load: async () => {} };
  const A = await startAlpine(w, ['lib/vanilla-bundle.js', 'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/alpineComponents/session-repos.js']);
  deckGeometry(w);
  let rows = ROWS, state = 'read';
  w.cfg = { rows: () => rows, key: () => rows.length, state: () => state, mark: () => '', openSessions() {} };
  const host = w.document.getElementById('host');
  const visit = async () => {
    host.innerHTML = '<div x-data="sessionRepos(window.cfg)"></div>';
    const el = host.firstElementChild;
    const d = await until(() => A.$data(el)?.loading === false && A.$data(el), 'the tab');
    return { el, d };
  };
  for (const n of [1, 2]) {
    const { el, d } = await visit();
    await until(() => el.querySelectorAll('[data-repo]').length === 4, 'the list, visit ' + n);
    assert.ok(Object.hasOwn(A.closestDataStack(el)[0], '_swiper') && d._swiper, 'the strip is the tab\'s own');
    host.replaceChildren();
    await A.nextTick();
  }
  // Only the days a stored session was left out of are shaded, a run at a time.
  const hub = { days: { '2026-11-01': 2, '2026-11-20': 1 }, first: '2026-11-01', last: '2026-11-20' };
  const { d: tab } = await visit();
  tab.m = { all: hub, repos: [], none: {} };
  w.cfg.capped = () => ['2026-11-05', '2026-11-06', '2026-11-06', '2026-11-10'];
  const chart = w.document.createElement('div');
  chart.innerHTML = tab.whenHtml('*', hub);
  assert.deepEqual([...chart.querySelectorAll('[data-sr-partial]')].map((b) => b.dataset.titleTip.split(':')[0] + ' ' + b.textContent), ['11-05 to 11-06 partial', '11-10 to 11-10 ']);
  assert.equal(chart.querySelector('[data-sr-peak]').textContent, '11-012', 'a busiest day at an end has its date over its count');
  delete w.cfg.capped;
  host.replaceChildren();
  await A.nextTick();
  rows = [...ROWS, { ...row('z', '2026-11-05', []), assistant: 'gemini' }, { ...row('y', '2026-11-05', []), assistant: 'codex' }];
  const mixed = await visit();
  const rest = await until(() => mixed.el.querySelector('[data-sr-none]'), 'the sessions that name no repo');
  assert.deepEqual([...rest.querySelectorAll('[data-sr-who]')].map((b) => b.dataset.srWho + ' ' + b.textContent.trim()), ['claude 1', 'gemini 1', 'codex 1']);
  host.replaceChildren();
  await A.nextTick();
  rows = []; state = 'failed';
  const { el } = await visit();
  // The spinner's x-show runs a tick after the paragraph is in the page, so wait for what it settles on.
  await until(() => el.querySelector('.loading')?.parentElement.style.display === 'none', 'the spinner gone: the view above says the read failed');
  assert.equal(el.querySelector('p').style.display, 'none', 'and no claim is made of the store');
});

// The strip mounts a tick after the rows arrive, and a reader can leave in between.
test('a tab left before its strip is drawn draws nothing and throws nothing', async () => {
  const { window: w } = makeWindow({ html: '<!doctype html><body x-data="{}"><div id="host"></div></body>' });
  w.gh = { load: async () => {} };
  const A = await startAlpine(w, ['lib/vanilla-bundle.js', 'lib/kits/swipe-deck.js', 'lib/kits/linked-swiper.js', 'lib/alpineComponents/session-repos.js']);
  deckGeometry(w);
  let rows = [];
  w.cfg = { rows: () => rows, key: () => rows.length, state: () => 'read', mark: () => '', openSessions() {} };
  const host = w.document.getElementById('host');
  host.innerHTML = '<div x-data="sessionRepos(window.cfg)"></div>';
  const el = host.firstElementChild, d = await until(() => A.$data(el)?.loading === false && A.$data(el), 'the tab');
  rows = ROWS;
  d.rebuild();             // asks for the strip on the next tick
  host.replaceChildren();  // and the reader is gone before it
  await A.nextTick();
  await A.nextTick();
  assert.equal(d._swiper, null);
});

test('Attached counts the repos a session was given, and a checkout folder is no repo', () => {
  const R = window.SessionRepos, known = new Set(['web-tools', 'home']);
  const rows = [
    { id: 'a', day: '2026-12-01', repos: [{ name: 'me/web-tools', branch: 'claude/x' }, { name: 'wt-docs', branch: 'claude/y' }], attached: ['web-tools', 'home', 'wt-docs'] },
    { id: 'b', day: '2026-12-02', assistant: 'codex', repos: [{ name: 'home' }] },
    { id: 'c', day: '2026-12-02', repos: [{ name: 'session' }] },
  ];
  const run = R.model(rows, { known }), att = R.model(rows, { known, attached: true });
  assert.equal(run.repos.map((e) => e.name + ' ' + e.sessions).join(), 'home 1,web-tools 1');
  assert.equal(att.repos.map((e) => e.name + ' ' + e.sessions).join(), 'home 2,web-tools 1', 'a record that names no attached repo counts by the one it ran in');
  assert.equal(run.all.branches, 1);
  assert.equal(run.noneIds.claude.join(), 'c');
});
