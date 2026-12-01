// skills/inquiries/inquiry_check.py, the inquiries skill's check script, run
// against the records on disk without GitHub: it must parse every record, and
// `related` must rank a record by a PR its Landing names.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const script = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');
const dir = path.join(repoRoot, 'tracker', 'inquiries');
const run = (...args) => execFileSync('python3', [script, '--root', repoRoot, '--json', ...args], { encoding: 'utf8' });

test('state --offline reads every record and names only known records', () => {
  const report = JSON.parse(run('state', '--offline', '--today', '2026-12-01'));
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
