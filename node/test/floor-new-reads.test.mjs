// What New asks GitHub for (kits/fab-new.js), counted: the files of the pull
// requests on screen and no more, one search for what merged since the last
// visit, and each failure named over the rows that did arrive. What the rows
// say is headlines.test.mjs's.

import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, mount, tick, until, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { later } from './lists-github.mjs';

const HUB = 'mehrlander/web-tools';
const { window } = makeWindow({ html: '<!doctype html><html><body></body></html>', url: 'https://mehrlander.github.io/web-tools/pages/a.html' });
await startAlpine(window, ['lib/vanilla-bundle.js', 'lib/kits/csv.js', 'lib/kits/guide-render.js', 'lib/kits/repo-address.js',
  'lib/kits/doc-kinds.js', 'lib/kits/recent-renders.js', 'lib/kits/new-material.js', 'lib/kits/headlines.js', 'lib/kits/route-activity.js',
  ...STATE_FILES, 'lib/kits/user-calls.js', 'lib/kits/pulls.js', 'lib/alpineComponents/fab.js']);
let host, d, done, gh, notes, tokens = 2000;

const merged = (n, at) => ({ number: n, node_id: 'n' + n, title: 'PR ' + n, body: '', repository_url: 'https://api.github.com/repos/' + HUB,
  pull_request: { merged_at: new Date(at ?? Date.now() - n * 60000).toISOString() } });
const page = (r, list) => ({ total_count: list.length, items: list.slice((r.query.page - 1) * 100, r.query.page * 100) });
const github = (list, answers = {}, files = {}) => {
  gh = fakeGH({
    files: { 'state/activity.json': { repos: { [HUB]: { defaultBranch: 'main', openPRs: [] } } }, 'reviews/new-material.json': { reviewed: {} },
      'progress/headlines/none.json': {}, 'docs/app-routes.csv': 'key,address,label,group,what,files,note\n',
      'pages/pages.csv': 'href,title\n', '.web-tools.json': 404, ...files },
    answers: { ...answers, ...Object.fromEntries(Object.entries({ '/search/issues': (r) => page(r, list), 'POST /graphql': 403,
      'pulls/*/files': [{ filename: 'pages/a.html', status: 'modified' }] }).filter(([k]) => !(k in answers))) },
  });
  window.GH = gh.GH;
};
const asked = (re) => gh.requests.filter((r) => re.test(r.full)).length;
const read = async () => { await until(() => d.pagesAt && !d.pagesLoading, 'the read'); await d._pagesFill(); };

beforeEach(async () => {
  notes = []; window.__note = (e, o) => notes.push(o.why);
  github([]);
  ({ el: host, data: d, done } = await mount(window, `<div x-data="fab()" data-repo="${HUB}" data-path="pages/a.html"></div>`));
  const token = 'tok' + ++tokens;
  d._savedToken = () => token;
  d.recentAt = 0;
});
afterEach(() => done());

test('a hundred and twenty merges where GraphQL is refused cost the files of the rows on screen', async () => {
  github(Array.from({ length: 120 }, (_, i) => merged(i + 1)));
  d.openFloor('new');
  await d.loadPages(true); await read();
  assert.equal(d.pageRows.length, 120);
  assert.equal(asked(/\/files$/), d.FLOOR_FINDS);
  assert.equal(asked(/graphql/), 1, 'one refusal is enough');
  (await until(() => host.querySelector('[data-fab-pages-more]'), 'Show more')).click();
  await tick(2); await read();
  assert.equal(asked(/\/files$/), 2 * d.FLOOR_FINDS, 'and the next as many when they are shown');
});

