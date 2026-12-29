// The app view's address: `?app=`, and the namespace split behind its deep link.
//
// An app view is a page some repo promotes to an estate-level entry. It was
// addressed as five query keys naming the page's location; it now also answers
// to `?app=<slug>`, a name the promoting repo declares, which is short because
// a path is most of an address and none of the meaning.
//
// The deep link into such a page is the part with a real design in it, and the
// rule is stated in lib/kits/url-params.js and pinned in url-params.test.mjs:
// THE SHELL OWNS THE QUERY, THE FRAGMENT IS THE SUBJECT'S. What is left for
// this file is the wiring the kit cannot see, and one measurement that is the
// entire reason the split exists rather than a reserved-name convention.
//
// The cases run the shell itself (makeShell, node/test/shell.mjs). Two read its
// source: how init() holds the sidebar read, and which keys it writes.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit, withBase64 } from './bootstrap.mjs';
import { makeShell } from './shell.mjs';

const shell = readFileSync(path.join(repoRoot, 'app/index.html'), 'utf8');

// The shell at an address, with the kit that reads the fragment.
const at = (search = '', hash = '') => {
  const made = makeShell({ browserStore: { repo: '' }, search });
  loadKit('url-params', { window: made.win });
  made.location.hash = hash;
  return made;
};
const DRS = { repo: 'me/home', ref: '', path: 'drs.html', slug: 'drs', query: '', key: 'me/home:drs.html' };
const row = (app) => app.routeFor('app');

test('the short form opens the route, and the five-key form still does', () => {
  // `when` is the gate: both spellings have to pass it, or one of them is a
  // link that resolves to nothing.
  const { when } = row(at().shell);
  assert.equal(when({ app: 'drs' }), true);
  assert.equal(when({ appRepo: 'me/home', appPath: 'a.html' }), true);
  assert.equal(when({ appRepo: 'me/home' }), false, 'a repo with no page addresses nothing');
});

test('the short form names the route on its own, so no view= rides beside it', async () => {
  // `?view=app&app=budget-drs` is what the stamp used to write back: a key
  // that says nothing, because parseUrl already reads the presence of `app`
  // as the view. The five-key form is the opposite case and still needs it.
  const { shell: app } = makeShell({ browserStore: { repo: '' } });
  app.view = 'app';

  app.appView = { key: 'me/home:a.html', slug: 'budget-drs', repo: 'me/home', path: 'a.html' };
  const short = app.deepLinkParams(new URLSearchParams());
  assert.equal(short.get('app'), 'budget-drs');
  assert.equal(short.has('view'), false, 'the slug is the whole address; view= is redundant');
  assert.equal(short.toString(), 'app=budget-drs', 'and nothing else rides along');

  // No slug: the stamp writes appRepo/appPath and no `app`, so view= is the
  // only thing naming the route and dropping it would make the link inert.
  app.appView = { key: 'me/home:a.html', repo: 'me/home', path: 'a.html', label: 'News' };
  const long = app.deepLinkParams(new URLSearchParams());
  assert.equal(long.get('view'), 'app', 'nothing else names this spelling');
  assert.equal(long.get('appRepo'), 'me/home');
});

test('a self that is a function is read as one, and a boolean still works', () => {
  // The landing row carries `self: true`; the app row's is a function.
  const { shell: app } = at();
  app.appView = { ...DRS };
  assert.equal(row(app).self.call(app), true, 'the app row names itself in the short form');
  const landing = app.VIEWS.find(r => r.self === true);
  app.view = landing.key;
  assert.equal(app.deepLinkParams(new URLSearchParams()).has('view'), false, 'a row that always names itself writes no view=');
});

test('?app= implies its own view, or it would never dispatch', () => {
  // routeFromUrl keys on url.view, and a short address names no view. ?app=
  // wins over a view= beside it, which is the view's own (appQueryOn).
  const parsed = at('?app=drs').shell.parseUrl();
  assert.deepEqual([parsed.view, parsed.app], ['app', 'drs']);
  assert.equal(at('?app=drs&view=map').shell.parseUrl().view, 'app');
  assert.equal(at('?q=x').shell.parseUrl(), null, 'an address naming no route is none');
});

