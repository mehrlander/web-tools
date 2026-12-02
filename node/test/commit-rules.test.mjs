// docs/commit-rules.csv against the tree: each rule's command names a script
// that exists and each output is a file that exists, so a rename fails here
// rather than as a warning at someone's next commit. The npm groups are held to
// the kinds they run.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { readRules, KINDS, dependsOn } from '../build/commit-rules.mjs';

const rules = readRules(repoRoot);
const scripts = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts;

test('rules run in their order column, and only a check has no outputs', () => {
  assert.deepEqual(rules.map(r => r.order), rules.map((_, i) => String(i + 1)));
  for (const r of rules) {
    assert.ok(KINDS.includes(r.kind), `${r.rule}: kind ${r.kind}`);
    assert.equal(r.outputs.length === 0, r.kind === 'check', `${r.rule}: a check writes nothing, and every other rule writes something`);
  }
});

test('every command and every output resolves in the tree', () => {
  for (const r of rules) {
    const npm = r.command.match(/^npm run ([\w:.-]+)/);
    if (npm) assert.ok(scripts[npm[1]], `${r.rule}: no npm script ${npm[1]}`);
    else {
      const file = r.command.match(/^(?:node|python3) (\S+)/);
      assert.ok(file && existsSync(path.join(repoRoot, file[1])), `${r.rule}: '${r.command}' runs no file in the tree`);
    }
    for (const o of r.outputs) assert.ok(existsSync(path.join(repoRoot, o)), `${r.rule}: no output at ${o}`);
  }
});

test('npm run build, generate, package and check each run one kind, and artifacts:refresh runs them all', () => {
  for (const kind of KINDS) assert.equal(scripts[kind], `node node/build/commit-rules.mjs --all --kind ${kind}`);
  assert.equal(scripts['artifacts:refresh'], 'node node/build/commit-rules.mjs --all');
});

// Rules run at the same time unless one depends on another, so the order that
// matters must be one dependsOn sees.
test('a rule that measures what another writes waits for it, and checks never wait for each other', () => {
  const rules = readRules();
  const by = Object.fromEntries(rules.map((r) => [r.rule, r]));
  const waits = (b, a) => dependsOn(by[b], by[a], rules);
  assert.ok(waits('docs-reach-again', 'docs-readme'), 'docs-reach-again measures the README docs-readme writes');
  assert.ok(waits('csv-census', 'docs-reach'), 'csv-census measures the CSV docs-reach writes');
  const checks = rules.filter((r) => r.kind === 'check');
  for (const a of checks) for (const b of checks) if (a !== b) assert.equal(dependsOn(b, a, rules), false, `${b.rule} after ${a.rule}`);
  const fake = (rule, sources, outputs) => ({ rule, command: rule, sources, outputs });
  assert.ok(dependsOn(fake('b', ['docs/*.md'], ['x.csv']), fake('a', ['lib'], ['docs/y.md']), rules), 'a pattern source meets the file it matches');
  assert.ok(dependsOn(fake('b', ['docs/**'], ['x.csv']), fake('a', ['lib'], ['docs']), rules), 'and the folder it lies under');
  assert.equal(dependsOn(fake('b', ['pages'], ['x.csv']), fake('a', ['lib'], ['dist']), rules), false, 'unrelated rules run together');
});
