// docs/commit-rules.csv against the tree: each rule's command names a script
// that exists and each output is a file that exists, so a rename fails here
// rather than as a warning at someone's next commit. The npm groups are held to
// the kinds they run.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { behind, readRules, KINDS, dependsOn, mainOnly } from '../build/commit-rules.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const rules = readRules(repoRoot);
const scripts = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts;

test('rules run in their order column, and only a check has no outputs', () => {
  assert.deepEqual(rules.map(r => r.order), rules.map((_, i) => String(i + 1)));
  for (const r of rules) {
    assert.ok(KINDS.includes(r.kind), `${r.rule}: kind ${r.kind}`);
    assert.equal(r.outputs.length === 0, r.kind === 'check', `${r.rule}: a check writes nothing, and every other rule writes something`);
    assert.ok(r.kind === 'check' ? !r.written : ['commit', 'main'].includes(r.written), `${r.rule}: written ${r.written}`);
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

test('npm run build, generate, package and check each run one kind, artifacts:refresh every kind, and artifacts:main the main-only rules', () => {
  for (const kind of KINDS) assert.equal(scripts[kind], `node node/build/commit-rules.mjs --all --kind ${kind}`);
  assert.equal(scripts['artifacts:refresh'], 'node node/build/commit-rules.mjs --all');
  assert.equal(scripts['artifacts:main'], 'node node/build/commit-rules.mjs --all --main');
});

// Rules run at the same time unless one depends on another, so the order that
// matters must be one dependsOn sees.
test('a rule that measures what another writes waits for it, and checks never wait for each other', () => {
  const rules = readRules();
  const by = Object.fromEntries(rules.map((r) => [r.rule, r]));
  const waits = (b, a) => dependsOn(by[b], by[a], rules);
  // docs-reach-again stamps the word count of every docs/ file, so it comes after each rule that writes one.
  for (const r of rules) if (r.rule !== 'docs-reach-again' && r.outputs.some(o => /^docs\/(?!docs\.csv)/.test(o)))
    assert.ok(waits('docs-reach-again', r.rule), `docs-reach-again measures what ${r.rule} writes`);
  assert.ok(waits('csv-census', 'docs-reach'), 'csv-census measures the CSV docs-reach writes');
  const checks = rules.filter((r) => r.kind === 'check');
  for (const a of checks) for (const b of checks) if (a !== b) assert.equal(dependsOn(b, a, rules), false, `${b.rule} after ${a.rule}`);
  const fake = (rule, sources, outputs) => ({ rule, command: rule, sources, outputs });
  assert.ok(dependsOn(fake('b', ['docs/*.md'], ['x.csv']), fake('a', ['lib'], ['docs/y.md']), rules), 'a pattern source meets the file it matches');
  assert.ok(dependsOn(fake('b', ['docs/**'], ['x.csv']), fake('a', ['lib'], ['docs']), rules), 'and the folder it lies under');
  assert.equal(dependsOn(fake('b', ['pages'], ['x.csv']), fake('a', ['lib'], ['dist']), rules), false, 'unrelated rules run together');
});

// refresh-derived.yml runs the main-only rules after the rest, so nothing the
// first pass writes may be made from what the second does. docs/README.md is
// left out: doc-versions watches docs/*.md and versions only listed documents.
test('no rule a commit runs reads a main-only file', () => {
  const late = new Set(rules.filter(mainOnly).flatMap(r => r.outputs));
  assert.ok(late.size, 'no rule is main-only, so this test checks nothing');
  late.delete('docs/README.md');
  for (const b of rules.filter(r => !mainOnly(r) && r.outputs.length))
    for (const o of late) if (!b.outputs.includes(o))
      assert.equal(dependsOn(b, { rule: o, command: o, sources: ['-'], outputs: [o] }, [b]), false, `${b.rule} reads ${o}`);
});

test('a file behind its sources is reported with them and the command of the rule that writes it, and every --check says so', () => {
  const lib = rules.find(r => r.rule === 'pre-build');
  assert.equal(behind('dist/web-tools.js', { command: 'npm run old' }), `dist/web-tools.js is behind its sources (${lib.sources.join(', ')}). Run ${lib.command} and commit the result.`);
  assert.match(behind('data/skill-flows/a.json'), /Run npm run skill-flows /, 'a file in a folder a rule writes');
  assert.doesNotMatch(behind('pages/toss-render.html'), /\(.*pages\/toss-render\.html/, 'a file written in part is not its own source');
  assert.equal(behind(['x.csv', 'y.csv'], { sources: ['a', 'b'], command: 'npm run x', note: 'one row short' }), 'x.csv, y.csv are behind their sources (a, b): one row short. Run npm run x and commit the result.');
  const at = path.join(repoRoot, 'node/build'), own = readdirSync(at).filter(f => /'--check'/.test(readFileSync(path.join(at, f), 'utf8')));
  assert.ok(own.length > 9);
  // own way: what each script says of a stale file shows only where a copy of the tree is made stale
  assert.deepEqual(own.filter(f => !/\bbehind\(/.test(readFileSync(path.join(at, f), 'utf8'))), [], 'use behind() from commit-rules.mjs');
});

// The hook over a small repository, with node standing in for each generator.
test('the hook leaves a main-only rule alone and names a stray copy, and --all --main writes it', () => {
  const gen = (out) => `import { readFileSync, writeFileSync } from 'node:fs';\nwriteFileSync('${out}', String(readFileSync('src/a.txt', 'utf8').length));\n`;
  const own = ['node/build/commit-rules.mjs', 'node/build/registries-load.mjs', 'node/build/kit-shim.mjs', 'node/repo-root.mjs', 'lib/kits/csv.js'];
  const { dir, git, put, commit } = scratchRepo({ files: {
    ...Object.fromEntries(own.map(f => [f, readFileSync(path.join(repoRoot, f), 'utf8')])),
    'gen/dist.mjs': gen('dist.txt'), 'gen/count.mjs': gen('count.txt'),
    'docs/commit-rules.csv': 'order,rule,kind,sources,command,outputs,written,repair,description\n'
      + '1,dist,build,src,node gen/dist.mjs,dist.txt,commit,yes,d\n2,count,generate,src,node gen/count.mjs,count.txt,main,yes,c\n',
    '.gitattributes': '*.txt edit=regenerated\ncount.txt merge=count\n',
    'src/a.txt': 'a', 'dist.txt': '1', 'count.txt': '1',
  } });
  const rules = (...args) => spawnSync(process.execPath, ['node/build/commit-rules.mjs', ...args], { cwd: dir, env: GIT_ENV, encoding: 'utf8' }).stderr;
  const read = () => [':dist.txt', ':count.txt'].map(f => git('show', f));
  git('branch', 'base');

  put({ 'src/a.txt': 'abc' }); git('add', 'src');
  assert.equal(rules(), '');
  assert.deepEqual(read(), ['3', '1'], 'a change to a source writes the build and not the count');
  put({ 'count.txt': '3' }); git('add', 'count.txt');
  const stray = (from) => new RegExp(`count\\.txt: written on main only.*git restore --source=${from} --staged --worktree -- count\\.txt`);
  assert.match(rules(), stray('HEAD'));
  git('restore', '--source=HEAD', '--staged', '--worktree', '--', 'count.txt');
  put({ 'src/a.txt': 'abcde' });
  rules('--all'); assert.deepEqual(read(), ['5', '1']);
  rules('--all', '--main'); assert.deepEqual(read(), ['5', '5']);

  // Taking main in brings its count, which is no stray; a count of the branch's own still is.
  commit('as main'); git('branch', 'as-main');
  const hooks = scratch('hooks-');
  writeFileSync(path.join(hooks, 'pre-merge-commit'), '#!/bin/sh\nnode node/build/commit-rules.mjs 2> "$(dirname "$0")/said"\n', { mode: 0o755 });
  const take = (own) => {
    git('switch', '-qC', 'work', 'base'); commit('work', { 'other.md': 'x', ...own });
    git('-c', 'core.hooksPath=' + hooks, '-c', 'merge.count.driver=true', 'merge', '-q', '-m', 'take', 'as-main');
    return readFileSync(path.join(hooks, 'said'), 'utf8');
  };
  assert.equal(take(), '');
  assert.match(take({ 'count.txt': '7' }), stray('[0-9a-f]{40}'));
});
