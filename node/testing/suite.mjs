// npm test: the whole suite under `node --test`, with more test files running
// at once than the machine has cores.
//
// Many test files spend their time waiting on git, Python or npm rather than
// computing, and Node's default of one fewer than the cores leaves cores idle.
// On a 4-core container the suite took 339s at the default of 3, 238s at 6,
// and 236s at 8 and at 12, with identical results. 1.5 times the cores is
// where it stopped improving there.
//
// Arguments pass through to `node --test`, after the suite's own files, as
// they did when this was a package.json one-liner. test:diff and test:observe
// keep their own concurrency (node/testing/run.mjs), since a cost record is
// comparable only at a fixed one.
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
