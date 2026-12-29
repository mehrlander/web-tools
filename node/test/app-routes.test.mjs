// docs/app-routes.csv: the Web Tools app's own destinations stated as data,
// and lib/kits/route-activity.js, the fold that ranks them. Two things to hold.
//
// The MANIFEST has to agree with the router. app/index.html's VIEWS table is
// the authority on which addresses exist (it dispatches and stamps them); the
// manifest is the authority on what each one is for and which files draw it.
// A route in one and not the other is exactly the drift that made three
// hand-copied else-if chains disagree before VIEWS existed, so it fails here.
//
// The FOLD has to be honest about its coarseness: a wide file must not date a
// row it cannot speak for, and the shell must stay out of attribution.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { loadKit } from './bootstrap.mjs';
import { parseCsv, splitList } from '../build/registries-load.mjs';
import * as acorn from 'acorn';
import { lift } from './lift.mjs';
import { walk } from './part-facts.mjs';
import { makeShell, page } from './shell.mjs';

const window = {};
loadKit('route-activity', { window });
const R = window.routeActivity;

// Assembled from two CSVs since 2026-08-16, and through the FOLD'S OWN builder
// since 2026-08-22: this file, estate.js and branch-brief.js each wrote the
// shape out by hand, which put the one non-obvious part of it (the shell is a
// row keyed `shell`, not a sibling key) in three places to be wrong in. Only
// the parse stays here, since the browser and the suite reach for different
// CSV readers.
const rows = (f) => parseCsv(readFileSync(path.join(repoRoot, 'docs', f), 'utf8'));
const manifest = R.manifest(
  rows('app-routes.csv').map(r => ({
    ...r, files: splitList(r.files).filter(Boolean), tabs: splitList(r.tabs).filter(Boolean),
  })),
  rows('vocabularies.csv'));
const { shell } = makeShell();
const ROUTER = shell.VIEWS.map(v => v.key);

// ── A key any row stamps must be a key every stamp clears ──────────────────
//
// deepLinkParams() deletes VIEW_KEYS unconditionally and then lets ONE row
// stamp, so the address never depends on what the base happened to hold. That
// promise holds only while the two lists agree. They stopped agreeing for a
// week: the Sessions row gained `session`, `set`, `lens` (now `tab`) and `grain` on
// 2026-09-08 and 09-09, none of them reached VIEW_KEYS, and the four were
// written but never cleared. They rode onto every later screen, and because
// each is seeded from location.search at construction, a cold load of one of
// those addresses armed the Sessions pane with a record and a tab nobody
// asked for.
//
// A stamp writes a key only when the view holds a value for it, so the keys come
// from the stamps' own text. That they are cleared is seen by running it, at a
// view that stamps nothing, on an address that already holds each one.
const kept = (keys) => {
  const at = makeShell().shell;
  at.view = 'pages';
  assert.equal(at.deepLinkParams(new URLSearchParams()).toString(), 'view=pages', 'this view stamps no key of its own');
  const left = at.deepLinkParams(new URLSearchParams(keys.filter(k => k !== 'view').map(k => [k, 'old'])));
  return [...left.keys()].filter(k => k !== 'view');
};

test('every key a VIEWS row stamps is cleared before the next stamp', () => {
  // What a stamp writes: p.set('key', …), and the names in what it hands put(p, { … }).
  const stamped = new Set(), named = (o) => { for (const k of o.properties || []) {
    if (k.type === 'Property') (k.computed ? [k.key.consequent, k.key.alternate].map((x) => x.value) : [k.key.name]).forEach((x) => stamped.add(x));
    else walk(k.argument, (n) => { if (n.type === 'ObjectExpression') named(n); });
  } };
  for (const v of shell.VIEWS) if (v.stamp) walk(acorn.parse('({' + v.stamp + '})', { ecmaVersion: 'latest' }), (n) => {
    if (n.type !== 'CallExpression') return;
    if (n.callee.name === 'put') named(n.arguments[1]);
    else if (n.callee.property?.name === 'set' && n.arguments[0].type === 'Literal') stamped.add(n.arguments[0].value);
  });
  assert.ok(stamped.size > 30, 'the stamps were read suspiciously short: ' + stamped.size);
  assert.deepEqual(kept([...stamped]), [], 'a key VIEW_KEYS does not clear rides onto every later screen');
});

