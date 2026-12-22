// npm test: the whole suite under `node --test`, with more test files running
// at once than the machine has cores.
//
// Many test files wait on git, Python or npm, and Node's default of one fewer
// than the cores leaves cores idle. On one 4-core Linux container the suite
// stopped getting faster at 6 files at once (the commit that added this has the
// figures). Nothing above 12 was measured, so the count is capped at 8.
// Arguments that start with -- are options and go before the suite's file glob,
// since node ignores an option such as --test-shard that follows a file; the
// rest are further file patterns and follow it.
// test:diff keeps its own fixed concurrency (run.mjs), which its cost records
// depend on.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const concurrency = Math.min(8, Math.max(2, Math.round(availableParallelism() * 1.5)));
const args = process.argv.slice(2);
const r = spawnSync(process.execPath, [
  '--require', path.join(repoRoot, 'node/test/runtime-command.cjs'),
  '--test', '--test-reporter=spec', `--test-concurrency=${concurrency}`,
  ...args.filter((a) => a.startsWith('--')),
  'node/test/**/*.test.mjs', ...args.filter((a) => !a.startsWith('--')),
], { cwd: repoRoot, stdio: 'inherit', windowsHide: true });
if (r.error) console.error(`npm test: ${r.error.message}`);
if (r.signal) process.kill(process.pid, r.signal);
process.exit(r.status ?? 1);
