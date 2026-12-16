// skills/notes/board.py show --file: which notices of a session board are
// live, and how each prints. Live means not done and an `until` date, if any,
// of today or later; --all adds the rest, marked [retired] when done.
// Driven as a subprocess on a local board file, so no checkout or network is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const CLI = path.join(repoRoot, 'skills/notes/board.py');
const file = path.join(mkdtempSync(path.join(os.tmpdir(), 'session-board-')), 'board.json');
const item = (id, over = {}) => ({ id, text: `Notice ${id}`, author: 'claude:test', created_at: '2026-12-11T00:00:00Z', done: false, ...over });
writeFileSync(file, JSON.stringify({ title: 'Board', capabilities: ['done'], items: [
  item('b1'),
  item('b2', { until: '2026-12-16', repo: 'mehrlander/web-tools', link: 'https://example.org/x' }),
  item('b3', { done: true, done_at: '2026-12-15T00:00:00Z' }),
  item('b4', { until: '2026-12-15' }),
] }));
const show = (...extra) => execFileSync('python3', [CLI, 'show', '--file', file, ...extra], {
  env: { ...process.env, WEB_TOOLS_BOARD_TODAY: '2026-12-16' }, encoding: 'utf8',
}).replace(/\r\n/g, '\n').trim().split('\n');

test('show lists live notices only, with until, repo, author, date and link', () => {
  assert.deepEqual(show(), [
    '- [b1] Notice b1 (by claude:test, 2026-12-11)',
    '- [b2] (mehrlander/web-tools) Notice b2 (until 2026-12-16, by claude:test, 2026-12-11) https://example.org/x',
  ]);
});

test('show --all adds the expired and retired notices, marking the retired one', () => {
  const lines = show('--all');
  assert.equal(lines.length, 4);
  assert.match(lines[2], /^- \[b3\] .*\[retired\]$/);
  assert.match(lines[3], /^- \[b4\] Notice b4 \(until 2026-12-15/);
});
