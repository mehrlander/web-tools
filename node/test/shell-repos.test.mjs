// The repo landing view: masthead with repo mark & switcher, metadata badges,
// and the tabstrip (Overview README, App toss-render frame,
// Pages gallery, Files browser, Atlas link). Holds the methods and markup
// wiring to ensure repo presentation matches project presentation.

import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { fakeGH } from './fake-gh.mjs';
import { runLib, tick, until } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';
import { drawPart, drawn, SIDEBAR, LANDING } from './shell-draw.mjs';

test('repoGlyph: resolves from estateRepos or config icon, falls back to ph-folder-simple', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  
  // 1. Fallback when unconfigured
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-folder-simple');

  // 2. From estateRepos (with or without ph- prefix)
  shell.estateRepos = [{ repo: 'mehrlander/home', icon: 'house' }];
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-house');

  shell.estateRepos = [{ repo: 'mehrlander/home', icon: 'ph-terminal' }];
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-terminal');

  // 3. From estateConfigs
  shell.estateRepos = [];
  shell.estateConfigs = { 'mehrlander/home': { icon: 'cube' } };
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-cube');

  // 4. From browserStore.config
  browserStore.config = { icon: 'bank' };
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-bank');
  browserStore.config = { icon: 'ph-bank' };
  assert.equal(shell.repoGlyph('mehrlander/home'), 'ph-bank', 'a config icon may carry the prefix');
});

test('repoLanding: discovers landing from cfg.landing, showing.app, or repo pages', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });

  // None declared
  assert.equal(shell.repoLanding, '');

  // cfg.landing
  browserStore.config = { landing: 'app/index.html' };
  assert.equal(shell.repoLanding, 'app/index.html');

  // cfg.showing.app
  browserStore.config = { showing: { app: 'pages/home.html' } };
  assert.equal(shell.repoLanding, 'pages/home.html');

  // cfg.pages matching repo name slug
  browserStore.config = { pages: [{ path: 'pages/home.html', slug: 'home' }] };
  assert.equal(shell.repoLanding, 'pages/home.html');

  // cfg.pages matching app/index.html
  browserStore.config = { pages: [{ path: 'app/index.html', appView: true }] };
  assert.equal(shell.repoLanding, 'app/index.html');
});

test('repoLandingUrl: formats toss-render hash with repo, ref and route query', () => {
  const { shell, browserStore } = makeShell({ browserStore: {
    repo: 'mehrlander/home', ref: 'dev', defaultRef: 'main',
  }});
  browserStore.config = { landing: 'app/index.html' };
  shell.landingAppRoute = 'view=calc';

  assert.equal(shell.repoLandingUrl, '../pages/toss-render.html#gh=mehrlander/home@dev:app/index.html?view=calc');
});

test('repoLandingUrl: omits the @ref when the ref is the default branch', () => {
  const { shell, browserStore } = makeShell({ browserStore: {
    repo: 'mehrlander/home', ref: 'main', defaultRef: 'main',
  }});
  browserStore.config = { landing: 'app/index.html' };

  assert.equal(shell.repoLandingUrl, '../pages/toss-render.html#gh=mehrlander/home:app/index.html');
});

test('repoPagesCount: counts repo pages, blank on default repo', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/web-tools' } });
  shell.DEFAULT_REPO = 'mehrlander/web-tools';

  // On default repo, returns '' (pages gallery has its own standing nav stop)
  assert.equal(shell.repoPagesCount, '');

  // On another repo
  browserStore.repo = 'mehrlander/home';
  browserStore.config = { pages: [{ path: 'a.html' }, { path: 'b.html' }] };
  assert.equal(shell.repoPagesCount, 2);
});

test('estateRepoMenuItems: builds switcher items with current marked, runs openPinned', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  shell.estateRepos = [
    { repo: 'mehrlander/home', short: 'home', icon: 'ph-house' },
    { repo: 'mehrlander/web-tools', short: 'web-tools', icon: 'ph-hammer' },
  ];

  let pinned = '';
  let closed = false;
  shell.openPinned = (r) => { pinned = r; };
  shell.closeRepoMenu = () => { closed = true; };

  const items = shell.estateRepoMenuItems;
  assert.equal(items.length, 2);
  assert.equal(items[0].current, true);
  assert.equal(items[1].current, false);

  // Clicking current closes menu without navigating
  items[0].run();
  assert.equal(closed, true);
  assert.equal(pinned, '');

  // Clicking another repo navigates
  closed = false;
  items[1].run();
  assert.equal(closed, true);
  assert.equal(pinned, 'mehrlander/web-tools');
});

