// A full app never stacks inside this app's shell.
//
// A page a manifest flags `fullApp: true` brings a shell of its own (the
// budget-drs app: its header and its rail of views). As an app view it frames
// edge to edge at its ?app= address with this app's header and sidebar hidden
// and its fab kept (the prototype for inquiries/full-app-address-q2zvuy.md,
// question 1 B); in a project's App pane the app still replaces its own
// address with the page's. A promoted page without the flag (News, Links)
// stays a hosted page.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell, page, viewTemplates } from './shell.mjs';

const REGISTRY = 'mehrlander/web-tools-private';
const APP = 'projects/budget/app.html';

const CACHE = {
  repos: {
    'me/home': {
      config: {
        estate: true, icon: 'ph-house',
        pages: [
          { path: APP, appView: true, viewLabel: 'Budget', slug: 'budget', fullApp: true },
          // A route entry: the same page at a query, with no flag of its own.
          { path: APP, query: 'view=spend', title: 'Spend' },
          { path: 'me/hub:pages/news.html', appView: true, viewLabel: 'News', slug: 'news' },
        ],
      },
    },
    [REGISTRY]: { config: { estate: true, icon: 'ph-shield-check' } },
  },
};

function shellOn(cache, opts = {}) {
  const { shell, win, history, location } = makeShell(opts);
  win.TOKEN = 'test-token';
  win.GH = fakeGH({ files: { [REGISTRY + ':state/configs.json']: cache }, answers: { '/user/repos': [] } }).GH;
  shell.REGISTRY_REPO = REGISTRY;
  return { shell, win, history, location };
}

test('the flag marks the page at its path, whichever entry carries it', async () => {
  const { shell } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  assert.deepEqual(shell.fullAppKeys, ['me/home:' + APP]);
  assert.equal(shell.isFullApp('me/home', APP), true);
  assert.equal(shell.isFullApp('me/home', 'pages/other.html'), false,
    'the flag marks one page, not every page of its repo');
  assert.equal(shell.isFullApp('me/hub', 'pages/news.html'), false,
    'a promoted page without the flag stays a hosted page');
  const byLabel = Object.fromEntries(shell.appViews.map(v => [v.baseLabel, v]));
  assert.equal(byLabel.Budget.fullApp, true);
  assert.equal(byLabel.News.fullApp, false);
});

test('an address that names a full app this browser has met hides the chrome from the first draw', async (t) => {
  const kept = new Map();
  globalThis.localStorage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  t.after(() => delete globalThis.localStorage);
  const pending = (search) => shellOn(CACHE, { search }).shell.fullAppPending;
  assert.equal(pending('?app=budget'), false, 'not met yet');
  await shellOn(CACHE).shell.loadEstateSidebar();
  assert.deepEqual(['?app=budget', '?appRepo=me/home&appPath=' + APP, '?app=news'].map(pending), [true, true, false]);
});

test('an app view of a full app frames with the chrome hidden; a hosted page keeps it', async () => {
  const { shell } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  shell.view = 'app';
  shell.appView = shell.appViews.find(v => v.baseLabel === 'Budget');
  assert.equal(shell.fullAppExit, '', 'the app view stays at ?app=');
  assert.equal(shell.fullAppFramed, true);
  shell.appView = shell.appViews.find(v => v.baseLabel === 'News');
  assert.equal(shell.fullAppExit, '');
  assert.equal(shell.fullAppFramed, false, 'News is framed with the chrome, as before');
});

test('an app view of a full app does not leave', async () => {
  const { shell, win } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  const went = [];
  win.top = { location: { replace: (h) => went.push(h) } };
  shell.view = 'app';
  shell.appView = shell.appViews.find(v => v.baseLabel === 'Budget');
  shell.leaveForFullApp();
  assert.equal(went.length, 0);
});

