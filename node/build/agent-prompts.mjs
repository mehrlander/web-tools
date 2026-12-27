#!/usr/bin/env node
// The prompts the app writes for an agent: the rows of
// lib/kits/agent-prompts-strings.csv, written into each file that sends them.
//
// A copy on an iPhone has to reach the clipboard inside the tap, so its words
// are in memory before the tap. A kit of their own would put one more request
// on every page that loads kits one at a time. So each file holds the rows it
// asks for, between marker comments, and they arrive with the file by whichever
// route it comes: a pre-build, gh.load, or either at another ref.
//
//   // <agent-prompts from lib/kits/agent-prompts-strings.csv>
//   const wording = (key, blanks) => …
//   // </agent-prompts>
//
//   wording('patch_reply')
//   wording('dictate_json', { path, repo })     a blank in braces is filled
//
// A row is written where the file says wording('<key>', so a key is always
// spelled out. The files are the outputs of the agent-prompts rule in
// docs/commit-rules.csv. --check compares and writes nothing.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isMain, repoRoot } from '../repo-root.mjs';
import { readRules } from './commit-rules.mjs';
import { parseCsv } from './registries-load.mjs';

export const TABLE = 'lib/kits/agent-prompts-strings.csv';
const OPEN = `// <agent-prompts from ${TABLE}>`, CLOSE = '// </agent-prompts>';
const REGION = new RegExp(`^( *)${OPEN}\n(?:.*\n)*?\\1${CLOSE}$`, 'gm');

export const targets = (root = repoRoot) => readRules(root).find(r => r.rule === 'agent-prompts').outputs;

// `text`, the file `file`, with its region written from `rows`.
export function render(file, text, rows) {
  const regions = [...text.matchAll(REGION)];
  if (regions.length !== 1) throw new Error(`agent-prompts: ${file} has ${regions.length} regions between "${OPEN}" and "${CLOSE}", not one`);
  const keys = new Set([...text.matchAll(/\bwording\('(\w+)'/g)].map(m => m[1]));
  const lines = rows.filter(r => keys.delete(r.key)).map(r => `  ${r.key}: ${JSON.stringify(r.text)},`);
  if (keys.size) throw new Error(`agent-prompts: ${file} asks for ${[...keys].join(', ')}, which ${TABLE} has no row for`);
  const pad = regions[0][1];
  return text.replace(REGION, () => [OPEN, 'const wording = (key, blanks) => ({', ...lines,
    '})[key].replace(/\\{(\\w+)\\}/g, (_, name) => blanks[name]);', CLOSE].map(l => pad + l).join('\n'));
}

if (isMain(import.meta.url)) {
  const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
  const rows = parseCsv(read(TABLE));
  const behind = targets().map(file => ({ file, was: read(file) })).map(t => ({ ...t, now: render(t.file, t.was, rows) })).filter(t => t.was !== t.now);
  if (process.argv.includes('--check')) {
    if (behind.length) {
      console.error(`${behind.map(t => t.file).join(', ')} is behind ${TABLE}. Run npm run agent-prompts and commit the result.`);
      process.exit(1);
    }
  } else {
    for (const t of behind) writeFileSync(path.join(repoRoot, t.file), t.now);
    console.log(`agent-prompts: wrote ${behind.length} of ${targets().length} files`);
  }
}
