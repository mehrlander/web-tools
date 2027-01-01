#!/usr/bin/env node
// build-lib.mjs — emit "the pre-build": the whole lib/ frozen into one
// self-booting, offline artifact at dist/web-tools.js.
//
//   node node/build/build-lib.mjs            -> dist/web-tools.js, dist/web-tools-later.js
//
// Unlike node/build/build.mjs (which walks a single page's gh.load graph and
// caches only what that page reaches), this caches *every* lib/*.js, so a page
// can adopt the whole library with one import instead of a gh.load chain. It
// reuses the same emitter (lib/build.js, window.buildKit.emit) so the
// format can't drift from the per-page build or the in-browser baker.
//
// Auto-boot: emit() already runs gh-boot.js (GitHub access + console + vanilla
// utils). We extend that boot to register every Alpine component, then start
// Alpine via alpine-bundle.js (last). Kits (compression/persistence/io/…) ride
// along cached-but-unexecuted; a page's gh.load('kits/x.js') resolves instantly
// from the cache. Third-party libs stay on their CDN tags.
//
// Deterministic by construction (sorted cache + sorted boot, no date stamp), so
// the committed dist/web-tools.js only changes when lib/ actually changes. The
// pre-build rule in docs/commit-rules.csv keeps it in sync.

import { bundleText as sourceText, loaderText } from './bundle-text.mjs';
import { AHEAD, registers, heldBack, manifest } from './registrations.mjs';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadKit } from './kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';
import { behind } from './commit-rules.mjs';

const REPO = 'mehrlander/web-tools';
const libDir = path.join(repoRoot, 'lib');

// Every .js under lib/, as posix paths relative to lib/ (the gh.load arg form).
function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const fp = path.join(dir, name);
    if (statSync(fp).isDirectory()) out.push(...walk(fp));
    else if (name.endsWith('.js')) out.push(fp);
  }
  return out;
}

const allJs = walk(libDir)
  .map(fp => path.relative(libDir, fp).split(path.sep).join('/'))
  .filter(rel => rel !== 'gh-api.js') // the loader itself is emitted separately
  .sort();

const { buildKit } = loadKit(repoRoot, 'lib/build.js');
const ghApiSrc = loaderText(buildKit, path.join(libDir, 'gh-api.js'));

// cache: { 'lib/<path>': source } — what GH.prototype.get receives.
const cache = {};
for (const rel of allJs) cache['lib/' + rel] = sourceText(path.join(libDir, rel));

// Register all components, then boot Alpine (alpine-bundle.js last — it fires
// alpine:init, which runs every component's registration handler).
//
// The kits a component reads at init go first (AHEAD, registrations.mjs).
const components = allJs.filter(p => p.startsWith('alpineComponents/'));
//
// Of these, a file that only registers is held back until something it
// registers is asked for (registrations.mjs, lib/build.js `defer`), and the
// Map's and the floor panel's parts are left to their host, which loads each on
// first show.
const booted = [...AHEAD, ...components, 'alpine-bundle.js'];
const bootKits = manifest(cache['lib/gh-boot.js']);
const reads = new Map([...bootKits, ...booted].map(rel => [rel, registers(cache['lib/' + rel])]));
const extraBoot = booted.filter(p => !reads.get(p).part);
const defer = heldBack([...bootKits, ...extraBoot], reads);

const header = `// dist/web-tools.js — the pre-build: the whole web-tools lib/ frozen into one
// self-booting, offline artifact (the gh-api.js loader + an inlined source cache
// of every lib/*.js). Importing it boots the loader, registers all Alpine
// components, and starts Alpine — no per-file gh.load chain, no network for own
// code. Third-party libs (Tailwind/daisyUI/Phosphor/Alpine/CodeMirror) stay on
// their CDN tags, and ?use=<ref> still re-pins to the CDN for review. The files
// carry no comments; lib/ has them, on the same line numbers.
//
// GENERATED — do not edit. Rebuild: npm run build:lib  (auto-refreshed by the
// commit hook, .githooks/pre-commit, by the rules in docs/commit-rules.csv).

`;