// The map and docs rows stamp their keys out of a table, which the read above
// cannot see. The shell holds one entry of mapCtx for each.
test('every key a Map tab owns is cleared before the next stamp', () => {
  const keys = Object.keys(shell.mapCtx);
  assert.ok(keys.length > 20, 'mapCtx is suspiciously short: ' + keys.length);
  assert.deepEqual(kept(keys), []);
});

// The inverse is NOT asserted. VIEW_KEYS deliberately holds keys nothing
// stamps: `file` and `path` are the retired Files view's, kept so a stale one
// is cleared rather than carried, and `on` is the ?on= fallback that exists to
// be deleted and never written. A test demanding symmetry would have to be
// taught those three exceptions and would then fail for the next deliberate
// one, which is a worse trade than leaving this direction to the reader.

test('every route the router dispatches is described, and nothing else is', () => {
  const inRouter = new Set(ROUTER);
  assert.ok(inRouter.size > 15, 'VIEWS is suspiciously short: ' + inRouter.size);
  const inManifest = new Set(manifest.routes.map(r => r.key));
  for (const k of inRouter) assert.ok(inManifest.has(k), `VIEWS key '${k}' has no row in docs/app-routes.csv`);
  for (const k of inManifest) assert.ok(inRouter.has(k), `docs/app-routes.csv describes '${k}', which VIEWS does not dispatch`);
});

test('every row says what it is, where it is, and what draws it', () => {
  const groups = new Set(manifest.groups.map(g => g.key));
  assert.ok(existsSync(path.join(repoRoot, manifest.shell)), 'shell missing: ' + manifest.shell);
  for (const r of manifest.routes) {
    assert.ok(r.address, r.key + ': address');
    assert.ok(r.label, r.key + ': label');
    assert.ok(r.what, r.key + ': what');
    assert.ok(groups.has(r.group), `${r.key}: unknown group '${r.group}'`);
    assert.ok(Array.isArray(r.files), r.key + ': files is an array');
    for (const p of r.files) {
      assert.ok(existsSync(path.join(repoRoot, p)), `${r.key}: declared file missing: ${p}`);
    }
    // A row with no files of its own is a claim about the app, not an
    // omission, so it has to say so out loud rather than read as unfinished.
    if (!r.files.length) assert.ok(r.note, r.key + ': no files, so state why in `note`');
    // The shell carries every route, so naming it on one would make that row
    // move whenever anything moved.
    assert.ok(!r.files.includes(manifest.shell), r.key + ': the shell is not a route\'s own file');
  }
});

// The nav stops: each header button with the ?view= keys it owns.
const STOPS = shell.estateNav.map(s => ({ label: s.label, keys: s.views || [s.view] }));

// `stop` is the level the router flattens away, so it is the one field that
// could quietly stop being true: several sub-tabs are addressed as their own
// ?view= key, and nothing but this check ties them back to the button they
// actually live under. Repo- and shell-group routes are not in estateNav (they
// are reached from the sidebar), so they declare their own stop and are only
// held to being non-empty.
test('every estate route declares the nav stop that actually owns it', () => {
  const owner = new Map();
  for (const s of STOPS) for (const k of s.keys) owner.set(k, s.label);
  for (const r of manifest.routes) {
    assert.ok(r.stop, r.key + ': stop');
    if (r.group !== 'estate') continue;
    assert.ok(owner.has(r.key), `${r.key}: in the estate group but not in estateNav`);
    assert.equal(r.stop, owner.get(r.key),
      `${r.key}: declares stop "${r.stop}" but estateNav puts it under "${owner.get(r.key)}"`);
  }
});