test('a slug waits for the crawl it can only be resolved against', async () => {
  // A slug carries no repo and no path, so the collected list is the only thing
  // that knows where the page is. Every other address routes at first paint.
  const { shell: app } = at();
  await app.appViewsReady;                      // settled before init, so an early caller waits for nothing
  let ready;
  app.appViews = [];
  app.appViewsReady = new Promise(r => { ready = r; });
  assert.equal((await app.appViewFromUrl({ appRepo: 'me/home', appPath: 'a.html' })).path, 'a.html');
  assert.equal((await app.appViewFromUrl({ app: 'me/home:a.html' })).path, 'a.html');
  const slug = app.appViewFromUrl({ app: 'drs' });
  app.appViews = [DRS];
  ready();
  assert.equal(await slug, DRS, 'the slug resolves against the list the crawl filled in');
  assert.equal((await app.appViewFromUrl({ app: 'drs@claude/x' })).ref, 'claude/x', 'a ref after the slug pins it');
  // init() is too large to run here; it has to keep the promise it waits on.
  assert.match(shell, /this\.appViewsReady = window\.GH\.job\('[^']+', 'boot', \(\) => this\.loadEstateSidebar\(\)\)/,
    'loadEstateSidebar must be held as appViewsReady');
});

test('an address opened before the sidebar is read waits for it, and opens as the app view it names', async () => {
  const { shell: app } = at(), opened = [];
  let ready;
  app.appViews = [];
  app.appViewsReady = new Promise(r => { ready = r; });
  app.goAppView = (v) => opened.push(['app view', v.key]);
  app.ensureBrowser = async () => {};
  app.openFile = (p) => opened.push(['file', p]);
  const [repo, path] = DRS.key.split(':'), done = app.openAddress({ repo, path });
  app.appViews = [DRS];
  ready();
  await done;
  assert.deepEqual(opened, [['app view', DRS.key]]);
});

test('a slug naming nothing lands somewhere real', async () => {
  // A link that silently resolves to an empty frame is worse than one that
  // resolves to the front door.
  const { shell: app } = at();
  let landed = 0;
  app.appViews = [DRS];
  app.refreshConfigs = async () => {};
  app.goDashboard = () => { landed++; };
  app.goAppView = () => assert.fail('an unresolved slug opened an app view');
  app.appView = DRS;
  app._bootRouting = true;
  await row(app).open.call(app, { app: 'gone' });
  assert.equal(landed, 1);
  assert.equal(app.appView, null, 'a view seated at boot goes with it');
});

test('the slug is what gets written back, when there is one', () => {
  // A short link that is only ever READ becomes the long one the moment the
  // reader touches anything, which is not an address anybody can keep.
  const { shell: app } = at();
  const stamped = (v) => { app.appView = v; const p = new URLSearchParams(); row(app).stamp.call(app, p); return Object.fromEntries(p); };
  assert.deepEqual(stamped(DRS), { app: 'drs' });
  assert.deepEqual(stamped({ ...DRS, pinned: true, ref: '6167b67b', branch: 'claude/x' }), { app: 'drs@claude/x@6167b67b' });
});

test('a former slug opens the page, and the address is then the current one', async () => {
  // Links to a renamed app sit in session records nobody can rewrite.
  const { shell: app, win } = at();
  win.TOKEN = 'test-token';
  const pages = [{ path: 'new.html', appView: true, slug: 'fresh', formerSlugs: ['old', ' older ', 3] }, { path: 'c.html', appView: true, slug: 'older' }];
  const cache = { repos: { 'me/home': { config: { pages } } } };
  win.GH = class { async get(p) { if (p === 'state/configs.json') return { text: JSON.stringify(cache) }; throw Object.assign(new Error('404'), { status: 404 }); } async repos() { return []; } };
  await app.loadEstateSidebar();
  const view = app.appViewIn({ app: 'old' }, app.appViews);
  assert.equal(view?.path, 'new.html');
  app.appView = view;
  const p = new URLSearchParams();
  row(app).stamp.call(app, p);
  assert.equal(p.get('app'), 'fresh');
  assert.equal(app.appViewIn({ app: 'old@6167b67b' }, app.appViews)?.path, 'new.html', 'a pinned link too');
  assert.equal(app.appViewIn({ app: 'older' }, app.appViews)?.path, 'c.html', 'a current name wins over a former one');
});

