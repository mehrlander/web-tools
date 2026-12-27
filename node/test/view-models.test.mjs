// Checks each app view's declared data model against the view's code. The
// declarations and docs/view-models.csv are described in
// node/build/view-models.mjs; the inquiry is view-data-model-7zlexc in
// web-tools-private.
//
//   1. A declaration names a route of docs/app-routes.csv. It sits in one of
//      that route's files, in the shell, or in the file HOSTS names for it.
//      Each tab has a row sentence, a key and at least one base source.
//   2. Every route is declared or listed in UNDECLARED with a reason, and so is
//      every address of docs/map-tabs.csv, in MAP_UNDECLARED.
//   3. A declared file source is matched against the code the view reaches,
//      with the view's own declaration left out of that code. A whole path
//      must be a read site of the code map (node/build/code-map.mjs,
//      files[].reads), or a string in the code, or have its file name in the
//      code. A path with a {placeholder} or a folder is matched on the fixed
//      text before the placeholder. Where that text is under three characters
//      the source is not checked.
//   4. A data path that a view's own files name is a declared source of the
//      view, one of SHARED, or listed for that file or the declaring file in OUTSIDE
//      (fixtures/view-reads-outside-model.json): the paths a file reads or
//      names that no row of its views draws on. A view that begins to read a
//      new file fails this check until the file is declared or listed. A path
//      in OUTSIDE that the file no longer names fails too.
//   5. dist/view-models.json is the declarations, and neither bundle carries
//      a literal.
//   6. Checks 1 and 3 run on the floor panel's tabs too (FLOOR_ANATOMY's
//      models), against the panel's own code. Every source a panel tab's
//      fields name is in a model of the tab or in its `outside`.
//      A view declared in parts (the Map's, a model in each tab's file) is
//      held file by file: each part against its own file's reads.
//   7. A page outside the app declares under page/<name>, in its own file.
//      Checks 1, 3 and 4 run on it, with the files it mounts and loads as its
//      own. A page with no model is allowed.
//   8. The kit and the FAB's Data tab: see the last tests.
//
// Not checked: an endpoint or browser source beyond its form, which role a
// source has, the row sentence and the key, and a path the code assembles at
// run time. The third test prints how many file sources each form of check 3
// covered.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { makeWindow, mount, repoRoot, runLib, startAlpine, tick, until } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { OUT, JSON_OUT, COLS, SHAPES, KINDS, ROLES, declarations, floorDeclarations, routeIds, deriveRows, deriveJson, stripModels, pageFiles, pageId } from '../build/view-models.mjs';
import { writeCsv, parseCsv } from '../build/registries-load.mjs';
import { floorFiles, floorViews, floorSource, readDeclaration } from '../build/floor-anatomy.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const DECLS = declarations();
const FLOOR = floorDeclarations();
const ROUTES = routeIds();
const SHELL = 'app/index.html';
// What any view may draw with, from no file of its route: the shell, and the kit that
// draws a repository's mark.
const COMMON = [SHELL, 'lib/kits/repo-mark.js'];
// A view drawn in another route's file: the Writes pane is in the estate
// component's template, which docs/app-routes.csv lists under Branches and
// Sessions.
const HOSTS = { writes: 'lib/alpineComponents/estate.js' };
// A view that draws on what another route's file read: Token usage takes the
// session records and titles the estate component loaded.
// The Context view mounts these tabs from the Map's part files, by a name
// built at run time, so the code map has no edge to them.
const READS_THROUGH = {
  'token-usage': ['lib/alpineComponents/estate.js'],
  // A Map tab is mounted in the frame's scope and calls its loaders.
  map: ['lib/alpineComponents/map.js', 'lib/kits/map-ui.js'],
  docs: ['lib/kits/map-ui.js', ...['skills', 'growth', 'policy', 'themes', 'glossary', 'comments', 'zoning', 'types'].map(p => `lib/alpineComponents/map-${p}.js`)],
};
// Reads every view may make without declaring them: the shell's crawl caches,
// which a view's files name to ask the shell for a re-read.
const SHARED = ['state/configs.json', 'state/activity.json'];
// Per file, the repository paths it reads or names that no row of its views
// draws on: a link target, a path constant, a file read for a control.
const OUTSIDE = JSON.parse(read('node/test/fixtures/view-reads-outside-model.json'));
// Routes with no declaration, and why. A route that is neither declared nor
// listed here fails check 2.
const UNDECLARED = {
  shell: 'every route\'s file, not a view',
  atlas: 'frames pages/repo-atlas.html, which draws a treemap',
  config: 'a form over one document, the repository\'s .web-tools.json',
  code: 'draws a diagram of the code map',
  app: 'frames a page another repository promotes',
};
// The Map's tabs with no model yet (inquiry view-data-model-7zlexc): ten were
// declared first, to measure how many drafted models the code bears out. A tab
// leaves this list when its file declares it.
const MAP_UNDECLARED = [
  'connections', 'links', 'coverage', 'structure', 'overview', 'reach', 'estate', 'distribution', 'showing', 'fab', 'anatomy', 'icons',
  'harness', 'lenovo', 'records', 'session-processing', 'events', 'scheduled', 'tests', 'kits', 'components', 'code', 'agents', 'data',
  'registries', 'outposts', 'checkouts', 'units', 'forms', 'dimensions', 'patterns', 'diagrams', 'projects', 'research', 'exploration',
  'watch', 'public', 'names',
];

