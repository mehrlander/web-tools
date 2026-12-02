// skills/inquiries/inquiry_check.py, the inquiries skill's check script, run
// against the records on disk without GitHub: it must parse every record, and
// `related` must rank a record by a PR its Landing names. Against a fixture
// tree, `state` lists draft records with their lead and log age, and `pending`
// names the drafts a given session leads, whichever spelling of its id.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const script = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');
const dir = path.join(repoRoot, 'tracker', 'inquiries');
const run = (...args) => execFileSync('python3', [script, '--root', repoRoot, '--json', ...args], { encoding: 'utf8' });

test('state --offline reads every record and names only known records', () => {
  const report = JSON.parse(run('state', '--offline', '--today', '2026-12-01')).problems;
  const ids = new Set(readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.replace(/\.md$/, '')));
  for (const id of Object.keys(report)) assert.ok(ids.has(id), `${id} is not a record`);
});

test('related ranks a record whose Landing names the PR', { skip: !existsSync(path.join(dir, 'doc-staging-9v46bw.md')) }, () => {
  const rows = JSON.parse(run('related', '1564'));
  assert.equal(rows[0]?.id, 'doc-staging-9v46bw');
});

test('mint prints a fresh <slug>-<6 random [a-z0-9]> id', () => {
  const id = execFileSync('python3', [script, '--root', repoRoot, 'mint', 'some-question'], { encoding: 'utf8' }).trim();
  assert.match(id, /^some-question-[0-9a-z]{6}$/);
});

const record = (id, status, lead, logged) => `---
id: ${id}
title: Question ${id}
status: ${status}
${lead ? `lead: ${lead}\n` : ''}opened: 2026-11-20
---
# Question ${id}

Goal: a test record.

## Progress log

- ${logged}: Opened. Next: the lead takes it up.
`;
const fixture = () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'inquiry-check-'));
  const d = path.join(root, 'tracker', 'inquiries');
  mkdirSync(d, { recursive: true });
  const put = (id, ...a) => writeFileSync(path.join(d, `${id}.md`), record(id, ...a));
  put('mine-aaaaaa', 'draft', 'session_01Lead', '2026-11-28');
  put('other-bbbbbb', 'draft', 'session_02Else', '2026-12-01');
  put('taken-cccccc', 'open', 'session_01Lead', '2026-11-30');
  return root;
};
const at = (root, ...args) => execFileSync('python3', [script, '--root', root, ...args], { encoding: 'utf8' });

test('state lists each draft record with its lead and the age of its last log entry', () => {
  const root = fixture();
  const out = JSON.parse(at(root, '--json', 'state', '--offline', '--today', '2026-12-02'));
  assert.deepEqual(out.drafts.map((r) => [r.id, r.lead, r.age]),
    [['mine-aaaaaa', 'session_01Lead', 4], ['other-bbbbbb', 'session_02Else', 1]]);
  assert.deepEqual(Object.keys(out.problems), [], 'a draft is not checked as an open record');
  const text = at(root, 'state', '--offline', '--today', '2026-12-02');
  assert.match(text, /2 draft records/);
  assert.match(text, /mine-aaaaaa\n  lead: session_01Lead; last log entry 2026-11-28, 4 days ago/);
});

test('pending names only the drafts the session leads, under either id prefix', () => {
  const root = fixture();
  for (const sid of ['session_01Lead', 'cse_01Lead', '01Lead']) {
    assert.equal(at(root, 'pending', sid, '--today', '2026-12-02').trim(),
      'mine-aaaaaa: Question mine-aaaaaa (draft, last log entry 2026-11-28, 4 days ago)', sid);
  }
  assert.equal(at(root, 'pending', 'session_03None').trim(), '');
});