// The sidebar's estate test: an estate-group route that
// fails it shows the loaded repo's navigation instead of Programs and Repos,
// as Calls and Docs did until 2026-12-11. Shell-group views may pass it too.
test('every estate route gets the estate sidebar', () => {
  const at = makeShell().shell;
  const treated = (view) => { at.view = view; return at.estateCtx; };
  assert.equal(treated('pages'), false, 'a repo view does not');
  for (const r of manifest.routes) {
    if (r.group === 'estate') assert.ok(treated(r.key), `${r.key}: in the estate group but the sidebar treats it as a repo view (isEstate/estateCtx)`);
  }
});

// A sub-tab is addressed in one of two ways: as a ?view= key of its own under a
// nav stop, or as &tab= on its parent, which is what a row's `tabs` lists.
test('the two sub-tab encodings: a stop\'s keys are routes, and a tab named opens a place of its own', () => {
  const keys = STOPS.flatMap(s => s.keys);
  assert.deepEqual(keys.filter(k => !ROUTER.includes(k)), [], 'a nav stop owns a key the router does not dispatch');
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), [], 'two nav stops own one key');
  const rest = { project: '&project=projects/p', program: '&program=surfacing', personas: '&persona=hand' };
  for (const r of manifest.routes.filter(r => r.tabs.length)) {
    // Open each address in the shell and read back the one it then shows. A name
    // the shell does not know falls to the view's landing tab, which only
    // the one its row lands on may be. Sessions and Stage hand any name on to their pane.
    const opens = (tab) => {
      const { shell: at } = makeShell({ search: `?view=${r.key}&tab=${tab}${rest[r.key] || ''}` });
      const u = at.parseUrl();
      at.VIEWS.find(v => v.key === u.view).open.call(at, u);
      return at.deepLinkParams(new URLSearchParams()).toString();
    };
    const home = new URLSearchParams(r.lands).get('tab') || r.tabs[0], landing = opens('no-such-tab');
    assert.deepEqual(r.tabs.filter(tab => tab !== home && opens(tab) === landing), [], r.key + ': the shell opens no such tab');
    assert.equal(new Set(r.tabs.map(opens)).size, r.tabs.length, r.key + ': two tabs open one address');
  }
});

// The Map's row is a copy of the shell's address list, held here to the list it
// copies.
test("the Map's row names every address the shell accepts, and lands on its front door", () => {
  const { tabs, home } = new Function(lift(page, 'MAP_TABS', 'MAP_SUBVIEWS', 'MAP_HOME') + 'return { tabs: [...MAP_TABS, ...MAP_SUBVIEWS], home: MAP_HOME };')();
  const map = manifest.routes.find(r => r.key === 'map');
  assert.deepEqual([...map.tabs].sort(), tabs.sort());
  assert.equal(map.lands, '?view=map&tab=' + home, 'the row lands where a bare ?view=map does');
});

// ── The fold ────────────────────────────────────────────────────────────────

const FIXTURE = {
  shell: 'shell.html',
  shellNote: 'the shell',
  groups: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B' }],
  routes: [
    { key: 'one',   address: '?view=one',   label: 'One',   group: 'a', what: '.', files: ['one.js', 'wide.js'] },
    { key: 'two',   address: '?view=two',   label: 'Two',   group: 'a', what: '.', files: ['wide.js'] },
    { key: 'three', address: '?view=three', label: 'Three', group: 'b', what: '.', files: ['wide.js'] },
    { key: 'four',  address: '?view=four',  label: 'Four',  group: 'b', what: '.', files: [] },
  ],
};

test('shared is derived from being named twice, never authored', () => {
  const c = R.routesByFile(FIXTURE);
  assert.deepEqual(c.get('one.js'), ['one']);
  assert.deepEqual(c.get('wide.js'), ['one', 'two', 'three']);
});

