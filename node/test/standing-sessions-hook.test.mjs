// skills/hooks/standing-sessions.py: the line that names the standing sessions
// at session start, and the lookup that turns a name into a session id. The
// lookup's GitHub read runs against a stand-in `gh` on PATH. The line a cloud
// session gets by where its id stands (no role, a role's holder, an earlier
// holder) is read against node/test/fixtures/standing-manifest.json.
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

// A `gh` that prints `config`, or fails when given none. `session` is the cloud
// session's id; without one the run is not a cloud session's, whatever machine
// the suite runs on.
function run(root, args = [], config, session) {
  const bin = mkdtempSync(path.join(tmp, 'bin-'));
  writeFileSync(path.join(bin, 'gh'), config
    ? `#!/bin/sh\ncat <<'JSON'\n${JSON.stringify(config)}\nJSON\n` : '#!/bin/sh\nexit 1\n');
  chmodSync(path.join(bin, 'gh'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: root };
  delete env.SESSIONS_STORE;
  delete env.CLAUDE_CODE_REMOTE_SESSION_ID;
  if (session) env.CLAUDE_CODE_REMOTE_SESSION_ID = session;
  return spawnSync('python3', [HOOK, ...args], { encoding: 'utf8', env, input: '' });
}

test('the hook names each declared session with its emoji, in one line', () => {
  const out = run(project('line', CONFIG));
  assert.equal(out.status, 0);
  assert.equal(out.stdout.trim().split('\n').length, 1);
  assert.ok(out.stdout.startsWith("The owner's standing sessions: 🎼 Bach, 🐸 Bashō. Program sessions: ⚙️ Code. "), out.stdout);
  assert.ok(out.stdout.includes(` For the id send_message takes: python3 ${HOOK} <name> (with --title before the name, `), out.stdout);
  assert.ok(out.stdout.trim().endsWith('Pass the title as session_name and the id as session_id: a session that passed its role on and was renamed then refuses the message.'));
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

test('--title adds the title on a second line, and the id stays alone on the first', () => {
  const root = project('title', CONFIG);
  assert.equal(run(root, ['--title', 'basho']).stdout, 'session_01FROG\n🐸 Bashō\n');
  assert.equal(run(root, ['code', '--title']).stdout, 'session_01CODE\n⚙️ Code\n');
  assert.equal(run(root, ['basho']).stdout, 'session_01FROG\n');
});

// ── The second line, by where a cloud session's id stands ───────────────────

const FIXTURE = JSON.parse(readFileSync(path.join(repoRoot, 'node/test/fixtures/standing-manifest.json'), 'utf8'));
const PASS = path.join(repoRoot, 'skills/hooks/standing-pass.py');
const lines = (out) => out.stdout.trim().split('\n');

test('a cloud session that holds no role is told how a role\'s title takes the role', () => {
  const got = lines(run(project('non-holder', FIXTURE), [], FIXTURE, 'cse_01SomeWorker0001'));
  assert.equal(got.length, 2);
  assert.match(got[0], /^The owner's standing sessions: 🎼 Bach, ✂️ Fénéon\. Program sessions: ⚙️ Code\. /);
  assert.equal(got[1], 'If this session\'s title (get_session, no id) is one of "🎼 Bach" (bach), "✂️ Fénéon" (feneon), ' +
    `"⚙️ Code" (code), run: python3 ${PASS} take <name> --title "<title>"`);
});

test('a role\'s holder gets the one line it got before', () => {
  for (const session of ['cse_01HolderBach0001', 'cse_01HolderCode0001']) {
    const got = lines(run(project(`holder-${session}`, FIXTURE), [], FIXTURE, session));
    assert.equal(got.length, 1);
    assert.match(got[0], /^The owner's standing sessions: /);
  }
  assert.equal(lines(run(project('local', FIXTURE), [], FIXTURE)).length, 1, 'and so does a session that is not a cloud session');
});

test('an earlier holder of a role is told to wind down, by GitHub\'s main where its checkout predates the pass', () => {
  // The checkout still names this session as Bach's holder; main lists it in `past`.
  const stale = { ...FIXTURE, standing: [{ ...FIXTURE.standing[0], session: 'session_01EarlierBach001', past: [] }, FIXTURE.standing[1]] };
  const got = lines(run(project('past', stale), [], FIXTURE, 'cse_01EarlierBach001'));
  assert.equal(got.length, 2);
  assert.equal(got[1], 'This session held the standing role 🎼 Bach until 2026-12-01T09:00:00Z; session_01HolderBach0001 holds it now. ' +
    'Wind down: send that session (send_message, session_id session_01HolderBach0001) a brief of work in flight: open pull ' +
    'requests, held documents, child sessions with their ids, decisions waiting. Tell each child session the holder\'s id. ' +
    'Cancel this session\'s pending check-in (delete_trigger) and unsubscribe from its pull requests (unsubscribe_pr_activity). ' +
    'Start no new work for the role.');
  // A session that took a role back is its holder again, though `past` still lists it.
  const back = { ...FIXTURE, standing: [{ ...FIXTURE.standing[0], session: 'session_01EarlierBach001' }, FIXTURE.standing[1]] };
  assert.equal(lines(run(project('back', back), [], back, 'cse_01EarlierBach001')).length, 1);
  // Where GitHub does not answer, the checkout gives the first line and no second.
  assert.equal(lines(run(project('offline', FIXTURE), [], undefined, 'cse_01EarlierBach001')).length, 1);
  assert.equal(lines(run(project('offline-new', FIXTURE), [], undefined, 'cse_01SomeWorker0001')).length, 1);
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