test('repoMenuItems: returns estateRepoMenuItems when menuKind === repos', () => {
  const { shell } = makeShell();
  shell.estateRepos = [{ repo: 'mehrlander/home', short: 'home' }];
  shell.menuKind = 'repos';
  assert.equal(shell.repoMenuItems.length, 1);
  assert.equal(shell.repoMenuItems[0].label, 'home');
});

test('goLanding: switches tab and syncs URL', () => {
  const { shell } = makeShell();
  let synced = 0;
  shell.syncUrl = () => { synced++; };

  shell.goLanding();
  assert.equal(synced, 1);
  assert.equal(shell.view, 'landing');
  assert.equal(shell.landingTab, 'overview');

  // The retired Board tab is not a tab any more.
  shell.goLanding('board');
  assert.equal(shell.landingTab, 'overview');

  shell.goLanding('app', 'view=status');
  assert.equal(shell.landingTab, 'app');
  assert.equal(shell.landingAppRoute, 'view=status');

  // A leading ? on the route is dropped, since repoLandingUrl adds its own.
  shell.goLanding('app', '?view=status');
  assert.equal(shell.landingAppRoute, 'view=status');

  shell.goLanding('files');
  assert.equal(shell.landingTab, 'files');

  shell.goLanding('pages');
  assert.equal(shell.landingTab, 'pages');

  // Unknown falls back to overview
  shell.goLanding('nonexistent');
  assert.equal(shell.landingTab, 'overview');
  assert.equal(synced, 7, 'every one of them writes the address');
});

test('landingPane: falls back to overview when app is selected without a landing', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  browserStore.config = {};
  shell.landingTab = 'app';
  assert.equal(shell.landingPane, 'overview');

  browserStore.config = { landing: 'app/index.html' };
  assert.equal(shell.landingPane, 'app');
});

test('landing deep link: stamps ?repo, tab, and item params', () => {
  const { shell, browserStore } = makeShell({ browserStore: { repo: 'mehrlander/home' } });
  browserStore.config = { landing: 'app/index.html' };
  shell.view = 'landing';

  // Overview stamps ?repo=owner/repo with no tab
  shell.landingTab = 'overview';
  const p1 = new URLSearchParams();
  shell.deepLinkParams(p1);
  assert.equal(p1.get('repo'), 'mehrlander/home');
  assert.equal(p1.get('tab'), null);

  // Pages stamps &tab=pages
  shell.landingTab = 'pages';
  const p2 = new URLSearchParams();
  shell.deepLinkParams(p2);
  assert.equal(p2.get('repo'), 'mehrlander/home');
  assert.equal(p2.get('tab'), 'pages');

  // App stamps &tab=app and &item=route
  shell.landingTab = 'app';
  shell.landingAppRoute = 'mode=preview';
  const p3 = new URLSearchParams();
  shell.deepLinkParams(p3);
  assert.equal(p3.get('repo'), 'mehrlander/home');
  assert.equal(p3.get('tab'), 'app');
  assert.equal(p3.get('item'), 'mode=preview');

  // Files stamps &tab=files
  shell.landingTab = 'files';
  const p4 = new URLSearchParams();
  shell.deepLinkParams(p4);
  assert.equal(p4.get('repo'), 'mehrlander/home');
  assert.equal(p4.get('tab'), 'files');
});

test('routeFromUrl: opens repo landing and activates tab', async () => {
  const { shell } = makeShell();
  const opened = [];
  shell.goLanding = (tab, item) => { opened.push({ tab, item }); };

  // URL naming repo without view routes to landing overview
  const ok1 = await shell.routeFromUrl({ repo: 'mehrlander/home' });
  assert.equal(ok1, true);
  assert.deepEqual(opened[0], { tab: undefined, item: undefined });

  // URL with tab=pages
  const ok2 = await shell.routeFromUrl({ repo: 'mehrlander/home', tab: 'pages' });
  assert.equal(ok2, true);
  assert.deepEqual(opened[1], { tab: 'pages', item: undefined });

  // URL with tab=app and item
  const ok3 = await shell.routeFromUrl({ repo: 'mehrlander/home', tab: 'app', item: 'view=summary' });
  assert.equal(ok3, true);
  assert.deepEqual(opened[2], { tab: 'app', item: 'view=summary' });
});

