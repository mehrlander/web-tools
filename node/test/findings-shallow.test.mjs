// findings.py check on a shallow clone: the clone's oldest commit seems to
// touch every file, so a file subject there is unread, and check names the
// clone, rather than reading every file as changed.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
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
