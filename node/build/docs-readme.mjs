#!/usr/bin/env node
// Regenerate docs/README.md from docs/docs.csv, the documentation registry.
//
//   node node/build/docs-readme.mjs
//
// The README used to be hand-kept and indexed well under half the folder; the
// registry's registry is complete by construction (docs-registry.test.mjs), so
// the index is now a projection of it. Subjects, statuses, and maintenance
// live in the registry: edit docs/docs.csv, never this file's output. Which
// docs are records is not a registry column: .gitattributes owns it as
// edit=write-once, read here through `git check-attr`.

import { readFile, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { parseCsv } from './registries-load.mjs';
import { repoRoot } from '../repo-root.mjs';

const REG_PATH = path.join(repoRoot, 'docs', 'docs.csv');
const OUT_PATH = path.join(repoRoot, 'docs', 'README.md');

// Group order: the root first, then subfolders alphabetically; within a group
// the registry's own row order holds, so curation stays in one place.
function groups(documents) {
  const byDir = new Map();
  for (const d of documents) {
    const rel = d.path.replace(/^docs\//, '');
    const dir = rel.includes('/') ? rel.slice(0, rel.lastIndexOf('/')) : '.';
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(d);
  }
  return [...byDir.entries()]
    .sort(([a], [b]) => a === '.' ? -1 : b === '.' ? 1 : a.localeCompare(b));
}

// The registered paths .gitattributes holds write-once: the records.
function writeOnce(paths) {
  const out = execFileSync('git', ['check-attr', '--stdin', '-z', 'edit'],
    { cwd: repoRoot, input: paths.join('\0') }).toString().split('\0');
  const found = new Set();
  for (let i = 0; i + 2 < out.length; i += 3) if (out[i + 2] === 'write-once') found.add(out[i]);
  return found;
}

// The tracked files under docs/ the registry leaves out, as their extensions.
function unlisted(paths) {
  const have = new Set([...paths, 'docs/README.md']), exts = new Set();
  for (const p of execFileSync('git', ['ls-files', '-z', 'docs'], { cwd: repoRoot }).toString().split('\0')) {
    if (p && !have.has(p)) exts.add(path.extname(p) || path.basename(p));
  }
  return [...exts].sort();
}

function render(reg) {
  const lines = [];
  lines.push('# docs');
  lines.push('');
  lines.push('<!-- GENERATED from docs/docs.csv by node/build/docs-readme.mjs; do not hand-edit. -->');
  lines.push('');
  const about = [];
  about.push('Reference docs that don\'t belong at the repo root. This index is generated from [`docs.csv`](docs.csv), the documentation registry, '
    + 'which also renders live in [the Web Tools app\'s Context view, Documents](https://mehrlander.github.io/web-tools/app/?view=docs&held=all&in=mehrlander/web-tools). '
    + 'A **record** (`edit=write-once` in `.gitattributes`) preserves a moment and is not edited once on main: a note corrects it; '
    + 'a **measured** doc carries dated observations and is corrected by re-probing; everything else is living and must stay correct.');
  about.push('');
  const records = writeOnce(reg.documents.map(d => d.path));
  // A record is not expected to be pointed at, so it is counted and not marked.
  const kept = reg.documents.filter(d => d.reach === 'orphan' && records.has(d.path)).length;
  const reach = {};
  for (const d of reg.documents) reach[d.reach] = (reach[d.reach] || 0) + 1;
  about.push('**Reach** (derived by `node/build/docs-reach.mjs`):');
  about.push(`${reg.documents.length} files, each counted once, under the strongest channel that reaches it:`);
  about.push(`${reach.injected || 0} arrive in every session's context, ${reach.project || 0} are named by a document sessions load,`);
  about.push(`${reach.skill || 0} by a skill, ${reach.app || 0} by a page or component. None of those names the remaining ${reach.orphan || 0}:`);
  about.push(`${kept} records, and ${(reach.orphan || 0) - kept} marked *(orphan)* above. Other documents here may name them.`);
  const left = unlisted(reg.documents.map(d => d.path));
  if (left.length) about.push(`Files of these types are not listed: ${left.join(', ')}.`);
  about.push('');
  for (const [dir, docs] of groups(reg.documents)) {
    lines.push(dir === '.' ? '## docs/' : `## docs/${dir}/`);
    lines.push('');
    for (const d of docs) {
      const rel = d.path.replace(/^docs\//, '');
      const name = rel.slice(rel.lastIndexOf('/') + 1);
      const marks = [];
      const status = records.has(d.path) ? 'record' : d.status;
      if (status && status !== 'living') marks.push(status);
      if (d.reach === 'orphan' && !records.has(d.path)) marks.push('orphan');
      const tag = marks.length ? ` *(${marks.join(', ')})*` : '';
      lines.push(`- [\`${name}\`](${rel})${tag}: ${d.subject}`);
    }
    lines.push('');
  }
  // The list first: it is what the page is opened for.
  return lines.concat(about).join('\n');
}

const reg = { documents: parseCsv(await readFile(REG_PATH, 'utf8')) };
const want = render(reg);

await writeFile(OUT_PATH, want);
console.log('wrote docs/README.md');
