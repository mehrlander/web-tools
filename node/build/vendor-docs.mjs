#!/usr/bin/env node
// The plugin's copies of the traveling docs, under skills/default/.
//
// docs/ is authoritative and these are copies by design: a session that
// installed the portable plugin has them on disk, so loading the conventions
// costs no fetch and works with the network down. The cost is the usual cost of
// a copy, and it has already been paid once (the copies drifted and were
// resynced by hand in 2b785b2).
//
// UNTIL 2026-09-11 NOTHING HELD THEM. Three places said otherwise: both
// surfacing rows in docs/docs.csv named "vendored copy byte-gated
// (portable-manifest.test.mjs)", node/README.md's refresh table listed a `cp`
// step, and portable-manifest.test.mjs itself carried a comment about the
// failure mode of an ungated copy directly above a test that checks link
// targets instead. The copies happened to be identical, which is the only
// reason the claim was never caught being false. Adding a third traveling doc
// (QUALIFIED-WRITING.md) is what made the gap worth closing rather than noting.
//
// It also writes skills/hooks/doc-versions.csv, the versions of each
// document in the default skill, from docs/doc-versions.csv. It sits beside the
// one hook that reads it, default-files-hint.py, and not in skills/default/,
// whose files that hook and the app compare to see whether the skill changed.
//
// --check compares bytes and writes nothing, which is what
// derived-artifacts.test.mjs runs.

import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { isMain, repoRoot } from '../repo-root.mjs';
import { parseCsv, writeCsv } from './registries-load.mjs';


// Every doc that ships inside the default skill. A doc added here must also be
// linked as an absolute hub URL unless its target travels too: the
// SHIPPED_TOGETHER check in portable-manifest.test.mjs holds that separately.
export const VENDORED = ['CONVERSATION.md', 'QUALIFIED-WRITING.md', 'WORKING-MANDATE.md'];

const at = (p) => path.join(repoRoot, p);
const VERSIONED = [...VENDORED.map((name) => `docs/${name}`), 'skills/default/SKILL.md', 'skills/documentation/SKILL.md'];

/** Every version of each document in the default skill, the last in force. Two
 *  branches that raise neighboring documents then merge without a conflict,
 *  which one row per document would give them. */
export const versions = (rows) => writeCsv(rows.filter((r) => VERSIONED.includes(r.document)), ['document', 'version']);

const COPIES = [
  ...VENDORED.map((name) => [`skills/default/${name}`, () => readFileSync(at(`docs/${name}`), 'utf8')]),
  ['skills/hooks/doc-versions.csv', () => versions(parseCsv(readFileSync(at('docs/doc-versions.csv'), 'utf8')))],
];

// Only as a script: a test imports VENDORED and versions, and must not repair
// the copies that another test is there to judge.
if (isMain(import.meta.url)) {
  const check = process.argv.includes('--check');
  const behind = [];

  for (const [copy, text] of COPIES) {
    const want = text();
    let have = null;
    try { have = readFileSync(at(copy), 'utf8'); } catch { /* not vendored yet */ }
    if (have === want) continue;
    if (check) { behind.push(copy); continue; }
    writeFileSync(at(copy), want);
  }

  if (check && behind.length) {
    console.error('vendored copies behind docs/: ' + behind.join(', ') +
      "\nrun 'npm run vendor-docs' and commit the result");
    process.exit(1);
  }
}
