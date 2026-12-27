// skills/hooks/session-board.py: what of the session board a session is given
// at its start, on resume and after a compaction. The board is served by a
// stand-in `gh`, or by a git checkout made here where `gh` fails.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/session-board.py');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'session-board-hook-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const post = (id, over = {}) => ({ id, title: `Post ${id}`, author: { short: '0a1b2c3d' }, created_at: '2026-12-11T00:00:00Z', ...over });
const doc = (...items) => JSON.stringify({ title: 'Board', items });

// A project folder with a `gh` that prints `served`, or fails where it is null.
let made = 0;
function project(served) {
  const root = path.join(tmp, `p${made++}`), bin = path.join(root, 'bin');
  mkdirSync(bin, { recursive: true });
  if (served !== null) writeFileSync(path.join(root, 'served'), served);
  writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nexec cat '${path.join(root, 'served')}' 2>/dev/null\n`, { mode: 0o755 });
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: root, WEB_TOOLS_BOARD_TODAY: '2026-12-16' };
  delete env.WEB_TOOLS_BOARD_REPO;
  return { root, lines: () => {
    const out = spawnSync('python3', [HOOK], { encoding: 'utf8', env, input: '{"hook_event_name":"SessionStart","source":"compact"}' });
    assert.deepEqual([out.status, out.stderr], [0, '']);
    return out.stdout.replace(/\r\n/g, '\n').trim().split('\n').filter(Boolean);
  } };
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

test('where GitHub does not answer the checkout is read, its origin/main before its working tree', () => {
  const p = project(null), repo = path.join(p.root, 'web-tools-private');
  const git = (...args) => execFileSync('git', ['-C', repo, '-c', 'user.name=t', '-c', 'user.email=t@example.org', '-c', 'core.hooksPath=/dev/null', ...args], { stdio: 'pipe' });
  mkdirSync(path.join(repo, 'lists'), { recursive: true });
  execFileSync('git', ['init', '-q', repo]);
  git('remote', 'add', 'origin', 'https://github.com/mehrlander/web-tools-private.git');
  const board = path.join(repo, 'lists', 'board.json');
  writeFileSync(board, doc(post('main')));
  git('add', '-A');
  git('commit', '-qm', 'board');
  writeFileSync(board, doc(post('tree')));
  assert.match(p.lines()[1], /\[tree\]/, 'with no origin/main, the working tree');
  git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  assert.match(p.lines()[1], /\[main\]/);
});

test('a board nobody can read is named in one line, not passed over', () => {
  for (const served of [null, 'not json']) {
    const out = project(served).lines();
    assert.equal(out.length, 1);
    assert.match(out[0], /could not be read\. .*board\.py show$/);
  }
});

test('registered once, for startup, resume and compact', () => {
  const conf = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const mine = conf.hooks.SessionStart.filter(e => e.hooks.some(h => h.command.includes('session-board.py')));
  assert.deepEqual(mine.map(e => [e.matcher, e.hooks.length]), [['startup|resume|compact', 1]]);
});
