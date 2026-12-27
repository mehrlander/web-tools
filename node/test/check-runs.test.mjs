// docs/check-runs.csv: every occasion a check runs on, and what its result
// decides. A row that names a workflow, a job or a script that is gone fails,
// and so does a test file whose runner no row covers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv, splitList } from '../build/registries-load.mjs';
import { deriveTests } from '../build/tests-index.mjs';
import { browserChecks } from '../testing/browser.mjs';

const read = (f) => readFileSync(path.join(repoRoot, f), 'utf8');
const RUNS = parseCsv(read('docs/check-runs.csv')), HUB = 'mehrlander/web-tools';
const own = RUNS.filter((r) => r.repo === HUB);
const covers = own.flatMap((r) => splitList(r.covers).map((runner) => [runner, r]));

test('every row says what its result decides and who acts, once per occasion', () => {
  const allowed = parseCsv(read('docs/vocabularies.csv')).filter((v) => v.registry === 'check-runs' && v.property === 'decides').map((v) => v.value);
  for (const r of RUNS) {
    assert.ok(allowed.includes(r.decides), `${r.name}, ${r.occasion}: decides "${r.decides}"`);
    assert.ok(r.acts && r.occasion && r.name, `${r.file}: a blank cell`);
  }
  const keys = RUNS.map((r) => [r.repo, r.file, r.run, r.occasion].join('|'));
  assert.deepEqual(keys.filter((k, i) => keys.indexOf(k) !== i), []);
});

test('each file and workflow job named here exists, and the job starts on that occasion', () => {
  for (const r of own) {
    assert.ok(existsSync(path.join(repoRoot, r.file)), r.file);
    if (!r.file.endsWith('.yml')) continue;
    const doc = yaml.load(read(r.file));
    assert.ok(doc.jobs[r.run], `${r.file} has no job ${r.run}`);
    const event = /pull request/.test(r.occasion) ? 'pull_request' : /push/.test(r.occasion) ? 'push' : 'workflow_dispatch';
    assert.ok(event in doc.on, `${r.file} does not start on ${event}`);
  }
});

test('every workflow .web-tools.json declares as a check has a row', () => {
  const listed = new Set(own.map((r) => r.file));
  for (const d of JSON.parse(read('.web-tools.json')).checking.execution) assert.ok(listed.has(d.workflow), d.workflow + ' is declared as a check and has no row');
});

test('every test file is covered, and a script the browser run skips is not called covered by it', () => {
  const named = new Set(covers.map(([runner]) => runner));
  const scripts = JSON.parse(read('package.json')).scripts;
  for (const runner of named) if (runner.startsWith('npm run ')) assert.ok(scripts[runner.slice(8)], runner);
  const skipped = new Set(browserChecks().filter((c) => c.skip).map((c) => c.path));
  for (const [file, t] of deriveTests(repoRoot)) {
    assert.notEqual(t.runner, 'unrun', file);
    if (t.runner === 'suite' || !skipped.has(file)) continue;
    assert.ok(named.has(t.runner), `${file} is skipped by npm run test:browser; name ${t.runner} in a row of docs/check-runs.csv`);
  }
  for (const runner of ['suite', 'browser']) assert.ok(named.has(runner), runner);
});