test('the promoting repo is where a slug is declared', async () => {
  const { shell: app, win } = at();
  win.TOKEN = 'test-token';
  const cache = { repos: { 'me/home': { config: { pages: [{ path: 'drs.html', appView: true, slug: ' drs ' }, { path: 'b.html', appView: true }] } } } };
  win.GH = class { async get(p) { if (p === 'state/configs.json') return { text: JSON.stringify(cache) }; throw Object.assign(new Error('404'), { status: 404 }); } async repos() { return []; } };
  await app.loadEstateSidebar();
  assert.deepEqual(app.appViews.map(v => [v.path, v.slug]).sort(), [['b.html', ''], ['drs.html', 'drs']]);
});

test('the subject query rides the toss address, captured not read live', async () => {
  // v.query holds what was captured when the address arrived. A live read
  // would hand the next app view the fragment belonging to the one before it.
  const { shell: app, location: loc } = at('', '#data=b&stage=x');
  app.syncUrl = () => {};
  app.appViews = [{ ...DRS }];
  await row(app).open.call(app, { app: 'drs' });
  assert.equal(app.appView.query, 'data=b', 'the capture happens when the route opens');
  loc.hash = '#data=other';
  assert.match(decodeURIComponent(app.appViewUrl), /drs\.html\?data=b/);
  assert.doesNotMatch(decodeURIComponent(app.appViewUrl), /other/);
});

test('?on= is threaded from the parsed url, not read off location', () => {
  // By the time the app route opens, two unrelated syncUrl writes have run, and
  // each deletes every VIEW_KEY it does not stamp, `on` among them. parseUrl's
  // snapshot is taken before any of that. The fragment is carried through, so
  // it is read live and wins.
  const { shell: app, location: loc } = at('');
  assert.equal(app.subjectParamsFor({ on: 'data=b&tab=c' }), 'data=b&tab=c');
  loc.hash = '#data=live';
  assert.equal(app.subjectParamsFor({ on: 'data=b' }), 'data=live');
});

