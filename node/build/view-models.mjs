#!/usr/bin/env node
// view-models.mjs: docs/view-models.csv, the declared data model of each app
// view (inquiry view-data-model-7zlexc in web-tools-private): one row per view
// and source, with what one row of the view is and what identifies it.
//
//   node node/build/view-models.mjs           -> docs/view-models.csv, dist/view-models.json
//   node node/build/view-models.mjs --check   -> exit 1 if either is stale
//
// dist/view-models.json is the same declarations keyed by view id, without the
// notes, for the page to read: build-app.mjs and build-lib.mjs leave the
// literals out of the bundles (stripModels), so a page that boots from a
// bundle parses none of them, and the FAB's About tab fetches this one file
// the first time it opens on a view that holds no model.
//
// The source is each view's own declaration, written beside its code where the
// view calls declareView (lib/kits/view-declarations.js):
//
//   window.__shell?.declareView?.('tasks', { model: /* view-model */ {
//     row: 'One tracker task.', key: 'tracker and task id',
//     sources: [{ source: 'owner/repo:path', kind: 'file', role: 'base' }],
//   } /* /view-model */ });
//
// The literal between the two comments is strings, arrays and objects only,
// and is read here by evaluating that slice alone, as floor-anatomy.mjs reads
// FLOOR_ANATOMY. The view's id is the first argument of the call the literal
// sits in. A view whose row differs by tab declares `tabs`, and each tab is a
// view here, written route/tab. Rows keep docs/app-routes.csv's route order,
// then the declaration's tab and source order, and carry no line numbers, so
// an unrelated edit to a view's file leaves the CSV alone.
// node/test/view-models.test.mjs holds the declarations to the code.

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { writeCsv, parseCsv } from './registries-load.mjs';

export const OUT = 'docs/view-models.csv';
export const ROUTES = 'docs/app-routes.csv';
export const JSON_OUT = 'dist/view-models.json';
export const COLS = ['view', 'row', 'key', 'source', 'kind', 'role', 'on', 'cache', 'note', 'file'];
export const KINDS = ['file', 'endpoint', 'browser'];
export const ROLES = ['base', 'joined'];