test('the repo masthead and every tab can be pressed, and draw what they name', async () => {
  const made = makeShell({ browserStore: { repo: 'mehrlander/home', ref: 'claude/x', defaultRef: 'main', repoObj: null,
    config: { landing: 'app/index.html', pages: [{ path: 'a.html' }] } } });
  const { shell } = made;
  shell.syncUrl = () => {};
  shell._bootRouted = true;
  shell.view = 'landing';
  const menus = [];
  shell.toggleRepoMenu = (repo, from, kind, opts) => menus.push([repo, kind, opts.align]);
  const { $, app, args, seen, press } = await drawPart(LANDING, made);

  // 1. The repo mark opens the switcher.
  await press('[data-repo-switch]');
  assert.deepEqual(menus, [['mehrlander/home', 'repos', 'left']]);

  // 2. Each tab opens its pane.
  const tab = (name) => seen('[role=tab]').find((b) => b.textContent.trim().startsWith(name));
  assert.deepEqual(seen('[role=tab]').map((b) => b.textContent.trim().split(/\s/)[0]), ['Overview', 'App', 'Pages', 'Files', 'Atlas']);
  const panes = [];
  for (const name of ['App', 'Overview']) {
    await press(tab(name));
    assert.equal(tab(name).getAttribute('aria-selected'), 'true');
    panes.push([shell.landingPane, seen('iframe, [x-data] [x-data]').map((el) => el.getAttribute('src') || el.getAttribute('x-data').split('(')[0])]);
  }
  assert.deepEqual(panes, [['app', [shell.repoLandingUrl]], ['overview', []]]);

  // 3. Pages, Files and Atlas open the views the sidebar opens; an old ?tab=
  // address still draws its pane, and the file browser is on the browsed ref.
  for (const name of ['Pages', 'Files', 'Atlas']) {
    await press(tab(name));
    assert.equal(shell.view, name.toLowerCase());
    app.view = 'landing'; await until(() => tab(name), 'the strip');
  }
  app.landingTab = 'files';
  await until(() => args.fileBrowser, 'the file browser');
  assert.deepEqual({ ...args.fileBrowser }, { repo: 'mehrlander/home', ref: 'claude/x', dir: '' });

  app.landingTab = 'overview'; await tick();

  // 4. The README has !max-w-none (reading column house style).
  // own way: the reading column is a style, and nothing else says it
  assert.match($('article').className, /^prose !text-xl !leading-8 !max-w-none prose-pre:bg-base-200/);
});

// ── A repository's manifest and its recent files ─────────────────────────────
function reading(file) {
  const store = { repo: 'me/a', ref: 'main', defaultRef: 'main', config: null }, notes = [], checks = [];
  const made = makeShell({ browserStore: store, win: { __note: (e, { why }) => notes.push(why) } });
  const files = { 'me/a:.web-tools.json': file, 'me/b:.web-tools.json': '{"note":"b"}' };
  const { GH } = fakeGH({ files }), open = (repo) => Object.assign(store, { repo, gh: new GH({ repo, ref: 'main' }) });
  made.win.GH = GH;
  made.shell.runChecks = (key) => checks.push(key);
  open('me/a');
  return { ...made, store, notes, checks, open };
}

test('a manifest that did not read says so, which is not a repository with none', async () => {
  for (const [answer, err, config] of [[403, /\.web-tools\.json did not read: .*403/, null], ['{"note":', /did not read/, null], [404, /^$/, null], ['{"note":"a"}', /^$/, { note: 'a' }]]) {
    const { shell, store, notes, checks } = reading(() => answer);
    await shell.loadConfig();
    assert.match(shell.configErr, err, String(answer));
    assert.deepEqual([store.config, shell.configAt, notes.length, checks.length], [config, 'me/a@main', err.source === '^$' ? 0 : 1, config ? 1 : 0], String(answer));
  }
  const made = reading(() => 403);
  Object.assign(made.shell, { view: 'files', configErr: '.web-tools.json did not read', recentErr: 'Not read: refused' });
  const side = await drawPart(SIDEBAR, made);
  assert.match(side.text(), /\.web-tools\.json did not read[\s\S]*Not read: refused/);
  side.done();
});

