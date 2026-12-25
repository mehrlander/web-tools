// An app view has to name itself, and the nav has to be current.
//
// Two repos may promote pages that legitimately share a `viewLabel`: web-tools
// and home both promoted pages/doc-growth.html as "Doc Growth", one payload
// each, which is two correct entries. The sidebar and the header nav render an
// app view as its icon and its label, so a reader saw the same two words twice
// with nothing to choose between them.
//
// Two separate failures kept that on screen, and this file holds both:
//
//   1. Nothing disambiguated the rows. Fixed where the ambiguity appears
//      rather than by a gate, since viewLabel is free text and two repos
//      choosing the same words is not an error.
//   2. The nav never re-read after the boot crawl. loadEstateSidebar builds
//      from the cache as it stood when the page opened; refreshConfigCache then
//      commits a corrected cache and, before this, told nobody. The merge that
//      removed the duplicate landed and the nav kept showing it for a further
//      two days, because nothing on the page had a reason to look again.

import test from 'node:test';
import assert from 'node:assert/strict';
import { tick } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const REGISTRY = 'mehrlander/web-tools-private';

// Two repos, one label, two payloads: the shape that produced the duplicate.
const COLLIDING = {
  repos: {
    'me/hub': {
      config: {
        estate: true, icon: 'ph-toolbox', group: 'core', order: 1,
        pages: [{ path: 'pages/growth.html', appView: true, viewLabel: 'Doc Growth' }],
      },
    },
    'me/home': {
      config: {
        estate: true, icon: 'ph-house', group: 'core', order: 2,
        pages: [
          { path: 'me/hub:pages/growth.html', query: 'src=me/home:g.json',
            appView: true, viewLabel: 'Doc Growth' },
          { path: 'pages/links.html', appView: true, viewLabel: 'Links' },
        ],
      },
    },
    [REGISTRY]: { config: { estate: true, icon: 'ph-shield-check' } },
  },
};

// The same estate after the manifests were fixed: one promotion, one label.
const RESOLVED = {
  repos: {
    'me/hub': { config: { estate: true, icon: 'ph-toolbox', group: 'core', order: 1 } },
    'me/home': {
      config: {
        estate: true, icon: 'ph-house', group: 'core', order: 2,
        pages: [{ path: 'pages/links.html', appView: true, viewLabel: 'Links' }],
      },
    },
    [REGISTRY]: { config: { estate: true, icon: 'ph-shield-check' } },
  },
};

// Serves whatever `state.cache` currently holds, so a test can stage the cache
// moving under a live shell, which is exactly what the boot crawl does.
function shellOn(state) {
  const { shell, win } = makeShell();
  win.TOKEN = 'test-token';
  win.GH = fakeGH({ files: { [REGISTRY + ':state/configs.json']: () => state.cache }, answers: { '/user/repos': [] } }).GH;
  return { shell };
}

test('two views sharing a label each take their repo, and unique ones are left alone', async () => {
  const { shell } = shellOn({ cache: COLLIDING });
  await shell.loadEstateSidebar();

  const labels = shell.appViews.map(v => v.label);
  assert.equal(new Set(labels).size, labels.length,
    'no two rows may render the same words; a reader cannot tell them apart');
  assert.deepEqual([...labels].sort(),
    ['Doc Growth · home', 'Doc Growth · hub', 'Links'].sort());

  const links = shell.appViews.find(v => v.baseLabel === 'Links');
  assert.equal(links.label, 'Links',
    'a label nothing else claims is already an answer and stays as declared');

  // The suffix names WHO PROMOTED IT, not where the page lives. home promotes
  // the hub's page, so both views address me/hub; suffixing by that would name
  // one repo twice and disambiguate nothing.
  const homes = shell.appViews.find(v => v.declaredBy === 'me/home' && v.baseLabel === 'Doc Growth');
  assert.equal(homes.repo, 'me/hub', 'the address still resolves to the page\'s own repo');
  assert.equal(homes.label, 'Doc Growth · home', 'the row names the repo whose view it is');
});

test('the declared label survives the disambiguation, for anything wanting the name', async () => {
  const { shell } = shellOn({ cache: COLLIDING });
  await shell.loadEstateSidebar();
  for (const v of shell.appViews) {
    assert.ok(v.baseLabel, v.key + ': baseLabel is always set, suffixed or not');
  }
  assert.deepEqual([...new Set(shell.appViews.map(v => v.baseLabel))].sort(),
    ['Doc Growth', 'Links']);

  // The header's tooltip names the page, not the disambiguated row: the row
  // already shows the repo, so repeating it there would say it twice.
  const titles = shell.appNav.filter(n => n.label.startsWith('Doc Growth')).map(n => n.title);
  assert.deepEqual(titles.sort(),
    ['Doc Growth — me/home', 'Doc Growth — me/hub'],
    'each tooltip names its own promoting repo, so the two are told apart there too');
});

test('the collision is a display fact, not a manifest error: both entries survive', async () => {
  const { shell } = shellOn({ cache: COLLIDING });
  await shell.loadEstateSidebar();
  assert.equal(shell.appViews.filter(v => v.baseLabel === 'Doc Growth').length, 2,
    'two payloads are two views; nothing here may collapse or drop one');
  assert.equal(new Set(shell.appViews.map(v => v.key)).size, shell.appViews.length,
    'the identity key stays distinct, since it carries the query');
});

