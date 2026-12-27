// The app-route join, across the three places it now lives.
//
//   lib/kits/route-join.js          fetches the manifest, the open pull
//                                   requests' file lists, and one last-commit
//                                   date per declared file
//   lib/alpineComponents/map.js     the Map view's Views tab, which ranks the
//                                   app's destinations off all three
//   lib/alpineComponents/estate.js  the reciprocal, a chip on a branch row
//                                   saying which destination it is working on
//
// It was all one component until 2026-09-08 (the Views pane was Activity's
// fifth pill), which is why this file was called estate-routes. The pane moved
// to the Map view and the fetching moved to a kit, so the file follows the
// subject rather than the component.
//
// The FOLD itself (ranking, the wide-file rule, the shell exclusion) is covered
// in app-routes.test.mjs against lib/kits/route-activity.js. What is tested
// here is the wiring that fold cannot see: that the loader asks for the paths
// the manifest declares and nothing else, that it survives a file with no
// commits, that the attempt-once guard holds after a failure, and that the
// pane's aggregates read off the rows rather than off the manifest.
//
// The shell's own half is a memo (which ref the join was read at, and whether
// it has been tried), run here from app/index.html itself through shell.mjs.
//
// No network, no pixels: a fake GitHub answers from a fixture.

import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { makeWindow, startAlpine, tick } from './bootstrap.mjs';
import { ESTATE_FILES, openEstateParts } from './estate-source.mjs';
import { fakeGH } from './fake-gh.mjs';
import { MAP_FILES, mapScope } from './map-source.mjs';
import { makeShell } from './shell.mjs';

// Declared in an order the ranking has to change, with the shell among one
// route's files.
const MANIFEST = {
  shell: 'app/index.html',
  shellNote: 'every route’s file, so no route’s signal',
  groups: [{ key: 'estate', label: 'Estate', gloss: 'above any repo' }],
  routes: [
    { key: 'landing', address: '?repo=owner/name', label: 'Landing', group: 'estate',
      what: 'a repo front door', files: [], note: 'inline in the shell' },
    { key: 'sessions', address: '?view=sessions', label: 'Sessions', group: 'estate',
      what: 'the work that made the branches',
      files: ['app/index.html', 'lib/alpineComponents/estate.js', 'lib/kits/repo-sessions-cache.js'] },
    { key: 'map', address: '?view=map', label: 'Map', group: 'estate', what: 'the coordination layer',
      files: ['lib/alpineComponents/map.js'] },
  ],
};