// FIRST: loaded by load() and not at start, but asked for by some page of pages/ as it
// opens, so carried beside what starts. The rest go in dist/web-tools-later.js, which
// lib/start.js has the page fetch once it shows, or load() when one of them is asked
// for. A file missing here costs a wait for that second file and no more. Read on
// 2026-12-30 from the pages that use the library, with every file a page gives start().
const FIRST = new Set(['gh-store.js', ...[
  'app-css-probe', 'branch-brief', 'branch-status', 'call-answer', 'call-marks', 'chat-render', 'closing-state', 'cm6-merge', 'content-registry',
  'csv', 'curatorial-matters', 'dated-store', 'doc-releases', 'drag-splitter', 'errands', 'fab-tuck', 'file-deck', 'format-id', 'guide-render', 'gz-payload',
  'inquiry-records', 'io', 'kept-files', 'last-write', 'linked-swiper', 'matters', 'md-diff', 'panel-tip', 'persistence', 'propositions', 'pulls',
  'read-aloud', 'record-models', 'repo-address', 'repo-sessions-cache', 'report-layout', 'research-parts', 'review-target', 'route-activity',
  'row-menu', 'session-export', 'session-record', 'session-render', 'session-usage', 'state-files', 'subject-channel', 'swipe-deck', 'table-stats',
  'title-tip', 'turn-view', 'turn-views', 'usage-chart', 'user-calls', 'watch-feed', 'word-counts'
].map((k) => `kits/${k}.js`)]);
for (const p of FIRST) if (!allJs.includes(p)) throw new Error(`FIRST names ${p}, which lib/ does not hold`);
const atStart = new Set(['gh-boot.js', ...bootKits, ...extraBoot, ...FIRST]);
const pick = (own) => Object.fromEntries(Object.entries(cache).filter(([k]) => own(k.slice(4))));
const second = pick((rel) => !atStart.has(rel));
const out = buildKit.emit({ ghApiSrc, cache: pick((rel) => atStart.has(rel)), repo: REPO, defaultRef: 'main', header, extraBoot, bare: true, defer, later: { file: 'web-tools-later.js', paths: Object.keys(second) } });
const later = buildKit.emitLater({ cache: second, header: `// dist/web-tools-later.js — the rest of the pre-build: the files of lib/ that
// dist/web-tools.js, beside it, names as its own and does not carry, since no page
// needs one of them to open (FIRST in node/build/build-lib.mjs).
//
// GENERATED — do not edit. Rebuild: npm run build:lib  (auto-refreshed by the
// commit hook, .githooks/pre-commit, by the rules in docs/commit-rules.csv).

` });

const distDir = path.join(repoRoot, 'dist');
// Budget Lens owns registration order and starts Alpine after its own
// scripts are ready. Cache its startup modules without executing them here.
const lens = [
  'gh-boot.js', ...bootKits,
  'kits/dock-split.js', 'kits/drag-splitter.js', 'kits/swipe-deck.js',
  'kits/linked-swiper.js', 'kits/title-tip.js', 'kits/panel-tip.js',
  'kits/list-facets.js', 'kits/pill-drag.js', 'alpineComponents/app-switch.js',
  'alpine-bundle.js', 'kits/pdf.js',
];
const lensCache = Object.fromEntries(lens.map(rel => {
  const key = 'lib/' + rel;
  if (!cache[key]) throw new Error('Missing Budget Lens module ' + key);
  return [key, cache[key]];
}));
const lensOut = buildKit.emit({ ghApiSrc, cache: lensCache, repo: REPO, defaultRef: 'main', bare: true,
  header: '// Budget Lens startup modules. Generated by npm run build:lib.\n' });
const outputs = { 'web-tools.js': out, 'web-tools-later.js': later, 'budget-lens.js': lensOut };

// --check: compare instead of write, as pages-index does. A commit can miss the
// hook (derived-artifacts.test.mjs says how), so the suite runs this. Emit is
// deterministic, so comparing bytes is the whole test.
if (process.argv.includes('--check')) {
  for (const [file, expected] of Object.entries(outputs)) {
    let cur = '';
    try { cur = readFileSync(path.join(distDir, file), 'utf8'); } catch {}
    if (cur !== expected) {
      console.error(behind('dist/' + file));
      process.exit(1);
    }
  }
  console.log('build:lib: library bundles are up to date.');
  process.exit(0);
}

mkdirSync(distDir, { recursive: true });
for (const [file, source] of Object.entries(outputs)) writeFileSync(path.join(distDir, file), source);

const kb = (text) => (Buffer.byteLength(text) / 1024).toFixed(0);
console.log('build:lib — the pre-build');
console.log(`  cached lib/ files (${allJs.length}):`);
for (const rel of allJs) console.log(`    lib/${rel}`);
console.log(`  auto-boot: gh-boot.js + ${components.length} components + alpine-bundle.js, ${Object.keys(defer).length} files held back until used`);
console.log(`  -> dist/web-tools.js  (${kb(out)}k), dist/web-tools-later.js  (${kb(later)}k)`);