test('a cache that moves under a live sidebar is re-read, not left stale', async () => {
  const state = { cache: COLLIDING };
  const { shell } = shellOn(state);
  await shell.loadEstateSidebar();
  assert.equal(shell.appViews.length, 3, 'the load opened on the stale cache');

  // What the boot crawl does: the manifests are fixed and committed elsewhere.
  state.cache = RESOLVED;
  await shell.loadEstateSidebar();
  assert.deepEqual(shell.appViews.map(v => v.label), ['Links'],
    'a second read reflects the corrected cache');
});

// The shell's own init(), with the parts of the page this harness lacks left out.
globalThis.requestAnimationFrame = () => {};
async function boot({ hidden = false, committed }) {
  const h = makeShell();
  const { shell, win, doc } = h, calls = [], watchers = [];
  shell.$watch = (read, on) => watchers.push([read, on]);
  shell.ensureBrowser = shell.syncDeckFrame = shell.loadNew = shell.loadWaitingCount = () => {};
  shell.loadEstateSidebar = async () => { calls.push('sidebar'); };
  shell.refreshConfigCache = async () => { calls.push('crawl'); return { committed }; };
  doc.removeEventListener = () => {};
  win.GH = fakeGH().GH;
  win.TOKEN = 'test-token';
  await shell.init();
  doc.hidden = hidden;
  shell._authState = 'auth';
  const [, onAuth] = watchers.find(([read]) => typeof read === 'function' && read() === 'auth');
  onAuth('auth');
  await tick();
  return { ...h, calls };
}

test('boot re-reads the sidebar when the crawl commits, and only then', async () => {
  assert.deepEqual((await boot({ committed: true })).calls, ['sidebar', 'crawl', 'sidebar'],
    'a committed crawl re-reads the sidebar after it, so the nav shows what it fixed');
  assert.deepEqual((await boot({ committed: false })).calls, ['sidebar', 'crawl'], 'nothing moved, nothing to read');
  const { calls, doc, fire } = await boot({ committed: true, hidden: true });
  assert.deepEqual(calls, ['sidebar'], 'a hidden tab holds the crawl');
  doc.hidden = false;
  fire('document', 'visibilitychange');
  await tick();
  assert.deepEqual(calls, ['sidebar', 'crawl', 'sidebar'], 'and runs it when it is first shown');
});

test('refreshConfigCache reports whether it committed, which is what the re-read reads', async (t) => {
  let checked = 0;
  globalThis.localStorage = { getItem: () => checked, setItem() {} };
  t.after(() => delete globalThis.localStorage);
  const run = async ({ token = 'test-token', changed = [], account = ['me/home'], cache = COLLIDING, save = {} } = {}) => {
    const { shell, win } = makeShell();
    const gh = fakeGH({ files: { [REGISTRY + ':state/configs.json']: cache }, answers: { '/user/repos': account.map((full_name) => ({ full_name })), ...save } });
    win.TOKEN = token;
    win.GH = gh.GH;
    win.RepoConfigCache = { CACHE_PATH: 'state/configs.json', buildCache: (prev, fetched) => ({ repos: fetched }), changedRepos: () => changed };
    const { committed, skipped, reason, error } = await shell.refreshConfigCache();
    return { committed, skipped, reason, error: !!error, asked: gh.requests.length > 0 };
  };
  const none = { committed: undefined, skipped: undefined, reason: undefined, error: false, asked: true };
  assert.deepEqual(await run({ token: '' }), { ...none, skipped: true, asked: false }, 'no token');
  checked = Date.now();
  assert.deepEqual(await run(), { ...none, skipped: true, asked: false }, 'checked a moment ago');
  checked = 0;
  assert.deepEqual(await run({ account: [] }), { ...none, skipped: true, reason: 'no repos to read' });
  assert.deepEqual(await run(), { ...none, committed: false }, 'nothing changed');
  assert.deepEqual(await run({ changed: ['me/home'] }), { ...none, committed: true });
  assert.deepEqual(await run({ changed: ['me/home'], save: { 'PUT contents/**': 500 } }), { ...none, error: true }, 'a save that failed is not a commit');
});

test('syncRepoSidebar skips loadRecent and loadConfig on estate views and holds them while hidden', async () => {
  const h = makeShell({ browserStore: { repo: 'me/home', ref: 'main', gh: {} } });
  h.doc.removeEventListener = () => {};
  const calls = [];
  h.shell.loadRecent = async () => { calls.push('recent'); h.shell._recentKey = 'me/home@main'; };
  h.shell.loadConfig = async () => { calls.push('config'); h.shell._configKey = 'me/home@main'; };
  h.shell.view = 'inquiries';
  assert.equal(h.shell.estateCtx, true);
  h.shell.syncRepoSidebar();
  assert.deepEqual(calls, [], 'estate and lens views do not read per-repo recent or config');

  h.doc.hidden = true;
  h.shell.view = 'landing';
  assert.equal(h.shell.estateCtx, false);
  h.shell.syncRepoSidebar();
  assert.deepEqual(calls, [], 'hidden tab holds per-repo recent and config');

  h.doc.hidden = false;
  h.fire('document', 'visibilitychange');
  await new Promise(r => setImmediate(r));
  await new Promise(r => setImmediate(r));
  assert.deepEqual(calls.sort(), ['config', 'recent'], 'visible repo view loads both');
});