const OPEN = '/* view-model */', CLOSE = '/* /view-model */';
// A file's text without its view-model literals. A declaration names the
// paths a view reads, so a scan for read sites (code-map.mjs, cache-readers.mjs,
// the check in view-models.test.mjs) drops the literals first, or the
// declaration would count as the read it describes.
export const stripModels = (src) => {
  let out = '', at = 0;
  for (let a = src.indexOf('model: ' + OPEN); a >= 0; a = src.indexOf('model: ' + OPEN, at)) {
    const b = src.indexOf(CLOSE, a);
    if (b < 0) break;
    out += src.slice(at, a) + 'model: {}';
    at = b + CLOSE.length;
  }
  return out + src.slice(at);
};
const CALL = /declareView\?\.\(\s*'([\w-]+)'\s*,\s*\{\s*model:\s*$/;

const walk = (root, dir) => readdirSync(path.join(root, dir)).flatMap(n => {
  const rel = dir + '/' + n;
  return statSync(path.join(root, rel)).isDirectory() ? (n === 'demos' ? [] : walk(root, rel)) : [rel];
});
// The files a view's code lives in: the shell and every lib file.
export const viewFiles = (root = repoRoot) => ['app/index.html', ...walk(root, 'lib').filter(f => f.endsWith('.js')).sort()];

// Every declaration in one file's text: { id, file, default, tabs: [{ tab, label, row, key, sources }] }.
export function readDeclarations(src, file) {
  const out = [];
  for (let a = src.indexOf(OPEN); a >= 0; a = src.indexOf(OPEN, a + 1)) {
    // A comment that names the markers is no declaration.
    if (/^\s*(\/\/|\*)/.test(src.slice(src.lastIndexOf('\n', a) + 1, a))) continue;
    const b = src.indexOf(CLOSE, a);
    if (b < 0) throw new Error(`${file}: a ${OPEN} has no ${CLOSE}`);
    const head = src.slice(Math.max(0, a - 200), a).match(CALL);
    if (!head) throw new Error(`${file}: a view-model literal does not follow declareView?.('<id>', { model:`);
    let m;
    // eslint-disable-next-line no-new-func
    try { m = new Function('return (' + src.slice(a + OPEN.length, b) + ')')(); }
    catch (e) { throw new Error(`${file}: the model of ${head[1]} is not a plain literal (${e.message})`); }
    out.push({ id: head[1], file, default: Array.isArray(m.tabs) ? m.default : undefined, tabs: Array.isArray(m.tabs) ? m.tabs : [{ tab: '', ...m }] });
  }
  return out;
}

export function declarations(root = repoRoot) {
  return viewFiles(root).flatMap(f => {
    const src = readFileSync(path.join(root, f), 'utf8');
    return src.includes(OPEN) ? readDeclarations(src, f) : [];
  });
}

// The app's view ids in route order. A route's id is the ?view= value of its
// address (docs/app-routes.csv keys the Content view `tools` and the Context
// view `docs`; on screen they are `content` and `context`), else its key.
export function routeIds(root = repoRoot) {
  return parseCsv(readFileSync(path.join(root, ROUTES), 'utf8')).map(r => ({
    key: r.key, id: r.key,
    files: String(r.files || '').split(';').map(x => x.trim()).filter(Boolean),
  }));
}

export function deriveRows(root = repoRoot) {
  const order = routeIds(root).map(r => r.id);
  const at = (id) => { const i = order.indexOf(id); return i < 0 ? order.length : i; };
  const decls = declarations(root).sort((a, b) => at(a.id) - at(b.id) || a.id.localeCompare(b.id));
  const rows = [];
  for (const d of decls)
    for (const t of d.tabs) {
      const view = d.id + (t.tab ? '/' + t.tab : '');
      for (const s of t.sources || [])
        rows.push({ view, row: t.row || '', key: t.key || '', source: s.source, kind: s.kind || '',
          role: s.role || '', on: s.on || '', cache: s.cache || '', note: s.note || '', file: d.file });
    }
  return rows;
}

// dist/view-models.json: { <view id>: { default?, tabs: [{ tab, label?, row, key, sources }] } },
// each source as { source, kind, role, on?, cache? }.
export function deriveJson(root = repoRoot) {
  const out = {};
  for (const d of declarations(root).sort((a, b) => a.id.localeCompare(b.id))) {
    out[d.id] = {
      ...(d.default == null ? {} : { default: String(d.default) }),
      tabs: d.tabs.map(t => ({
        tab: t.tab || '', ...(t.label ? { label: t.label } : {}), row: t.row || '', key: t.key || '',
        sources: (t.sources || []).map(s => ({ source: s.source, kind: s.kind, role: s.role,
          ...(s.on ? { on: s.on } : {}), ...(s.cache ? { cache: s.cache } : {}) })),
      })),
    };
  }
  return JSON.stringify(out) + '\n';
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const rows = deriveRows();
  const want = [[OUT, writeCsv(rows, COLS)], [JSON_OUT, deriveJson()]];
  if (process.argv.includes('--check')) {
    for (const [rel, bytes] of want) {
      let current = null;
      try { current = readFileSync(path.join(repoRoot, rel), 'utf8'); } catch { /* absent counts as stale */ }
      if (current !== bytes) { console.error(rel + ' is behind the views\' declarations; run: npm run view-models'); process.exit(1); }
    }
    process.exit(0);
  }
  for (const [rel, bytes] of want) writeFileSync(path.join(repoRoot, rel), bytes);
  console.log(`view-models: ${new Set(rows.map(r => r.view)).size} views, ${rows.length} sources`);
}