test('a wide file does not date a row it cannot speak for', () => {
  const touches = {
    'one.js':  { date: '2026-08-01', subject: 'narrow' },
    'wide.js': { date: '2026-08-12', subject: 'wide' },
  };
  const rows = R.rank(FIXTURE, { touches });
  const one = rows.find(r => r.key === 'one');
  // 'one' has a narrow file, so its date is that file's, older though it
  // is: the newer wide commit says nothing about this route in particular.
  assert.equal(one.lastTouch.subject, 'narrow');
  assert.equal(one.borrowed, false);
  // 'two' has nothing but the wide file, so it borrows and says so.
  const two = rows.find(r => r.key === 'two');
  assert.equal(two.lastTouch.subject, 'wide');
  assert.equal(two.borrowed, true);
});

// One route that names the shell among its own files.
const NAMES_SHELL = { ...FIXTURE, routes: [...FIXTURE.routes,
  { key: 'five', address: '?view=five', label: 'Five', group: 'b', what: '.', files: ['shell.html', 'five.js'] }] };

test('the shell is excluded from attribution and reported on its own', () => {
  const touches = { 'shell.html': { date: '2026-08-13', subject: 'router' } };
  const rows = R.rank(NAMES_SHELL, { touches });
  assert.ok(rows.every(r => !r.lastTouch), 'a shell commit dated a route');
  const s = R.shellRow(NAMES_SHELL, { touches });
  assert.equal(s.path, 'shell.html');
  assert.equal(s.routes, 5);
  assert.equal(s.touch.subject, 'router');
});

test('a route that declares the shell is not dated or filed by it', () => {
  const five = R.rank(NAMES_SHELL, { touches: { 'shell.html': { date: '2026-08-13', subject: 'router' } } })
    .find(r => r.key === 'five');
  assert.equal(five.lastTouch, null);
  assert.ok(!five.files.map(f => f.path).includes('shell.html'));
  assert.deepEqual(R.routesTouched(NAMES_SHELL, ['shell.html']), { on: [], near: [] });
});

test('a route with no code of its own is a row, flagged, not a gap', () => {
  const four = R.rank(FIXTURE, {}).find(r => r.key === 'four');
  assert.equal(four.hasOwnCode, false);
});

test('branches join on the files they touch, carrying the hits', () => {
  const branches = [
    { repo: 'o/r', name: 'claude/x', files: ['one.js', 'README.md'] },
    { repo: 'o/r', name: 'claude/y', files: ['README.md'] },
  ];
  const rows = R.rank(FIXTURE, { branches });
  const one = rows.find(r => r.key === 'one');
  assert.equal(one.branches.length, 1);
  assert.deepEqual(one.branches[0].hits, ['one.js']);
  assert.equal(rows.find(r => r.key === 'four').branches.length, 0);
});

// The tiers, and the reason they beat a flat sort by date. 'one' is dated by
// its own narrow file and is the OLDER date; 'two' and 'three' borrow the
// newer wide one. A flat sort would put the borrowers on top, which is the
// reading the pane exists not to make.
test('a row dated by its own code outranks every borrowed one, however fresh', () => {
  const touches = {
    'one.js':  { date: '2026-08-01' },
    'wide.js': { date: '2026-08-12' },
  };
  assert.deepEqual(R.rank(FIXTURE, { touches }).map(r => r.key),
                   ['one', 'two', 'three', 'four']);
});

test('undated rows fall to the bottom rather than to the top', () => {
  const touches = { 'wide.js': { date: '2026-08-12' } };
  const rows = R.rank(FIXTURE, { touches });
  assert.ok(rows.findIndex(r => r.key === 'four') > rows.findIndex(r => r.key === 'two'),
            'an undated row sorted above a dated one');
});

// The branch join takes the same rule as the date. Without it a PR editing one
// wide file reports work open on every route that file carries.
test('a branch hitting only a wide file is near a route, not open on it', () => {
  const branches = [
    { pr: 1, files: ['one.js'] },              // narrow: open on 'one'
    { pr: 2, files: ['wide.js'] },             // wide only: near 'one', 'two', 'three'
  ];
  const rows = R.rank(FIXTURE, { branches });
  const one = rows.find(r => r.key === 'one');
  assert.deepEqual(one.branches.map(b => b.pr), [1]);
  assert.deepEqual(one.nearBranches.map(b => b.pr), [2]);
  const two = rows.find(r => r.key === 'two');
  assert.deepEqual(two.branches.map(b => b.pr), []);
  assert.deepEqual(two.nearBranches.map(b => b.pr), [2]);
});