test('a framed full app\'s route write lands in the fragment, beside the stage keys', async () => {
  const { shell, win, history, location } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  shell.view = 'app';
  shell.appView = shell.appViews.find(v => v.baseLabel === 'Budget');
  location.pathname = '/app/'; location.search = '?app=budget'; location.hash = '#stage=o/r:a.md&view=x';
  const wrote = [];
  history.replaceState = (_s, _t, href) => wrote.push(href);
  win.__tossSubjectRoute = { search: '?view=revenue&tab=fund-882', hash: '' };
  shell.onSubjectRoute();
  assert.deepEqual(wrote, ['/app/?app=budget#stage=o/r:a.md&view=revenue&tab=fund-882']);
  shell.appView = shell.appViews.find(v => v.baseLabel === 'News');
  location.search = '?app=news'; location.hash = '';
  win.__tossSubjectRoute = { search: '?tab=today', hash: '' };
  shell.onSubjectRoute();
  assert.deepEqual(wrote[1], '/app/?app=news#tab=today', 'a hosted page\'s route rides its fragment too');
  shell.view = 'estate';
  shell.onSubjectRoute();
  assert.equal(wrote.length, 2, 'off the app view, nothing is written');
});

test('a framed full app\'s push is a push here, and a replace stays a replace', async () => {
  const { shell, win, history, location } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  shell.view = 'app';
  shell.appView = shell.appViews.find(v => v.baseLabel === 'Budget');
  location.pathname = '/app/'; location.search = '?app=budget'; location.hash = '#view=revenue';
  const wrote = [];
  history.replaceState = (_s, _t, href) => wrote.push(['replace', href]);
  history.pushState = (_s, _t, href) => wrote.push(['push', href]);
  win.__tossSubjectRoute = { search: '?view=spend', hash: '', push: true };
  shell.onSubjectRoute();
  win.__tossSubjectRoute = { search: '?view=spend&dock=data', hash: '', push: false };
  shell.onSubjectRoute();
  assert.deepEqual(wrote, [['push', '/app/?app=budget#view=spend'], ['replace', '/app/?app=budget#view=spend&dock=data']]);
});