// Each refusal once drew the list again, and the list asked again: 451 requests in 30
// seconds in a browser, for one pull request (2026-12-27).
test('a pull request whose files do not read is not asked for over and over', async () => {
  const files = (r) => (/\/1802\/files$/.test(r.path) ? 500 : [{ filename: 'pages/a.html', status: 'modified' }]);
  github([merged(1801), merged(1802), merged(1803)], { 'pulls/*/files': files });
  d.openFloor('new');
  await d.loadPages(true); await read();
  const times = () => asked(/pulls\/1802\/files$/);
  for (let i = 0; i < 10; i++) await tick(2);
  const settled = times();
  assert.ok(settled >= 1 && settled <= 3, 'with the others, and as they draw the list anew: ' + settled);
  for (let i = 0; i < 40; i++) await tick(2);
  assert.equal(times(), settled, 'and then no more');
  assert.equal(d.pageRows.length, 3);
  assert.match(host.textContent, /Could not be read: web-tools#1802/);
});

test('while another tab shows, a refused GraphQL costs no request per pull request', async () => {
  github(Array.from({ length: 60 }, (_, i) => merged(300 + i)));
  await d.loadPages(true); await read();
  assert.equal(d.pageRows.length, 60);
  assert.equal(asked(/\/files$/), 0);
});

test('a second visit asks for what merged since, in one search over every repository', async () => {
  const list = Array.from({ length: 5 }, (_, i) => merged(500 + i));
  github(list);
  d.openFloor('new');
  await d.loadPages(true); await read();
  list.unshift(merged(600, Date.now()));
  gh.requests.length = 0;
  await d.loadPages(true); await read();
  assert.equal(asked(/search\/issues/), 1);
  assert.match(gh.requests.find((r) => /search/.test(r.full)).query.q, /updated:>=.* user:mehrlander$/);
  assert.equal(d.pageRows.length, 6);
  assert.equal(asked(/\/files$/), 1, 'the new one\'s files alone');
});

test('a first visit asks one question for the repositories with few pull requests, and one for each with many', async () => {
  const day = (n) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 19) + 'Z', repo = (prReach) => ({ defaultBranch: 'main', openPRs: [], prReach });
  const of = (name, n) => ({ ...merged(n), repository_url: 'https://api.github.com/repos/me/' + name });
  github([], { '/search/issues': ({ query: { q } }) => (/ repo:me\/busy$/.test(q) ? { total_count: 1, items: [of('busy', 1)] } : /user:me /.test(q) ? { total_count: 3, items: [of('small', 2), of('old', 3), of('unlisted', 4)] } : 500) },
    { 'state/activity.json': { repos: { 'me/busy': repo(day(3)), 'me/small': repo(''), 'me/old': repo(day(40)) } } });
  d.openFloor('new');
  await d.loadPages(true); await read();
  assert.deepEqual(gh.requests.filter((r) => /search/.test(r.full)).map((r) => r.query.q.replace(/^.*merged:>=\S+ /, '')).sort(), ['repo:me/busy', 'user:me -repo:me/busy']);
  assert.deepEqual([...d.pageRows].map((r) => r.repo + '#' + r.number).sort(), ['me/busy#1', 'me/old#3', 'me/small#2'], 'and none of a repository the cache does not cover');
});

test('a question for several repositories that fails names each of them', async () => {
  const repo = { defaultBranch: 'main', openPRs: [], prReach: '' };
  github([], { '/search/issues': ({ query: { q } }) => (/user:me$/.test(q) ? 500 : { total_count: 1, items: [merged(1)] }) },
    { 'state/activity.json': { repos: { [HUB]: repo, 'me/a': repo, 'me/b': repo } } });
  d.openFloor('new');
  await d.loadPages(true); await read();
  assert.match(d.pagesLeft.text, /: a, b$/);
  assert.equal(d.pageRows.length, 1);
});

test('the next page shows the last list before the search answers', async () => {
  github([merged(500), merged(501)]);
  d.openFloor('new');
  await d.loadPages(true); await read();
  const token = d._savedToken();
  done();
  let answer;
  github([], { '/search/issues': () => new Promise((go) => { answer = () => go({ total_count: 0, items: [] }); }) });
  ({ el: host, data: d, done } = await mount(window, `<div x-data="fab()" data-repo="${HUB}" data-path="pages/a.html"></div>`));
  d._savedToken = () => token; d.recentAt = 0;
  d.openFloor('new');
  const going = d.loadPages(true);
  await until(() => answer, 'the search');
  assert.deepEqual([...d.landedNow.rows].map((r) => r.pr), [HUB + '#500', HUB + '#501']);
  answer(); await going;
});

test('a search that fails leaves the rows of the last one and says why', async () => {
  const list = [merged(700)];
  github(list);
  d.openFloor('new');
  await d.loadPages(true); await read();
  gh.answers['/search/issues'] = 403;
  await d.loadPages(true); await read();
  assert.equal(d.pageRows.length, 1);
  assert.match(d.pagesLeft.text, /merged pull requests: GitHub refused the read \(403\)/);
  await until(() => /refused/.test(host.querySelector('[data-fab-pages-left]').textContent), 'the reason on the page');
});

