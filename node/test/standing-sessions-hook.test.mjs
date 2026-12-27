// skills/hooks/standing-sessions.py: the line that names the standing sessions
// at session start, and the lookup that turns a name into a session id. The
// lookup's GitHub read runs against a stand-in `gh` on PATH. The line a cloud
// session gets by where its id stands (no role, a role's holder, an earlier
// holder) is read against node/test/fixtures/standing-manifest.json.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { py } from './python.mjs';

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

// A `gh` that prints `config`, or fails when given none, and leaves a mark that
// it was asked. `session` is the cloud
// session's id; without one the run is not a cloud session's, whatever machine
// the suite runs on.
function run(root, args = [], config, session) {
  const bin = mkdtempSync(path.join(tmp, 'bin-'));
  writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\n: > '${bin}/asked'\n`
    + (config ? `cat <<'JSON'\n${JSON.stringify(config)}\nJSON\n` : 'exit 1\n'));
  chmodSync(path.join(bin, 'gh'), 0o755);
  const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: root, TMPDIR: tmp };
  delete env.SESSIONS_STORE;
  delete env.CLAUDE_CODE_REMOTE_SESSION_ID;
  if (session) env.CLAUDE_CODE_REMOTE_SESSION_ID = session;
  return { ...spawnSync('python3', [HOOK, ...args], { encoding: 'utf8', env, input: '' }), asked: existsSync(path.join(bin, 'asked')) };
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
  const { stdout, asked } = run(project('none-live'), [], CONFIG);
  assert.deepEqual([stdout, asked], ['', false], 'GitHub is not asked without a checkout');
  assert.ok(run(project('live', CONFIG), [], CONFIG).asked, 'and is with one');
});

test('the lookup prints the id on GitHub\'s main, which a hand-off changes before a checkout is updated', () => {
  const root = project('lookup', CONFIG);
  const moved = { ...CONFIG, standing: [{ ...CONFIG.standing[0], session: 'session_01NEW' }, CONFIG.standing[1]] };
  assert.equal(run(root, ['bach'], moved).stdout, 'session_01NEW\n');
  assert.equal(run(root, ['bach']).stdout, 'session_01OLD\n', 'the checkout answers where gh cannot');
  assert.equal(run(root, ['Bashō']).stdout, 'session_01FROG\n');
  assert.equal(run(root, ['BASHO']).stdout, 'session_01FROG\n');
  assert.equal(run(root, ['Bách']).stdout, 'session_01OLD\n', 'an accent the name does not have');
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
  assert.equal(got[1], 'Read this session\'s title, created_at and parent_session_id (get_session, no id), then run: ' +
    `python3 ${PASS} check --title "<title>" --created <created_at> [--parent <parent_session_id>]. ` +
    'It gives this session a standing role when the title is that role\'s ("🎼 Bach", "✂️ Fénéon", "⚙️ Code") and the session has no parent.');
});

test('a session whose title check found a parent is not asked again; one with no parent is asked at each start', () => {
  const root = project('checked', FIXTURE);
  const save = (id, parent) => {
    mkdirSync(path.join(tmp, 'standing-title'), { recursive: true });
    writeFileSync(path.join(tmp, 'standing-title', `${id}.json`), JSON.stringify({ title: 'A worker', parent, at: '2026-12-22T18:00:00Z' }));
  };
  save('01ChildWorker0001', 'session_01HolderBach0001');
  save('01OwnerStarted001', '');
  assert.equal(lines(run(root, [], FIXTURE, 'cse_01ChildWorker0001')).length, 1);
  assert.equal(lines(run(root, [], FIXTURE, 'cse_01OwnerStarted001')).length, 2);
});

test('what GitHub answers is saved beside the checkout, and read before the checkout\'s manifest', () => {
  const stale = { ...FIXTURE, standing: [{ ...FIXTURE.standing[0], session: 'session_01EarlierBach001', past: [] }, FIXTURE.standing[1]] };
  const root = project('saved', stale);
  const saved = path.join(root, 'web-tools-private', '.git', 'standing-declarations.json');
  assert.equal(run(root, ['bach']).stdout, 'session_01EarlierBach001\n', 'before any read of main, the manifest answers');
  assert.ok(!existsSync(saved));
  run(root, [], FIXTURE, 'cse_01SomeWorker0001');
  const kept = JSON.parse(readFileSync(saved, 'utf8'));
  assert.deepEqual([kept.standing, kept.programs], [FIXTURE.standing, FIXTURE.programs]);
  assert.match(kept.read_at, /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
  assert.equal(run(root, ['bach']).stdout, 'session_01HolderBach0001\n', 'with GitHub unreachable, the saved copy answers');
});

test('a role\'s holder is told what answers "pass the baton", and after its hand-off that it has retired', () => {
  const root = project('holder', FIXTURE);
  for (const [session, title] of [['cse_01HolderBach0001', '🎼 Bach'], ['cse_01HolderCode0001', '⚙️ Code']]) {
    const got = lines(run(root, [], FIXTURE, session));
    assert.equal(got.length, 2);
    assert.match(got[0], /^The owner's standing sessions: /);
    assert.equal(got[1], `This session holds the standing role ${title}. When the owner says to pass the baton, run: ` +
      `python3 ${PASS} hand-off, and carry out the steps it prints. ` +
      'If its title ends "- retired <date>", it has already handed the role off: start no new work for it.');
  }
  mkdirSync(path.join(tmp, 'standing-title'), { recursive: true });
  const mark = path.join(tmp, 'standing-title', '01HolderCode0001.json');
  writeFileSync(mark, JSON.stringify({ title: '⚙️ Code - retired 2026-12-22', parent: '', prompt: '/s/hand-off-code.md' }));
  const [, retired] = lines(run(root, [], FIXTURE, 'cse_01HolderCode0001'));
  rmSync(mark);
  assert.match(retired, /^This session has retired from the standing role ⚙️ Code and gave the owner the prompt that starts the next holder, \/s\/hand-off-code\.md; no session has taken the role yet\. Start no new work for the role beyond what its scheduled tasks ask/);
  assert.ok(retired.endsWith(`run: python3 ${PASS} take code --title "⚙️ Code"`), retired);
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
    'If you have already sent the brief, or the owner\'s hand-off prompt carried it, do not send it again; only forward what your children send. ' +
    'A child\'s @parent is still this session: while a child is running, forward what it sends to the holder, and ask not to be archived until the last one finishes. ' +
    'Disable this session\'s pending idle prod (update_trigger, enabled false) and unsubscribe from its pull requests (unsubscribe_pr_activity). ' +
    'Start no new work for the role.');
  // A session that took a role back is its holder again, though `past` still lists it.
  const back = { ...FIXTURE, standing: [{ ...FIXTURE.standing[0], session: 'session_01EarlierBach001' }, FIXTURE.standing[1]] };
  assert.match(lines(run(project('back', back), [], back, 'cse_01EarlierBach001'))[1], /^This session holds the standing role 🎼 Bach\./);
});

test('where GitHub does not answer, a session the copy names is told its role was not checked, and no other is', () => {
  const start = (name, session) => lines(run(project(name, FIXTURE), [], undefined, session));
  const earlier = start('offline', 'cse_01EarlierBach001');
  assert.deepEqual([earlier.length, earlier[1]], [2, 'GitHub did not answer, so whether this session holds the standing role 🎼 Bach, as the copy on this ' +
    `machine says it did, was not checked. Before work for the role, run: python3 ${HOOK}`]);
  assert.match(start('offline-holder', 'cse_01HolderBach0001')[1], /the standing role 🎼 Bach, as the copy on this machine says it does, was not checked/);
  assert.equal(start('offline-new', 'cse_01SomeWorker0001').length, 1);
});

test('the lookup takes main\'s word that nobody holds a name, and says when it reads a copy', () => {
  const root = project('final', CONFIG);
  const gone = run(root, ['bach'], { ...CONFIG, standing: [CONFIG.standing[1]] });
  assert.deepEqual([gone.status, gone.stdout], [2, '']);
  rmSync(path.join(root, 'web-tools-private/.git/standing-declarations.json'), { force: true });
  assert.match(run(root, ['bach']).stderr, /^standing-sessions: GitHub did not answer; read from the checkout's manifest, as old as its last pull\n$/);
  run(root, [], CONFIG);
  const copy = run(root, ['bach']);
  assert.equal(copy.stdout, 'session_01OLD\n');
  assert.match(copy.stderr, /read from the copy saved at \d{4}-\d\d-\d\dT/);
  assert.equal(run(root, ['bach'], CONFIG).stderr, '');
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

test('session-detail-caption.py\'s standing() reads the saved declarations before the checkout\'s manifest', () => {
  // The checkout names this session as Code's holder; main, as saved, names another.
  const stale = { ...FIXTURE, programs: [{ ...FIXTURE.programs[0], session: 'session_01EarlierCode001' }] };
  const root = project('caption', stale);
  const ask = () => py('skills/hooks/session-detail-caption.py', `
m.PROGRAMS = os.devnull
got = [m.standing({"CLAUDE_CODE_REMOTE_SESSION_ID": s, "CLAUDE_PROJECT_DIR": args}) for s in ("cse_01EarlierCode001", "cse_01HolderCode0001")]
[g and g.get("name") for g in got]
`, { args: root, env: (({ SESSIONS_STORE, WEB_TOOLS_PROGRAMS, ...rest }) => rest)(process.env) });
  assert.deepEqual(ask(), ['code', null]);
  run(root, [], FIXTURE, 'cse_01SomeWorker0001');   // a session start saves what main declares
  assert.deepEqual(ask(), [null, 'code']);
});