test('Back onto the same full app takes the address\'s route, reloading where the src cannot', async () => {
  const { shell, location } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  const budget = shell.appViews.find(v => v.baseLabel === 'Budget');
  shell.view = 'app';
  shell.appView = budget;
  budget.query = 'view=revenue';
  shell._subjectRoute = undefined;
  // The fragment reading is UrlParams.subject's, tested on its own; here it is the bare fragment.
  shell.subjectParamsFor = () => String(location.hash || '').replace(/^#/, '');
  const restore = (hash) => { shell._restoring = true; location.hash = hash;
    try { return shell.followSubjectRoute(budget, {}); } finally { shell._restoring = false; } };
  // The page moved to spend; Back names revenue, the query the frame loaded at.
  shell._subjectRoute = 'view=spend';
  assert.equal(restore('#view=revenue'), true, 'the src is unchanged, so the caller reloads');
  assert.equal(budget.query, 'view=revenue');
  // Forward names spend, a new query: the src changes and reloads on its own.
  shell._subjectRoute = 'view=revenue';
  assert.equal(restore('#view=spend'), false);
  assert.equal(budget.query, 'view=spend');
  // Not a restore: nothing moves.
  budget.query = 'view=a';
  location.hash = '#view=b';
  assert.equal(shell.followSubjectRoute(budget, {}), false);
  assert.equal(budget.query, 'view=a');
});

test('the browsed repo\'s own manifest is enough, before the estate cache has it', () => {
  const browserStore = { repo: 'me/home', config: { pages: [{ path: APP, fullApp: true }] } };
  const { shell } = shellOn({ repos: {} }, { browserStore });
  assert.equal(shell.isFullApp('me/home', APP), true);
  assert.equal(shell.isFullApp('me/home', 'pages/other.html'), false);
});

// The page's header, sidebar, main and the two frames, without what they hold.
test('the header, sidebar and both frames stand aside for a full app, and a project pane leaves for it', async () => {
  const { shell, win } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  const views = Object.fromEntries(shell.appViews.map(v => [v.baseLabel, v]));
  assert.match(shell.appViewTitle(views.Budget), /opens full screen$/);
  assert.doesNotMatch(shell.appViewTitle(views.News), /full screen/);

  const went = [];
  win.top = { location: { replace: (href) => went.push(href) } };
  const { window } = makeWindow();
  await startAlpine(window);
  const doc = new window.DOMParser().parseFromString(page, 'text/html');
  const pane = doc.createElement('div');
  pane.innerHTML = viewTemplates().projectView;
  const frames = [...doc.querySelectorAll('template'), ...pane.querySelectorAll('template')].filter(t => t.content.firstElementChild?.matches('iframe[data-pattern="host"]'));
  assert.equal(frames.length, 2, 'the app view and the project pane each frame a page');
  const chrome = ['header', 'aside', 'main'].map(tag => doc.querySelector('body ' + tag).cloneNode(false).outerHTML);
  shell.init = () => {};
  Object.defineProperty(shell, 'project', { value: { landing: 'me/home:' + APP } });
  window.__app = shell;
  const { el, data, done } = await mount(window, `<div x-data="window.__app">${chrome.join('')}${frames.map(t => t.outerHTML).join('')}</div>`);
  const seen = async (state) => {
    Object.assign(data, { view: '', projectTab: '', appView: null, ...state });
    await window.Alpine.nextTick();
    const header = el.querySelector('header').style;
    await until(() => (header.display === 'none') === data.fullAppFramed, 'the header is drawn');
    return { header: header.display !== 'none', sidebar: !el.querySelector('aside').classList.contains('!hidden'),
      frames: el.querySelectorAll('iframe').length };
  };
  assert.deepEqual(await seen({ view: 'app', appView: views.News }), { header: true, sidebar: true, frames: 1 });
  assert.deepEqual(await seen({ view: 'app', appView: views.Budget }), { header: false, sidebar: false, frames: 1 });
  assert.deepEqual(went, []);
  assert.deepEqual(await seen({ view: 'project', projectTab: 'app' }), { header: true, sidebar: true, frames: 0 });
  assert.deepEqual(went.map(href => new URL(href).hash), ['#gh=me/home:' + APP], 'the whole app goes to the page\'s own address');
  done();
});

// Question 3: a slug takes a ref the way an address does, and a pinned
// address of a slugged page is written back in the slug form.
test('a slug takes @<branch>@<commit>, and the stamp writes it back plain', async () => {
  const { shell, location } = shellOn(CACHE);
  await shell.loadEstateSidebar();
  shell.appViewsReady = Promise.resolve();
  const budget = shell.appViews.find(v => v.baseLabel === 'Budget');
  const v = await shell.appViewFromUrl({ app: 'budget@claude/x@6167b67b' });
  assert.equal(v.ref, '6167b67b');
  assert.equal(v.branch, 'claude/x');
  assert.equal(v.key, 'me/home@6167b67b:' + APP);
  assert.equal(budget.ref, '', 'the declared entry stays unpinned');
  assert.match(shell.appViewAddress(v, { hub: 'mehrlander/web-tools' }), /#gh=me\/home@claude\/x@6167b67b:projects\/budget\/app\.html$/);
  assert.equal(await shell.appViewFromUrl({ app: 'nope@main' }), null);
  const long = await shell.appViewFromUrl({ app: 'me/home@claude/x@6167b67b:' + APP });
  assert.equal(long.slug, 'budget', 'a pinned address of a slugged page becomes the slug, pinned');
  assert.equal(long.pinned, true);
  shell.view = 'app';
  shell.appView = v;
  location.pathname = '/app/'; location.search = '?app=budget'; location.hash = '';
  const qs = shell.deepLinkParams(new URLSearchParams()).toString()
    .replace(/%2F/gi, '/').replace(/%40/g, '@').replace(/%3A/gi, ':');
  assert.equal(qs, 'app=budget@claude/x@6167b67b');
});
