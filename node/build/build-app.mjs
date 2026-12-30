#!/usr/bin/env node
// build-app.mjs — emit the APP's pre-build: the part of lib/ the Web Tools app
// can reach, frozen into one self-booting artifact at dist/app.js.
//
//   node node/build/build-app.mjs            -> dist/app.js and dist/app-later.js
//   node node/build/build-app.mjs --check    -> exit 1 if either is stale
//
// The whole-library pre-build (build-lib.mjs, dist/web-tools.js) inlines every
// lib/*.js and executes every component's registration at import. The app was
// importing it and paying for what it never uses: measured 2026-09-02, 44 files
// (2.6 MB) executed at import and 1.1 MB of kits cached that no app path loads
// (annotate, pdf, dictate, wring, xlsx). This is the same emitter (lib/build.js)
// seeded with the app's REACH instead of the whole folder, so the format cannot
// drift from the other two builds, and dist/web-tools.js stays as it is for the
// pages that import it (branch.html, review.html, session.html, ...).
//
// Reach is a closure over two kinds of edge, walked from app/index.html:
//   - own-code paths named as string literals anywhere in a file: gh.load(),
//     _selfLoad(), loadLib(), a BOOT manifest entry's `path:`, a FAB_BOOT value.
//     Any literal that looks like a lib path counts, which over-includes rather
//     than under-includes (a cached, unexecuted kit costs bytes and nothing else).
//   - Alpine components named in markup: x-data="name(" in the page, in a
//     component's template string, or in a setAttribute('x-data', ...) call.
//     Names map to files by their Alpine.data('name') registration.
// A path computed at runtime (estate.js builds three) is invisible here, the
// same limit the per-page walker documents (docs/loader.md); such a load falls
// through the cache to the contents API at runtime, which is correct and costs
// one call.
//
// Deterministic (sorted cache, sorted boot, no stamp), held to lib/ by the
// commit hook (.githooks/pre-commit) and by node/test/derived-artifacts.test.mjs.

import { readLf, bundleText as sourceText, loaderText } from './bundle-text.mjs';
import { AHEAD, registers, heldBack, manifest } from './registrations.mjs';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';
import { loadKit } from './kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';
import { behind } from './commit-rules.mjs';

const REPO = 'mehrlander/web-tools';
const PAGE = 'app/index.html';
const OUT = 'dist/app.js', LATER = 'dist/app-later.js';
const libDir = path.join(repoRoot, 'lib');

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const fp = path.join(dir, name);
    if (statSync(fp).isDirectory()) out.push(...walk(fp));
    else if (name.endsWith('.js')) out.push(fp);
  }
  return out;
}
const allJs = walk(libDir).map(fp => path.relative(libDir, fp).split(path.sep).join('/')).sort();
const libSet = new Set(allJs);

