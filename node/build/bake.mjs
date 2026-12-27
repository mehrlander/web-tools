#!/usr/bin/env node
// Bake a page's gh.load chain inline -> a standalone dist/<page>.html.
//
//   node node/build/bake.mjs <page-path>             -> dist/<page>.html
//
// The Node twin of the FAB's "Fully offline" mode: same shared emit + bake
// (lib/build.js), fed by the static graph instead of runtime __loadedScripts.
// This is code-only — it inlines the gh.load chain so the page boots with no
// network. The browser path (kits/export.js) additionally zips the read() data
// beside it; bake here assumes the page carries no page-relative data, or that the
// HTML will sit with its data (as the offline zip lays it out).

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { buildGraph } from './graph.mjs';
import { loadKit } from './kit-shim.mjs';
import { repoRoot } from '../repo-root.mjs';

const REPO = 'mehrlander/web-tools';

const arg = process.argv[2];
if (!arg) {
  console.error('Usage: node node/build/bake.mjs <page-path>');
  process.exit(2);
}

let graph;
try {
  graph = buildGraph(repoRoot, arg);
} catch (e) {
  console.error(`bake: ${e.message}`);
  process.exit(1);
}

if (graph.lost.length) {
  console.error(`bake: ${arg} loads ${graph.lost.map(l => 'lib/' + l).join(', ')}, which is not there; nothing was written`);
  process.exit(1);
}

const { buildKit } = loadKit(repoRoot, 'lib/build.js');
const ghApiSrc = await readFile(path.join(repoRoot, 'lib/gh-api.js'), 'utf8');
const cache = Object.fromEntries(graph.files.map(f => [f.key, f.src]));
const buildJs = buildKit.emit({ ghApiSrc, cache, repo: REPO, defaultRef: graph.defaultRef });

const pageHtml = await readFile(path.join(repoRoot, arg), 'utf8');
const baked = buildKit.bake(pageHtml, buildJs);

const baseName = path.basename(arg, path.extname(arg));
const distDir = path.join(repoRoot, 'dist');
await mkdir(distDir, { recursive: true });
const outPath = path.join(distDir, `${baseName}.html`);
await writeFile(outPath, baked);

console.log(`bake: ${arg}`);
console.log(`  inlined ${graph.files.length} own-code files`);
if (graph.misses.length) console.log(`  misses (not on disk): ${graph.misses.join(', ')}`);
console.log(`  -> ${path.relative(repoRoot, outPath)}  (${(Buffer.byteLength(baked) / 1024).toFixed(0)}k)`);
