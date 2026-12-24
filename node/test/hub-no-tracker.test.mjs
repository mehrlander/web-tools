// The repo-wide tracker (tasks, inquiries, assessments, board.*) lives in
// mehrlander/web-tools-private under tracker/. A session following an older
// instruction would recreate tracker/ here, and the files would sit unseen by
// the board, the Inquiries view and the private repo's checks. This fails on
// any file under tracker/ in the hub, tracked or not.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

test('the hub holds no tracker/ (it lives in web-tools-private)', () => {
  const tracked = execFileSync('git', ['ls-files', '--', 'tracker'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  const dir = path.join(repoRoot, 'tracker');
  const onDisk = existsSync(dir) ? readdirSync(dir, { recursive: true }).map((f) => `tracker/${f}`) : [];
  assert.deepEqual([...new Set([...tracked, ...onDisk])], [],
    'move these to mehrlander/web-tools-private tracker/ and delete them here');
});
