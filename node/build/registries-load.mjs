// The registry pair, read from CSV.
//
// docs/registries.csv is one row per registry; docs/properties.csv is one row
// per column of one registry. They were a single docs/properties.json until
// 2026-08-16, whose two tables plus a 544-word prose note lived in one file.
// CSV is the format because it cannot hold two tables: that is what makes "a
// registry is a file" true by construction rather than by convention, and it is
// what retired `carrier`, `rows` and `format` in one move.
//
// `path` replaces all three, and it is now a plain file path. It briefly also
// took a `#fragment` naming the key that held the rows, which every JSON
// registry needed and thirteen of twenty-one carried; that was `rows`' old job
// under a new name. It went when the last JSON registry became a CSV on
// 2026-08-18, because a CSV's file IS its table. `file` survives as an alias of
// `path` so consumers written against the split still read.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';   // not the test bootstrap: that one needs jsdom
import { loadKit } from './kit-shim.mjs';

// The parse is lib/kits/csv.js's, the one the Map's Registries tab runs, read
// through the kit shim so the commit hook and the browser cannot disagree about
// a registry. This file carried its own copy, byte for byte, until 2026-10-24.
// Comma-separated, double-quote quoting with "" escapes, one record per line:
// the registries' prose is single-line by construction.
const { Csv } = loadKit(repoRoot, 'lib/kits/csv.js');
export const parseCsvLine = Csv.parseLine;
// Header-driven, so a column reorder cannot silently shift meanings.
export const parseCsv = Csv.rows;

// A blank cell means NOT ASSERTED. Where a property has to tell "checked, and
// the answer is none" from "not checked", its value domain carries an explicit
// token (`gate` uses `none`), so no column here rests on empty-string versus
// null. That rule is why these splits are safe.
const list = Csv.list;

export function loadRegistries(root = repoRoot) {
  const read = (f) => parseCsv(readFileSync(path.join(root, 'docs', f), 'utf8'));
  const registries = read('registries.csv').map(r => ({
    ...r,
    // `file` is `path`. Kept as its own key because a consumer asking "which
    // file is this?" should not have to know whether the syntax ever grew
    // anything after the path.
    file: r.path,
    renders_in: list(r.renders_in),
  }));
  const properties = read('properties.csv').map(p => ({
    ...p,
    values: p.values ? list(p.values) : null,
  }));
  return { registries, properties };
}

// Serialize back, quoting only what needs it. Column order is passed in rather
// than taken from the rows, so a restamp cannot reorder the file.
// A list rides in one cell, semicolon separated. Values can contain semicolons
// (an assertion name did, and split it in half), so the delimiter is escaped on
// the way out and honoured on the way back. Backslash escapes itself. Csv's too.
export const joinList = Csv.join;
export const splitList = Csv.split;

// A table's rows, to change and write back with `cols`. writeCsv writes those
// columns alone, so a column the caller does not know would go with its cells:
// this refuses the table instead.
export function readToRewrite(file, cols) {
  const text = readFileSync(file, 'utf8');
  const more = parseCsvLine(text.split(/\r?\n/, 1)[0]).filter(c => !cols.includes(c));
  if (more.length) throw new Error(`${path.relative(repoRoot, file)} has the column ${more.join(', ')}, which this script would drop; add it to the script's list`);
  return parseCsv(text);
}

export function writeCsv(rows, cols) {
  return [cols, ...rows.map(r => cols.map(c => Array.isArray(r[c]) ? joinList(r[c]) : r[c]))].map(Csv.line).join('\n') + '\n';
}

// The column order registries-reach writes the file back in. It is a SCHEMA,
// not a formatting preference: a column missing from this list is dropped on
// the next restamp, silently, because the writer emits exactly these. That is
// how the 2026-08-18 kind/membership split was reverted by a commit hook an
// hour after it landed and a green suite: the test ran before the hook, the
// hook rewrote the file from a stale list, and nothing re-ran. Change this list
// in the same commit as any column change to docs/registries.csv.
export const REGISTRY_COLS = ['id','path','key','identity','membership','inherits','target','scope',
                              'span','fields','gate','key_primitive','title','gloss','layer','renders_in'];
