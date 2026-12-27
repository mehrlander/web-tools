// findings.py check on an answer finding whose user call the owner closed:
// the call is one of its subjects, so the commit that closed it names the
// finding as changed since its last assessment.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, put, scratch, scratchRepo } from './scratch-git.mjs';

const CALL = 'user-calls/s1-merge.json';
const call = (closed) => JSON.stringify({ schema: 'user-call/1', id: 's1-merge', kind: 'merge',
  status: closed ? 'closed' : 'open', question: 'Merge acme/store#1?', ...(closed ? { closed } : {}) }) + '\n';

test('an open finding is due again once the user call it names is answered', () => {
  const store = scratchRepo({ origin: true, files: { '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '', [CALL]: call(null),
    'state/activity.json': '{"repos":{}}', 'state/sessions.json': '{"rows":[]}' } });
  const work = store.dir;

  const py = (...a) => execFileSync('python3', [path.join(repoRoot, 'skills/tend/findings.py'),
    '--store', path.join(work, 'notes'), '--author', 'claude/test', ...a],
    { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/store': work }) }, cwd: work });
  py('add', path.join(put(scratch('finding-'), { 'f.json': { kind: 'answer', title: 'Merge waits on the owner',
    subjects: ['acme/store#1', 'acme/store:' + CALL], why: 'Only the owner merges.', next: 'On Merge, a session merges #1.' } }), 'f.json'));
  const answered = () => JSON.parse(py('check', '--json'))[0].moved.filter(m => m.subject === 'acme/store:' + CALL);

  // The control: an open call leaves the finding as it was assessed.
  assert.deepEqual(answered(), []);

  // note.py commits onto origin/main without touching the working tree.
  store.git('merge', '-q', '--ff-only', 'origin/main');
  const later = new Date(Date.now() + 60_000).toISOString();
  store.commit('answer', { [CALL]: call({ at: later, answer: 'Merge' }) }, later);
  store.git('push', '-q', 'origin', 'main');
  assert.equal(answered().length, 1);
  assert.match(py('check'), /CHANGED[\s\S]*acme\/store:user-calls\/s1-merge\.json/);
});
