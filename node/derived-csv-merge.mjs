#!/usr/bin/env node
// node/derived-csv-merge.mjs: a git merge driver for the registries a person
// writes rows in, so two branches that each add a row beside the other's join.
//
//   node node/derived-csv-merge.mjs <base> <ours> <theirs> <path>
//
// Git calls it with %O %A %B %P and reads the result back out of <ours>. Exit 0
// means resolved; any other exit is a conflict, which is this file's answer to
// everything it does not fully understand. Git then keeps <ours> as the driver
// left it, so a refusal first writes both sides and the conflict markers there.
//
// Rows are matched on the key column docs/registries.csv declares, and each
// side's new rows are kept. A cell is merged three ways: one side changed it,
// that side wins; both changed it the same way, fine; both changed it
// differently, CONFLICT, because that is a person's sentence and no rule here
// can pick. The driver never takes a side whole, which would drop the other
// side's rows.
//
// The computed columns of docs/docs.csv, docs/harness.csv and
// docs/registries.csv are written on main only (docs/commit-rules.csv), so a
// branch leaves them alone and main's values win by the same rule.
//
// It is registered per clone by `npm run setup`, because a merge driver lives
// in git config and config is not cloned. GitHub runs no driver. Without it a
// merge reports an ordinary conflict, resolved by hand.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseCsv, writeCsv } from './build/registries-load.mjs';
import { repoRoot } from './repo-root.mjs';

const [basePath, oursPath, theirsPath, filePath] = process.argv.slice(2);

// Exit 1 is not a failure of this script, it is its considered answer: hand the
// file back to git as a normal conflict. Every unknown shape lands here.
const bail = (why) => {
  if (theirsPath) {
    const ours = readFileSync(oursPath);
    const mark = () => spawnSync('git', ['merge-file', '-L', 'ours', '-L', 'base', '-L', 'theirs', oursPath, basePath, theirsPath]).status;
    // The lines can join where the rows cannot: a key each side added in its own
    // place. With an empty base, git's own temporary file, they conflict.
    if (mark() === 0) { writeFileSync(oursPath, ours); writeFileSync(basePath, ''); mark(); }
  }
  console.error(`derived-csv-merge: ${why}; leaving a normal conflict`);
  process.exit(1);
};
process.on('uncaughtException', (e) => bail(e.message));

if (!basePath || !oursPath || !theirsPath || !filePath) bail('expected <base> <ours> <theirs> <path>');

// Which registry is this, and what does it declare?
const registries = parseCsv(readFileSync(path.join(repoRoot, 'docs/registries.csv'), 'utf8'));

const norm = (p) => String(p).replace(/\\/g, '/');
const registry = registries.find(r => norm(r.path) === norm(filePath));
if (!registry) bail(`${filePath} is not a registry in docs/registries.csv`);

// A composite key is declared as "a+b", which is exactly how the registry rows
// spell it (themes is a+b, tracker-tags is task+tag).
const keyCols = String(registry.key || '').split('+').map(s => s.trim()).filter(Boolean);
if (!keyCols.length) bail(`registry ${registry.id} declares no key`);

const read = (p) => {
  const text = readFileSync(p, 'utf8');
  const rows = parseCsv(text);
  const header = String(text.split(/\r?\n/)[0] || '').trim();
  return { rows, header, cols: header ? header.split(',').map(c => c.replace(/^"|"$/g, '')) : [] };
};

const base = read(basePath), ours = read(oursPath), theirs = read(theirsPath);

// A schema change is a person's decision and REGISTRY_COLS warns what a silent
// one costs, so the driver refuses rather than picking a header.
if (ours.header !== theirs.header) bail('the two sides disagree on the header');
const cols = ours.cols;
if (!keyCols.every(k => cols.includes(k))) bail(`the key ${registry.key} is not in the header`);

const keyOf = (row) => keyCols.map(k => row[k] ?? '').join('');

const index = (side) => {
  const m = new Map();
  for (const row of side.rows) {
    const k = keyOf(row);
    // A duplicate key means the declared key does not identify a row, so the
    // whole row-merge below rests on nothing. Refuse.
    if (m.has(k)) return null;
    m.set(k, row);
  }
  return m;
};

const B = index(base), O = index(ours), T = index(theirs);
if (!B || !O || !T) bail(`the declared key ${registry.key} is not unique in one of the three sides`);

const conflicts = [];

// One cell, three ways.
function mergeCell(col, key, b, o, t) {
  if (o === t) return o;
  if (b === o) return t;
  if (b === t) return o;
  conflicts.push(`${key.replace(//g, '+')} / ${col}`);
  return o;
}

const keys = [...new Set([...O.keys(), ...T.keys(), ...B.keys()])];
const merged = [];
for (const k of keys) {
  const b = B.get(k), o = O.get(k), t = T.get(k);
  // Deleted on one side, untouched on the other: honour the deletion. Deleted
  // on one side and edited on the other is a real disagreement.
  if (!o && !t) continue;
  if (!o) { if (b && JSON.stringify(b) !== JSON.stringify(t)) conflicts.push(`${k} (deleted here, edited there)`); else if (!b) merged.push(t); continue; }
  if (!t) { if (b && JSON.stringify(b) !== JSON.stringify(o)) conflicts.push(`${k} (edited here, deleted there)`); else if (!b) merged.push(o); continue; }
  merged.push(Object.fromEntries(cols.map(c => [c, mergeCell(c, k, b?.[c] ?? '', o[c] ?? '', t[c] ?? '')])));
}

if (conflicts.length) bail(`${conflicts.length} cell(s) changed on both sides: ${conflicts.slice(0, 5).join(', ')}`);

// Row order merges three ways, like a cell. Not every attributed file is
// re-sorted by a deriver (docs/docs.csv keeps its rows where they stand), so an
// order neither side chose would ride into the next pull request. The side that
// changed the base's order leads, ours when both did; each row only the other
// side has goes after the row that precedes it there.
const byKey = new Map(merged.map(r => [keyOf(r), r]));
const seq = (side) => side.rows.map(keyOf).filter(k => byKey.has(k));
const sameOrder = (a, b) => {
  const inA = new Set(a), inB = new Set(b);
  return a.filter(k => inB.has(k)).join('\0') === b.filter(k => inA.has(k)).join('\0');
};
const [lead, other] = sameOrder(seq(ours), base.rows.map(keyOf)) ? [theirs, ours] : [ours, theirs];
const ordered = seq(lead).map(k => byKey.get(k));
const placed = new Set(seq(lead));
let prev = null;
for (const k of seq(other)) {
  if (!placed.has(k)) {
    ordered.splice(prev === null ? 0 : ordered.findIndex(r => keyOf(r) === prev) + 1, 0, byKey.get(k));
    placed.add(k);
  }
  prev = k;
}

writeFileSync(oursPath, writeCsv(ordered, cols));
console.error(`derived-csv-merge: ${filePath} resolved (${ordered.length} rows)`);
process.exit(0);