test('a manifest that arrives after another repository was opened is dropped', async () => {
  let arrive;
  const { shell, store, open } = reading(() => new Promise((r) => { arrive = () => r('{"note":"a"}'); }));
  const first = shell.loadConfig();
  await until(() => arrive);
  open('me/b');
  await shell.loadConfig();
  arrive();
  await first;
  assert.deepEqual([store.config, shell.configAt], [{ note: 'b' }, 'me/b@main']);
});

test('recent files that did not read say so, and are asked for again', async () => {
  const { shell, store, notes } = reading(404);
  let asked = 0;
  store.gh.recentFiles = async () => { if (!asked++) throw Object.assign(new Error('x'), { status: 403 }); return [{ path: 'a.md', date: '2026-12-01T00:00:00Z' }]; };
  await shell.loadRecent();
  assert.match(shell.recentErr, /^Not read: .*403/);
  assert.deepEqual([shell.recent, shell.recentLoading, notes.length], [[], false, 1]);
  await shell.loadRecent();
  assert.deepEqual([shell.recentErr, shell.recent.map((f) => f.path)], ['', ['a.md']]);
});

// ── The estate's repos when the config cache cannot be read ──────────────────
// loadEstateSidebar builds the repo menu and the sidebar from one file,
// state/configs.json. When it fails the menu says "No other repositories
// loaded." and the sidebar has no repos or app views: an estate with nothing in
// it, which is not what happened. What the shell says is taken as everything it
// can say it with here: its state, its toasts and its dispatched events.
const ESTATE = JSON.stringify({ repos: {
  'me/registry': { config: { estate: true } },
  'me/one': { config: { estate: true, group: 'a', pages: [{ path: 'x.html', appView: true, title: 'X' }] } },
} });
async function sidebarAfter(read) {
  mock.timers.enable({ apis: ['Date'], now: 0 });   // so two shells hold the same clock
  try { return await buildSidebar(read); } finally { mock.timers.reset(); }
}
// The jobs that follow (privacy, the rail) are not under test.
const noSidebarJobs = (name, how, fn) => /^Sidebar: /.test(name) ? undefined : fn();
async function buildSidebar(read) {
  const made = makeShell({ browserStore: { repo: '', ref: '', defaultRef: 'main' }, win: { matchMedia: () => ({ matches: false }) } });
  const { shell, win, toasts, events, winEvents } = made;
  win.TOKEN = 'tkn';
  win.GH = fakeGH({ files: { 'me/registry:state/configs.json': read } }).GH;
  shell.REGISTRY_REPO = 'me/registry';
  win.__job = noSidebarJobs;
  await shell.loadEstateSidebar();
  const state = {};
  for (const [k, d] of Object.entries(Object.getOwnPropertyDescriptors(shell)))
    if ('value' in d && typeof d.value !== 'function') { try { state[k] = JSON.stringify(d.value); } catch {} }
  return { ...made, said: { state, toasts, events: [...events, ...winEvents].map((e) => ({ type: e.type, detail: e.detail })) } };
}

test('the config cache lists the repos, and one never written (404) is an estate with none, quietly', async () => {
  const full = await sidebarAfter(() => ESTATE);
  assert.deepEqual(full.shell.estateRepos.map((r) => r.repo), ['me/registry', 'me/one']);
  const none = await sidebarAfter(404);
  assert.equal(none.shell.estateRepos.length, 0);
  assert.deepEqual(none.said.toasts, [], 'nothing crawled yet is not a failure');
});

for (const [why, read] of [
  ['a rate limit (403)', 403],
  ['a dropped connection', 0],
  ['a file cut short', () => ESTATE.slice(0, 60)],
]) test('a config cache that fails to read is not shown as an estate with no repos: ' + why, async () => {
  const none = await sidebarAfter(404);
  const failed = await sidebarAfter(read);
  assert.notDeepEqual(failed.said, none.said, 'after ' + why + ' the shell says exactly what it says when there are no repos');
});