// Alpine.data('name') -> 'alpineComponents/<file>.js'
const componentByName = new Map();
for (const rel of allJs.filter(p => p.startsWith('alpineComponents/'))) {
  const src = sourceText(path.join(libDir, rel));
  for (const m of src.matchAll(/Alpine\.data\(\s*['"]([A-Za-z_$][\w$]*)['"]/g)) componentByName.set(m[1], rel);
}

// Code only: a doc example is not an edge. A lib file arrives without its
// comments; the page's comment-only lines go here.
const code = src => src.split('\n').filter(l => !/^\s*(\/\/|\*)/.test(l)).join('\n');

// Every string literal that names a lib file, plus every x-data component name.
const PATH_RE = /['"`]((?:kits|alpineComponents)\/[\w.-]+\.js|gh-[\w-]+\.js|alpine-bundle\.js|vanilla-bundle\.js)['"`]/g;
const XDATA_RE = /x-data(?:=|['"]\s*,\s*)[`'"]\s*([A-Za-z_$][\w$]*)/g;
function edges(src) {
  const c = code(src);
  const paths = new Set(), names = new Set();
  for (const m of c.matchAll(PATH_RE)) if (libSet.has(m[1])) paths.add(m[1]);
  for (const m of c.matchAll(XDATA_RE)) names.add(m[1]);
  return { paths, names };
}

// Seeds: the loader's own boot (gh-boot.js reads its BOOT manifest and the FAB
// block), the kits the whole-library boot puts ahead of the components
// because a component reads them at init, and the page itself.
const pageSrc = readLf(path.join(repoRoot, PAGE));
const seeds = ['gh-boot.js', 'alpine-bundle.js', ...AHEAD];
const reached = new Set();
const unknownNames = new Set();
const queue = [...seeds];
const take = (src) => {
  const { paths, names } = edges(src);
  for (const p of paths) queue.push(p);
  for (const n of names) {
    const file = componentByName.get(n);
    if (file) queue.push(file); else unknownNames.add(n);
  }
};
take(pageSrc);
while (queue.length) {
  const rel = queue.shift();
  if (reached.has(rel) || rel === 'gh-api.js') continue;
  reached.add(rel);
  take(sourceText(path.join(libDir, rel)));
}

// LAZY: reached by a literal, so the walk finds them, but loaded only by an
// explicit act (start the annotator, dictate, open a PDF or a spreadsheet,
// edit a staged image) and heavy: 470 KB between them on 2026-09-02, before
// the image editor joined. Left out of the artifact, so the
// first such act costs one contents-API read at the running ref instead of
// every app load paying their parse. The loader's cache miss is the ordinary
// path, not a special case.
const LAZY = new Set(['kits/annotate.js', 'kits/pdf.js', 'kits/pdf-tables.js', 'kits/dictate.js', 'kits/xlsx.js', 'kits/redact.js']);
for (const p of LAZY) reached.delete(p);

// FIRST: loaded by load() and not at start, but asked for by some view before it
// shows its first content, so carried in dist/app.js beside what starts. The rest go
// in dist/app-later.js, which the app fetches once a view shows, or when one of them
// is asked for. A file missing here costs a wait for that second file and no more.
// Read on 2026-12-30 from the app's views, each on a later visit; the times each
// browser files (logs/load-timing) name app-later.js where a view waited for it.
const FIRST = new Set([
  'app-css-probe', 'call-answer', 'chat-archive', 'connection-index', 'dated-store', 'diagram', 'doc-authors', 'doc-releases', 'estate-branch-row',
  'estate-branches', 'estate-rail', 'estate-sessions', 'estate-standing', 'estate-writes', 'fab-finds', 'fab-inspect', 'fab-links', 'fab-new',
  'fab-notes', 'gz-payload', 'headlines', 'inquiry-records', 'io', 'limit-rates', 'linked-swiper', 'list-facets', 'lists', 'matters', 'md-doc', 'new-material',
  'notes', 'page-reach', 'personas', 'pill-drag', 'program-list', 'program-measures', 'propositions', 'pulls', 'recent-renders', 'research-parts',
  'row-menu', 'session-usage', 'shell-crawls', 'shell-intake', 'shell-swipe', 'src-doc', 'stage-errands', 'stage-handoff', 'swipe-deck',
  'table-stats', 'title-tip', 'treemap', 'usage-chart', 'usage-readings', 'watch-feed', 'word-counts'
].map((k) => `kits/${k}.js`));

for (const p of FIRST) if (!reached.has(p)) throw new Error(`FIRST names ${p}, which the app does not reach`);

const files = [...reached].sort();
const components = files.filter(p => p.startsWith('alpineComponents/'));
const skipped = allJs.filter(p => p !== 'gh-api.js' && !reached.has(p));

const { buildKit } = loadKit(repoRoot, 'lib/build.js');
const ghApiSrc = loaderText(buildKit, path.join(libDir, 'gh-api.js'));
const cache = {};
for (const rel of files) cache['lib/' + rel] = sourceText(path.join(libDir, rel));

// Same boot order as the whole-library pre-build, over the reached set, less
// the Map's and the floor panel's parts, which their host loads on first show.
const booted = [...AHEAD, ...components, 'alpine-bundle.js']
  .filter(p => reached.has(p));
const reads = new Map(files.map(rel => [rel, registers(cache['lib/' + rel])]));
const extraBoot = booted.filter(p => !reads.get(p).part);
// What this page loads at start: gh-boot.js's manifest, the boot above, and the
// page's own chain. Of those, the ones that only register are held back.
const chain = [...pageSrc.matchAll(/^\s*await gh\.load\('([^']+)'\);/gm)].map(m => m[1]);
const started = [...new Set([...manifest(cache['lib/gh-boot.js']), ...extraBoot, ...chain])].filter(p => reached.has(p));
const defer = heldBack(started, reads);

// No count of files here: two branches that each add one would write two
// different numbers on one line. The run below prints it.
const header = `// dist/app.js — the Web Tools app's pre-build: the part of lib/ the app can
// reach, frozen into one self-booting artifact by the same emitter as
// dist/web-tools.js. Importing it boots the loader, registers the Alpine
// components the app mounts, and starts Alpine.
// The files carry no comments; lib/ has them, on the same line numbers.
// A lib path the app names at runtime but this walk did not see falls through
// to the contents API, which is the loader's ordinary behaviour.
//
// GENERATED — do not edit. Rebuild: npm run build:app  (refreshed by the
// commit hook whenever lib/ or app/index.html changes).

`;

const atStart = new Set([...started, 'gh-boot.js']);
const pick = (own) => Object.fromEntries(Object.entries(cache).filter(([k]) => own(k.slice(4))));
const isFirst = (rel) => atStart.has(rel) || FIRST.has(rel);
const second = pick((rel) => !isFirst(rel));
const out = buildKit.emit({ ghApiSrc, cache: pick(isFirst), repo: REPO, defaultRef: 'main', header, extraBoot, bare: true, defer, later: { file: path.basename(LATER), paths: Object.keys(second) } });
const later = buildKit.emitLater({ cache: second, header: `// ${LATER} — the rest of the Web Tools app's pre-build: the files that
// dist/app.js, beside it, names as its own and does not carry, since no view needs
// one of them to show (FIRST in node/build/build-app.mjs).
//
// GENERATED — do not edit. Rebuild: npm run build:app  (refreshed by the
// commit hook whenever lib/ or app/index.html changes).

` });
const outputs = [[OUT, out], [LATER, later]];

if (process.argv.includes('--check')) {
  for (const [file, text] of outputs) {
    let cur = '';
    try { cur = readFileSync(path.join(repoRoot, file), 'utf8'); } catch {}
    if (cur !== text) {
      console.error(behind(file));
      process.exit(1);
    }
  }
  console.log(`build:app: ${OUT} and ${LATER} are up to date.`);
  process.exit(0);
}

for (const [file, text] of outputs) {
  mkdirSync(path.dirname(path.join(repoRoot, file)), { recursive: true });
  writeFileSync(path.join(repoRoot, file), text);
}

const kb = (text) => (Buffer.byteLength(text) / 1024).toFixed(0);
console.log('build:app — the app pre-build');
console.log(`  reached ${files.length} of ${allJs.length - 1} lib files (${components.length} components); not reached (${skipped.length}):`);
for (const rel of skipped) console.log(`    lib/${rel}${LAZY.has(rel) ? '   (lazy: loads on first use)' : ''}`);
console.log(`  loaded at start: ${started.length} files, ${Object.keys(defer).length} of them held back until used; ${booted.length - extraBoot.length} parts left to their host; run at once:`);
for (const rel of started) if (!defer['lib/' + rel]) console.log(`    lib/${rel}   (line ${reads.get(rel).line}: ${reads.get(rel).why})`);
if (unknownNames.size) console.log(`  x-data names with no component file (inline or foreign): ${[...unknownNames].sort().join(', ')}`);
for (const [file, text] of outputs) console.log(`  -> ${file}  (${kb(text)}k)`);
