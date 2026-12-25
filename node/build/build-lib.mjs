#!/usr/bin/env node
// build-lib.mjs — emit "the pre-build": the whole lib/ frozen into one
// self-booting, offline artifact at dist/web-tools.js.
//
//   node node/build/build-lib.mjs            -> dist/web-tools.js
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
import { registers, heldBack, manifest } from './registrations.mjs';
import { readFileSync, readdirSync, mkdirSync, writeFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { loadKit } from './kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';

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
// kits/url-params.js and kits/repo-address.js go FIRST, ahead of the
// components. They are the kits a component reads at init: kits/stage-link.js delegates
// the fragment-first param read to one and the owner/repo[@ref]:path grammar to
// the other, and a page's own gh.load chain runs AFTER this import, so a
// component that read a stage link during init would find them undefined.
const components = allJs.filter(p => p.startsWith('alpineComponents/'));
//
// Of these, a file that only registers is held back until something it
// registers is asked for (registrations.mjs, lib/build.js `defer`), and the
// Map's and the floor panel's parts are left to their host, which loads each on
// first show.
const booted = ['kits/url-params.js', 'kits/repo-address.js', 'kits/csv.js', 'kits/programs.js', 'kits/stage-link.js', 'kits/stage-intake.js', 'kits/map-ui.js', 'kits/map-deck.js', 'kits/map-patterns.js', ...components, 'alpine-bundle.js'];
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
// commit-time hook in .claude/settings.json whenever lib/ changes).

`;

const out = buildKit.emit({ ghApiSrc, cache, repo: REPO, defaultRef: 'main', header, extraBoot, bare: true, defer });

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
const outputs = { 'web-tools.js': out, 'budget-lens.js': lensOut };

// --check: compare instead of write, the same idiom pages-index uses. The
// commit hook is supposed to keep this file matching lib/, but a hook
// only runs where it is wired: a session whose project root sits above the repo
// never loads .claude/settings.json, and the staleness was silent. Emit is
// deterministic, so comparing bytes is the whole test.
if (process.argv.includes('--check')) {
  for (const [file, expected] of Object.entries(outputs)) {
    let cur = '';
    try { cur = readFileSync(path.join(distDir, file), 'utf8'); } catch {}
    if (cur !== expected) {
      console.error('build:lib: dist/' + file + ' is stale. Run npm run build:lib.');
      process.exit(1);
    }
  }
  console.log('build:lib: library bundles are up to date.');
  process.exit(0);
}

mkdirSync(distDir, { recursive: true });
for (const [file, source] of Object.entries(outputs)) writeFileSync(path.join(distDir, file), source);

const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log('build:lib — the pre-build');
console.log(`  cached lib/ files (${allJs.length}):`);
for (const rel of allJs) console.log(`    lib/${rel}`);
console.log(`  auto-boot: gh-boot.js + ${components.length} components + alpine-bundle.js, ${Object.keys(defer).length} files held back until used`);
console.log(`  -> dist/web-tools.js  (${kb}k)`);