// The manifest is two CSVs on disk since 2026-08-16: the shell is a row keyed
// `shell` rather than a sibling key, and the group glosses live in the shared
// value-gloss table. The fixture emits both, so the loader is exercised through
// the same assembly the app does.
const csv = (cols, rows) => [cols.join(','),
  ...rows.map(r => cols.map(c => {
    const v = Array.isArray(r[c]) ? r[c].join(';') : (r[c] ?? '');
    return /[",]/.test(v) ? '"' + String(v).replace(/"/g, '""') + '"' : v;
  }).join(','))].join('\n') + '\n';

const ROUTES_CSV = csv(['key', 'address', 'label', 'group', 'what', 'files', 'note'], [
  { key: 'shell', what: MANIFEST.shellNote, group: 'shell', files: [MANIFEST.shell] },
  ...MANIFEST.routes,
]);
const VOCAB_CSV = csv(['registry', 'property', 'value', 'label', 'gloss'],
  MANIFEST.groups.map(g => ({ registry: 'app-routes', property: 'group',
                              value: g.key, label: g.label, gloss: g.gloss })));

const COMMITS = {
  'lib/alpineComponents/map.js': { sha: 'aaaaaaa1', date: '2026-08-14T10:00:00Z', msg: 'map: registries tab' },
  'lib/kits/repo-sessions-cache.js': { sha: 'bbbbbbb2', date: '2026-08-02T10:00:00Z', msg: 'sessions: derive the branch' },
  // estate.js and the shell deliberately have no entry: one exercises the
  // no-commits path, the other must not date anything even when it does.
  'app/index.html': { sha: 'ccccccc3', date: '2026-08-14T23:00:00Z', msg: 'shell: route table' },
};

const pathsIn = (variables) => Object.keys(variables).filter(k => /^p\d+$/.test(k)).map(k => variables[k]);
const HUB = 'mehrlander/web-tools', AT_MAIN = HUB + '@main:docs/app-routes.csv';
const gh = fakeGH({
  // The manifest exists only at the ref the code came from, which is the whole
  // point: reading it at main while running branch code is the bug this
  // fixture reproduces.
  files: { [AT_MAIN]: ROUTES_CSV, [HUB + '@claude/branch:docs/app-routes.csv']: ROUTES_CSV, [HUB + ':docs/vocabularies.csv']: VOCAB_CSV },
  answers: {
    // Dates come by GraphQL, a slot a path.
    'POST /graphql': ({ body: { query, variables } }) => /query LastCommits/.test(query) ? { data: { repository: { object: Object.fromEntries(pathsIn(variables).map((p, i) => {
      const c = COMMITS[p];
      return ['f' + i, { nodes: c ? [{ oid: c.sha, committedDate: c.date, messageHeadline: c.msg, url: 'https://github.com/x/y/commit/' + c.sha, author: { user: { login: 'mehrlander' } } }] : [] }];
    })) } } } : 403,
    'pulls': [
      { number: 7, title: 'map: a registries tab', head: { ref: 'claude/registries' }, base: { ref: 'main' }, draft: true },
      { number: 8, title: 'a snag', head: { ref: 'claude/snag' }, base: { ref: 'main' }, draft: false },
    ],
    '/user/repos': [],
    'pulls/7/files': [{ filename: 'lib/alpineComponents/map.js' }, { filename: 'README.md' }],
    'pulls/*/files': [{ filename: 'docs/SNAGS.md' }],
  },
});
// What `run` asks GitHub for: each path whose last commit is read, and the refs
// everything was read at.
async function asking(run) {
  const from = gh.requests.length;
  await run();
  const asked = gh.requests.slice(from), dated = asked.filter(r => r.body?.variables?.p0).map(r => r.body.variables);
  return { paths: dated.flatMap(pathsIn).sort(),
           refs: [...new Set([...dated.map(v => v.at), ...asked.filter(r => r.path.startsWith('contents/')).map(r => r.ref)])] };
}

const { window, problems } = makeWindow({
  html: `<!doctype html><html><body>
    <div id="es" x-data="estate()"></div>
    <div id="mp" x-data="map()"></div>
  </body></html>`,
});
// The shell's own loadRouteJoin and routesRef. `page.search` is its address.
const { shell, location: page } = makeShell({ win: window });
window.TOKEN = 'tkn';
window.GH = gh.GH;
window.gh = { load: async () => {} };
window.__app = Object.defineProperties({
  REGISTRY_REPO: 'me/registry', DEFAULT_REPO: 'me/tools', quickLinks: [],
  hasToken: () => true, _authState: 'auth',
  routed: [],
  routeFromUrl(u){ this.routed.push(u); },
}, Object.fromEntries(['ROUTES_REPO', 'routeManifest', 'routeJoinRef', 'routeBranchFiles', 'routeJoinTried', 'routesRef', 'loadRouteJoin']
  .map((k) => [k, Object.getOwnPropertyDescriptor(shell, k)])));

const Alpine = await startAlpine(window, [
  'lib/alpine-bundle.js',
  'lib/kits/csv.js',
  'lib/kits/surface.js',
  'lib/kits/route-activity.js',
  'lib/kits/branch-status.js',
  'lib/kits/pulls.js',
  'lib/kits/route-join.js',
  ...ESTATE_FILES,
  ...MAP_FILES,
]);
const data = Alpine.$data(window.document.getElementById('es'));
await openEstateParts(data);
const view = await mapScope(window.document.getElementById('mp'), Alpine, tick);

// Values cross the jsdom realm boundary, so deepEqual would fail on prototype
// identity alone (every other estate suite does the same).
const plain_ = (v) => JSON.parse(JSON.stringify(v));

before(async () => {
  const tab = Alpine.$data(window.document.querySelector('[data-map-part="views"]'));
  await tab.tabReads();
  assert.ok(tab.viewsLoadedAt, 'opening the tab reads them');
});

test('the loader asks for exactly the declared files plus the shell', async () => {
  const { paths, refs } = await asking(() => view.loadAppViews(true));
  // Sorted, so the shell leads: it moved from pages/show-repo/show-repo.html
  // to app/index.html on 2026-08-16 and now sorts ahead of every lib/ file.
  assert.deepEqual(paths, [
    'app/index.html',
    'lib/alpineComponents/estate.js',
    'lib/alpineComponents/map.js',
    'lib/kits/repo-sessions-cache.js',
  ]);
  assert.deepEqual(refs, ['main'], 'the dates at the manifest\'s own ref, so the pane speaks about one tree');
});

test('a file with no commits leaves its route undated rather than throwing', () => {
  const sessions = view.viewRows.find(r => r.key === 'sessions');
  // estate.js answered empty; repo-sessions-cache.js dated the row.
  assert.equal(sessions.lastTouch.sha, 'bbbbbbb2');
  assert.equal(sessions.files.find(f => f.path === 'lib/alpineComponents/estate.js').touch, null);
  assert.equal(view.viewRows.find(r => r.key === 'landing').lastTouch, null, 'a route with no file has no date');
});

test('the shell dates its own row and no route', () => {
  assert.ok(view.viewRows.every(r => r.lastTouch?.sha !== 'ccccccc3'));
  assert.equal(view.viewShellRow.touch.sha, 'ccccccc3');
  assert.equal(view.viewShellRow.routes, 3);
});

test('rows rank freshest first, undated last', () => {
  assert.deepEqual(plain_(view.viewRows.map(r => r.key)), ['map', 'sessions', 'landing']);
});

test('open PRs join on the files they touch, and only those', () => {
  const map = view.viewRows.find(r => r.key === 'map');
  assert.equal(map.branches.length, 1);
  assert.equal(map.branches[0].pr, 7);
  assert.deepEqual(plain_(map.branches[0].hits), ['lib/alpineComponents/map.js']);
  assert.match(map.branches[0].url, /\/pull\/7$/);
  // PR 8 touches nothing any route declares, so it appears on no row.
  assert.ok(view.viewRows.every(r => r.branches.every(b => b.pr !== 8)));
});

test('the registry marks the routes with no code of their own, and counts those with an open pull request', () => {
  assert.equal(view.viewRows.length, 3);
  assert.equal(view.viewRows.filter(r => !r.hasOwnCode).length, 1);
  assert.equal(view.viewsInFlight, 1);
});

test('only a bare ?view= address is offered as a tap', () => {
  const rows = view.viewRows;
  assert.equal(view.viewIsOpenable(rows.find(r => r.key === 'map')), true);
  assert.equal(view.viewIsOpenable(rows.find(r => r.key === 'landing')), false);
  view.openAppView(rows.find(r => r.key === 'map'));
  assert.deepEqual(plain_(window.__app.routed), [{ view: 'map' }]);
  // A row that cannot be honoured does not navigate at all.
  view.openAppView(rows.find(r => r.key === 'landing'));
  assert.equal(window.__app.routed.length, 1);
});

// The pane reads its manifest and its dates at the ref the CODE came from, not
// at main. Pinning to main 404ed on the very first preview of the branch that
// added the manifest, and the failure impersonated an auth problem (the fix is
// what the error message now names). `?use=` is the app's standing answer to
// "which ref am I running"; a #gh= toss injects the addressed ref under that
// same key through toss-render's params shim, so one read covers both.
test('the pane reads at the running ref, so a preview is not pinned to main', async () => {
  assert.equal(view.viewsRef, 'main');           // the deployed default
  page.search = '?use=claude/branch';
  assert.equal(view.viewsRef, 'claude/branch');
  assert.deepEqual((await asking(() => view.loadAppViews(true))).refs, ['claude/branch']);
  assert.equal(view.viewsError, '');
  assert.equal(view.viewTouches['lib/alpineComponents/map.js']?.sha, 'aaaaaaa1');
  page.search = '';
  assert.equal(view.viewsRef, 'main');
});

test('a failed load names the address it could not read', async () => {
  gh.files[AT_MAIN] = 404;
  await view.loadAppViews(true);
  assert.match(view.viewsError, /mehrlander\/web-tools@main:docs\/app-routes\.csv/);
  assert.match(view.viewsError, /404/);
  assert.equal(view.viewsBusy, false);
  // The x-effect fires again on the next render; the attempt-once guard is
  // what stops it pegging the main thread, so an unforced call is a no-op.
  assert.deepEqual(await asking(() => view.loadAppViews()), { paths: [], refs: [] });
  gh.files[AT_MAIN] = ROUTES_CSV;
});

// The Branches pane's side of the join. It reads the SAME state the Routes
// pane loads, so visiting either warms the other; what it must not do is answer
// for a repo whose routes nobody declared.
test('a branch row reports the routes it touches, and only for the hub', async () => {
  await view.loadAppViews(true);
  const row = { repo: 'mehrlander/web-tools', name: 'claude/registries' };  // PR 7: map.js
  const r = data.branchRoutes(row);
  assert.deepEqual(plain_(r.on.map(x => x.key)), ['map']);
  // A row from any other repo has no answer here rather than an empty one.
  window.__app.routeBranchFiles.unshift({ repo: 'mehrlander/home', name: 'claude/registries', files: ['lib/alpineComponents/map.js'] });
  assert.equal(data.branchRoutes({ repo: 'mehrlander/home', name: 'claude/registries' }), null);
  // A hub branch nobody has file lists for is also absent, not empty.
  assert.equal(data.branchRoutes({ repo: 'mehrlander/web-tools', name: 'claude/unknown' }), null);
  // PR 8 touches docs/SNAGS.md, which no route declares.
  assert.equal(data.branchRoutes({ repo: 'mehrlander/web-tools', name: 'claude/snag' }), null);
});

test('the shared half loads without the dating, and only once', async () => {
  const sh = window.__app;
  sh.routeJoinTried = false;
  sh.routeManifest = null;
  const { paths } = await asking(() => sh.loadRouteJoin());
  assert.ok(sh.routeManifest, 'manifest loaded');
  assert.deepEqual(paths, [], 'no per-file commit reads for the join alone');
  assert.equal(sh.routeBranchFiles.length, 2);
  // Guarded: the x-effect on the Branches pane fires on every render.
  sh.routeBranchFiles = [];
  await sh.loadRouteJoin();
  assert.equal(sh.routeBranchFiles.length, 0, 'an unforced second call is a no-op');
  await sh.loadRouteJoin(true);
  assert.equal(sh.routeBranchFiles.length, 2, 'forcing re-reads it');
});

// The kit's own pieces, called directly: the pane and the chip both read what
// these return, so a shape change here is a change to both at once.
test('files are dated 20 to a request, and those of a failed one are named', async () => {
  const client = new gh.GH({ repo: HUB, ref: 'main' }), lots = [];
  client.lastCommits = async (paths) => {
    lots.push(paths.length);
    if (paths[0] === 'f20.js') throw Object.assign(new Error('refused'), { status: 403 });
    return new Map(paths.map(p => [p, { oid: 'c'.repeat(40), committedDate: '2026-08-14T10:00:00Z', messageHeadline: 'x', url: '' }]));
  };
  const { touches, unread } = await window.RouteJoin.dates(client, Array.from({ length: 45 }, (_, i) => 'f' + i + '.js'), 'main');
  assert.deepEqual(lots, [20, 20, 5]);
  assert.equal(Object.keys(touches).length, 25);
  assert.deepEqual([unread.length, unread[0].id], [20, 'f20.js']);
});

test('the Views tab says which files it could not date', async () => {
  const { dates } = window.RouteJoin;
  window.RouteJoin.dates = async (...a) => ({ ...await dates(...a), unread: [{ id: 'lib/x.js', error: 'GitHub refused the read (403)' }] });
  await view.loadAppViews(true);
  assert.match(view.viewsLeft.text, /1 file could not be read: x\.js/);
  window.RouteJoin.dates = dates;
  await view.loadAppViews(true);
  assert.equal(view.viewsLeft, null);
});

test('the kit dates only the paths it is given, at the ref it is given', async () => {
  let touches;
  const asked = await asking(async () => {
    ({ touches } = await window.RouteJoin.dates(new gh.GH({ repo: HUB, ref: 'main' }),
      ['lib/alpineComponents/map.js', 'lib/alpineComponents/estate.js'], 'claude/branch'));
  });
  assert.deepEqual(asked, { paths: ['lib/alpineComponents/estate.js', 'lib/alpineComponents/map.js'], refs: ['claude/branch'] });
  assert.equal(touches['lib/alpineComponents/map.js'].sha, 'aaaaaaa1');
  // A path with no commits is absent rather than present and empty, which is
  // what leaves its route undated instead of dated wrong.
  assert.ok(!('lib/alpineComponents/estate.js' in touches));
});

test('the group is a row label read off the manifest, not a section', async () => {
  await view.loadAppViews(true);
  assert.equal(view.viewGroupLabel('estate'), 'Estate');
  // An unknown key labels itself rather than rendering blank.
  assert.equal(view.viewGroupLabel('nope'), 'nope');
});

// The ref on the chip, which is the whole reason the reverse join is drawn on a
// branch row at all. Before this the chip called the shell's own dispatcher,
// which walks the page you are already on to that view: main, at the one moment
// the branch was the point.
test('a branch row chip opens the view running THAT branch', async () => {
  await view.loadAppViews(true);
  const sha = 'a'.repeat(40);
  const r = data.branchRoutes({ repo: 'mehrlander/web-tools', name: 'claude/registries', sha });
  assert.equal(r.on[0].key, 'map');
  assert.equal(r.on[0].url,
    'https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@' + sha + ':app/index.html?view=map');
});

// A SHA and never the branch name: the toss hands the ref to the app as use=,
// which is interpolated straight into a raw.githubusercontent path and every branch here has a slash in its name, so
// a row the crawl has no tip for keeps the in-shell hop rather than minting an
// address that may not resolve. The chip's title is what tells the reader.
test('a row with no crawled tip opens the view on main instead of guessing', async () => {
  await view.loadAppViews(true);
  const r = data.branchRoutes({ repo: 'mehrlander/web-tools', name: 'claude/registries' });
  assert.equal(r.on[0].url, '', 'no tip, no address at the branch');
  assert.equal(r.on[0].main, 'https://mehrlander.github.io/web-tools/app/?view=map');
  assert.equal(r.on[0].key, 'map', 'the chip is still there');
});

// An open pull request past the scan's cap has a tip too: the crawl stores the
// PR's own head. And a chip is only ever a link, so a tap has nothing to throw.
test('a pull request the scan did not reach still opens its own branch', async () => {
  await view.loadAppViews(true);
  const sha = 'b'.repeat(40);
  const act = (pr) => ({ 'mehrlander/web-tools': { defaultBranch: 'main', scan: { branches: [] },
    openPRs: [{ number: 7, title: 'map: a registries tab', head: 'claude/registries', updatedAt: new Date().toISOString(), ...pr }] } });
  data.activity = act({ headSha: sha });
  assert.equal(data.allBranchRows[0].sha, sha);
  assert.match(data.branchRoutes(data.allBranchRows[0]).on[0].url, new RegExp('@' + sha + ':app/index.html'));

  data.branchScope = 'open';
  data.openedPanes.branches = true;   // the chip is drawn with the Branches pane
  data.activity = act({});
  await tick(4);
  const chip = [...window.document.querySelectorAll('#es a')].find(a => a.textContent === 'Map');
  assert.equal(chip?.getAttribute('href'), 'https://mehrlander.github.io/web-tools/app/?view=map');
  const before = problems.length;
  chip.addEventListener('click', (e) => e.preventDefault());
  chip.click();
  await tick(2);
  assert.deepEqual(problems.slice(before), [], 'the tap runs no missing method');
  data.activity = {};
});
