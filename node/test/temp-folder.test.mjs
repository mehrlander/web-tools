// A test run leaves nothing in the system's temporary folder. runtime-command.cjs
// points each run at one folder of its own and removes it; this starts small runs
// and looks at what is left.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const hook = path.join(repoRoot, 'node/test/runtime-command.cjs');
const base = mkdtempSync(path.join(os.tmpdir(), 'temp-folder-'));
const file = path.join(base, 'leaves.test.mjs');
writeFileSync(file, `import { test } from 'node:test'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { execFileSync } from 'node:child_process';
test('leaves two folders behind', t => {
  t.diagnostic('node ' + fs.mkdtempSync(path.join(os.tmpdir(), 'left-')));
  t.diagnostic('python ' + execFileSync('python3', ['-c', 'import tempfile; print(tempfile.mkdtemp())'], { encoding: 'utf8' }).trim());
});
test('fails when asked', () => { if (process.env.FAIL) throw new Error('asked'); });
`);

function run(extra = {}, args = ['--test', '--test-reporter=tap', file]) {
  const temp = mkdtempSync(path.join(base, 'system-'));
  const env = { ...process.env, TMPDIR: temp, TMP: temp, TEMP: temp, ...extra };
  for (const k of ['WEB_TOOLS_TEST_TMP', 'NODE_TEST_CONTEXT', 'WEB_TOOLS_TEST_OBSERVATIONS']) delete env[k];
  const r = spawnSync(process.execPath, ['--require', hook, ...args], { env, encoding: 'utf8' });
  return { status: r.status, temp, left: readdirSync(temp), made: [...r.stdout.matchAll(/^\s*# (?:node|python) (.+)$/gm)].map(m => m[1].trim()), err: r.stderr };
}

test('what a test file leaves, from Node and from Python, goes with the run', () => {
  const r = run();
  assert.equal(r.status, 0);
  assert.equal(r.made.length, 2);
  for (const d of r.made) assert.ok(!existsSync(d), `${d} is still there`);
  assert.equal(path.dirname(r.made[0]), path.dirname(r.made[1]), 'both land in the run\'s one folder');
  assert.deepEqual(r.left, []);
});

test('a failing run cleans up too', () => {
  const r = run({ FAIL: '1' });
  assert.equal(r.status, 1);
  assert.deepEqual(r.left, []);
});

test('a file run by itself, without the runner, cleans up after itself', () => {
  const r = run({}, [file]);
  assert.equal(r.status, 0);
  assert.deepEqual(r.left, []);
});

test('WEB_TOOLS_KEEP_TMP keeps the folder and says where it is', () => {
  const r = run({ WEB_TOOLS_KEEP_TMP: '1' });
  assert.equal(r.left.length, 1);
  assert.ok(r.err.includes(path.join(r.temp, r.left[0])), r.err);
});