test('pathsToRead is every declared file plus the shell, deduped', () => {
  assert.deepEqual(R.pathsToRead(FIXTURE).sort(), ['one.js', 'shell.html', 'wide.js']);
});

// Grouping by stop takes its order FROM the ranking rather than recomputing it,
// which is what keeps "freshest first" true at both levels at once. 'two' and
// 'three' share a stop; 'one' is dated by its own narrow file and so leads
// the ranking, and its stop leads with it.
const STOPPED = {
  ...FIXTURE,
  routes: FIXTURE.routes.map(r => ({ ...r, stop: r.key === 'one' ? 'One' : r.key === 'four' ? 'Four' : 'Pair' })),
};

test('stops order by their freshest member, rows by recency inside', () => {
  const touches = { 'one.js': { date: '2026-08-01' }, 'wide.js': { date: '2026-08-12' } };
  const g = R.stops(R.rank(STOPPED, { touches }));
  assert.deepEqual(g.map(s => s.stop), ['One', 'Pair', 'Four']);
  assert.deepEqual(g[1].rows.map(r => r.key), ['two', 'three']);
  assert.equal(g[0].lastTouch.date, '2026-08-01');
});

test('a stop owning one route says so, so it need not render as a section', () => {
  const g = R.stops(R.rank(STOPPED, {}));
  assert.deepEqual(g.map(s => s.solo), [true, false, true]);
  assert.equal(g.find(s => s.stop === 'Pair').rows.length, 2);
});

// The join run backwards, for the Branches pane. It has to agree with the
// forward direction exactly: two panes disagreeing about the same pair of facts
// would be worse than one of them not showing it.
test('routesTouched applies the same narrow/wide rule as the forward join', () => {
  const r = R.routesTouched(FIXTURE, ['one.js', 'README.md']);
  assert.deepEqual(r.on.map(x => x.key), ['one']);
  assert.deepEqual(r.near.map(x => x.key), []);
  const wide = R.routesTouched(FIXTURE, ['wide.js']);
  // A wide-only hit is near every route that file carries and on none.
  assert.deepEqual(wide.on.map(x => x.key), []);
  assert.deepEqual(wide.near.map(x => x.key), ['one', 'two', 'three']);
});

// The near set gets one slot in both views, so the sentence behind that slot is
// folded here rather than written twice. It was written twice: branch-brief
// collapsed the set and the estate's branch rows rendered a ghosted LINK per
// route, which is the disagreement routesTouched exists to prevent, and the
// links offered exactly the addresses the near rule says to withhold.
test('nearNote names the routes, the shared files, and why they do not count', () => {
  const { near } = R.routesTouched(FIXTURE, ['wide.js']);
  const note = R.nearNote(near);
  assert.match(note, /^One, Two, Three: touched only through wide\.js, /);
  assert.match(note, /cannot be said to change them$/);
  // Each shared file once, however many routes carry it.
  assert.equal(note.split('wide.js').length - 1, 1);
  assert.equal(R.nearNote([]), '', 'no near set, no note to show');
  assert.equal(R.nearNote(undefined), '');
});

test('routesTouched never counts the shell, and reports the hits it used', () => {
  assert.deepEqual(R.routesTouched(NAMES_SHELL, ['shell.html', 'five.js']).on.map(r => r.hits), [['five.js']]);
  const r = R.routesTouched(FIXTURE, ['one.js', 'wide.js']);
  assert.deepEqual(r.on[0].hits, ['one.js', 'wide.js']);
});

