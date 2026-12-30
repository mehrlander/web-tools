// findings.py check on a shallow clone: the clone's oldest commit seems to
// touch every file, so a file subject there is unread, and check names the
// clone, rather than reading every file as changed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, put, scratch, scratchRepo } from './scratch-git.mjs';

test('a file subject in a shallow clone is unread, and check says so', () => {
  const store = scratchRepo({ files: { '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': '{"repos":{}}', 'state/sessions.json': '{"rows":[]}' }, origin: true });
  const ev = scratchRepo({ files: { 'a.md': 'one\n' }, origin: true });
  const py = (checkout, ...a) => execFileSync('python3', [path.join(repoRoot, 'skills/tend/findings.py'),
    '--store', path.join(store.dir, 'notes'), '--author', 'claude/test', ...a],
    { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/evidence': checkout }) }, cwd: store.dir });
  const T = put(scratch('finding-'), { 'f.json': { kind: 'unreached', title: 'A doc lacks two facts', subjects: ['acme/evidence@main:a.md'],
    why: 'w', next: 'Add them.' } });
  py(ev.dir, 'add', path.join(T, 'f.json'));
  // Whole seconds: commit in a later second than the assessment.
  ev.commit('second', { 'a.md': 'two\n' }, new Date(Date.now() + 60_000).toISOString());
  ev.git('push', '-q', 'origin', 'main');
  const shallow = path.join(T, 'shallow');
  git(T, 'clone', '-q', '--depth', '1', 'file://' + ev.origin, shallow);
  assert.equal(git(shallow, 'rev-parse', '--is-shallow-repository'), 'true');

  const [thin] = JSON.parse(py(shallow, 'check', '--json'));
  assert.deepEqual([thin.moved, thin.unread], [[], ['acme/evidence@main:a.md']]);
  assert.match(py(shallow, 'check'), /unread: file subjects in shallow clones of acme\/evidence; run git fetch --unshallow/);
  // The control: a full clone reads the commit.
  const [full] = JSON.parse(py(ev.dir, 'check', '--json'));
  assert.deepEqual([full.moved.map(m => m.subject), full.unread], [['acme/evidence@main:a.md'], []]);
});

test('a subject check could not look at is counted, not called unchanged, and a list is written whole or not at all', () => {
  const store = scratchRepo({ files: { '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': { repos: { 'acme/evidence': { openPRs: [{ number: 1, updatedAt: '2026-01-01T00:00:00Z' }], branchPRs: [] } } } }, origin: true });
  const run = (...a) => spawnSync('python3', [path.join(repoRoot, 'skills/tend/findings.py'), '--store', path.join(store.dir, 'notes'), '--author', 'claude/test', ...a],
    { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: '{}' }, cwd: store.dir });
  const one = { kind: 'unreached', title: 'One', why: 'w', next: 'n',
    subjects: ['acme/evidence#1', 'acme/evidence#2', 'acme/evidence@claude/gone', 'acme/evidence@main:a.md'] };
  const T = scratch('finding-');
  put(T, { 'f.json': [one, { ...one, title: 'Two', next: '' }] });
  const refused = run('add', path.join(T, 'f.json'));
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /^findings\.py: Two\n  an open finding needs a next step/);
  assert.equal(run('list').stdout, '', 'the sound one is not written either');
  put(T, { 'f.json': [one, { ...one, title: 'Two' }] });
  assert.match(run('add', path.join(T, 'f.json')).stdout, /^n\w+ One\nn\w+ Two\n$/);
  assert.equal(git(store.origin, 'rev-list', '--count', 'main'), '2', 'one save for the list');
  assert.match(run('check').stdout, /\nnot looked at, so not known to be unchanged: 1 pull requests the crawl's list does not hold, 1 branches the last scan does not hold, 1 files with no checkout here\n$/);
  assert.deepEqual(JSON.parse(run('check', '--json').stdout)[0].unread, one.subjects.slice(1));
});
