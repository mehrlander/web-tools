#!/usr/bin/env node
// docs/doc-versions.csv: the rows a commit needs that no one has written.
//
//   - A version 1 row for each document docs/portable.csv has newly indexed.
//   - The next version, `propositions` blank, for each indexed document whose
//     words this commit changes. doc-hold.py apply has already written its row,
//     with the hold's id, and then nothing is added.
//
// The words are the staged ones, against HEAD's; in a merge, against each
// parent's too, so a document that equals either side's is not raised again.
// `git commit --amend` cannot be told from a new commit here, so an amendment
// that changes a document's words again raises it again.
// `git revert` runs no pre-commit hook; node/test/doc-versions.test.mjs finds
// the document it changes.
//
// A row whose document is gone or renamed is left for the author, since only
// they know which it was; node/test/doc-versions.test.mjs names it.
//
// --check writes nothing and fails where a document has no row. It does not
// ask for the next version, which is the commit's to add.

import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, writeCsv } from './registries-load.mjs';

const FILE = 'docs/doc-versions.csv';
const COLS = ['document', 'version', 'date', 'propositions'];
const read = (root, p) => parseCsv(readFileSync(path.join(root, p), 'utf8'));

/** The documents that have versions: each skill, agent and Markdown document
 *  docs/portable.csv lists by its own path. */
export const indexed = (root = repoRoot) => read(root, 'docs/portable.csv')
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

/** `rows` with the next version of each of `documents` whose words the pending
 *  commit changes. A row waiting for a document whose own change is left out of
 *  this commit is dropped, or it would land without its wording: the commit
 *  that takes the document gets the row. */
export function raised(rows, documents, date, root = repoRoot) {
  const git = (...a) => spawnSync('git', ['-C', root, ...a], { encoding: 'utf8', maxBuffer: 1 << 28 }).stdout || '';
  const words = (text) => text.split(/\s+/).filter(Boolean).join(' ');
  const at = (ref, d) => words(git('show', `${ref}:${d}`));
  // git merge runs pre-merge-commit before it writes MERGE_HEAD, and names the
  // commit it merges in the environment, as GITHEAD_<sha>.
  const parents = ['HEAD', ...new Set([git('rev-parse', '-q', '--verify', 'MERGE_HEAD').trim(),
    ...Object.keys(process.env).map((k) => k.match(/^GITHEAD_([0-9a-f]{40,})$/)?.[1])].filter(Boolean))];
  const landed = parents.map((p) => parseCsv(git('show', `${p}:${FILE}`)));
  const changed = new Set(git('diff', '--cached', '--name-only', '--no-renames', '-z', 'HEAD', '--').split('\0'));
  let out = [...rows];
  for (const d of documents) {
    const mine = out.filter((r) => r.document === d);
    const theirs = landed.map((t) => t.filter((r) => r.document === d)).sort((a, b) => b.length - a.length)[0];
    if (!theirs.length || (!changed.has(d) && mine.length <= theirs.length)) continue;
    const now = at('', d);
    if (!now) continue;
    const fresh = parents.every((p) => at(p, d) !== now);
    let next = mine;
    if (fresh && mine.length <= theirs.length) {
      const run = mine.length < theirs.length ? theirs : mine;
      next = [...run, { document: d, version: String(+run.at(-1).version + 1), date, propositions: '' }];
    } else if (!changed.has(d) && words(readFileSync(path.join(root, d), 'utf8')) !== now) next = theirs;
    if (next === mine) continue;
    const i = mine.length ? out.indexOf(mine[0]) : out.findLastIndex((r) => r.document < d) + 1;
    out = out.filter((r) => r.document !== d);
    out.splice(i, 0, ...next);
  }
  return out;
}

/** Write the rows the pending commit in `root` needs, and return them. */
export function update(root = repoRoot, date = new Date().toISOString().slice(0, 10)) {
  const rows = read(root, FILE), documents = indexed(root);
  const next = raised(started(rows, documents, date), documents, date, root);
  const text = writeCsv(next, COLS);
  if (text !== writeCsv(rows, COLS)) writeFileSync(path.join(root, FILE), text);
  return next.filter((r) => !rows.some((x) => x.document === r.document && x.version === r.version));
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  if (process.argv.includes('--check')) {
    const have = new Set(read(repoRoot, FILE).map((r) => r.document));
    const none = indexed().filter((d) => !have.has(d));
    if (none.length) {
      console.error(`${FILE} has no row for ${none.join(', ')}; run npm run doc-versions`);
      process.exit(1);
    }
  } else {
    const added = update();
    console.log(added.length ? `doc-versions: ${added.map((r) => `${r.document} version ${r.version}`).join(', ')}` : 'doc-versions: no row to add');
  }
}
