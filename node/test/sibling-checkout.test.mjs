// node/sibling-checkout.mjs: a sibling checkout counts as a test's input only
// when its HEAD holds its own origin/main, so a checkout left behind skips the
// tests that read it, with a reason, instead of failing them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { staleness } from '../sibling-checkout.mjs';

const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };
const git = (cwd, ...a) => execFileSync('git', ['-c', 'gc.auto=0', '-C', cwd, ...a], { env: ENV, encoding: 'utf8' });
const box = mkdtempSync(path.join(tmpdir(), 'sibling-'));
test.after(() => rmSync(box, { recursive: true, force: true }));

const commit = (work, n) => { writeFileSync(path.join(work, 'f'), String(n)); git(work, 'add', 'f'); git(work, 'commit', '-qm', 'c' + n); };
const origin = path.join(box, 'origin.git');
git(box, 'init', '-q', '--bare', '-b', 'main', origin);
const seed = path.join(box, 'seed');
git(box, 'clone', '-q', origin, seed);
git(seed, 'checkout', '-q', '-b', 'main');
commit(seed, 1); commit(seed, 2); commit(seed, 3);
git(seed, 'push', '-q', 'origin', 'main');
const clone = (name) => { const p = path.join(box, name); git(box, 'clone', '-q', origin, p); return p; };

test('a checkout at its origin/main counts', () => {
  assert.equal(staleness(clone('at-main'), 'x'), '');
});

test('a branch ahead of origin/main counts', () => {
  const p = clone('ahead');
  git(p, 'checkout', '-q', '-b', 'work');
  commit(p, 4);
  assert.equal(staleness(p, 'x'), '');
});

test('a checkout behind its origin/main is named, with how far behind and where HEAD is', () => {
  const p = clone('behind');
  git(p, 'reset', '-q', '--hard', 'HEAD~2');
  const why = staleness(p, 'web-tools-private');
  assert.match(why, /^the web-tools-private checkout at .*behind is 2 commits behind its origin\/main \(HEAD on main\)/);
});

test('a branch that main has moved past is behind too', () => {
  const p = clone('old-branch');
  git(p, 'checkout', '-q', '-b', 'old', 'HEAD~1');
  commit(p, 9);
  assert.match(staleness(p, 'x'), /1 commits behind its origin\/main \(HEAD on old\)/);
});

test('a checkout with no origin/main has nothing to compare with, and counts', () => {
  const p = path.join(box, 'local');
  git(box, 'init', '-q', '-b', 'main', p);
  commit(p, 1);
  assert.equal(staleness(p, 'x'), '');
});

test('a sparse checkout is named, though it is at its origin/main', () => {
  const p = clone('sparse');
  git(p, 'sparse-checkout', 'set', 'docs');
  assert.match(staleness(p, 'x'), /^the x checkout at .*sparse is sparse, /);
});
