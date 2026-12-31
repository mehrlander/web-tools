// node/testing/main-verdict.py: what it reports of main after a merge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'node/testing/main-verdict.py'), SHA = 'a'.repeat(40);
// The run's answers in turn, then what the script printed and returned.
const PROBE = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location('v', sys.argv[1]); v = importlib.util.module_from_spec(spec); spec.loader.exec_module(v)
given = json.loads(sys.argv[2]); slept = []
def api(p):
    if '/logs' in p: return given['log']
    if '/jobs' in p: return json.dumps({'jobs': [{'id': 1, 'name': 'test (0)', 'conclusion': 'failure'}, {'id': 2, 'name': 'edit', 'conclusion': 'success'}]})
    runs = given['runs']; return json.dumps({'workflow_runs': [r for r in [runs.pop(0) if len(runs) > 1 else runs[0]] if r]})
v.api = api
code = v.watch('${SHA}', slept.append)
print(json.dumps([code, len(slept)]))`;
const watch = (runs, log = '') => {
  const r = spawnSync('python3', ['-c', PROBE, SCRIPT, JSON.stringify({ runs, log })], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const lines = r.stdout.trim().split('\n'), [code, sleeps] = JSON.parse(lines.pop());
  return { code, sleeps, said: lines.join('\n') };
};
const run = (status, conclusion = null) => ({ id: 9, status, conclusion, html_url: 'https://example.com/run' });

test('it waits for the run to finish, and a pass is one line', () => {
  assert.deepEqual(watch([null, run('in_progress'), run('completed', 'success')]), { code: 0, sleeps: 2, said: `main passed the full suite at ${SHA.slice(0, 12)}.` });
});

test('a failure names the failed job and each failed test once', () => {
  const log = '✖ early (3ms)\n✖ failing tests:\n2026-12-31T00:00:00Z ✖ the list opens (12.5ms)\n  AssertionError\n✖ the list opens (12.5ms)\n';
  const { code, said } = watch([run('completed', 'failure')], log);
  assert.equal(code, 1);
  assert.equal(said.split('the list opens').length, 2);
  assert.match(said, /test \(0\)/); assert.doesNotMatch(said, /early|edit/);
});

test('a run that never starts or never ends stops the wait, and is not called a pass', () => {
  for (const [given, says] of [[null, /No Tests run started/], [run('queued'), /had not finished/]]) {
    const { said } = watch([given]);
    assert.match(said, says); assert.doesNotMatch(said, /passed/);
  }
});