test('a pull request whose files could not be read keeps its row, and the page names it', async () => {
  github([merged(801), merged(802)], { 'pulls/801/files': 500 });
  d.openFloor('new');
  await d.loadPages(true); await read();
  assert.equal(d.pageRows.length, 2);
  assert.match(d.pagesLeft.text, /web-tools#801/);
  gh.answers['pulls/801/files'] = [{ filename: 'pages/b.html', status: 'added' }];
  await d.loadPages(true); await read();
  assert.equal(d.pagesLeft, null, 'the next read asks for it again');
});

test('a pull request whose files do not read is asked for once an opening, however often the list is drawn', async () => {
  github([merged(811), merged(812), merged(813)], { 'pulls/*/files': (r) => /811/.test(r.path) ? 500 : [{ filename: 'pages/a.html', status: 'modified' }] });
  const times = () => asked(/pulls\/811\/files$/), named = () => /Could not be read: web-tools#811/.test(host.querySelector('[data-fab-pages-left]')?.textContent);
  d.openFloor('new');
  await until(named, 'the page to name it');
  // The list drawn anew asks for what its rows lack, and so does each of these.
  for (let i = 0; i < 30; i++) { d.landedNow.rows = [...d.landedNow.rows]; await d._pagesFill(); }
  assert.equal(times(), 1);
  assert.ok(named(), 'and it is still named');
  d.closeFloor();
  await window.Alpine.nextTick();
  d.openFloor('new');
  await until(() => times() === 2, 'the next opening to ask again');
  for (let i = 0; i < 5; i++) await d._pagesFill();
  assert.equal(times(), 2);
});

test('the merges that arrive while the open rows\' titles are being read get their pages', async () => {
  const titles = later(), search = later();
  github([merged(861)], { '/search/issues': async (r) => { await search.wait; return page(r, [merged(861)]); } }, {
    'state/activity.json': { repos: { [HUB]: { defaultBranch: 'main', openPRs: [{ number: 860, title: 'Open', head: 'claude/x', updatedAt: new Date().toISOString(), pages: ['pages/a.html'] }] } } },
    'pages/pages.csv': async () => { await titles.wait; return 'href,title\n'; } });
  d.openFloor('new');
  const all = d.loadPages(true);
  await until(() => gh.reads.some((r) => r.endsWith('pages/pages.csv')), 'the titles to be asked for');
  search.go();
  await until(() => d.pageRows.length === 2, 'the merge');
  const joined = d._pagesFill();   // as the list does for its new row
  titles.go();
  await Promise.all([all, joined]);
  await until(() => d.pageRows.every((r) => r.items.length), 'the pages of both');
});

test('beside the app\'s view, the rows Show more adds get their pages too', async (t) => {
  t.after(() => { delete window.__app; });
  github(Array.from({ length: 30 }, (_, i) => merged(820 + i)));
  window.__app = { dock: 'recent' };
  // The list as the app's dock holds it (app/index.html, DOCKS.recent).
  await d.openPart('new');
  const box = (await mount(window, `<div>${d.pagesBody}</div>`, { parent: host.firstElementChild || host })).el;
  await d.loadPages(true); await read();
  const paged = () => d.pageRows.filter((r) => r.items.length).length;
  assert.equal(paged(), d.FLOOR_FINDS);
  box.querySelector('[data-fab-pages-more]').click();
  await until(() => paged() === 30, 'the pages of every row');
});

test('a filter set while the merged search is out reads the session, and the late answer is not drawn over it', async () => {
  let let_go;
  const session = '01Ug8CXAtTdCAqhzUhcYETSa';
  github([], { '/search/issues': () => new Promise((go) => { let_go = () => go({ total_count: 1, items: [merged(900)] }); }),
    '/search/commits': { total_count: 0, items: [] } });
  d.openFloor('new');
  const all = d.loadPages(true);
  await until(() => let_go, 'the search');
  d.floorAddress({ session });
  await until(() => asked(/search\/commits/), 'the session\'s search');
  let_go();
  await all; await read();
  assert.equal(d.pageRows.length, 0);
  d.pagesFilterClear();
  await tick(2); await read();
  assert.deepEqual([...d.pageRows].map((r) => r.number), [900]);
});

test('yesterday is the day before, on the day after the clocks go back too', async () => {
  // Noon on 2 November 2026 in New York is 37 hours after midnight on 1 November.
  const zone = process.env.TZ;
  process.env.TZ = 'America/New_York';
  try {
    d.clockNow = new Date(2026, 10, 2, 12).getTime(); d._clockDaySet();
    d.landed = { merged: { at: 1, unread: [], rows: [
      { pr: HUB + '#1', repo: HUB, number: 1, at: new Date(2026, 10, 1, 0, 30).toISOString(), title: 'Early yesterday', targets: [] },
      { pr: HUB + '#2', repo: HUB, number: 2, at: new Date(2026, 9, 31, 23, 30).toISOString(), title: 'The day before', targets: [] }] } };
    await until(() => d.pageRows.length, 'the rows');
    assert.deepEqual([...d.pageBands].map((b) => b.key), ['yesterday', 'week']);
  } finally { if (zone === undefined) delete process.env.TZ; else process.env.TZ = zone; }
});
