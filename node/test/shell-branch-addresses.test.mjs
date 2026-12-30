// How the app is pointed at a branch: by address, and only by address.
//
// Two addresses do it, and each reads the branch where the reader asked for
// it. `?app=owner/repo@branch:path` opens one page at the branch, and the
// sidebar lists it even when no manifest on main declares it.
// `?repo=owner/repo&ref=branch` browses a repo at the branch, and the repo's
// own manifest (landing, pins, projects) is read there too. A sidebar row
// names no branch, so tapping one never moves the reader onto a branch or off
// the one already being browsed.
//
// The estate-level lists (the Repos rows, the app views a manifest promotes,
// another repo's project rows) come from the config cache, which the crawl
// builds from main. The last test holds the crawl to main whatever the reader
// is browsing, so a branch session cannot commit a branch manifest into the
// shared cache.

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, mount, runLib, startAlpine, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell, page } from './shell.mjs';

const REGISTRY = 'mehrlander/web-tools-private';
const BRANCH = 'claude/some-branch';

test('?app=owner/repo@branch:path opens the page at the branch and lists it beside the declared one', async () => {
  const { shell } = makeShell({
    search: '?app=' + encodeURIComponent('me/home@' + BRANCH + ':pages/news.html'),
    browserStore: { repo: '' },
  });
  // main's manifest promotes the same page; the address names another ref.
  const declared = { repo: 'me/home', ref: '', path: 'pages/news.html', label: 'News',
                     icon: 'ph-newspaper', key: 'me/home:pages/news.html', query: '' };
  shell.appViews = [declared];

  const v = await shell.appViewFromUrl(shell.parseUrl());
  assert.equal(v.ref, BRANCH, 'the address keeps its ref');
  assert.equal(v.key, 'me/home@' + BRANCH + ':pages/news.html');
  shell.goAppView(v);

  assert.deepEqual(shell.sidebarAppViews.map(x => x.key),
    ['me/home@' + BRANCH + ':pages/news.html', 'me/home:pages/news.html'],
    'the opened page joins the list without a declaration, and main\'s entry stays');
  assert.match(shell.appViewUrl, new RegExp('#gh=me/home@' + BRANCH + ':pages/news\\.html$'),
    'the page renders at the branch');
  assert.match(shell.appViewTitle(v), new RegExp('rendered at ' + BRANCH + '$'),
    'an entry naming a ref says which');
  assert.doesNotMatch(shell.appViewTitle(declared), /rendered at/,
    'an entry naming no ref says nothing about one');
});

test('the sidebar entry shows the ref an app view names', async () => {
  const { window } = makeWindow();
  await startAlpine(window);
  const { shell } = makeShell();
  const view = { repo: 'me/home', path: 'pages/news.html', label: 'News', icon: 'ph-newspaper' };
  shell.appViews = [{ ...view, ref: '', key: 'main' }];
  shell.appView = { ...view, ref: BRANCH, key: 'branch' };
  shell.init = () => {};
  window.__app = shell;
  // The sidebar's lists are in a template of their own.
  const templates = (at) => [...at.querySelectorAll('template')].flatMap((t) => [t, ...templates(t.content)]);
  const list = templates(new window.DOMParser().parseFromString(page, 'text/html'))
    .find((t) => t.getAttribute('x-for')?.endsWith('in sidebarAppViews'));
  const { el, done } = await mount(window, `<div x-data="window.__app">${list.outerHTML}</div>`);
  const rows = [...el.querySelectorAll('button')].map((b) => ({ tip: b.dataset.titleTip,
    text: [...b.querySelectorAll('span')].filter((x) => x.style.display !== 'none').map((x) => x.textContent).join(' ') }));
  done();
  assert.deepEqual(rows.map((r) => r.text), ['News @' + BRANCH, 'News']);
  assert.match(rows[0].tip, new RegExp('rendered at ' + BRANCH + '$'));
});

