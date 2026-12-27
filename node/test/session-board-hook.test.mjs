// skills/hooks/session-board.py: what of the session board a session is given
// at its start, on resume and after a compaction, read from a registry checkout.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/session-board.py');
const post = (id, over = {}) => ({ id, title: `Post ${id}`, author: { short: '0a1b2c3d' }, created_at: '2026-12-11T00:00:00Z', ...over });
const doc = (...items) => JSON.stringify({ title: 'Board', items });

function printed(root) {
  const out = spawnSync('python3', [HOOK], { encoding: 'utf8', input: '{"hook_event_name":"SessionStart","source":"compact"}',
    env: { ...GIT_ENV, CLAUDE_PROJECT_DIR: root, WEB_TOOLS_BOARD_TODAY: '2026-12-16', WEB_TOOLS_BOARD_REPO: 'acme/registry' } });
  assert.deepEqual([out.status, out.stderr], [0, '']);
  return out.stdout.replace(/\r\n/g, '\n').trim().split('\n').filter(Boolean);
}

// A project folder whose registry checkout holds `board` in its working tree.
function project(board) {
  const root = scratch('session-board-hook-');
  const repo = scratchRepo({ files: { 'lists/board.json': board }, at: path.join(root, 'registry') });
  repo.git('remote', 'add', 'origin', 'https://example.org/acme/registry.git');
  return { root, repo, lines: () => printed(root) };
}

test('live posts print one line each, pinned first, and a longer post names what it leaves out', () => {
  const [head, ...rest] = project(doc(post('b1'), post('b2', { until: '2026-12-16', repo: 'mehrlander/home', link: 'https://example.org/x' }),
    post('b3', { done: true }), post('b4', { until: '2026-12-15' }),
    post('b5', { pinned: true, body: 'One\nTwo', images: ['lists/board/b5/1-a.png'], author: { persona: 'sessions' } }))).lines();
  assert.match(head, /^The session board: 3 live posts for every session\. .*board\.py show\./);
  assert.deepEqual(rest, [
    '- [b5] 📌 Post b5 (by sessions, 2026-12-11) [more in `show`: text and images]',
    '- [b1] Post b1 (by session 0a1b2c3d, 2026-12-11)',
    '- [b2] (mehrlander/home) Post b2 (until 2026-12-16, by session 0a1b2c3d, 2026-12-11) https://example.org/x']);
});

test('at most eight posts print, then a count of the rest; no live post prints nothing', () => {
  const rest = project(doc(...Array.from({ length: 11 }, (_, i) => post(`b${i}`)))).lines().slice(1);
  assert.equal(rest.length, 9);
  assert.equal(rest[8], '+3 more in `show`.');
  assert.deepEqual(project(doc(post('b1', { done: true }))).lines(), []);
});

test('the fetched main is read before the working tree', () => {
  const p = project(doc(post('main')));
  p.repo.put({ 'lists/board.json': doc(post('tree')) });
  assert.match(p.lines()[1], /\[tree\]/, 'with no origin/main, the working tree');
  p.repo.git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.match(p.lines()[1], /\[main\]/);
});

test('a board nobody can read is named in one line, not passed over', () => {
  for (const root of [scratch('session-board-none-'), project('not json').root]) {
    const out = printed(root);
    assert.equal(out.length, 1);
    assert.match(out[0], /could not be read\. .*board\.py show$/);
  }
});

test('registered once, for startup, resume and compact', () => {
  const conf = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const mine = conf.hooks.SessionStart.filter(e => e.hooks.some(h => h.command.includes('session-board.py')));
  assert.deepEqual(mine.map(e => [e.matcher, e.hooks.length]), [['startup|resume|compact', 1]]);
});
