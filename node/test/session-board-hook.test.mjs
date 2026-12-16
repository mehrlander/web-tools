// skills/hooks/board.py --hook: the SessionStart output of the session board.
// Asserted: live notices print (not done, `until` today or later), newest
// first, capped with a "+N more" line; a board with no live notice prints
// nothing; an unreadable board prints the one line naming `board.py show`.
// The hook always exits 0.
//
// Driven as a subprocess with WEB_TOOLS_BOARD_FILE standing in for the
// registry, so no network or checkout is read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/board.py');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'session-board-'));

const run = (items, extra = {}) => {
  const file = path.join(tmp, `board-${Math.random().toString(36).slice(2)}.json`);
  if (items !== undefined) writeFileSync(file, typeof items === 'string' ? items : JSON.stringify({ title: 'Board', capabilities: ['done'], items }));
  return execFileSync('python3', [HOOK, '--hook'], {
    env: { ...process.env, WEB_TOOLS_BOARD_FILE: file, WEB_TOOLS_BOARD_TODAY: '2026-12-16', CLAUDE_PROJECT_DIR: tmp, ...extra },
    encoding: 'utf8', input: '{"hook_event_name":"SessionStart"}',
  }).replace(/\r\n/g, '\n').trim();
};

const item = (id, over = {}) => ({ id, text: `Notice ${id}`, author: 'claude:test', created_at: `2026-12-${String(10 + Number(id.slice(1))).padStart(2, '0')}T00:00:00Z`, done: false, ...over });

test('live notices print newest first, with until, repo and link; retired and expired ones do not', () => {
  const out = run([
    item('b1'),
    item('b2', { until: '2026-12-16', repo: 'mehrlander/web-tools', link: 'https://example.org/x' }),
    item('b3', { done: true, done_at: '2026-12-15T00:00:00Z' }),
    item('b4', { until: '2026-12-15' }),
  ]);
  const lines = out.split('\n');
  assert.match(lines[0], /^Session board \(2 live\)/);
  assert.equal(lines[1], '- [b2] (mehrlander/web-tools) Notice b2 (until 2026-12-16, by claude:test, 2026-12-12) https://example.org/x');
  assert.equal(lines[2], '- [b1] Notice b1 (by claude:test, 2026-12-11)');
  assert.ok(!out.includes('Notice b3') && !out.includes('Notice b4'), out);
  assert.match(lines.at(-1), /board\.py comment\|post\|retire/);
});

test('more than eight live notices print eight and a "+N more" line', () => {
  const out = run(Array.from({ length: 10 }, (_, i) => item('b' + i)));
  assert.equal(out.split('\n').filter(l => l.startsWith('- [')).length, 8);
  assert.match(out, /^- \+2 more: `python3 .*board\.py show`$/m);
});

test('a board with no live notice prints nothing', () => {
  assert.equal(run([item('b1', { done: true })]), '');
  assert.equal(run([]), '');
});

test('an unreadable board prints the one line naming board.py show', () => {
  for (const out of [run(undefined), run('not json')]) {
    assert.match(out, /^Session board: not readable at this start\. .*board\.py show`\.$/);
    assert.equal(out.split('\n').length, 1);
  }
});