test('the sidebar and the repo menu both say the read failed, and a good read takes it away', async () => {
  const failed = await sidebarAfter(403);
  const { shell } = failed, said = shell.estateReposErr;
  assert.match(said, /^Could not read the repositories: .*403/);
  assert.equal(shell.showSidebar, true, 'the sidebar stays, since it has something to say');
  shell.view = 'docs';
  const { app, text } = await drawPart(SIDEBAR, failed);
  assert.equal(text().split(said).length - 1, 1, 'the sidebar draws it');
  app.toggleCrumbMenu('', true);
  await drawn();
  assert.equal(text().split(said).length - 1, 2, 'and so does the menu');
  assert.doesNotMatch(text(), /No other repositories loaded/);
  // In a repo, the trail's first crumb opens that menu with no repos in it.
  shell.view = 'files';
  failed.browserStore.repo = 'me/one';
  assert.equal(shell.sidebarCrumbs[0].menu, true);
  assert.equal((await sidebarAfter(() => ESTATE)).shell.estateReposErr, '');
});

// The app views the last good read stored are what a slug link opens before the
// sidebar has read (seatAppView), so a failed read must not store none.
test('a later read that fails keeps what the sidebar shows, under the error', async () => {
  const { shell, win } = await buildSidebar(() => ESTATE), shown = shell.estateRepos.map((r) => r.repo);
  await shell.sidebarRead;
  win.GH = fakeGH({ files: { 'me/registry:state/configs.json': 403 } }).GH;
  await shell.confirmCache('configs', { fresh: true }).catch(() => {});
  assert.deepEqual([shell.estateRepos.map((r) => r.repo), shell.appViews.length], [shown, 1]);
  assert.match(shell.estateReposErr, /^Could not refresh the repositories, shown as of .*403/);
  win.GH = fakeGH({ files: { 'me/registry:state/configs.json': ESTATE } }).GH;
  await shell.confirmCache('configs', { fresh: true });
  assert.equal(shell.estateReposErr, '', 'and the next read that works takes it away');
});

test('the count on Activity leaves out a hidden repository\'s calls, as Calls does', async () => {
  const { shell, win } = makeShell({ browserStore: { repo: '' } });
  win.TOKEN = 'tkn';
  win.UserCalls = { list: async () => Object.assign(['me/a:x.md', 'me/b:y.md'].map((file) => ({ open: true, file })), { unread: [] }) };
  win.GH = fakeGH({}).GH;
  shell.appViewsReady = Promise.resolve().then(() => { shell.estateHidden = ['me/b']; });
  await shell.loadWaitingCount();
  assert.equal(shell.waitingCount, 1);
});

test('a failed read leaves the stored app views alone, and is noted', async () => {
  const stored = [], noted = [];
  const fails = async (read) => {
    const { shell, win } = makeShell({ win: { matchMedia: () => ({ matches: false }), __note: (e, at) => { if (!/keeps no copy/.test(at.why)) noted.push(e.message); } } });
    win.TOKEN = 'tkn';
    win.GH = fakeGH({ files: { 'state/configs.json': read, 'state/calls.json': {} } }).GH;
    win.__job = noSidebarJobs;
    shell.saveAppViewHint = (v) => stored.push(v.length);
    shell.saveFullAppHint = (v) => stored.push(v.length);
    await shell.loadEstateSidebar();
  };
  await fails(403);
  assert.deepEqual(stored, []);
  assert.equal(noted.length, 1);
  assert.match(noted[0], /403/);
  await fails(() => ESTATE);
  assert.deepEqual(stored, [1, 1]);
  await fails(404);
  assert.equal(noted.length, 1, 'nothing crawled yet is not a failure');
});

// The catch around the whole build: one repo's malformed config empties every
// repo's row, and the menu says none are loaded.
test('one malformed config does not pass for an estate with no repos', async () => {
  const bad = JSON.parse(ESTATE);
  bad.repos['me/two'] = { config: { estate: true, group: 7 } };
  const none = await sidebarAfter(() => JSON.stringify({ repos: {} }));
  const failed = await sidebarAfter(() => JSON.stringify(bad));
  assert.notDeepEqual(failed.said, none.said, 'the shell says exactly what it says when there are no repos');
  assert.deepEqual(failed.shell.estateRepos.map((r) => r.repo).sort(), ['me/one', 'me/registry', 'me/two'], 'and every repo keeps its row');
});

