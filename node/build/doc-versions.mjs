#!/usr/bin/env node
// docs/doc-versions.csv: a version 1 row for each document docs/portable.csv
// has newly indexed, so a commit that adds a skill, an agent or a document
// does not have to. Every later row is doc-hold.py apply's. A row whose
// document is gone or renamed is left for the author, since only they know
// which it was; node/test/doc-versions.test.mjs names it.
//
// --check writes nothing and fails where a document has no row.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, writeCsv } from './registries-load.mjs';

const FILE = path.join(repoRoot, 'docs/doc-versions.csv');
const COLS = ['document', 'version', 'date', 'propositions'];
const read = (p) => parseCsv(readFileSync(path.join(repoRoot, p), 'utf8'));

/** The documents that have versions: each skill, agent and Markdown document
 *  docs/portable.csv lists by its own path. */
export const indexed = () => read('docs/portable.csv')
  .filter((r) => ['skill', 'agent', 'doc'].includes(r.kind) && r.path.endsWith('.md')).map((r) => r.path);

/** `rows` with a version 1 row, dated `date`, for each document lacking one:
 *  after the last row that sorts before it, so documents' runs stay whole. */
export function started(rows, documents, date) {
  const out = [...rows];
  for (const document of documents) {
    if (out.some((r) => r.document === document)) continue;
    const at = out.findLastIndex((r) => r.document < document) + 1;
    out.splice(at, 0, { document, version: '1', date, propositions: '' });
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const rows = read('docs/doc-versions.csv');
  const next = started(rows, indexed(), new Date().toISOString().slice(0, 10));
  const added = next.filter((r) => !rows.includes(r)).map((r) => r.document);
  if (added.length && process.argv.includes('--check')) {
    console.error(`docs/doc-versions.csv has no row for ${added.join(', ')}; run npm run doc-versions`);
    process.exit(1);
  }
  if (added.length) writeFileSync(FILE, writeCsv(next, COLS));
  console.log(added.length ? `doc-versions: version 1 for ${added.join(', ')}` : 'doc-versions: every indexed document has a row');
}
