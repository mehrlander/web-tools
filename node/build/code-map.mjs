#!/usr/bin/env node
// code-map.mjs: the code map's payload, data/code-map/web-tools.json. One node
// per browser source file (lib/**/*.js and the shell, app/index.html), one edge
// per own-code reference between them, and each file's layer and family, so
// the Map's Code tab (lib/alpineComponents/code-map.js) draws without deciding
// anything. Inquiry code-map in web-tools-private (inquiries/) holds the
// questions this first cut answers provisionally.
//
//   node node/build/code-map.mjs            -> data/code-map/web-tools.json
//   node node/build/code-map.mjs --check    -> exit 1 if the payload is stale
//
// EDGES are the two the app's pre-build walks (node/build/build-app.mjs):
//   loads   a string literal naming a lib file (gh.load, _selfLoad, a BOOT
//           manifest's path:), which is also what docs/kits.csv's used_by counts
//   mounts  an x-data="name(" naming a component by its Alpine.data('name'),
//           or a row of a parts table naming it as `data`
// Comment-only lines are dropped first, so a doc example is not an edge. A path
// computed at runtime is invisible here, as it is to both builds.
//
// READS are the repo data files a file names by a literal path (a registry
// CSV, a state or list JSON, a document it fetches), so the map can show two
// files bound by the data they share as well as by code. A path assembled at
// runtime is invisible here too.
//
// EVENTS are the custom events one file sends and another listens for, read
// from docs/components.csv: a row's `events` (names handed to $dispatch or
// new CustomEvent) and `hears` (Alpine handlers and addEventListener), each
// row's path cut at `#` to the file that holds it. files[].emits and
// files[].hears keep each file's names; events[] holds one entry per sender,
// listener and name, so two files bound by an event they share arrive
// resolved. Only components are rows there, so a kit's or the loader's
// events, and a name built at runtime, are invisible here.
//
// PAGES (pages/*.html) are drawn as their own layer since 2026-12-16, when the
// owner asked to see "the overall structure of the code and pages and so on
// in app". A page's family is how it boots, read from its import: prebuild
// (dist/web-tools.js), loader (lib/entry.js, which adds an `imports` edge to
// it) or standalone (neither). A page a route in docs/app-routes.csv lists
// gets a `frames` edge from the shell and the route's key in files[].routes.
// A page's loads also decide which audience a shared kit falls in, so "Page
// kits" means kits only pages use.
//
// BUNDLE BYTES are measured from the built files, dist/app.js (the app's
// pre-build) and dist/web-tools.js (the whole library's), which the commit
// hook rebuilds before this rule runs (docs/commit-rules.csv orders them).
// Each cache entry is one line of the build; files[].bundle gives that line's
// bytes, raw and gzipped on its own, per build. A file gzipped alone
// compresses worse than inside the whole build, so per-file gz values sum to
// more than bundles[].gz, which gzips each build whole at zlib's default
// level, as a static host would serve it. routes[].bundle sums the app build's
// bytes over the files a route's files reach through loads and mounts, and
// files[].reach does the same for a page over the whole library's build.
// Gzipped sizes depend on the zlib build Node ships, so --check compares the
// payload with every gz value blanked; a changed source changes the raw bytes.
//
// LAYER is the folder, as docs/code-layers.md admits files: entry (the shell,
// app/index.html), component, kit, op, scaffolding (lib/ root).
//
// FAMILY, provisional (the inquiry's first question), assigned in this order:
//   household  a component, with every kit it alone reaches through kits:
//              a kit whose users, followed through other kits, end at one
//              component and no page joins that component's family
//   stem       shared kits whose names share a first word (powershell-*,
//              session-*) when two or more do
//   audience   any other shared kit, by who reaches it: the app only, pages
//              only, both, or nothing this scan sees
//   loader     lib/ root, the scaffolding, is one family; lib/ops/ is another
//   entry      app/index.html is its own family; each page is its own
// A family is a reading aid computed from edges and names; it claims nothing
// about intent, and the rule is the inquiry's to revise.
//
// Deterministic: sorted keys, no timestamp. Held fresh by the commit hook
// (docs/commit-rules.csv, rule code-map) and node/test/derived-artifacts.test.mjs.
import { gzipSync } from 'node:zlib';
import { readFileSync, writeFileSync, readdirSync, statSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from './registries-load.mjs';
import { stripModels } from './view-models.mjs';

const OUT = 'data/code-map/web-tools.json';
const text = f => readFileSync(path.join(repoRoot, f), 'utf8').replace(/\r\n/g, '\n');
const walk = dir => readdirSync(path.join(repoRoot, dir)).flatMap(n => {
  const rel = dir + '/' + n;
  return statSync(path.join(repoRoot, rel)).isDirectory() ? (n === 'demos' ? [] : walk(rel)) : [rel];
});

const libFiles = walk('lib').filter(f => f.endsWith('.js')).sort();
const pageFiles = readdirSync(path.join(repoRoot, 'pages')).filter(n => n.endsWith('.html')).map(n => 'pages/' + n).sort();
const files = ['app/index.html', ...pageFiles, ...libFiles];
const libSet = new Set(libFiles.map(f => f.slice(4)));

const layerOf = f => f.startsWith('app/') || f.startsWith('pages/') ? 'entry'
  : f.startsWith('lib/alpineComponents/') ? 'component'
  : f.startsWith('lib/kits/') ? 'kit'
  : f.startsWith('lib/ops/') ? 'op' : 'scaffolding';

const componentByName = new Map();
for (const f of libFiles.filter(f => layerOf(f) === 'component'))
  for (const m of text(f).matchAll(/Alpine\.data\(\s*['"]([A-Za-z_$][\w$]*)['"]/g)) componentByName.set(m[1], f);

// A view's data-model declaration names the paths it reads; it is not a read.
const code = src => stripModels(src).split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n');
const PATH_RE = /['"`]((?:kits|alpineComponents|ops)\/[\w.-]+\.js|gh-[\w-]+\.js|[\w-]+-bundle\.js|build\.js|entry\.js)['"`]/g;
const DATA_RE = /['"`]((?:docs|data|state|lists|environment|inquiries|programs|sessions|user-calls|progress|skills|research)\/[\w./-]+\.(?:csv|json|jsonl|md))['"`]/g;
const XDATA_RE = /x-data(?:=|['"]\s*,\s*)[`'"]\s*([A-Za-z_$][\w$]*)/g;
// A row of a parts table (map.js MAP_PARTS, fab.js FLOOR_PARTS), whose x-data is filled in from it.
const PART_RE = /file: 'alpineComponents\/[\w-]+\.js', data: '([A-Za-z_$][\w$]*)'/g;

const src = new Map(files.map(f => [f, text(f)]));
// How a page boots: the import its code makes.
const bootOf = f => { const c = code(src.get(f)); return /import\([^)]*dist\/web-tools\.js/.test(c) ? 'prebuild' : /import\([^)]*lib\/entry\.js/.test(c) ? 'loader' : 'standalone'; };
const BOOT_TITLE = { prebuild: 'Pre-build pages', loader: 'Loader pages', standalone: 'Standalone pages' };
const edges = [], reads = new Map();
for (const f of files) {
  const c = code(src.get(f)), seen = new Set();
  reads.set(f, [...new Set([...c.matchAll(DATA_RE)].map(m => m[1]))].sort());
  const add = (to, kind) => { const k = to + '|' + kind; if (to !== f && !seen.has(k)) { seen.add(k); edges.push({ from: f, to, kind }); } };
  for (const m of c.matchAll(PATH_RE)) if (libSet.has(m[1])) add('lib/' + m[1], 'loads');
  for (const re of [XDATA_RE, PART_RE]) for (const m of c.matchAll(re)) { const to = componentByName.get(m[1]); if (to) add(to, 'mounts'); }
  if (f.startsWith('pages/') && bootOf(f) === 'loader') add('lib/entry.js', 'imports');
}
edges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.kind.localeCompare(b.kind));

const users = new Map(files.map(f => [f, new Set()]));
for (const e of edges) users.get(e.to).add(e.from);

// The components and entries that reach a file, followed up through kits and
// scaffolding only (a component or an entry ends the walk).
const owners = f => {
  const out = new Set(), seen = new Set(), q = [f];
  while (q.length) for (const u of users.get(q.pop())) {
    if (seen.has(u)) continue;
    seen.add(u);
    if (['component', 'entry'].includes(layerOf(u))) out.add(u); else q.push(u);
  }
  return [...out];
};
const base = f => path.basename(f).replace(/\.(js|html)$/, '');
const famKey = h => h.replace(/^lib\//, '').replace(/\.(js|html)$/, '');
const assign = new Map();   // file -> { key, kind, title }
for (const f of files) {
  const L = layerOf(f);
  if (f.startsWith('pages/')) assign.set(f, { key: 'pages:' + bootOf(f), kind: 'pages', title: BOOT_TITLE[bootOf(f)] });
  else if (L === 'entry') assign.set(f, { key: famKey(f), kind: 'entry', title: 'App shell' });
  else if (L === 'component') assign.set(f, { key: famKey(f), kind: 'household', title: base(f) });
  else if (L === 'scaffolding') assign.set(f, { key: 'loader', kind: 'loader', title: 'Loader and boot' });
  else if (L === 'op') assign.set(f, { key: 'ops', kind: 'loader', title: 'Ops' });
}
const shared = [];
for (const f of files.filter(f => layerOf(f) === 'kit')) {
  const o = owners(f);
  if (o.length === 1 && layerOf(o[0]) === 'component') assign.set(f, { ...assign.get(o[0]) });
  else shared.push([f, o]);
}
const stemOf = f => base(f).split('-')[0];
const stemCount = new Map();
for (const [f] of shared) stemCount.set(stemOf(f), (stemCount.get(stemOf(f)) || 0) + 1);
for (const [f, o] of shared) {
  const st = stemOf(f);
  if (stemCount.get(st) > 1) { assign.set(f, { key: 'kits/' + st + '-*', kind: 'stem', title: st + '-*' }); continue; }
  const app = o.some(x => x === 'app/index.html' || layerOf(x) === 'component'), page = o.some(x => x.startsWith('pages/'));
  const [key, title] = app && page ? ['shared:both', 'Shared by app and pages'] : app ? ['shared:app', 'App kits']
    : page ? ['shared:pages', 'Page kits'] : ['shared:none', 'Unreached kits'];
  assign.set(f, { key, kind: 'audience', title });
}
const famOf = new Map([...assign].map(([f, a]) => [f, a.key]));
const lines = f => src.get(f).split('\n').length;
const bytes = f => Buffer.byteLength(src.get(f));

const groups = new Map();
for (const f of files) {
  const a = assign.get(f);
  if (!groups.has(a.key)) groups.set(a.key, { key: a.key, title: a.title, kind: a.kind, layer: layerOf(f), files: [] });
  groups.get(a.key).files.push(f);
}
// A family's layer is its head's: the component of a household, else the
// layer its files share.
const families = [...groups.values()].map(F => {
  const head = F.files.find(f => famKey(f) === F.key) || '';
  return { ...F, layer: head ? layerOf(head) : F.layer, head,
    files: F.files.sort((a, b) => (a === head ? -1 : b === head ? 1 : a.localeCompare(b))) };
}).sort((a, b) => a.key.localeCompare(b.key));

// SCRIPTS and hooks, the code that runs outside the browser, from
// docs/harness.csv: one node per row, a family per folder (the row's layer),
// and a `calls` edge from each caller the registry names that is itself a
// file on the map. The render scenarios (node/render/scenarios/) are test
// drivers, one per page or view, and stay off the map.
const csv = f => existsSync(path.join(repoRoot, f)) ? parseCsv(text(f)) : [];
const split = v => String(v || '').split(';').map(x => x.trim()).filter(Boolean);
const harness = csv('docs/harness.csv').filter(r => r.layer !== 'node/render/scenarios' && existsSync(path.join(repoRoot, r.path)) && statSync(path.join(repoRoot, r.path)).isFile());
const scripts = harness.map(r => ({ path: r.path, folder: r.layer, invocation: r.invocation, role: r.role, callers: split(r.callers) }));
for (const s of scripts) src.set(s.path, text(s.path));

// TESTS that reach a file: the node/test files that name it by file name, as
// docs/kits.csv's `tested` column reads it, counted.
const testFiles = walk('node/test').filter(f => /\.test\.mjs$/.test(f));
// Searching every test's whole text for every file was half this script's time.
// A name made of NAME_RUN's characters can only sit inside one run of them, so
// a name with a dot is looked for among each test's distinct dotted runs.
const NAME_RUN = /[\w.-]+/g;
const testSrc = testFiles.map(f => { const t = text(f); return { text: t, dotted: [...new Set(t.match(NAME_RUN))].filter(r => r.includes('.')).join('\n') }; });
const testsOf = f => {
  const b = path.basename(f), part = b.includes('.') && b.match(NAME_RUN)?.[0] === b ? 'dotted' : 'text';
  return testSrc.filter(t => t[part].includes(b)).length;
};

const isPage = f => f.startsWith('pages/');
const onMap = new Set([...files, ...scripts.map(s => s.path)]);
const scriptEdges = [];
for (const s of scripts) for (const c of s.callers) if (onMap.has(c) && c !== s.path) scriptEdges.push({ from: c, to: s.path, kind: 'calls' });
scriptEdges.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
const folders = [...new Set(scripts.map(s => s.folder))].sort();
const scriptFamilies = folders.map(d => ({ key: 'scripts:' + d, title: d + '/', kind: 'folder', layer: 'script', head: '',
  files: scripts.filter(s => s.folder === d).map(s => s.path).sort() }));
// The app's views and the files each declares (docs/app-routes.csv), so a
// view's measured draw time can be laid on its files.
const routes = csv('docs/app-routes.csv').map(r => ({ key: r.key, files: split(r.files) })).filter(r => r.files.length);
const framedBy = new Map();
for (const r of routes) for (const f of r.files) if (isPage(f) && src.has(f)) framedBy.set(f, [...(framedBy.get(f) || []), r.key]);
const frameEdges = [...framedBy.keys()].sort().map(p => ({ from: 'app/index.html', to: p, kind: 'frames' }));

// EVENTS: what each file sends and hears, from the components registry, and
// a sender-to-listener entry per event name the two share.
const emits = new Map(), hearsBy = new Map();
for (const r of csv('docs/components.csv')) {
  const f = r.path.split('#')[0];
  if (!src.has(f)) continue;
  for (const [col, m] of [['events', emits], ['hears', hearsBy]]) for (const e of split(r[col])) { if (!m.has(f)) m.set(f, new Set()); m.get(f).add(e); }
}
const sorted = s => [...(s || [])].sort();
const events = [];
for (const [from, es] of emits) for (const event of es) for (const [to, hs] of hearsBy) if (to !== from && hs.has(event)) events.push({ from, to, event });
events.sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to) || a.event.localeCompare(b.event));

// BUNDLE BYTES: each cache entry's line in each build, raw and gzipped alone.
const BUILDS = [['app', 'dist/app.js'], ['lib', 'dist/web-tools.js']];
const gz = b => gzipSync(b).length;
const contrib = new Map(), bundles = [];
// The library's build repeats nearly every line of the app's, so a line's
// gzipped size is kept for the second build.
const lineGz = new Map();
for (const [key, out] of BUILDS) {
  if (!existsSync(path.join(repoRoot, out))) continue;
  const whole = readFileSync(path.join(repoRoot, out));
  let n = 0, cached = 0;
  for (const line of whole.toString('utf8').split('\n')) {
    const m = line.match(/^  ("lib\/(?:[^"\\]|\\.)*"): /);
    if (!m) continue;
    const f = JSON.parse(m[1]), b = Buffer.from(line + '\n');
    if (!contrib.has(f)) contrib.set(f, {});
    if (!lineGz.has(line)) lineGz.set(line, gz(b));
    contrib.get(f)[key] = { raw: b.length, gz: lineGz.get(line) };
    n++; cached += b.length;
  }
  bundles.push({ key, path: out, raw: whole.length, gz: gz(whole), files: n, cached, label: key === 'app' ? 'The app\'s pre-build' : 'The whole library\'s pre-build' });
}
// What a set of files reaches through loads, mounts and imports, and the
// bytes those files add to one build.
const codeOut = new Map();
for (const e of edges) if (e.kind !== 'calls') { if (!codeOut.has(e.from)) codeOut.set(e.from, []); codeOut.get(e.from).push(e.to); }
const reachOf = starts => {
  const seen = new Set(), q = [...starts];
  while (q.length) { const f = q.pop(); if (seen.has(f)) continue; seen.add(f); for (const t of codeOut.get(f) || []) if (!isPage(t)) q.push(t); }
  return seen;
};
const sumOver = (set, key) => {
  let raw = 0, z = 0, n = 0;
  for (const f of set) { const c = contrib.get(f)?.[key]; if (c) { raw += c.raw; z += c.gz; n++; } }
  return { raw, gz: z, files: n };
};
for (const r of routes) r.bundle = sumOver(reachOf(r.files.filter(f => !isPage(f) && src.has(f))), 'app');

const payload = {
  about: 'Generated by node/build/code-map.mjs from lib/, app/index.html, pages/, dist/app.js, dist/web-tools.js, docs/harness.csv, docs/app-routes.csv and docs/components.csv. Do not edit.',
  layers: [
    { key: 'entry', label: 'Shell', note: 'app/index.html: the page every view runs in' },
    { key: 'component', label: 'Components', note: 'lib/alpineComponents/: render and hold state' },
    { key: 'kit', label: 'Kits', note: 'lib/kits/: a window namespace' },
    { key: 'scaffolding', label: 'Scaffolding', note: 'lib/ root: the loader and boot bundles' },
    { key: 'op', label: 'Ops', note: 'lib/ops/: one function expression' },
    { key: 'page', label: 'Pages', note: 'pages/*.html: standalone pages, by how each boots' },
    { key: 'script', label: 'Scripts', note: 'node/, python/ and hooks, from docs/harness.csv' },
  ],
  edge_kinds: { loads: 'names the file as a lib path', mounts: 'names the component in x-data', imports: 'a page imports the loader, lib/entry.js', frames: 'the shell frames the page in a route (docs/app-routes.csv)', reads: 'names a repo data file (files[].reads)', calls: 'invokes or imports the script, per docs/harness.csv callers', events: 'sends a custom event the other file listens for, per docs/components.csv events and hears (events[])' },
  bundles,
  files: [
    ...files.map(f => {
      const b = contrib.get(f), page = isPage(f);
      return { path: f, layer: page ? 'page' : layerOf(f), family: famOf.get(f), lines: lines(f), bytes: bytes(f), tests: testsOf(f),
        ...(page ? { boot: bootOf(f), reach: sumOver(reachOf([f]), 'lib'), ...(framedBy.has(f) ? { routes: framedBy.get(f) } : {}) } : {}),
        ...(b ? { bundle: b } : {}),
        ...(reads.get(f).length ? { reads: reads.get(f) } : {}),
        ...(emits.has(f) ? { emits: sorted(emits.get(f)) } : {}), ...(hearsBy.has(f) ? { hears: sorted(hearsBy.get(f)) } : {}) };
    }),
    ...scripts.map(s => ({ path: s.path, layer: 'script', family: 'scripts:' + s.folder, lines: lines(s.path), bytes: bytes(s.path),
      tests: testsOf(s.path), invocation: s.invocation })),
  ],
  families: [...families.map(F => isPage(F.files[0]) ? { ...F, layer: 'page' } : F), ...scriptFamilies],
  edges: [...edges, ...frameEdges, ...scriptEdges],
  events,
  routes,
};
const out = JSON.stringify(payload, null, 1) + '\n';

if (process.argv.includes('--check')) {
  const cur = existsSync(path.join(repoRoot, OUT)) ? readFileSync(path.join(repoRoot, OUT), 'utf8') : '';
  const blank = t => t.replace(/"gz": \d+/g, '"gz": 0');
  if (blank(cur) !== blank(out)) { console.error(`${OUT} is stale: run npm run code-map`); process.exit(1); }
} else {
  mkdirSync(path.join(repoRoot, path.dirname(OUT)), { recursive: true });
  writeFileSync(path.join(repoRoot, OUT), out);
  console.log(`${OUT}: ${payload.files.length} files, ${payload.edges.length} edges, ${payload.events.length} event links, ${payload.families.length} families`);
}
