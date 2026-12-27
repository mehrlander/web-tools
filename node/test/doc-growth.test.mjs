// python/doc-growth.py: the weekly word counts behind the Docs growth chart,
// over throwaway repositories. (doc-growth-kit.test.mjs holds the player.)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { git, scratch, scratchRepo } from './scratch-git.mjs';

const grow = (repo, out) => spawnSync('python3', [path.join(repoRoot, 'python/doc-growth.py'), repo, '-o', out], { encoding: 'utf8' });

test('a new file that takes a renamed file\'s old name is kept beside it', () => {
  const r = scratchRepo({ files: { 'A.md': 'the first file, with words enough to be followed\n' } });
  r.git('mv', 'A.md', 'B.md');
  r.commit('rename', {});
  r.commit('new', { 'A.md': 'another\n' });
  const out = path.join(scratch(), 'growth.json');
  const run = grow(r.dir, out);
  assert.equal(run.status, 0, run.stderr);
  const text = readFileSync(out, 'utf8');
  assert.match(text, /A\.md/);
  assert.match(text, /B\.md/);
});

test('a shallow clone is refused, and the last chart is left alone', () => {
  const r = scratchRepo({ files: { 'A.md': 'one\n' } });
  r.commit('two', { 'A.md': 'two\n' });
  const dir = path.join(scratch(), 'shallow'), out = path.join(scratch(), 'growth.json');
  git(r.dir, 'clone', '-q', '--depth', '1', 'file://' + r.dir, dir);
  const run = grow(dir, out);
  assert.equal(run.status, 1);
  assert.match(run.stderr, /shallow clone/);
  assert.equal(existsSync(out), false);
});