// A stand-in for the headless repo component (lib/alpineComponents/repo.js),
// recording what the shell asks of it. Its pick() points the shared client at
// the chosen ref; this does the same so loadConfig reads where repo.js would.
function repoElement(store, calls) {
  return {
    __repo: {
      async pickByName(repo, opts = {}) {
        calls.push([repo, opts.ref]);
        store.repo = repo;
        store.ref = opts.ref || 'main';
        store.gh.ref = store.ref;
      },
    },
  };
}

test('?repo=&ref= browses the branch, and the repo\'s own manifest is read there', async () => {
  const reads = [];
  const gh = {
    ref: 'main',
    async get(p) {
      reads.push([p, this.ref]);
      if (p === '.web-tools.json' && this.ref === BRANCH)
        return { text: JSON.stringify({ projects: ['projects/on-branch'] }) };
      const e = new Error('GitHub Error 404'); e.status = 404; throw e;
    },
  };
  const store = { repo: '', ref: '', defaultRef: 'main', gh };
  const calls = [];
  const { shell, doc } = makeShell({
    search: '?repo=me/home&ref=' + encodeURIComponent(BRANCH), browserStore: store, win: { GH: {} },
  });
  doc.getElementById = (id) => (id === 'repo' ? repoElement(store, calls) : null);
  shell._setup = true;
  shell.runChecks = () => {};
  // The cache says what main declares, which is what the estate rows read.
  shell.estateConfigs = { 'me/home': { projects: ['projects/on-main'] } };

  const url = shell.parseUrl();
  await shell.ensureBrowser(url.repo, url.ref);
  assert.deepEqual(calls, [['me/home', BRANCH]], 'the address\'s ref reaches the repo component');

  await shell.loadConfig();
  assert.deepEqual(reads, [['.web-tools.json', BRANCH]], 'the manifest is read at the browsed ref');
  assert.deepEqual(shell.repoProjects('me/home').map(p => p.path), ['projects/on-branch'],
    'the open repo\'s project rows follow its live manifest, not the cache');
});

test('a repo row names no branch: it keeps the browsed ref, and opens any other repo at its default', async () => {
  const store = { repo: 'me/home', ref: BRANCH, defaultRef: 'main', gh: { ref: BRANCH } };
  const calls = [];
  const { shell, doc } = makeShell({ browserStore: store });
  doc.getElementById = (id) => (id === 'repo' ? repoElement(store, calls) : null);
  shell._setup = true;
  shell.goLanding = () => {};

  await shell.openPinned('me/home');
  assert.deepEqual(calls, [], 'tapping the open repo leaves it where it is');
  assert.equal(store.ref, BRANCH);

  await shell.openPinned('me/ledger');
  assert.deepEqual(calls, [['me/ledger', undefined]], 'another repo opens with no ref named');
});

test('the config crawl reads every repo at main while the reader browses a branch, and commits', async () => {
  const { shell, win } = makeShell({
    browserStore: { repo: 'me/home', ref: BRANCH, defaultRef: 'main' },
  });
  const manifest = { estate: true };
  const gh = fakeGH({
    files: {
      [REGISTRY + ':state/configs.json']: { repos: {} },
      'me/home@main:.web-tools.json': manifest, 'me/ledger@main:.web-tools.json': manifest,
      ['me/home@' + BRANCH + ':.web-tools.json']: { ...manifest, projects: ['projects/x'] },
    },
    answers: { '/user/repos': ['me/home', 'me/ledger'].map((full_name) => ({ full_name, private: true })) },
  });
  win.TOKEN = 'tok';
  win.GH = gh.GH;
  const built = [];
  win.RepoConfigCache = {
    CACHE_PATH: 'state/configs.json',
    buildCache: (prev, fetched, now) => { built.push(fetched); return { generatedAt: now, repos: fetched }; },
    // The crawl commits on the changed LIST rather than the boolean, so the run
    // record and the gate that decides to write it share one derivation.
    changedRepos: () => ['me/home'],
  };
  await shell.refreshConfigCache(true);
  const at = (config) => ({ config, configName: '.web-tools.json' });
  for (const b of built) assert.deepEqual(b, { 'me/home': at(manifest), 'me/ledger': at(manifest) }, 'both manifests are main\'s');
  assert.deepEqual([...new Set(gh.requests.map((r) => r.ref || 'main'))], ['main'], 'nothing is read from the browsed branch');
  assert.deepEqual(gh.writes.map((w) => [w.repo, w.path]), [[REGISTRY, 'state/configs.json']],
    'the rebuilt cache commits to the registry');
});

