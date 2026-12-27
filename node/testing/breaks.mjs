#!/usr/bin/env node
// npm run test:break: plant a break in product code, run the test that should
// see it, and say which cases did.
//
//   npm run test:break -- --test node/test/csv-kit.test.mjs --file lib/kits/csv.js \
//     --old 'rows.push(row)' --new ''
//   npm run test:break -- --list breaks.jsonl
//
// Each line of a list is one break: { "file", "old", "new", "test" }, and `case`
// where one case in particular should catch it. `old` must stand in the file
// exactly once.
//
// The test is run unbroken first, since one that already fails says nothing. The
// product file is written back after each run. It must hold no uncommitted
// change, so `git checkout` can restore it if the run is killed; a test under
// repair may be as edited as it likes.
//
// A break the test misses is what this is for, and one that keeps the file from
// loading proves nothing, so both make it exit 1.
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { repoRoot } from '../repo-root.mjs';

// The names of the cases that failed, and whether the file passed.
function runTest(root, test) {
  // Python knows its compiled copy of a file by size and second, so one kept from
  // a break would outlive a quick repair of the same length.
  const env = { ...process.env, PYTHONDONTWRITEBYTECODE: '1' };
  delete env.NODE_TEST_CONTEXT;   // so a test of this file can call it
  const r = spawnSync(process.execPath, ['--require', path.join(repoRoot, 'node/test/runtime-command.cjs'), '--test', '--test-reporter=tap', test],
    { cwd: root, env, encoding: 'utf8', timeout: 300000, maxBuffer: 1 << 28, windowsHide: true });
  const names = [...r.stdout.matchAll(/^\s*not ok \d+ - (.*?)(?: # .*)?$/gm)].map((m) => m[1].replace(/\\(.)/g, '$1'));
  // A file that cannot load fails under its own path, which is no case.
  return { ok: r.status === 0, cases: names.filter((n) => path.resolve(root, n) !== path.resolve(root, test)) };
}

// Each break with its `result`, one of RESULTS, and the cases that `caught` it.
export const RESULTS = { caught: 'caught', missed: 'MISSED', other: 'MISSED by the case named, caught by another', load: 'the file stopped running, so no case was tried' };
export function* plant(breaks, root = repoRoot) {
  const unbroken = new Map();
  for (const given of breaks) {
    const b = { ...given, new: given.new ?? '' }, git = (...args) => spawnSync('git', [...args, '--', b.file], { cwd: root, encoding: 'utf8' });
    const file = path.resolve(root, b.file), text = readFileSync(file, 'utf8'), found = text.split(b.old).length - 1;
    const state = git('status', '--porcelain'), kept = state.status === 0 && git('ls-files', '-z', '--error-unmatch').status === 0;
    if (!b.old || found !== 1) { yield { ...b, result: `the old text stands in ${b.file} ${b.old ? found : 0} times, not once`, caught: [] }; continue; }
    if (!kept) { yield { ...b, result: `git does not keep ${b.file}, so it could not be restored`, caught: [] }; continue; }
    if (state.stdout.trim()) { yield { ...b, result: `${b.file} has uncommitted changes`, caught: [] }; continue; }
    if (!unbroken.has(b.test)) unbroken.set(b.test, runTest(root, b.test).ok);
    if (!unbroken.get(b.test)) { yield { ...b, result: 'the test fails unbroken', caught: [] }; continue; }
    let run;
    writeFileSync(file, text.replace(b.old, () => b.new));
    try { run = runTest(root, b.test); } finally { writeFileSync(file, text); }
    const result = run.ok ? RESULTS.missed : !run.cases.length ? RESULTS.load
      : b.case && !run.cases.some((n) => n.includes(b.case)) ? RESULTS.other : RESULTS.caught;
    yield { ...b, result, caught: run.cases };
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values: v } = parseArgs({ options: { list: { type: 'string' }, test: { type: 'string' }, file: { type: 'string' },
    old: { type: 'string' }, new: { type: 'string' }, case: { type: 'string' } } });
  if (!v.list && !(v.test && v.file && v.old)) {
    console.error('usage: npm run test:break -- --test <test> --file <product file> --old <text> --new <text> [--case <name>]\n   or: npm run test:break -- --list <file.jsonl>');
    process.exit(2);
  }
  const breaks = v.list ? readFileSync(v.list, 'utf8').split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)) : [v];
  const clip = (s) => { const one = String(s).replace(/\s+/g, ' ').trim(); return one.length > 70 ? one.slice(0, 69) + '…' : one || '(nothing)'; };
  let caught = 0;
  for (const b of plant(breaks)) {
    if (b.result === RESULTS.caught) caught++;
    console.log(`${b.file}: ${clip(b.old)} -> ${clip(b.new)}\n  ${b.test}: ${b.result}`);
    for (const name of b.caught) console.log('    ' + name);
  }
  console.log(`${caught} of ${breaks.length} caught`);
  process.exitCode = caught === breaks.length ? 0 : 1;
}
