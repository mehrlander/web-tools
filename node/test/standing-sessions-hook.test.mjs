// skills/hooks/standing-sessions.py: the line that names the standing sessions
// at session start, and the lookup that turns a name into a session id. The
// lookup's GitHub read runs against a stand-in `gh` on PATH.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/standing-sessions.py');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'standing-sessions-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const CONFIG = {
  sessions: 'sessions',
  standing: [
    { name: 'bach', label: 'Bach', emoji: '🎼', session: 'session_01OLD' },
    { name: 'basho', label: 'Bashō', emoji: '🐸', session: 'session_01FROG' },
  ],
  programs: [
    { name: 'code', label: 'Code', emoji: '⚙️', session: 'session_01CODE' },
    { name: 'idle', label: 'Idle', emoji: '🌱' },
  ],
};

function project(name, config) {
  const root = path.join(tmp, name, 'root');
  mkdirSync(root, { recursive: true });
  if (config) {
    const store = path.join(root, 'web-tools-private');
    mkdirSync(path.join(store, 'sessions', 'tools'), { recursive: true });
    mkdirSync(path.join(store, '.git'));
    writeFileSync(path.join(store, 'sessions', 'tools', 'on-stop.sh'), '');
    writeFileSync(path.join(store, '.web-tools.json'), JSON.stringify(config));
  }
  return root;
}

// A `gh` that prints `config`, or fails when given none.
function run(root, args = [], config) {
  const bin = mkdtempSync(path.join(tmp, 'bin-'));
  writeFileSync(path.join(bin, 'gh'), config
    ? `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(config)}\nJSON\n` : '#!/bin/sh\nexit 1\n');
  chmodSync(path.join(bin, 'gh'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: root };
  delete env.SESSIONS_STORE;
  return spawnSync('python3', [HOOK, ...args], { encoding: 'utf8', env, input: '' });
}

test('the hook names each declared session with its emoji, in one line', () => {
  const out = run(project('line', CONFIG));
  assert.equal(out.status, 0);
  assert.equal(out.stdout.trim().split('\n').length, 1);
  assert.ok(out.stdout.startsWith("The owner's standing sessions: 🎼 Bach, 🐸 Bashō. Program sessions: ⚙️ Code. "), out.stdout);
  assert.ok(out.stdout.trim().endsWith(`python3 ${HOOK} <name>`));
  assert.ok(!out.stdout.includes('Idle'), 'a program with no session is not named');
});

test('the hook takes GitHub\'s main over an older checkout', () => {
  const out = run(project('older', { ...CONFIG, standing: [] }), [], CONFIG);
  assert.match(out.stdout, /🎼 Bach, 🐸 Bashō/);
});

test('the hook is silent with no checkout or nothing declared', () => {
  for (const root of [project('none'), project('empty', { sessions: 'sessions' })]) {
    const out = run(root);
    assert.deepEqual([out.status, out.stdout], [0, '']);
  }
  assert.equal(run(project('none-live'), [], CONFIG).stdout, '', 'GitHub is not asked without a checkout');
});

test('the lookup prints the id on GitHub\'s main, which a hand-off changes before a checkout is updated', () => {
  const root = project('lookup', CONFIG);
  const moved = { ...CONFIG, standing: [{ ...CONFIG.standing[0], session: 'session_01NEW' }, CONFIG.standing[1]] };
  assert.equal(run(root, ['bach'], moved).stdout, 'session_01NEW\n');
  assert.equal(run(root, ['bach']).stdout, 'session_01OLD\n', 'the checkout answers where gh cannot');
  assert.equal(run(root, ['Bashō']).stdout, 'session_01FROG\n');
  assert.equal(run(root, ['BASHO']).stdout, 'session_01FROG\n');
  assert.equal(run(root, ['code']).stdout, 'session_01CODE\n');
});

test('an unknown name exits 2 with nothing on stdout', () => {
  const out = run(project('unknown', CONFIG), ['dante'], CONFIG);
  assert.deepEqual([out.status, out.stdout], [2, '']);
  assert.match(out.stderr, /dante/);
});

test('registered once, for startup, resume and compact', () => {
  const conf = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const mine = conf.hooks.SessionStart.filter(e => e.hooks.some(h => h.command.includes('standing-sessions.py')));
  assert.deepEqual(mine.map(e => e.matcher), ['startup|resume|compact']);
});