test('ensureBrowser on the open repo at another ref re-picks once, and lands on that ref', async () => {
  const store = { repo: 'me/home', ref: 'main', defaultRef: 'main', gh: { ref: 'main' } };
  const calls = [];
  const { shell, doc } = makeShell({ browserStore: store });
  doc.getElementById = (id) => (id === 'repo' ? repoElement(store, calls) : null);
  shell._setup = true;
  shell.runChecks = () => {};
  await shell.ensureBrowser('me/home', BRANCH);
  assert.deepEqual(calls, [['me/home', BRANCH]], 'the same repo at a different ref is still picked');
  assert.equal(store.ref, BRANCH);
});

test('a repository still being read does not open over the one asked for after it', async () => {
  const { window } = makeWindow(), Alpine = await startAlpine(window), waits = [];
  const { shell, doc, browserStore: store } = makeShell({ browserStore: { repo: 'mehrlander/web-tools', ref: 'main', defaultRef: 'main' } });
  const s = Alpine.reactive(shell);   // as the page has it: an object read back is not the one written
  doc.getElementById = () => ({ __repo: { pickByName: async (repo, { still }) => { await new Promise((done) => waits.push(done)); if (still()) store.repo = repo; } } });
  s._setup = true;
  const first = s.ensureBrowser('me/slow'), second = s.ensureBrowser('mehrlander/web-tools');
  await second;
  await until(() => waits.length);
  waits[0](); await first;
  assert.equal(store.repo, 'mehrlander/web-tools');
  const third = s.ensureBrowser('me/slow');
  await until(() => waits.length === 2);
  waits[1](); await third;
  assert.equal(store.repo, 'me/slow', 'and one that nothing followed opens');
});

test('a pick whose place was taken while it was read changes nothing', async () => {
  const { window } = makeWindow(), made = {};
  window.Alpine = { data: (name, build) => { made[name] = build; }, store: () => ({}) };
  runLib(window, 'lib/alpineComponents/repo.js');
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const { pickByName } = made.repo(), picked = [], on = { gh: { req: async (at) => ({ full_name: at.slice(7) }) }, pick: async (r) => picked.push(r.full_name) };
  await pickByName.call(on, 'me/a', { still: () => false });
  await pickByName.call(on, 'me/b', { still: () => true });
  await pickByName.call(on, 'me/c');
  assert.deepEqual(picked, ['me/b', 'me/c']);
});

test('a repository whose default branch the caller knows opens at once, and its facts follow while it is the one open', async () => {
  const { window } = makeWindow(), made = {}, waits = [], store = { gh: { req: () => new Promise((done) => waits.push(done)) }, resetBranches() {} };
  window.Alpine = { data: (name, build) => { made[name] = build; }, store: () => store };
  runLib(window, 'lib/alpineComponents/repo.js');
  window.document.dispatchEvent(new window.Event('alpine:init'));
  const on = made.repo();
  const facts = (repo, branch = 'main') => ({ full_name: repo, name: 'a', owner: { login: 'me' }, default_branch: branch, description: 'what it is' });
  const open = async (repo, o) => { await on.pickByName(repo, { defaultRef: 'main', ...o }); return [store.repo, store.ref, store.defaultRef, store.repoObj.description]; };
  assert.deepEqual(await open('me/a', { ref: 'claude/x' }), ['me/a', 'claude/x', 'main', undefined]);
  waits[0](facts('me/a'));
  await until(() => store.repoObj.description, 'its facts');
  assert.equal(store.ref, 'claude/x');
  await open('me/a'); await open('me/b');
  waits[1](facts('me/a')); waits[2](facts('me/b', 'trunk'));
  await until(() => store.repoObj.description, 'the second one\'s');
  assert.deepEqual([store.repo, store.ref, store.defaultRef], ['me/b', 'trunk', 'trunk'], 'and a default branch that has moved is followed');
});
