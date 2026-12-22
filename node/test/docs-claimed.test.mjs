// Every governed document in web-tools answers to a program. A file that
// skills/hooks/governing-docs.py counts as documentation (approval=yes in
// python/doc-catalog.py's rows) is under some program's `watches` list in
// web-tools-private's .web-tools.json, so a new skill or doc is assigned when
// it lands (inquiry unclaimed-docs-i3r4dt, decided 2026-12-03). The program
// declarations live in web-tools-private, so CI, which checks out the hub
// alone, skips this test and says why.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { privateRoot, privateSkip } from '../private-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';

test('every governed document in web-tools is under a program', { skip: privateRoot ? false : privateSkip('.web-tools.json') }, () => {
  const r = spawnSync('python3', [path.join(repoRoot, 'python/doc-catalog.py'), path.dirname(repoRoot), '--repo', path.basename(repoRoot), '--all-md'],
    { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 << 20 });
  assert.equal(r.status, 0, r.stderr);
  const rows = parseCsv(r.stdout);
  assert.ok(rows.length > 50, 'the catalog lists the repository\'s Markdown');
  const loose = rows.filter((x) => x.approval === 'yes' && !x.program).map((x) => x.path);
  assert.deepEqual(loose, [], 'name each path in a program\'s watches list in web-tools-private/.web-tools.json');
});