// ── What a reader does with a repository from the shell ──────────────────────
// The shell with a repository open, its files on a fake GitHub, and the headless repo
// component that opens another one standing in by its pickByName().
function atHome({ config = null, files = {}, answers = {}, token = 'tkn' } = {}) {
  const store = { repo: 'me/home', ref: 'main', defaultRef: 'main', config }, went = [];
  const gh = fakeGH({ files, answers });
  const made = makeShell({ browserStore: store, win: { matchMedia: () => ({ matches: false }), __note: () => {} } }), { shell, win, doc } = made;
  Object.assign(win, { TOKEN: token, GH: gh.GH, RepoAddress: win.RepoAddress });
  runLib(win, 'lib/kits/github-links.js', 'lib/kits/activity-crawl.js', 'lib/kits/repo-checks.js', 'lib/kits/format-id.js');
  store.gh = new gh.GH({ repo: 'me/home', ref: 'main' });
  shell._setup = true; shell.hasToken = () => !!token; shell.syncUrl = () => went.push(shell.view);
  let refuse = null;
  const el = { __repo: { pickByName: async (repo) => { if (refuse) throw refuse; Object.assign(store, { repo, config: null }); }, openDialog: (repo, o) => went.push(['dialog', repo, o.tab]) } };
  doc.getElementById = (id) => (id === 'repo' ? el : null);
  return { ...made, gh, store, went, refuse: (e) => { refuse = e; } };
}

test('a repository that does not open says why, and what to do about it with and without a token', async () => {
  const status = (n) => Object.assign(new Error('GitHub Error ' + n), { status: n });
  for (const [token, error, says] of [
    ['', status(404), /^me\/shut is private or does not exist\..*Add one on the Repos dashboard/],
    ['tkn', status(404), /^me\/shut was not found \(404\)/],
    ['', status(403), /rate-limited this browser/],
    ['tkn', status(403), /^GitHub returned 403 for me\/shut/],
    ['tkn', new Error('Failed to fetch'), /^Could not open me\/shut: Failed to fetch$/],
  ]) {
    const { shell, store, toasts, refuse } = atHome({ token });
    refuse(error);
    await shell.ensureBrowser('me/shut');
    assert.equal(toasts.length, 1);
    assert.match(toasts[0].msg, says);
    assert.equal(store.repo, 'me/home', 'the one that was open stays');
  }
});

test('each row of the repo menu does what it says, and one inside a repository that does not open goes nowhere', async () => {
  const { shell, store, win, went, toasts, refuse } = atHome();
  shell.estateConfigs = { 'me/b': { estate: true, outbox: 'out' } };
  const opened = [], copied = [], folders = [];
  win.open = (url) => opened.push(url);
  win.copy = { text: async (t) => { copied.push(t); return copied.length > 1; } };
  shell.openFolder = (p) => folders.push([store.repo, p]);
  shell.menuKind = 'actions'; shell.menuRepo = 'me/b';
  assert.deepEqual(shell.repoMenuItems.map((r) => r.label).filter((l) => /Config|outbox|Copy|Hide/.test(l)),
    ['Config', 'Open outbox', 'Copy browse link', 'Hide from the estate']);

  await shell.runRepoMenu('copy');
  await shell.runRepoMenu('copy');
  assert.match(copied[0], /\?repo=me%2Fb$/);
  assert.deepEqual(toasts.splice(0).map((t) => t.msg), ['Could not copy the link', 'Browse link copied']);

  // Another repository's settings are a dialog, and the open one is left alone.
  await shell.runRepoMenu('config');
  assert.deepEqual([went.splice(0), store.repo], [[['dialog', 'me/b', 'settings']], 'me/home']);

  refuse(new Error('Failed to fetch'));
  await shell.runRepoMenu('outbox');
  await shell.runRepoMenu('open');
  assert.deepEqual([folders, went.splice(0), toasts.splice(0).length], [[], [], 2]);
  refuse(null);
  await shell.runRepoMenu('outbox');
  assert.deepEqual(folders, [['me/b', 'out']]);
  await shell.runRepoMenu('open');
  assert.equal(shell.view, 'landing');
  await shell.runRepoMenu('config');
  assert.equal(shell.view, 'config', 'the open repository has a view for its settings');

  shell.menuKind = 'github';
  const row = shell.repoMenuItems.find((r) => /Pull requests/.test(r.label));
  await shell.runRepoMenu(row.key);
  assert.deepEqual(opened, ['https://github.com/me/b/pulls']);
});

