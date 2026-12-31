#!/usr/bin/env node
// skills/peeves/peeves.csv, written from lists/peeves.json.
//
// lists/peeves.json is authoritative, a file in the Lists view's shape
// (lib/kits/lists.js). Each item becomes one row in list order, for the Map
// view, the peeves critic and the scripts that read the list. An item's `text`
// is the row's name and its `note` the peeve; look_for, owner, area, detector
// and sessions carry over under their own names.
//
// It refuses an item missing a required field, a field that spans lines, and
// an id two items claim.
//
// --check compares bytes and writes nothing, which is what
// derived-artifacts.test.mjs runs.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { writeCsv } from './registries-load.mjs';
import { behind } from './commit-rules.mjs';

const SOURCE = 'lists/peeves.json';
const TARGET = 'skills/peeves/peeves.csv';
const COLS = ['id', 'name', 'area', 'peeve', 'look_for', 'owner', 'detector', 'sessions'];
const FIELD = { name: 'text', peeve: 'note' };
const REQUIRED = ['id', 'name', 'peeve', 'look_for', 'area', 'detector', 'sessions'];

export function rows(doc) {
  const seen = new Set();
  return doc.items.map(it => {
    const row = Object.fromEntries(COLS.map(c => {
      const v = it[FIELD[c] || c];
      return [c, v === undefined || v === null ? '' : String(v).trim()];
    }));
    for (const c of REQUIRED) if (!row[c]) throw new Error(`${SOURCE}: ${row.id || 'an item'} has no ${FIELD[c] || c}`);
    if (!/^[a-z][a-z0-9-]*$/.test(row.id)) throw new Error(`${SOURCE}: "${row.id}" is not a lowercase slug id`);
    for (const c of COLS) if (row[c].includes('\n')) throw new Error(`${SOURCE}: ${row.id} has a ${FIELD[c] || c} broken across lines`);
    if (seen.has(row.id)) throw new Error(`${SOURCE}: ${row.id} is claimed by two items`);
    seen.add(row.id);
    return row;
  });
}

const list = rows(JSON.parse(readFileSync(path.join(repoRoot, SOURCE), 'utf8')));
const text = writeCsv(list, COLS);
const file = path.join(repoRoot, TARGET);
let current = null;
try { current = readFileSync(file, 'utf8'); } catch { /* not written yet */ }

if (process.argv.includes('--check')) {
  if (current !== text) {
    console.error(behind(TARGET));
    process.exit(1);
  }
  process.exit(0);
}
if (current !== text) writeFileSync(file, text);
console.log(`peeves-csv: ${list.length} rows from ${SOURCE}`);