// The file that draws each Map tab, from map.js's own table (MAP_PARTS). The
// route's files leave some of them out.
const MAP_FILE = Object.fromEntries([...read('lib/alpineComponents/map.js').matchAll(/\{ file: '(alpineComponents\/map-[\w-]+\.js)', data: '\w+', tabs: \[([^\]]*)\]/g)]
  .flatMap(m => [...m[2].matchAll(/'([\w-]+)'/g)].map(t => [t[1], 'lib/' + m[1]])));

// The map of this tree: the committed one is written on main only.
const MAP = JSON.parse(spawnSync(process.execPath, ['node/build/code-map.mjs', '--print'], { cwd: repoRoot, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout);
const byPath = new Map(MAP.files.map(f => [f.path, f]));
const out = new Map();
for (const e of MAP.edges) if (e.kind === 'loads' || e.kind === 'mounts') { if (!out.has(e.from)) out.set(e.from, []); out.get(e.from).push(e.to); }
// What a set of files reaches through loads and mounts, itself included.
const reach = (starts) => {
  const seen = new Set(), q = [...starts];
  while (q.length) { const f = q.pop(); if (seen.has(f) || !byPath.has(f)) continue; seen.add(f); for (const t of out.get(f) || []) q.push(t); }
  return seen;
};
const code = (f) => stripModels(read(f)).split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n');
const pathOf = (s) => s.source.slice(s.source.indexOf(':') + 1);
const sources = (d) => d.tabs.flatMap(t => (t.sources || []).map(s => ({ tab: t.tab, ...s })));
const PAGES = new Set(pageFiles());
const isPage = (d) => d.id.startsWith('page/');
const ownFiles = (d) => d.part ? [d.file] : isPage(d) ? [...(out.get(d.file) || [])] : (ROUTES.find(r => r.id === d.id)?.files || []).filter(f => f.startsWith('lib/'));

// One declaration's tabs: a row sentence, a key and well-formed sources each.
function wellFormed(d) {
  const tabs = d.tabs.map(t => t.tab);
  assert.equal(new Set(tabs).size, tabs.length, `${d.id}: a tab is declared twice`);
  for (const t of d.tabs) {
    const at = d.id + (t.tab ? '/' + t.tab : '');
    assert.ok(SHAPES.includes(t.shape), `${at}: shape ${t.shape} is not one of ${SHAPES.join(', ')}; it says what the view shows, before what a row is`);
    assert.ok(t.row && /\.$/.test(t.row), `${at}: row is one sentence saying what one row is`);
    assert.ok(t.key, `${at}: key says what identifies a row`);
    assert.ok((t.sources || []).length, `${at}: declares no source`);
    assert.ok(t.sources.some(s => s.role === 'base'), `${at}: no source supplies the rows (role base)`);
    const names = t.sources.map(s => s.source);
    assert.equal(new Set(names).size, names.length, `${at}: a source is declared twice: ${names.filter((x, i) => names.indexOf(x) !== i)}`);
    for (const s of t.sources) {
      assert.ok(KINDS.includes(s.kind), `${at} ${s.source}: kind ${s.kind} is not one of ${KINDS.join(', ')}`);
      assert.ok(ROLES.includes(s.role), `${at} ${s.source}: role ${s.role} is not one of ${ROLES.join(', ')}`);
      if (s.role === 'joined') assert.ok(s.on, `${at} ${s.source}: a joined source says what it is matched by (on)`);
      if (s.kind === 'file') assert.match(s.source, /^(\{[^}]+\}|[^:\s]+):.+/, `${at}: a file source is owner/repo:path`);
      if (s.kind === 'endpoint') assert.match(s.source, /^(GET|POST|PUT|PATCH|DELETE) \/\S+/, `${at}: an endpoint source is METHOD /path`);
      if (s.kind === 'browser') assert.match(s.source, /^(localStorage|sessionStorage|indexedDB|memory):.+/, `${at}: a browser source names its store`);
    }
  }
}

test('every declaration names a route, sits in its code and is well formed', () => {
  assert.ok(DECLS.length >= 8, 'read ' + DECLS.length + ' declarations where at least 8 are expected; the markers or the parser changed');
  const ids = DECLS.filter((d, i) => !d.part || DECLS.findIndex(x => x.part && x.id === d.id) === i).map(d => d.id);
  assert.equal(new Set(ids).size, ids.length, 'a view is declared twice; a second declaration replaces the first: ' + ids.filter((x, i) => ids.indexOf(x) !== i));
  const parts = DECLS.filter(d => d.part).flatMap(d => d.tabs.map(t => d.id + '/' + t.tab));
  assert.equal(new Set(parts).size, parts.length, 'two files declare one tab: ' + parts.filter((x, i) => parts.indexOf(x) !== i));
  for (const d of DECLS) {
    if (isPage(d)) {
      assert.ok(PAGES.has(d.file) && pageId(d.file) === d.id, `${d.file} declares ${d.id}; a page declares its own model, as ${pageId(d.file)}`);
      wellFormed(d);
      continue;
    }
    const route = ROUTES.find(r => r.id === d.id);
    assert.ok(route, `${d.file} declares a model for ${d.id}, which docs/app-routes.csv does not list`);
    assert.ok(d.file === SHELL || route.files.includes(d.file) || HOSTS[d.id] === d.file || (d.id === 'map' && d.part && Object.values(MAP_FILE).includes(d.file)),
      `${d.id}: declared in ${d.file}, which is neither the shell nor one of the route's files`);
    wellFormed(d);
  }
});

test('every floor panel tab says what its rows are, and places each source its fields name', () => {
  assert.deepEqual(FLOOR.map(d => d.id), floorViews(read('lib/alpineComponents/fab.js')).map(v => 'floor/' + v.key), 'a panel tab has no models in FLOOR_ANATOMY');
  const anatomy = readDeclaration(floorSource());
  for (const d of FLOOR) {
    wellFormed(d);
    const named = new Set(anatomy[d.id.slice(6)].parts.flatMap(p => p.fields).filter(f => f.kind !== 'derived').map(f => f.from));
    const placed = new Set([...sources(d).map(s => s.source), ...Object.keys(d.outside)]);
    for (const s of named) assert.ok(placed.has(s), `${d.id}: a field shows ${s}, which no model of the tab names; add it to a model, or to outside with what it is for`);
    for (const s of placed) assert.ok(named.has(s), `${d.id}: ${s} is in a model or in outside, and no field of the tab names it`);
  }
});

test('every route is declared or listed with the reason it is not', () => {
  const declared = new Set(DECLS.map(d => d.id));
  for (const r of ROUTES) {
    assert.ok(declared.has(r.id) !== (r.id in UNDECLARED),
      `${r.id}: ${declared.has(r.id) ? 'declared and also listed in UNDECLARED' : 'no model declared; declare one beside the view or add it to UNDECLARED with the reason'}`);
  }
  for (const k of Object.keys(UNDECLARED)) assert.ok(ROUTES.some(r => r.id === k), `UNDECLARED lists ${k}, which is no route`);
});

test('every Map tab is declared once, by its own file or by the Context view that draws it, or listed', () => {
  const tabs = parseCsv(read('docs/map-tabs.csv')).map(r => r.tab);
  const own = DECLS.filter(d => d.id === 'map').flatMap(d => d.tabs.map(t => ({ tab: t.tab, file: d.file })));
  // The shell opens these in the Context view, whatever view the address names,
  // so the Data tab shows them that view's model.
  const context = [...read(SHELL).match(/^const DOCS_SECTIONS = \[([^\]]*)\]/m)[1].matchAll(/'([\w-]+)'/g)].map(m => m[1]);
  const docs = DECLS.find(d => d.id === 'docs').tabs.map(t => t.tab);
  for (const t of context) assert.ok(docs.includes(t), `${t} is a section of the Context view, whose model does not name it`);
  for (const t of tabs) {
    const at = [own.some(x => x.tab === t) && 'declared under map', context.includes(t) && 'a section of the Context view', MAP_UNDECLARED.includes(t) && 'in MAP_UNDECLARED'].filter(Boolean);
    assert.equal(at.length, 1, `map/${t}: ${at.length ? at.join(' and ') : 'no model declared; declare one in its file or add it to MAP_UNDECLARED'}`);
  }
  for (const t of [...own.map(x => x.tab), ...MAP_UNDECLARED]) assert.ok(tabs.includes(t), `${t} is no address of docs/map-tabs.csv`);
  for (const x of own) assert.equal(x.file, MAP_FILE[x.tab], `map/${x.tab} is declared in a file that does not draw it`);
});

