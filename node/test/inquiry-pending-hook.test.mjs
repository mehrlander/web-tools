// skills/hooks/inquiry-pending.py: the SessionStart hook that names the draft
// inquiry records the current session leads. Both halves are asserted: one
// line per draft whose lead: is this session, whichever web-tools checkout
// holds it, and silence for an open record, another session's draft, a
// session with no cloud id, and a root with no checkout.
//
// Driven as a subprocess with a built tree: the hook's contract is
// (CLAUDE_PROJECT_DIR and CLAUDE_CODE_REMOTE_SESSION_ID in, stdout out,
// always exit 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/inquiry-pending.py');

const record = (id, status, lead) => `---
id: ${id}
title: Question ${id}
status: ${status}
lead: ${lead}
opened: 2026-11-28
---
# Question ${id}

Goal: a test record.

## Progress log

- 2026-11-28: Opened; brief sent to the lead. Next: the lead takes it up.
`;

// A web-tools checkout is a folder with tracker/inquiries/ and the check
// script; the hook finds it at the root or one level down.
const checkout = (dir, recs) => {
  mkdirSync(path.join(dir, 'tracker', 'inquiries'), { recursive: true });
  mkdirSync(path.join(dir, 'skills', 'inquiries'), { recursive: true });
  writeFileSync(path.join(dir, 'skills', 'inquiries', 'inquiry_check.py'), '');
  for (const [id, status, lead] of recs) writeFileSync(path.join(dir, 'tracker', 'inquiries', `${id}.md`), record(id, status, lead));
};
const run = (root, remote) => execFileSync('python3', [HOOK], {
  env: { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_REMOTE_SESSION_ID: remote, INQUIRY_PENDING_TODAY: '2026-12-02' },
  encoding: 'utf8', input: '{"session_id":"0a1b2c3d-0000"}',
}).trim();

const tmp = mkdtempSync(path.join(os.tmpdir(), 'inquiry-pending-'));
const root = path.join(tmp, 'work');
checkout(path.join(root, 'web-tools'), [
  ['mine-aaaaaa', 'draft', 'session_01Lead'],
  ['other-bbbbbb', 'draft', 'session_02Else'],
  ['taken-cccccc', 'open', 'session_01Lead'],
]);

test('a draft this session leads is named in one line', () => {
  assert.equal(run(root, 'cse_01Lead'),
    'Draft inquiry you lead, not yet taken up: tracker/inquiries/mine-aaaaaa.md, "Question mine-aaaaaa" '
    + '(last log entry 2026-11-28, 4 days ago). Take it up and set status: open, per the inquiries skill.');
});

test('the checkout may be the project root itself', () => {
  assert.match(run(path.join(root, 'web-tools'), 'cse_01Lead'), /mine-aaaaaa/);
});

test('silent for another session, no cloud id, or no checkout', () => {
  assert.equal(run(root, 'cse_03None'), '');
  assert.equal(run(root, ''), '');
  const empty = path.join(tmp, 'empty');
  mkdirSync(empty);
  assert.equal(run(empty, 'cse_01Lead'), '');
});