test('the fragment belongs to the app view, so it moves with it', () => {
  // Left in place, switching from a deep-linked view to another would hand the
  // second one the first one's params and leave an address that lies.
  const { shell: app, location: loc, history } = at('', '#data=b&stage=x');
  const urls = [];
  history.pushState = history.replaceState = (s, t, url) => { urls.push(url); loc.hash = url.replace(/^[^#]*/, ''); };
  app.recordNavHistory = app.stampTitle = () => {};
  app.goAppView({ ...DRS, query: 'data=c' });
  app.goAppView({ ...DRS, key: 'me/home:news.html', slug: 'news' });
  app.syncUrl();
  assert.deepEqual(urls, ['/app/index.html?app=drs#stage=x&data=c', '/app/index.html?app=news#stage=x', '/app/index.html?app=news#stage=x']);
});

test('the shell claims exactly three keys in the subject\'s fragment', () => {
  assert.deepEqual(at().shell.SHELL_FRAGMENT_KEYS, ['stage', 'prompts', 'mode'],
    'the fragment exception set is the stage link\'s three keys');
  // Held to what StageLink reads there, so the exception cannot drift into a
  // general-purpose reservation.
  const w = { GH: withBase64({}), addEventListener() {} };
  const boot = globalThis.document;
  globalThis.document = { addEventListener() {} };
  try { for (const k of ['url-params', 'repo-address', 'stage-link']) loadKit(k, { window: w }); }
  finally { globalThis.document = boot; }
  const link = w.StageLink.mint([{ repo: 'me/home', ref: '', path: 'a.md' }], 'https://x.example/', { prompts: [{ label: 'Ask', ask: 'Read this' }], mode: 'diff' });
  const got = w.StageLink.read({ hash: new URL(link).hash, search: '' });
  assert.deepEqual([got.items[0]?.path, got.prompts[0]?.ask, got.mode], ['a.md', 'Read this', 'diff']);
});

test('?on= is read and never written, so the address self-heals', () => {
  // The fallback exists for a context that eats the '#'. Being in VIEW_KEYS
  // means the next stamp drops it, and the fragment form is what the reader
  // ends up holding.
  const { shell: app } = at();
  app.view = 'app';
  app.appView = { ...DRS, query: 'data=b' };
  assert.equal(app.deepLinkParams(new URLSearchParams('app=drs&on=data%3Db')).toString(), 'app=drs');
});

// ── The measurement the design rests on ─────────────────────────────────────
//
// The alternative to splitting the namespaces was to keep one and agree on
// non-conflicting names. This is what makes that a bad bet, stated as numbers
// rather than an opinion.
//
// The query has TWO classes of claimant, and that is the finding. VIEW_KEYS is
// the route table's set, which someone adding a route would plausibly check.
// The other class is what the shell writes beside every view, such as ?dock=,
// which nobody adding a route would think to check. A reserved-name convention would have to be honored by
// both, in this repo and in every repo that promotes a page, forever.
//
// Under a shared namespace each collision is a deep link that opens the wrong
// screen, which is the worst failure shape available because it looks like it
// worked.
test('the shell and a framed app already collide in the query, two ways', () => {
  const routeKeys = new Set(at().shell.VIEW_KEYS);
  // Everything any component in the shell writes to the query, route table or
  // not. This is the set a convention would actually have to cover.
  const written = new Set([...shell.matchAll(/p\.set\('([a-zA-Z]+)'/g)].map(m => m[1]));

  // budget-drs (mehrlander/home), the first promoted app view to want a deep
  // link. Named here rather than read, since that repo is private and this
  // suite is public and hermetic.
  const framed = ['view', 'tab', 'data', 'load', 'col', 'find', 'q', 'dock'];

  const byRoute = framed.filter(k => routeKeys.has(k)).sort();
  const byOther = framed.filter(k => !routeKeys.has(k) && written.has(k)).sort();

  // col is the Files view's row landing; find carries a session's conversation
  // query, and q the Pages view's search. None collides under the split: shell state rides in the query,
  // while a framed page's state rides in the fragment.
  assert.deepEqual(byRoute, ['col', 'find', 'q', 'tab', 'view'],
    'the route table\'s own collisions moved; re-read the rule in url-params.js ' +
    'before concluding that non-conflicting names would have been fine');
  // Since 2026-12-04 the shell writes ?dock= (the dock beside the view)
  // outside the route table, as it writes ?header=. A framed budget-drs reads
  // its own dock key from the fragment. Under the split namespaces the two
  // keys do not conflict; under one namespace they would.
  assert.deepEqual(byOther, ['dock'],
    'a component outside the route table claims a different key now; this is the ' +
    'class a reserved-name convention cannot see, which is why the namespaces are split');
});

// ── A missed slug is a stale cache far more often than a dead link ──────────
//
// Slugs resolve out of the registry's config cache. The first load after a repo
// edits its .web-tools.json asks a cache that predates the edit, misses, and
// falls to the estate; the refresh that would have answered it commits moments
// later, too late for the routing decision it just lost. Worse, the fallback
// stamps `?app=<slug>` to `?view=estate`, so the reader cannot even retry by
// reloading: the address that would have worked is gone from the bar.
//
// Measured three times on this app between 2026-09-07 and 2026-09-08, twice on
// the same link, each time reported as "it didn't work". So a missed slug buys
// one forced refresh and one retry before the fallback, and this pins all three
// halves: the retry, the guard that bounds it, and the fallback it precedes.
test('a slug that misses refreshes the cache once and asks again', async () => {
  const { shell: app } = at();
  let refreshed = 0, settled = 0, opened = 0, landed = 0;
  app.appViews = [];
  const later = () => new Promise(r => setImmediate(r));
  app.refreshConfigs = async () => { refreshed++; await later(); app.appViews = [{ ...DRS }]; };
  app.configsSettled = async () => { settled++; await later(); app.appViews = [{ ...DRS }]; };
  app.goAppView = () => { opened++; };
  app.goDashboard = () => { landed++; };
  const open = (u) => row(app).open.call(app, u);
  await open({ app: 'drs' });
  assert.deepEqual([refreshed, opened, landed], [1, 1, 0], 'the retry resolves after the refresh');
  await open({ app: 'gone' });
  assert.deepEqual([refreshed, opened, landed], [1, 1, 1], 'once per load, and a dead slug lands on the estate');
  // A refresh already running is waited out: refreshConfigs() returns at once then.
  Object.assign(app, { _slugRefetched: false, configRefreshing: true, appViews: [] });
  await open({ app: 'drs' });
  assert.deepEqual([refreshed, settled, opened], [1, 1, 2]);
});

test('goAppView keeps only the shell\'s own fragment keys and swaps in the view\'s query', () => {
  const { shell: app, location: loc } = makeShell({ browserStore: { repo: '' } });
  app.syncUrl = () => {};
  const v = { key: 'me/home:b.html', repo: 'me/home', path: 'b.html', query: '' };
  loc.hash = '#foo=1&stage=x';
  app.goAppView(v);
  assert.equal(app._nextHash, '#stage=x', 'the previous view\'s foo= is dropped, the shell\'s stage= survives');
  loc.hash = '#foo=1&stage=x';
  app.goAppView({ ...v, query: 'data=b' });
  assert.equal(app._nextHash, '#stage=x&data=b');
});

test('a restoring syncUrl consumes _nextHash, so the next one does not replay the app view\'s fragment', () => {
  const { shell: app, location: loc, history } = makeShell({ browserStore: { repo: '' } });
  app._restoring = true;
  loc.hash = '';
  app.goAppView({ key: 'me/home:b.html', repo: 'me/home', path: 'b.html', query: 'data=budget' });
  assert.equal(app._nextHash, undefined, 'syncUrl clears _nextHash even while restoring');
  app.view = 'estate';
  app.appView = null;
  loc.hash = '';
  app._restoring = false;
  let written;
  history.pushState = history.replaceState = (s, t, url) => { written = url; };
  app.syncUrl();
  assert.ok(written && !written.includes('data=budget'), written);
});

// ── A remembered view is seated before the boot's reads ──────────────────────
test('seatAppView seats a remembered slug, and the route then resolves the same frame address', () => {
  // The frame is keyed on its address, so the seated view and the routed one
  // must produce the same appViewUrl or the frame loads twice.
  const kept = globalThis.localStorage;
  const mem = {};
  globalThis.localStorage = { getItem: k => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); } };
  try {
    const { shell: app } = makeShell({ browserStore: { repo: '' } });
    const views = [{ repo: 'me/drs', ref: '', path: 'app.html', slug: 'drs', query: '', key: 'me/drs:app.html',
                     label: 'DRS', icon: 'ph-x', order: 0, declaredBy: 'me/drs', fullApp: true, extra: 'not kept' }];
    app.saveAppViewHint(views);
    assert.equal(JSON.parse(mem['wt:appViews'])[0].extra, undefined, 'only the fields a view needs are kept');

    app.seatAppView({ view: 'app', app: 'drs' });
    assert.equal(app.appView?.key, 'me/drs:app.html', 'the slug is seated from the remembered list');
    const seated = app.appViewUrl;

    app.appViews = views;
    const routed = app.appViewIn({ view: 'app', app: 'drs' }, app.appViews);
    if (!routed.query) routed.query = app.subjectParamsFor({});
    app.appView = routed;
    assert.equal(app.appViewUrl, seated, 'the routed view frames at the address the seated one did');

    app.appView = null;
    app.seatAppView({ view: 'app', app: 'unknown' });
    assert.equal(app.appView, null, 'a slug the hint does not know seats nothing');
  } finally { globalThis.localStorage = kept; }
});