test('the sidebar lists the checks that do not pass and the pinned files, and a tap opens each', async () => {
  const checks = [{ kind: 'absent', path: '**/BRANCH-GUIDE.md', label: 'stray guide' }, { kind: 'dir-count', path: 'dump', staleOver: 9, label: 'dump' },
    { kind: 'content-date', path: 'gone.md', pattern: '(x)', staleAfterDays: 1, label: 'sweep' }];
  const made = atHome({ config: { checks, pins: ['docs/plan.md', 'data/'] }, files: { 'me/home:docs/BRANCH-GUIDE.md': 'x', 'me/home:dump/a.md': 'x' } });
  const { shell } = made, opened = [];
  shell._configKey = 'k';
  await shell.runChecks('k');
  shell.view = 'files';
  shell.openFile = (p) => opened.push('file ' + p);
  shell.openFolder = async (p) => opened.push('folder ' + p);
  const side = await drawPart(SIDEBAR, made);
  const row = (words) => side.seen('button').find((b) => b.textContent.includes(words));
  assert.match(side.text(), /Needs attention/);
  assert.ok(row('stray guide') && row('sweep'), 'one that fails, and one that could not be checked');
  assert.notEqual(row('stray guide').querySelector('i').className, row('sweep').querySelector('i').className, 'told apart');
  assert.equal(row('dump'), undefined, 'one that passes is not listed');
  await side.press(row('docs/plan.md'));
  await side.press(row('data/'));
  await side.press(row('sweep'));
  assert.deepEqual(opened, ['file docs/plan.md', 'folder data', 'file gone.md']);
  // Checks that finish after another repository was opened are not shown on it.
  shell.checkResults = [];
  const late = shell.runChecks('k');
  shell._configKey = 'other';
  await late;
  assert.deepEqual(shell.checkResults, []);
  side.done();
});

test('the address of a file opens the app view it is, else the page that reads its format, else the file', async () => {
  const { shell, store } = atHome({ files: {
    'mehrlander/web-tools:docs/formats.csv': 'id,id_key,page\napproval/1,profile,pages/approve.html#src\naudit/1,schema,pages/audit-render.html?src\n',
    'mehrlander/web-tools:docs/routes-routes.csv': 'key,path\naudit,pages/audit-render.html\n', 'me/b:x/audit.json': { schema: 'audit/1' },
    'me/b:x/ask.json': { profile: 'approval/1' }, 'me/b:x/other.json': { a: 1 }, 'me/b:x/cut.json': '{"profile":' } });
  shell.appViewsReady = Promise.resolve();
  shell.appViews = [{ key: 'me/b:app.html', repo: 'me/b', path: 'app.html' }];
  const opened = [];
  shell.goAppView = (v) => opened.push(['view', v.key, v.query]);
  shell.openLinkRoute = async (r) => { opened.push(['page', JSON.stringify(r)]); return true; };
  shell.openFile = (p) => opened.push(['file', store.repo, p]);
  const go = async (path, query) => { opened.length = 0; const ok = await shell.openAddress({ repo: 'me/b', path, query }); return [ok, ...opened]; };
  assert.deepEqual(await go('app.html', 'tab=1'), [true, ['view', 'me/b:app.html', 'tab=1']]);
  const [ok, read] = await go('x/ask.json');
  assert.equal(ok, true);
  assert.match(read[1], /approve\.html/);
  assert.match((await go('x/audit.json'))[1][1], /toss-render\.html#audit=me\/b:x\/audit\.json/);
  for (const path of ['x/other.json', 'x/cut.json', 'notes.md']) assert.deepEqual(await go(path), [true, ['file', 'me/b', path]]);
});