// The two directions on one fixture: whatever the forward join calls open on a
// route, the reverse join calls that route open for the branch, and likewise
// for near. Asserted rather than assumed, since they are separate code paths.
test('the forward and reverse joins agree', () => {
  const files = ['one.js', 'wide.js'];
  const forward = R.rank(FIXTURE, { branches: [{ pr: 1, files }] });
  const reverse = R.routesTouched(FIXTURE, files);
  assert.deepEqual(forward.filter(r => r.branches.length).map(r => r.key).sort(),
                   reverse.on.map(r => r.key).sort());
  assert.deepEqual(forward.filter(r => r.nearBranches.length).map(r => r.key).sort(),
                   reverse.near.map(r => r.key).sort());
});

test('a stop sums the work open across its rows', () => {
  const branches = [{ pr: 1, files: ['one.js'] }, { pr: 2, files: ['wide.js'] }];
  const g = R.stops(R.rank(STOPPED, { branches }));
  // PR 2 hits only the wide file, so it is `near` on every row and open on none.
  assert.equal(g.find(s => s.stop === 'One').open, 1);
  assert.equal(g.find(s => s.stop === 'Pair').open, 0);
});

// ── The address the reverse join was missing ────────────────────────────────
//
// routesTouched has answered "what is this branch working on" since the Routes
// pane shipped, and the estate's branch rows have painted its answer. What the
// chips did with it was call the shell's dispatcher, which walks the page you
// are already on to that view: main, rendered from main, at the one moment the
// branch was the point. These hold the address that fixes it.

test('a route opens AT a ref, which is the whole reason to draw the join', () => {
  const stage = manifest.routes.find(r => r.key === 'stage');
  assert.ok(stage, 'the stage route is declared');
  assert.equal(R.viewUrl(stage, 'abc123'),
    'https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@abc123:app/index.html?view=stage');
  assert.equal(R.viewUrl(stage, ''), 'https://mehrlander.github.io/web-tools/app/?view=stage', 'no ref is the deployed app');
});

// A Map chip names the tab a branch changes, from the files each tab's lede
// links in docs/map-tabs.csv, and its link lands on that tab. Carried from
// web-tools #850, where the same idea was substring tests in the kit.
test('a Map hit names the tab most of its files belong to, and the link lands there', () => {
  const live = Object.values(R.tabFilesFrom(rows('map-tabs.csv'))).flat();
  assert.ok(live.length && !live.some(p => p.endsWith('/')), 'a folder link claims nothing');
  const tabFiles = R.tabFilesFrom([
    { tab: 'policy', refs: 'house policies=docs/house-policies.md; the docs=docs/' }, { tab: 'data', refs: 'the census=data/csv-census.csv' }, { tab: 'watch', refs: '' }]);
  assert.deepEqual(tabFiles, { policy: ['docs/house-policies.md'], data: ['data/csv-census.csv'] });
  const row = { key: 'map', address: '?view=map', label: 'Map', group: 'a', files: ['docs/house-policies.md', 'data/csv-census.csv', 'lib/alpineComponents/map.js'] };
  const m = { ...FIXTURE, routes: [{ ...row, tabFiles }] };
  const map = (files) => R.routesTouched(m, files).on.find(r => r.key === 'map');
  const policy = map(['docs/house-policies.md', 'lib/alpineComponents/map.js']);
  assert.equal(policy.tab, 'policy');
  assert.equal(R.viewUrl(policy, 'abc123'),
    'https://mehrlander.github.io/web-tools/pages/toss-render.html?top#gh=mehrlander/web-tools@abc123:app/index.html?view=map&tab=policy');
  assert.equal(map(['docs/house-policies.md', 'data/csv-census.csv']).tab, undefined, 'a tie names no tab');
  assert.equal(map(['lib/alpineComponents/map.js']).tab, undefined, 'the component itself is every tab');
  assert.equal(R.routesTouched({ ...m, routes: [row] }, ['docs/house-policies.md']).on.find(r => r.key === 'map').tab, undefined,
    'no tabFiles, no tab: the estate rows, which do not read the registry, are unchanged');
});