test('a declared file source with a fixed path matches the code the view reaches', () => {
  const how = { map: 0, literal: 0, leading: 0, unheld: 0 };
  for (const d of [...DECLS, ...FLOOR]) {
    const files = reach(FLOOR.includes(d) ? floorFiles() : [...ownFiles(d), d.file, ...(READS_THROUGH[d.id] || [])].filter(f => f !== SHELL));
    const reads = new Set([...files, SHELL].flatMap(f => byPath.get(f)?.reads || []));
    const text = [...files, ...COMMON].map(code).join('\n');
    for (const s of sources(d).filter(s => s.kind === 'file')) {
      const p = pathOf(s), at = `${d.id}${s.tab ? '/' + s.tab : ''}: ${s.source}`;
      if (!/[{*]/.test(p) && !p.endsWith('/')) {
        if (reads.has(p)) how.map++;
        else if (text.includes(p)) how.literal++;
        else { assert.ok(text.includes(p.split('/').pop()), `${at} is declared and no file the view reaches names it`); how.leading++; }
      } else {
        const lead = p.split(/[{*]/)[0].replace(/\/$/, '');
        if (lead.length < 3) { how.unheld++; continue; }
        assert.ok(text.includes(lead), `${at} is declared and no file the view reaches names ${lead}`);
        how.leading++;
      }
    }
  }
  console.log(`view-models check 3: ${how.map} file sources matched a code-map read site, ${how.literal} a string in the code, ${how.leading} a file name or the text before a placeholder, ${how.unheld} not checked`);
  assert.ok(how.map > 0, 'no declared source matched a read site of the code map; check that files[].reads and the declared paths are still written the same way');
});

test('every read site of a declared view\'s own files is a declared source, a shared read or listed outside the model', () => {
  for (const d of DECLS) {
    // A file that draws two views (docs-held.js: Props and Documents) declares
    // a model for each, and names the reads of both.
    const declared = new Set(DECLS.filter(x => x.file === d.file).flatMap(sources).filter(s => s.kind === 'file').map(pathOf));
    for (const f of ownFiles(d)) {
      const outside = new Set([...(OUTSIDE[f] || []), ...(OUTSIDE[d.file] || [])].map(x => x.slice(x.indexOf(':') + 1)));
      for (const p of byPath.get(f)?.reads || [])
        assert.ok(declared.has(p) || SHARED.includes(p) || outside.has(p),
          `${f} names ${p}. The model of ${d.id} in ${d.file} does not declare it. Add it to sources if a row draws on it, else to ${f} in node/test/fixtures/view-reads-outside-model.json.`);
    }
  }
});

test('a path listed outside the model is still named by the code its views reach', () => {
  for (const [f, list] of Object.entries(OUTSIDE)) {
    assert.ok(DECLS.some(d => d.file === f), `view-reads-outside-model.json lists ${f}, which declares no model`);
    const starts = DECLS.filter(d => d.file === f).flatMap(d => [...ownFiles(d), ...(READS_THROUGH[d.id] || [])]);
    const text = [...reach([...starts, f].filter(x => x !== SHELL)), ...COMMON].map(code).join('\n');
    for (const src of list) {
      const p = src.slice(src.indexOf(':') + 1);
      const lead = /[{*]/.test(p) || p.endsWith('/') ? p.split(/[{*]/)[0].replace(/\/$/, '') : p.split('/').pop();
      if (lead.length < 3) continue;
      assert.ok(text.includes(lead), `view-reads-outside-model.json lists ${src} for ${f}, and no file its views reach names ${lead}`);
    }
  }
});

test('docs/view-models.csv is the declarations, derived', () => {
  assert.equal(read(OUT), writeCsv(deriveRows(), COLS), OUT + ' is behind the declarations; run: npm run view-models');
  const r = spawnSync(process.execPath, [path.join(repoRoot, 'node/build/view-models.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const ids = deriveRows().map(r => r.view + ' ' + r.source);
  assert.equal(new Set(ids).size, ids.length, 'a view and source pair repeats');
});

test('dist/view-models.json is the declarations, and the bundles carry no literal', () => {
  assert.equal(read(JSON_OUT), deriveJson(), JSON_OUT + ' is behind the declarations; run: npm run view-models');
  const built = JSON.parse(read(JSON_OUT));
  assert.deepEqual(Object.keys(built).sort(), [...new Set(DECLS.map(d => d.id))].sort());
  for (const d of DECLS) for (const t of d.tabs) assert.equal(built[d.id].tabs.filter(x => x.tab === (t.tab || '') && (!d.part || x.file === d.file)).length, 1, `${d.id}/${t.tab}: not in ${JSON_OUT} once`);
  for (const f of ['dist/app.js', 'dist/web-tools.js']) {
    const text = read(f);
    for (const d of DECLS) {
      const row = d.tabs[0].row;
      assert.ok(!text.includes(JSON.stringify(row).slice(1, -1)) && !text.includes(row.replace(/'/g, "\\'")),
        `${f} carries the row sentence of ${d.id}; build-app.mjs and build-lib.mjs strip the view-model literals`);
    }
    assert.ok(!text.includes('const FLOOR_ANATOMY'), `${f} carries a FLOOR_ANATOMY; stripModels leaves them out`);
  }
});

// The kit in a window of its own, on the page at `pathname`.
function boot(gh, pathname = '/', more = {}) {
  const { window } = makeWindow({ url: 'https://localhost' + pathname });
  Object.assign(window, { gh }, more);
  return runLib(window, 'lib/kits/view-declarations.js').ViewDeclarations;
}
const SRC = (source, kind, role, more = {}) => ({ source, kind, role, ...more });

test('declare keeps a model without changing the view\'s refreshes, and modelFor picks the entry for a tab', () => {
  const D = boot();
  D.declare('one', { refresh: [{ label: 'Read again', run: () => 1 }] });
  D.declare('one', { model: { row: 'One thing.', key: 'its id', sources: [SRC('o/r:state/x.json', 'file', 'base')] } });
  assert.equal(D.get('one').refresh.length, 1, 'a model leaves the refreshes alone');
  assert.equal(D.modelFor('one').row, 'One thing.');
  assert.equal(D.modelFor('one', 'any').row, 'One thing.', 'a model with no tabs applies to every tab');
  assert.equal(D.model('none').length, 0);
  assert.equal(D.modelFor('none'), null);
  D.declare('tabbed', { model: { default: 'home', tabs: [
    { tab: 'list', row: 'One item.', key: 'id', sources: [SRC('o/r:lists/a.json', 'file', 'base')] },
    { tab: '{made}', row: 'One made item.', key: 'id', sources: [SRC('o/r:lists/{made}.json', 'file', 'base')] },
    { tab: 'empty', row: '', key: '', sources: [] },
  ] } });
  assert.equal(D.model('tabbed').length, 2, 'an entry with no row sentence is not held');
  assert.equal(D.modelFor('tabbed'), null, 'the default tab declares no rows');
  assert.equal(D.modelFor('tabbed', 'list').row, 'One item.');
  assert.equal(D.modelFor('tabbed', 'mine').row, 'One made item.', 'a {placeholder} tab stands for an unnamed one');
  D.declare('tabbed', { model: { tabs: [
    { tab: '', row: 'One document.', key: 'path', sources: [SRC('o/r:docs/docs.csv', 'file', 'base')] },
    { tab: 'sources', row: 'One source.', key: 'id', sources: [SRC('o/r:docs/context-sources.csv', 'file', 'base')] },
  ] } });
  assert.equal(D.modelFor('tabbed').row, 'One document.', 'a second model replaces the first');
  assert.equal(D.modelFor('tabbed', 'sources').row, 'One source.');
  assert.equal(D.modelFor('tabbed', 'growth'), null, 'a tab the model does not name has no model; it does not show another tab\'s');
  D.declare('tabbed', { model: null });
  assert.equal(D.modelFor('tabbed', 'sources'), null);
});

test('a model declared in parts gathers its tabs, and the built file fills in the rest', async () => {
  const D = boot();
  const tab = (name, row) => ({ tab: name, row, key: 'id', sources: [SRC('o/r:state/x.json', 'file', 'base')] });
  D.declare('map', { model: { part: true, tabs: [tab('one', 'One.')] } });
  D.declare('map', { model: { part: true, tabs: [tab('two', 'Two.')] } });
  D.declare('map', { refresh: [{ label: 'Read again', run: () => 1 }] });
  assert.deepEqual([...D.model('map').map(t => t.tab)], ['one', 'two'], 'a part adds its tabs');
  D.declare('map', { model: { part: true, tabs: [tab('one', 'One again.')] } });
  assert.equal(D.model('map').length, 2, 'a file run twice declares its tab once');
  assert.equal(D.modelFor('map', 'one').row, 'One again.');
  assert.equal(D.modelFor('map', 'three'), null);
  assert.equal(D.modelFor('map'), null, 'with no tab named there is no first tab to answer for');
  const built = { map: { part: true, tabs: [{ ...tab('one', 'Built.'), file: 'lib/one.js' }, { ...tab('three', 'Three.'), file: 'lib/three.js' }] } };
  await D.loadModels(async () => JSON.stringify(built));
  assert.equal(D.modelFor('map', 'one').row, 'One again.', 'the declared tab wins');
  assert.equal(D.modelFor('map', 'three').row, 'Three.');
  assert.equal(D.modelFile('map', 'three'), 'lib/three.js');
  assert.equal(D.modelFile('map', 'one'), 'lib/one.js');
});

test('loadModels reads the built file once, and a declared model wins over a built one', async () => {
  const D = boot();
  let reads = 0;
  const reader = async (p) => { reads++; assert.equal(p, JSON_OUT); return read(JSON_OUT); };
  assert.equal(D.model('inquiries').length, 0, 'a page booted from a bundle holds no model before the read');
  assert.equal(D.modelsLoaded(), false);
  assert.equal(await D.loadModels(reader), true);
  assert.equal(await D.loadModels(reader), false);
  assert.equal(reads, 1);
  assert.equal(D.modelsLoaded(), true);
  assert.match(D.modelFor('inquiries').row, /inquiry/);
  D.declare('inquiries', { model: { row: 'One thing.', key: 'id', sources: [SRC('o/r:a/thing.json', 'file', 'base')] } });
  assert.equal(D.modelFor('inquiries').row, 'One thing.');
});

test('a failed read of the built file is not made again until asked', async () => {
  for (const status of [403, 401]) {
    const E = boot();
    let reads = 0;
    const refused = async () => { reads++; throw Object.assign(new Error('HTTP ' + status), { status }); };
    assert.equal(await E.loadModels(refused), false, 'a failed read adds nothing');
    assert.equal(E.modelsFailed(), true);
    for (let i = 0; i < 50; i++) await E.loadModels(refused);
    assert.equal(reads, 1, `after a ${status}, fifty more calls made ${reads - 1} more reads`);
    assert.equal(await E.loadModels(refused, { retry: true }), false);
    assert.equal(reads, 2, 'a call that asks to retry reads once more');
    assert.equal(await E.loadModels(async () => read(JSON_OUT), { retry: true }), true);
    assert.equal(E.modelsFailed(), false);
  }
  const E = boot();
  let reads = 0;
  const slow = () => { reads++; return new Promise(() => {}); };
  E.loadModels(slow); E.loadModels(slow);
  await Promise.resolve();
  assert.equal(reads, 1, 'calls made while a read is out share it');
});

// lib/gh-auth.js opens the Token page on a 401 or 403 unless the read was made
// with `quiet`. The Data tab states a failed read of the built file itself,
// so that read is an optional one and has to say so.
test('the loader\'s read of the built file is quiet, so a refusal leaves the reader on their view', async () => {
  const seen = [];
  const jobs = [], notes = [];
  const D = boot({ get: async (p, opts) => { seen.push({ p, quiet: opts?.quiet }); throw Object.assign(new Error('HTTP 401'), { status: 401 }); } }, '/',
    { __job: (name, opts, fn) => { jobs.push(name); return fn(); }, __note: (e, o) => notes.push(o.why) });
  assert.equal(await D.loadModels(), false);
  assert.equal(D.modelsFailed(), true);
  assert.equal(seen.length, 1);
  assert.equal(seen[0].p, JSON_OUT);
  assert.equal(seen[0].quiet, true, 'window.gh.get was called without { quiet: true }');
  assert.deepEqual(jobs, ['View models'], 'the read is a named job');
  assert.deepEqual(notes, ['the view models did not load'], 'and its failure is noted');
});

test('fetched() marks each declared source fetched, none, untold or browser', () => {
  const D = boot();
  D.declare('v', { model: { row: 'One record.', key: 'id', sources: [
    SRC('me/store:inquiries/*.md', 'file', 'base'),
    SRC('me/store:state/sessions.json', 'file', 'joined', { on: 'session id' }),
    SRC('me/store:state/never.json', 'file', 'joined', { on: 'id', cache: 'indexedDB:db/blobs' }),
    SRC('{repo}:{tracker}/board.csv', 'file', 'joined', { on: 'task id' }),
    SRC('GET /repos/{owner}/{repo}/pulls/{number}', 'endpoint', 'joined', { on: 'number' }),
    SRC('POST /graphql (Branches)', 'endpoint', 'joined', { on: 'branch' }),
    SRC('localStorage:v:shut', 'browser', 'joined', { on: 'id' }),
  ] } });
  const api = 'https://api.github.com';
  const traffic = [
    { url: api + '/repos/me/store/git/trees/main:inquiries', method: 'GET', t: 5, where: 'v' },
    { url: api + '/repos/me/store/contents/state/sessions.json?ref=main', method: 'GET', t: 6, where: 'v', via: 'state/sessions.json' },
    { url: api + '/repos/other/store/contents/state/sessions.json', method: 'GET', t: 6, where: 'v', caller: 'lib/kits/x.js' },
    { url: api + '/repos/a/b/contents/tracker/board.csv', method: 'GET', t: 7, where: 'v' },
    { url: api + '/repos/a/b/pulls/12', method: 'GET', t: 8, where: 'v' },
    { url: api + '/repos/a/b/pulls/12', method: 'PATCH', t: 8, where: 'v' },
    { url: api + '/graphql', method: 'POST', op: 'Branches#9z', t: 9, where: 'v' },
  ];
  const got = D.fetched(D.modelFor('v'), { traffic, files: {} });
  assert.deepEqual([...got.sources.map(s => s.state)], ['fetched', 'fetched', 'none', 'fetched', 'fetched', 'fetched', 'browser']);
  assert.equal(got.sources[1].calls, 1, 'another repository\'s file of the same path is not this source');
  assert.equal(got.sources[4].calls, 1, 'a PATCH is not the declared GET');
  const held = D.fetched(D.modelFor('v'), { traffic: [], files: { 'state/never.json': { path: 'state/never.json', t: 3 } } });
  assert.equal(held.sources[2].state, 'fetched', 'a path get() returned counts as fetched');
});

test('a page\'s fill names the files behind the blanks, and what this record lacks', () => {
  const D = boot();
  D.declare('page/x', { model: { shape: 'record', row: 'One call.', key: 'id', sources: [
    SRC('{owner}/{repo}:calls/{id}.json', 'file', 'base'),
    SRC('{owner}/{repo}:calls/closed/{id}.json', 'file', 'base'),
    SRC('{owner}/{repo}:{material}', 'file', 'joined', { on: "the call's materials" }),
    SRC('{owner}/{repo}:{tree}.json', 'file', 'joined', { on: "the call's tree" }),
    SRC('{owner}/{repo}:{later}', 'file', 'joined', { on: 'x' }),
  ] } });
  D.fill('page/x', { owner: 'me', repo: 'store', id: 'one', material: ['me/store@abc:docs/a.md', 'me/other:docs/b.md'], tree: null, later: undefined, '{owner}/{repo}:calls/closed/{id}.json': null });
  const files = { 'calls/one.json': { path: 'calls/one.json' }, 'docs/a.md': { path: 'docs/a.md' } };
  const got = D.fetched(D.modelFor('page/x'), { traffic: [], files }, 'page/x');
  assert.deepEqual(JSON.parse(JSON.stringify(got.sources.map(s => [s.state, s.names]))), [['fetched', ['calls/one.json']], ['absent', []], ['some', ['docs/a.md', 'docs/b.md']], ['absent', []], ['untold', null]].map(x => x[1] === null ? [x[0], undefined] : x).map(x => JSON.parse(JSON.stringify(x))));
  assert.equal(D.modelFor('page/x').shape, 'record');
  assert.equal(D.modelFile('page/x'), 'pages/x.html');
});

test('a source whose path is set at run time claims no fetch', () => {
  const D = boot();
  D.declare('docs', { model: { row: 'One document.', key: 'path', sources: [
    SRC('{owner}/{repo}:{path}', 'file', 'base'),
    SRC('{repo}:{registry}.csv', 'file', 'joined', { on: 'path' }),
    SRC('GET /repos/{owner}/{repo}/contents/{write-up folder}', 'endpoint', 'joined', { on: 'path' }),
    SRC('GET /repos/{owner}/{repo}/git/blobs/{sha}', 'endpoint', 'joined', { on: 'sha' }),
    SRC('{repo}:{project}/data/observations.csv', 'file', 'joined', { on: 'id' }),
  ] } });
  const api = 'https://api.github.com';
  // Two fetches no source above describes.
  const traffic = [
    { url: api + '/repos/me/home/contents/some/unrelated.txt', method: 'GET', via: 'some/unrelated.txt' },
    { url: api + '/repos/me/web-tools/contents/docs/zzz-not-declared.csv', method: 'GET', via: 'docs/zzz-not-declared.csv' },
  ];
  const files = { 'some/unrelated.txt': { path: 'some/unrelated.txt' }, 'docs/zzz-not-declared.csv': { path: 'docs/zzz-not-declared.csv' } };
  const got = D.fetched(D.modelFor('docs'), { traffic, files });
  assert.deepEqual([...got.sources.map(s => s.state)], ['untold', 'untold', 'untold', 'untold', 'none']);
  assert.equal(got.sources.reduce((n, s) => n + s.calls, 0), 0, 'no source claims an unrelated fetch');
});

test('the Data tab is built only while open, with no timer and one listener', async (t) => {
  const { window } = makeWindow({ url: 'https://localhost/app/index.html' });
  let heard = 0;
  const gh = fakeGH({ files: { [JSON_OUT]: 500 } });
  window.gh = new gh.GH({ repo: 'o/r' });
  await startAlpine(window, ['lib/kits/view-declarations.js', 'lib/kits/fab-data.js']);
  const { document, ViewDeclarations: D, FabData } = window;
  let view = 'one';
  D.current = () => view;
  D.declare('one', { model: { row: 'One thing.', key: 'id', sources: [SRC('o/r:state/x.json', 'file', 'base')] } });
  global.location = window.location;   // the tab's expressions run in Node
  t.after(() => { delete global.location; });
  const listen = document.addEventListener;
  document.addEventListener = function (type, ...a) { heard += type === 'web-tools:views-declared'; return listen.call(this, type, ...a); };
  // The launcher around the pane, less everything but whether it is open.
  window.Alpine.data('launcher', () => ({ open: false, activeTab: 'data', viaToss: false, ...FabData.members() }));
  const { el, data, done } = await mount(window, `<div x-data="launcher">${FabData.seats().data}</div>`);
  const tab = () => el.querySelector('[data-fab-data]'), at = (k) => tab().querySelector(`[data-fab-data-${k}]`);
  assert.ok(!tab(), 'a closed sidebar holds none of it');

  data.open = true;
  await until(() => at('row'), 'the model');
  assert.match(at('row').textContent, /One thing\./);
  assert.equal(at('source').dataset.state, 'none');
  assert.match(at('source').textContent, /no fetch recorded/);
  assert.equal(gh.reads.length, 0, 'a declared model needs no read');

  // The shell's view changes, and the bundle holds no model for this one.
  window.__app = window.Alpine.reactive({ view });
  data.open = false; await tick(); assert.ok(!tab(), 'shut, it is taken down');
  data.open = true; await until(() => at('row'), 'the model again');
  view = window.__app.view = 'inquiries';
  await until(() => at('retry')?.style.display === '', 'the failed read');
  assert.match(at('none').textContent, /could not be read/);
  assert.equal(gh.reads.length, 1);
  el.querySelector('[data-fab-data-pane]').dispatchEvent(new window.Event('pointerenter'));
  await tick();
  assert.equal(gh.reads.length, 1, 'a redraw does not read the models again after a failed read');
  gh.files[JSON_OUT] = read(JSON_OUT);
  at('retry').click();
  await until(() => at('row'), 'the model the bundle left out');
  assert.equal(gh.reads.length, 2, 'Try again does');
  assert.match(at('row').textContent, /inquiry/);

  data.activeTab = 'session'; await tick();
  assert.ok(!tab(), 'another tab takes it down too');
  assert.equal(heard, 1, 'one listener, however often it is rebuilt');
  // Alpine runs timers of its own, so a run cannot tell these.
  assert.doesNotMatch(FabData.seats().data, /setInterval|setTimeout|everyTick|requestAnimationFrame|clockNow/, 'no timer');
  assert.doesNotMatch(FabData.seats().data, /__traffic|__ghFiles/, 'the fetch records are read through the kit, in load(), and never bound');
  done();
});

test('outside the app the model shown is the page file\'s, and in it the view\'s', () => {
  const at = (pathname, current) => { const D = boot(null, pathname); if (current) D.current = () => current; return D; };
  const D = at('/web-tools/pages/user-call.html');
  assert.equal(D.modelId(), 'page/user-call');
  D.declare('page/user-call', { model: { row: 'One call.', key: 'id', sources: [SRC('o/r:user-calls/{id}.json', 'file', 'base')] } });
  assert.equal(D.modelFor().row, 'One call.');
  assert.equal(D.currentId(), null, 'the page\'s refreshes and Ctrl+R are not changed by its model');
  assert.equal(at('/web-tools/app/index.html', 'inquiries').modelId(), 'inquiries');
});

test('in a toss the Data tab shows the page inside the renderer', () => {
  const D = { modelId: () => 'page/toss-render' }, sub = { modelId: () => 'inquiries' };
  const window = { ViewDeclarations: D };
  new Function('window', read('lib/kits/fab-data.js'))(window);
  const { dataSubject } = window.FabData.members();
  const at = (o) => dataSubject.call({ repo: 'mehrlander/web-tools', path: 'pages/user-call.html', viaToss: true, ...o });
  assert.equal(at({ viaToss: false }).id, 'page/toss-render');
  assert.equal(at({}).id, 'page/user-call');
  assert.equal(at({}).live, false, 'an unreadable frame gives no fetch record');
  assert.equal(at({ repo: 'mehrlander/home' }).id, null, 'another repository\'s page is not this one\'s');
  window.__tossFrame = { contentWindow: { ViewDeclarations: sub } };
  assert.equal(at({}).D, sub);
  assert.equal(at({ path: 'app/index.html' }).id, 'inquiries');
});
