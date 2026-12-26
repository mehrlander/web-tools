#!/usr/bin/env node
// floor-anatomy.mjs: docs/floor-anatomy.csv, the floor panel tabs' anatomy
// (inquiry ui-anatomy-25hs9f), one row per field a tab shows, with the part
// that shows it and the field's binding: where its value comes from.
//
//   node node/build/floor-anatomy.mjs           -> docs/floor-anatomy.csv
//   node node/build/floor-anatomy.mjs --check   -> exit 1 if the CSV is stale
//
// The source is FLOOR_ANATOMY, declared in the file that draws the tab, so the
// session editing a tab sees the declaration it must keep: a kit fab.js names
// in FLOOR_KIT (lib/kits/fab-*.js), a component in FLOOR_PARTS
// (lib/alpineComponents/floor-*.js), or traffic-view.js, Traffic's, which also
// says what an entry holds. Each is a plain object literal (strings, arrays and objects
// only), read here by slicing it from `const FLOOR_ANATOMY = ` to the line
// `}; // FLOOR_ANATOMY end` and evaluating that slice alone. The CSV keys each
// row by tab:part:field and keeps FLOOR_VIEWS' tab order and the declaration's
// part and field order. It carries no line numbers, so an unrelated edit to a
// tab leaves it alone.
// An entry's `models` and `outside` are read by view-models.mjs, not here.
// node/test/floor-anatomy.test.mjs holds the declaration to the code.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { writeCsv } from './registries-load.mjs';

export const FAB = 'lib/alpineComponents/fab.js';
export const OUT = 'docs/floor-anatomy.csv';
export const COLS = ['id', 'tab', 'label', 'template', 'pattern', 'departs', 'loaders', 'part', 'field', 'kind', 'from', 'key', 'note'];
export const KINDS = ['file', 'endpoint', 'browser', 'derived'];

// The floor's code: fab.js, then each file its FLOOR_PARTS and FAB_KITS tables
// name and the view fab-floor.js mounts as the Traffic tab, so a check that looks for a tab's template or loader finds it wherever
// the tab lives.
export function floorPartFiles(src) {
  const a = src.indexOf('const FLOOR_PARTS = {');
  if (a < 0) return [];
  const b = src.indexOf('\n};', a);
  return [...src.slice(a, b).matchAll(/file:\s*'([^']+)'/g)].map(m => 'lib/' + m[1]);
}
export const fabKitFiles = (src) => [...src.matchAll(/path: '(kits\/fab-[\w-]+\.js)'/g)].map(m => 'lib/' + m[1]);
export function floorFiles(root = repoRoot) {
  const src = readFileSync(path.join(root, FAB), 'utf8');
  return [FAB, ...floorPartFiles(src), ...fabKitFiles(src), 'lib/alpineComponents/traffic-view.js'];
}
export const floorSource = (root = repoRoot) => floorFiles(root).map(f => readFileSync(path.join(root, f), 'utf8')).join('\n');

const START = 'const FLOOR_ANATOMY = ';
const END = '}; // FLOOR_ANATOMY end';

// FLOOR_VIEWS' keys and labels, in order, read off their rows.
export function floorViews(src) {
  const a = src.indexOf('const FLOOR_VIEWS = [');
  if (a < 0) throw new Error('FLOOR_VIEWS not found in ' + FAB);
  const b = src.indexOf('\n];', a);
  return [...src.slice(a, b).matchAll(/\{\s*key:\s*'([\w-]+)',\s*label:\s*'([^']+)'/g)].map(m => ({ key: m[1], label: m[2] }));
}

// Every file's FLOOR_ANATOMY in one object. Two files declaring one tab throw.
export function readDeclaration(src) {
  const out = {};
  for (let a = src.indexOf(START); a >= 0; a = src.indexOf(START, a + 1)) {
    const b = src.indexOf('\n' + END, a);
    if (b < 0) throw new Error('a FLOOR_ANATOMY has no `' + END + '` line');
    // eslint-disable-next-line no-new-func
    const decl = new Function('return (' + src.slice(a + START.length, b + 2) + ')')();
    for (const k of Object.keys(decl)) if (out[k]) throw new Error('two files declare the ' + k + ' tab in FLOOR_ANATOMY');
    Object.assign(out, decl);
  }
  if (!Object.keys(out).length) throw new Error('FLOOR_ANATOMY not found in ' + FAB + ' or the files it names');
  return out;
}

export function deriveRows(root = repoRoot) {
  const src = floorSource(root);
  const views = floorViews(src), decl = readDeclaration(src), rows = [];
  for (const v of views) {
    const d = decl[v.key];
    if (!d) continue;
    const base = { tab: v.key, label: v.label, template: d.template, pattern: d.pattern, departs: d.departs || '', loaders: (d.loaders || []).join(';') };
    for (const p of d.parts || [])
      for (const f of p.fields || [])
        rows.push({ id: v.key + ':' + p.part + ':' + f.field, ...base, part: p.part, field: f.field, kind: f.kind, from: f.from, key: f.key || '', note: f.note || '' });
  }
  return rows;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const file = path.join(repoRoot, OUT);
  const rows = deriveRows();
  const bytes = writeCsv(rows, COLS);
  if (process.argv.includes('--check')) {
    let current = null;
    try { current = readFileSync(file, 'utf8'); } catch { /* absent counts as stale */ }
    if (current !== bytes) { console.error(OUT + ' is behind ' + FAB + '; run: npm run floor-anatomy'); process.exit(1); }
    process.exit(0);
  }
  writeFileSync(file, bytes);
  console.log(`floor-anatomy: ${new Set(rows.map(r => r.tab)).size} tabs, ${rows.length} fields, ${new Set(rows.filter(r => r.kind !== 'derived').map(r => r.kind + ':' + r.from)).size} sources`);
}