// The same address python/showing.py writes for the lib-only case, and the
// agreement is the point: two answers to "where do I look at this branch" is
// the state this replaced.
test('the app and the script agree on the lib-only address', () => {
  // Asked of the script itself rather than of its source text, so the two
  // agree on the address as printed.
  const out = execFileSync('python3', [path.join(repoRoot, 'python/showing.py'),
    '--files', 'lib/alpineComponents/stage.js,dist/app.js', '--json'], { cwd: repoRoot, encoding: 'utf8' });
  const app = JSON.parse(out).links.find(l => l.page === 'app/index.html');
  const stage = manifest.routes.find(r => r.key === 'stage');
  assert.equal(R.viewUrl(stage, '0'.repeat(12)), app.url);
});

test('a route whose address carries a placeholder yields no link at all', () => {
  // A link that lands nowhere is worse than no link, so the rule is a bare
  // ?view= and nothing else. Two live rows exercise both sides.
  const placeholder = manifest.routes.filter(r => /[<&]/.test(r.address || ''));
  assert.ok(placeholder.length, 'the manifest still declares a placeholder address');
  for (const r of placeholder) {
    assert.equal(R.openable(r), false, r.key + ' carries a placeholder and is not openable');
    assert.equal(R.viewUrl(r, 'abc123'), '');
  }
  const bare = manifest.routes.filter(r => /^\?view=[a-z][a-z-]*$/.test(r.address || ''));
  assert.ok(bare.length > 10, 'most routes are plain ?view= addresses');
  for (const r of bare) assert.ok(R.viewUrl(r, 'x').includes('?view=' + r.key));
});

// Every live row happens to carry an address, so this one is synthetic on
// purpose: the guard exists for a row that arrives without one, and asserting
// the manifest contains such a row would fail the day someone gives it one.
test('a row with no address, or none at all, is not openable', () => {
  assert.equal(R.openable({ key: 'x' }), false);
  assert.equal(R.openable(null), false);
  assert.equal(R.viewUrl({ key: 'x' }, 'abc'), '');
});

// A link at a branch loads the BUNDLE, not lib/, so this is the one caveat that turns a
// link which resolves and renders into a link that shows last week's code.
test('a lib change without a rebuilt pre-build is reported, not swallowed', () => {
  assert.equal(R.bundleStale(['lib/alpineComponents/stage.js']), true);
  assert.equal(R.bundleStale(['lib/alpineComponents/stage.js', 'dist/app.js']), false);
  assert.equal(R.bundleStale(['lib/alpineComponents/stage.js', 'dist/web-tools.js']), true,
    'the app pins its own bundle now; the whole-library one is not what the app loads');
  assert.equal(R.bundleStale(['pages/branch.html']), false, 'a page change does not ride the bundle');
  for (const p of ['lib/ops/session-menu.js', 'lib/kits/demos/row-menu.html', 'lib/kits/demos/a.js', 'lib/README.md'])
    assert.equal(R.bundleStale([p]), false, p + ' is never in the bundle');
  assert.equal(R.bundleStale([]), false);
});

test('the manifest builder keeps the shell out of the routes and names it twice', () => {
  assert.equal(manifest.routes.some(r => r.key === 'shell'), false);
  assert.equal(manifest.shell, manifest.app);
  assert.ok(manifest.shellNote, 'the shell carries its own note');
  assert.ok(manifest.groups.length > 1, 'group glosses came from the vocabulary');
  assert.equal(manifest.groups.every(g => g.key && g.label), true);
});

test('the map row names every file the Map loads as a part', () => {
  const map = readFileSync(path.join(repoRoot, 'lib/alpineComponents/map.js'), 'utf8');
  const parts = Object.values(new Function(lift(map, 'MAP_PARTS') + 'return MAP_PARTS;')()).map(p => 'lib/' + p.file);
  assert.ok(parts.length > 20, 'parts parsed short: ' + parts.length);
  const named = new Set(splitList(rows('app-routes.csv').find(r => r.key === 'map').files));
  assert.deepEqual(parts.filter(p => !named.has(p)), []);
});
