// alpineComponents/estate.js — logic-level tests for the Repos view's grouped-
// grid layout and card nesting. Membership and fields come from each repo's own
// config (estate:true, group, order), read from the registry's crawled config
// cache (state/configs.json); the view is one section per group (groupSections),
// groups and members ordered by each repo's `order`. A `-private` companion
// follows its parent's card in its parent's group (applyNesting). Driven over a fake GitHub and a stubbed shell; no network, no
// pixels. (The estate moved to this shape after PR #236; this suite tracks it,
// closing the estate-rows-tests-stale task.)

import test from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, until, STATE_FILES, forgetFiles } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';

// The config cache each load() reads (the registry's state/configs.json). Tests
// swap it between loads via loadWith(); asCache wraps a flat name→config map in
// the crawl's { repos: { name: { config } } } shape.
let CONFIGS = { repos: {} };
const asCache = (map) => ({
  repos: Object.fromEntries(Object.entries(map).map(([name, config]) => [name, { config }])),
});

const gh = fakeGH({
  files: { 'state/configs.json': () => CONFIGS },
  answers: { '/user/repos': [], '': { default_branch: 'main', description: '', private: true, pushed_at: '' } },
});

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="estate()"></div><div x-data="reposView()"></div>
  </body></html>`,
});
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.__app = {
  REGISTRY_REPO: 'me/registry',
  DEFAULT_REPO: 'me/tools',
  quickLinks: [],
  hasToken: () => true,
  _authState: 'auth',
};

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js', ...STATE_FILES,
  // The shelf reads every surface through the shared envelope model, which
  // gh-boot loads ahead of the components for exactly this reason.
  'lib/kits/surface.js',
  ...ESTATE_FILES, 'lib/alpineComponents/repos-view.js', 'lib/alpineComponents/repo-folders.js',
]);

const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
// The Repos grid is its own component, mounted inside the estate.
const repos = await until(() => Alpine.$data(window.document.querySelector('[x-data^="reposView"]')), 'the Repos pane mounts');
const plain_ = (v) => JSON.parse(JSON.stringify(v));
// [ [group, [repo, …]], … ] over the visible sections, nested cards dropped.
const sections = () => plain_(repos.groupSections.map(s => [s.group, s.items.map(e => e.repo)]));
const loadWith = async (map) => { CONFIGS = asCache(map); forgetFiles(window); await data.load(); };

// Membership + fields as each repo's own config would carry them. me/skip opts
// out (estate:false); me/tools-private rides inside me/tools by naming.
// The keys stand in no order the page shows, so what puts them in order is the page.
const CONFIG_MAP = {
  'me/gadgets':       { estate: true,  group: 'tools',    order: 6 },
  'me/data-a':        { estate: true,  group: 'data',     order: 5 },
  'me/tools-private': { estate: true,  group: 'core',     order: 2 },
  'me/data-b':        { estate: true,  group: 'data',     order: 4 },
  'me/skip':          { estate: false, group: 'core',     order: 0 },
  'me/archive':       { estate: true,  group: 'archives', order: 3 },
  'me/tools':         { estate: true,  group: 'core',     order: 1 },
  'me/home':          { estate: true,  group: 'core',     order: 0 },
};

test('mounts with no startup warnings or errors', () => {
  assert.deepEqual(problems, []);
  assert.ok(data.description.length > 0);
});

test('groupSections: a section per group, groups and members ordered by each repo order', async () => {
  await loadWith(CONFIG_MAP);
  assert.deepEqual(sections(), [
    ['core',     ['me/home', 'me/tools', 'me/tools-private']],   // the -private companion follows its parent
    ['archives', ['me/archive']],
    ['data',     ['me/data-b', 'me/data-a']],        // order 4 before 5
    ['tools',    ['me/gadgets']],
  ]);
});

test('groupSections: a group ranks by its lowest member order, not its highest', async () => {
  await loadWith({
    'me/b5': { estate: true, group: 'B', order: 5 },
    'me/a9': { estate: true, group: 'A', order: 9 },
    'me/a1': { estate: true, group: 'A', order: 1 },
  });
  assert.deepEqual(sections(), [['A', ['me/a1', 'me/a9']], ['B', ['me/b5']]]);
});

test('estate:false opts a repo out entirely', async () => {
  await loadWith(CONFIG_MAP);
  assert.ok(!data.entries.some(e => e.repo === 'me/skip'));
});

test('a -private companion holds a card of its own, after its parent, in its group', async () => {
  await loadWith({ ...CONFIG_MAP, 'me/tools-private': { estate: true, group: 'other', order: 9 } });
  assert.deepEqual(sections()[0], ['core', ['me/home', 'me/tools', 'me/tools-private']]);
  assert.equal(repos.groupSections.reduce((n, g) => n + g.items.length, 0), repos.paneTabs[0].count, 'the groups add up to the tab\'s count');
});

test('a card says what each count is, and a capped branch count is a floor', () => {
  data.activity = { 'me/home': { counts: { branches: 500 }, scan: { listCapped: true } }, 'me/tools': { counts: { branches: 1 }, scan: {} } };
  assert.equal(repos.branchCount('me/home'), '500+ branches');
  assert.equal(repos.branchCount('me/tools'), '1 branch');
  assert.equal(repos.checkText({ ok: false, kind: 'newer-than', label: 'reading', detail: '49d behind a.mjs, b.mjs' }), 'reading: 49d behind its sources');
  assert.equal(repos.checkText({ ok: false, kind: 'content-date', label: 'sweep', detail: '160d since 2026-07-18, over 30d' }), 'sweep: 160d since 2026-07-18');
  const go = data.goSub; data.goSub = () => {};
  repos.openRepoBranches('me/home', 'stranded');
  assert.deepEqual([data.branchScope, data.openRepoFilter], ['stranded', 'me/home']);
  repos.openRepoBranches('me/home');
  assert.equal(data.branchScope, 'all', 'the branch count opens every branch it counts');
  data.goSub = go; data.openRepoFilter = ''; data.branchScope = 'active'; data.activity = {};
});

test('a repo that has taken up part of the shared set names what it lacks, and its tip what it has', async () => {
  await loadWith(CONFIG_MAP);
  const was = repos.adopt;
  const e = data.entries.find(x => x.repo === 'me/home'), got = { plugins: ['portable'], hasConfig: true };
  try {
    repos.adopt = x => x.repo === 'me/home' ? got : null;
    assert.equal(repos.adoptMissing(e), 'marketplace, conventions');
    assert.equal(repos.adoptTip(e), 'The shared set from web-tools: has plugins, config, lacks marketplace, conventions');
    repos.adopt = () => ({});
    assert.equal(repos.adoptTip(e), 'The shared set from web-tools: lacks marketplace, plugins, conventions, config');
  } finally { repos.adopt = was; }
});

test('an ungrouped member forms the empty-name section', async () => {
  await loadWith({
    'me/home':  { estate: true, group: 'core', order: 0 },
    'me/loose': { estate: true, order: 1 },
  });
  const loose = sections().find(([g]) => g === '');
  assert.ok(loose, 'the ungrouped repo forms a "" section');
  assert.deepEqual(loose[1], ['me/loose']);
});

test('signed out: just the public default card, no registry membership', async () => {
  window.__app.hasToken = () => false;
  forgetFiles(window);
  await data.load();
  assert.equal(data.authed, false);
  assert.deepEqual(plain_(data.entries.map(e => e.repo)), ['me/tools']);   // DEFAULT_REPO
  window.__app.hasToken = () => true;                            // restore for any later test
});
