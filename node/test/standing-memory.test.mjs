// A standing session's memory (skills/hooks/memory.py): data in web-tools-private,
// edited by the session through the script and printed to it as plain lines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

const SCRIPT = path.join(repoRoot, 'skills/hooks/memory.py');
const root = scratch('memory-'), file = path.join(root, 'personas/bach/memory.json');
mkdirSync(path.dirname(file), { recursive: true });
writeFileSync(path.join(root, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'code', session: 'session_01Code' }],
  standing: [{ name: 'bach', label: 'Bach', session: 'session_01Bach', context: ['mehrlander/web-tools-private:personas/bach/memory.json', 'inquiries'] }] }));
writeFileSync(file, JSON.stringify({ insights: [], owner: [{ id: 'aa', text: 'Likes short rows.', seen: ['2026-12-24'] }], mistakes: [] }));
const run = (session, ...args) => {
  const r = spawnSync('python3', ['-B', SCRIPT, ...args], { cwd: root, encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_REMOTE_SESSION_ID: session } });
  return { ok: r.status === 0, out: r.stdout, err: r.stderr };
};
const kept = () => JSON.parse(readFileSync(file, 'utf8'));

test('a session edits the memory of the role it holds, and sees plain lines', () => {
  assert.match(run('cse_01Bach', 'show').out, /## The owner\n\n- Likes short rows\. \(2026-12-24\) \[aa\]\n/);
  assert.ok(run('cse_01Bach', 'add', 'mistakes', 'Cut too much.', '--seen', '2026-12-28').ok);
  const { id } = kept().mistakes[0];
  assert.ok(run('cse_01Bach', 'change', id, '--seen', '2026-12-27').ok);
  assert.deepEqual(kept().mistakes, [{ id, text: 'Cut too much.', seen: ['2026-12-27', '2026-12-28'] }]);
  assert.ok(run('cse_01Bach', 'drop', id).ok);
  assert.deepEqual(kept().mistakes, []);
});

test('an edit that cannot stand leaves the memory as it was', () => {
  const before = readFileSync(file, 'utf8');
  for (const [session, args, why] of [
    ['cse_01Bach', ['add', 'owner', 'x'.repeat(3000)], /past 3,000/], ['cse_01Bach', ['add', 'owner', 'a \u2014 b'], /em dash/],
    ['cse_01Bach', ['drop', 'zz'], /no entry zz/], ['cse_01Other', ['add', 'owner', 'a'], /holds no role/], ['cse_01Code', ['add', 'owner', 'a'], /lists no memory/]]) {
    const r = run(session, ...args);
    assert.ok(!r.ok); assert.match(r.err, why);
  }
  assert.equal(readFileSync(file, 'utf8'), before);
});
