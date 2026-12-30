// npm test: the whole suite under `node --test`, with more test files running
// at once than the machine has cores.
//
// Many test files wait on git, Python or npm, and Node's default of one fewer
// than the cores leaves cores idle. On one 4-core Linux container the suite
// stopped getting faster at 6 files at once (the commit that added this has the
// figures). Nothing above 12 was measured, so the count is capped at 8.
// Arguments that start with -- are options and go before the suite's file glob,
// since node ignores an option such as --test-shard that follows a file. So does
// the value after an option written without =, as in --test-name-pattern adds. The
// rest are further file patterns and follow the glob.
// --part=I/N runs one of N parts, for N machines that share the suite. The parts
// are balanced by each file's time in data/tests/reach.json, and every file is in
// exactly one, since each machine works the same split out from the same commit.
// test:diff keeps its own fixed concurrency (run.mjs), which its cost records
// depend on.
import { spawnSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { parts, timed } from './quick.mjs';
import { testFiles } from './select.mjs';

export function splitArguments(args) {
  const isOption = args.map((a, i) => a.startsWith('--') || (i > 0 && /^--[^=]+$/.test(args[i - 1]) && !a.endsWith('.mjs')));
  return { options: args.filter((a, i) => isOption[i]), files: args.filter((a, i) => !isOption[i]) };
}

/** The files of part "I/N" of the suite. */
export function partFiles(part, root = repoRoot) {
  const [, i, n] = part.match(/^([1-9]\d*)\/([1-9]\d*)$/)?.map(Number) || [];
  if (!(i <= n)) throw new Error(`--part takes I/N, such as 1/8, and was given ${part}`);
  let rows = [];
  try { rows = JSON.parse(readFileSync(path.join(root, 'data/tests/reach.json'), 'utf8')).tests; }
  catch { console.error('npm test: data/tests/reach.json could not be read, so the parts are split by count and not by time.'); }
  return parts(timed(testFiles(root), rows), n)[i - 1].tests.map((t) => t.path);
}

if (realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const concurrency = Math.min(8, Math.max(2, Math.round(availableParallelism() * 1.5)));
  const args = process.argv.slice(2), part = args.find((a) => a.startsWith('--part='));
  const { options, files } = splitArguments(args.filter((a) => a !== part));
  const r = spawnSync(process.execPath, [
    '--require', path.join(repoRoot, 'node/test/runtime-command.cjs'),
    '--test', '--test-reporter=spec', `--test-concurrency=${concurrency}`,
    ...options, ...(part ? partFiles(part.slice(7)) : ['node/test/**/*.test.mjs']), ...files,
  ], { cwd: repoRoot, stdio: 'inherit', windowsHide: true });
  if (r.error) console.error(`npm test: ${r.error.message}`);
  if (r.signal) process.kill(process.pid, r.signal);
  process.exit(r.status ?? 1);
}
