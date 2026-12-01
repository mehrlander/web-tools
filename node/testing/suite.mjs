// npm test: the whole suite under `node --test`, with more test files running
// at once than the machine has cores.
//
// Many test files wait on git, Python or npm, and Node's default of one fewer
// than the cores leaves cores idle. 1.5 per core is where the suite stopped
// getting faster on a 4-core container (the commit that added this has the
// figures). Arguments follow the suite's file glob, as in the old one-liner.
// test:diff keeps its own fixed concurrency (run.mjs), which its cost records
// depend on.
import { spawnSync } from 'node:child_process';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const concurrency = Math.max(2, Math.round(availableParallelism() * 1.5));
const r = spawnSync(process.execPath, [
  '--require', path.join(repoRoot, 'node/test/runtime-command.cjs'),
  '--test', '--test-reporter=spec', `--test-concurrency=${concurrency}`,
  'node/test/**/*.test.mjs', ...process.argv.slice(2),
], { cwd: repoRoot, stdio: 'inherit', windowsHide: true });
if (r.error) console.error(`npm test: ${r.error.message}`);
process.exit(r.status ?? 1);
