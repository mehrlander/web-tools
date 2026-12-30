// Every workflow is YAML that GitHub can start. GitHub does not run a workflow it
// cannot read, and a pull request then shows no failing check, only a missing one:
// web-tools#2435 looked clean while a colon and a space in one `run:` line kept the
// suite from starting. This runs where the suite runs, so for test.yml itself it
// speaks in a local run and not on GitHub.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { repoRoot } from '../repo-root.mjs';

const dir = path.join(repoRoot, '.github', 'workflows');
const names = readdirSync(dir).filter(n => /\.ya?ml$/.test(n));

test('there are workflows to read, the suite\'s own among them', () => assert.ok(names.includes('test.yml')));

for (const name of names) {
  test(`${name} parses, names its triggers, and gives every job a machine or a workflow to call`, () => {
    const doc = yaml.load(readFileSync(path.join(dir, name), 'utf8'), { filename: name });
    assert.ok(doc.on, 'no `on:`');
    const jobs = Object.entries(doc.jobs || {});
    assert.ok(jobs.length, 'no jobs');
    for (const [id, job] of jobs) {
      assert.ok(job['runs-on'] || job.uses, `job ${id} has neither runs-on nor uses`);
      for (const [i, step] of (job.steps || []).entries())
        assert.ok(typeof step.run === 'string' || typeof step.uses === 'string', `job ${id}, step ${i + 1} neither runs nor uses anything`);
    }
  });
}

// A public repository's caches and artifacts can be read outside it, so a job
// that holds a token for private repositories leaves nothing there.
const STORES = /^actions\/(cache|upload-artifact|upload-pages-artifact)\b/;
const secrets = (part) => [...JSON.stringify(part).matchAll(/secrets\.(\w+)/g)].map(m => m[1]).filter(n => n !== 'GITHUB_TOKEN');
const leaves = (doc) => Object.entries(doc.jobs || {}).filter(([, job]) => (job.steps || []).some(s => STORES.test(s.uses || '')) && secrets([doc.env || {}, job]).length)
  .map(([id, job]) => id + ' (' + [...new Set(secrets([doc.env || {}, job]))].join(', ') + ')');

test('a job that holds a token for other repositories saves no cache and no artifact', () => {
  const step = (uses) => ({ jobs: { crawl: { steps: [{ uses }, { run: 'x', env: { T: '${{ secrets.ESTATE_CRAWL_TOKEN }}' } }] } } });
  assert.deepEqual(leaves(step('actions/cache@v4')), ['crawl (ESTATE_CRAWL_TOKEN)'], 'the rule catches one');
  assert.deepEqual(leaves(step('actions/checkout@v5')), []);
  assert.deepEqual(names.flatMap(n => leaves(yaml.load(readFileSync(path.join(dir, n), 'utf8'))).map(j => n + ': ' + j)), []);
});
