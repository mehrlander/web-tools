// skills/hooks/standing-pass.py: a session takes a standing role under the
// role's title, and the manifest keeps the earlier holders. The manifest is
// node/test/fixtures/standing-manifest.json, and the registry it is pushed to
// is a bare repository made here; nothing reads or writes GitHub.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'skills/hooks/standing-pass.py');
const FIXTURE = readFileSync(path.join(repoRoot, 'node/test/fixtures/standing-manifest.json'), 'utf8');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'standing-pass-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const NEW = 'session_01NewSession0001';
const WHEN = '2026-12-22T18:40:00Z';
const GIT_ENV = { GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.invalid', GIT_COMMITTER_NAME: 't',
  GIT_COMMITTER_EMAIL: 't@example.invalid', GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' };
const git = (cwd, ...args) => execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: { ...process.env, ...GIT_ENV } });

// The script's functions, called in one Python process: [name, args] each.
function call(calls) {
  return JSON.parse(execFileSync('python3', ['-c', `
import importlib.util, json, sys
def load(name, file):
    spec = importlib.util.spec_from_file_location(name, file)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod
sp = load("standing_pass", sys.argv[1])
ss = sp.sessions_module()
out = []
for name, args in json.loads(sys.argv[2]):
    try:
        got = getattr(ss, name)(*args) if name == "same_title" else getattr(sp, name)(*args, ss)
        out.append(got)
    except sp.Refused as why:
        out.append({"refused": str(why)})
print(json.dumps(out))
`, SCRIPT, JSON.stringify(calls)], { encoding: 'utf8' }));
}
const passed = (name, title, session = NEW, text = FIXTURE) => ['passed', [text, name, session, title, WHEN]];

test('a title is a role\'s when it is the emoji, a space and the label', () => {
  const same = (a, b) => ['same_title', [a, b]];
  assert.deepEqual(call([
    same('🎼 Bach', '🎼 Bach'), same('✂️ Fénéon', '✂ Fénéon'), same('✂️ Fénéon', '✂️ Fe\u0301ne\u0301on'),
    same(' 🎼  Bach ', '🎼 Bach'), same('Bach', '🎼 Bach'), same('🎼 bach', '🎼 Bach'),
    same('🎼 Bach - retired 2026-12-22', '🎼 Bach'), same('✂️ Feneon', '✂️ Fénéon'), same('', ''),
  ]), [true, true, true, true, false, false, false, false, false],
  'the variation selector, composition and spacing are set aside; the emoji, case, accents and a suffix count');
  const [wrong, unknown] = call([passed('bach', 'Bach'), passed('dante', '🎼 Dante')]);
  assert.match(wrong.refused, /'Bach' is not the role's title, '🎼 Bach'/);
  assert.match(unknown.refused, /no standing role is named 'dante'/);
});

test('a pass sets session and since, and appends the previous holder to past', () => {
  const [[text, before, change]] = call([passed('feneon', '✂️ Fénéon')]);
  assert.equal(before.session, 'session_01HolderFeneon01');
  assert.deepEqual(change, { session: NEW, since: WHEN, past: [{ session: 'session_01HolderFeneon01', to: WHEN }] },
    'an entry with no since gives a past entry with no from');
  const was = FIXTURE.split('\n'), now = text.split('\n');
  assert.equal(now.length, was.length, 'a one-line entry stays on its line');
  assert.deepEqual(now.filter((l, i) => l !== was[i]), [
    `    { "name": "feneon", "label": "Fénéon", "emoji": "✂️", "session": "${NEW}", "since": "${WHEN}", ` +
    `"past": [{ "session": "session_01HolderFeneon01", "to": "${WHEN}" }] }`], 'and no other line changes');
});

test('a pass of a role that was passed before keeps the earlier past entries and records from', () => {
  const [[text, , change]] = call([passed('Bach', '🎼 Bach')]);
  assert.deepEqual(change.past, [
    { session: 'session_01EarlierBach001', to: '2026-12-01T09:00:00Z' },
    { session: 'session_01HolderBach0001', from: '2026-12-01T09:00:00Z', to: WHEN }]);
  const bach = JSON.parse(text).standing[0];
  assert.deepEqual([bach.session, bach.since, bach.past.length], [NEW, WHEN, 2]);
  assert.deepEqual(JSON.parse(text).programs, JSON.parse(FIXTURE).programs);
});

test('a pass of a program\'s role edits its many-line entry in place', () => {
  const [[text]] = call([passed('code', '⚙️ Code')]);
  assert.ok(text.includes([
    '      "emoji": "⚙️",',
    `      "session": "${NEW}",`,
    `      "since": "${WHEN}",`,
    '      "past": [',
    `        { "session": "session_01HolderCode0001", "to": "${WHEN}" }`,
    '      ],',
    '      "path": "programs/code",',
    '      "watches": [',
    '        "lib/"',
    '          ]',
  ].join('\n')), text);
  const [[idle, before, change]] = call([passed('idle', '🌱 Idle')]);
  assert.equal(before.session, undefined);
  assert.deepEqual(change, { session: NEW, since: WHEN }, 'a role with no holder gains one and no past entry');
  assert.ok(idle.includes(`      "path": "programs/idle",\n      "session": "${NEW}",\n      "since": "${WHEN}"\n    }`), idle);
});

test('the session that holds a role changes nothing by taking it again', () => {
  const [[text, before, change]] = call([passed('bach', '🎼 Bach', 'session_01HolderBach0001')]);
  assert.deepEqual([text, change, before.since], [null, null, '2026-12-01T09:00:00Z']);
});

// ── The write, against a bare repository ────────────────────────────────────

function registry(name) {
  const bare = path.join(tmp, name, 'registry.git');
  const root = path.join(tmp, name, 'root');
  const store = path.join(root, 'web-tools-private');
  mkdirSync(bare, { recursive: true });
  git(bare, 'init', '-q', '--bare', '-b', 'main');
  mkdirSync(path.join(store, 'sessions', 'tools'), { recursive: true });
  git(store, 'init', '-q', '-b', 'main');
  git(store, 'remote', 'add', 'origin', bare);
  writeFileSync(path.join(store, 'sessions', 'tools', 'on-stop.sh'), '');
  writeFileSync(path.join(store, '.web-tools.json'), FIXTURE);
  git(store, 'add', '-A');
  git(store, 'commit', '-q', '-m', 'the fixture');
  git(store, 'push', '-q', 'origin', 'main');
  const manifest = () => git(bare, 'show', 'main:.web-tools.json');
  const run = (args, session = 'cse_01NewSession0001') => {
    const env = { ...process.env, ...GIT_ENV, CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_REMOTE_SESSION_ID: session };
    delete env.SESSIONS_STORE;
    if (session === null) delete env.CLAUDE_CODE_REMOTE_SESSION_ID;
    return spawnSync('python3', [SCRIPT, ...args], { encoding: 'utf8', env });
  };
  return { bare, store, manifest, run };
}

test('a dry run prints the change with this session\'s id and writes nothing', () => {
  const r = registry('dry');
  const out = r.run(['take', 'feneon', '--title', '✂️ Fénéon', '--dry-run']);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^Dry run: nothing was written\. session_01NewSession0001 would take ✂️ Fénéon from session_01HolderFeneon01/);
  assert.match(out.stdout, /\n\+ {4}\{ "name": "feneon", .*"session": "session_01NewSession0001", "since": "\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", "past": \[\{ "session": "session_01HolderFeneon01", "to": "/);
  assert.equal(r.manifest(), FIXTURE);
  assert.equal(git(r.bare, 'rev-list', '--count', 'main').trim(), '1');
});

test('a take commits the change to main and prints the handover steps', () => {
  const r = registry('take');
  const out = r.run(['take', 'feneon', '--title', '✂️ Fénéon']);
  assert.equal(out.status, 0, out.stderr);
  const day = new Date().toISOString().slice(0, 10);
  assert.match(out.stdout, /^session_01NewSession0001 now holds ✂️ Fénéon, taken from session_01HolderFeneon01\./);
  assert.ok(out.stdout.includes(`1. Rename the previous holder: set_session_title, session_id session_01HolderFeneon01, title "✂️ Fénéon - retired ${day}".`), out.stdout);
  assert.match(out.stdout, /\n2\. Ask it for a brief: send_message, session_id session_01HolderFeneon01, /);
  assert.ok(out.stdout.includes(`git -C ${r.store} pull --ff-only origin main`), 'the checkout the hooks read is named for an update');
  const feneon = JSON.parse(r.manifest()).standing[1];
  assert.equal(feneon.session, 'session_01NewSession0001');
  assert.deepEqual(feneon.past.map(p => p.session), ['session_01HolderFeneon01']);
  assert.equal(feneon.past[0].to, feneon.since);
  assert.match(git(r.bare, 'log', '-1', '--format=%B', 'main'),
    /^standing: feneon passes to session_01NewSession0001\n\nClaude-Session: https:\/\/claude\.ai\/code\/session_01NewSession0001\n/);
  assert.equal(git(r.bare, 'diff', '--name-only', 'main~1', 'main').trim(), '.web-tools.json');

  const again = r.run(['take', 'feneon', '--title', '✂️ Fénéon']);
  assert.match(again.stdout, /^session_01NewSession0001 already holds ✂️ Fénéon \(since .*\)\. Nothing was changed\.\n$/);
  assert.equal(git(r.bare, 'rev-list', '--count', 'main').trim(), '2', 'the holder\'s second take adds no commit');

  // The earlier holder takes the role back: the log keeps both tenures.
  const back = r.run(['take', 'feneon', '--title', '✂️ Fénéon'], 'cse_01HolderFeneon01');
  assert.equal(back.status, 0, back.stderr);
  assert.deepEqual(JSON.parse(r.manifest()).standing[1].past.map(p => p.session),
    ['session_01HolderFeneon01', 'session_01NewSession0001']);
});

test('a take is refused under another title, for an unknown role, and outside a cloud session', () => {
  const r = registry('refused');
  for (const [args, session, why] of [
    [['take', 'feneon', '--title', 'Fénéon worker'], undefined, /is not the role's title, '✂️ Fénéon'/],
    [['take', 'dante', '--title', '🎼 Dante'], undefined, /no standing role is named 'dante'/],
    [['take', 'feneon', '--title', '✂️ Fénéon'], null, /not a cloud session/],
  ]) {
    const out = r.run(args, session);
    assert.deepEqual([out.status, out.stdout], [2, '']);
    assert.match(out.stderr, why);
  }
  assert.equal(r.manifest(), FIXTURE);
});

test('a take that loses the push to another edit of the manifest keeps that edit', () => {
  const r = registry('race');
  // While the take holds the text it read, another writer adds a key to main.
  const out = execFileSync('python3', ['-c', `
import importlib.util, json, subprocess, sys
spec = importlib.util.spec_from_file_location("standing_pass", sys.argv[1])
sp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sp)
ss = sp.sessions_module()
bare, store = sys.argv[2], sys.argv[3]
calls = []
def edit(text):
    calls.append(text)
    if len(calls) == 1:
        with open(store + "/.web-tools.json", "w", encoding="utf-8") as fh:
            fh.write(text.replace('"sessions": "sessions",', '"sessions": "sessions",\\n  "note": "added meanwhile",'))
        subprocess.run(["git", "-C", store, "commit", "-qam", "another edit"], check=True)
        subprocess.run(["git", "-C", store, "push", "-q", "origin", "main"], check=True)
    return sp.passed(text, "feneon", "session_01NewSession0001", "✂️ Fénéon", "2026-12-22T18:40:00Z", ss)[0]
sp.time.sleep = lambda s: None
sp.publish(bare, {}, edit, "standing: feneon passes")
print(json.dumps(["added meanwhile" in c for c in calls]))
`, SCRIPT, r.bare, r.store], { encoding: 'utf8', env: { ...process.env, ...GIT_ENV } });
  assert.deepEqual(JSON.parse(out), [false, true], 'the second attempt edits the text the other writer left');
  const landed = JSON.parse(r.manifest());
  assert.equal(landed.note, 'added meanwhile');
  assert.equal(landed.standing[1].session, 'session_01NewSession0001');
  assert.equal(git(r.bare, 'rev-list', '--count', 'main').trim(), '3');
});

test('status lists each role with its holder, since and earlier holders', () => {
  const r = registry('status');
  const bin = mkdtempSync(path.join(tmp, 'bin-'));
  writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const out = spawnSync('python3', [SCRIPT, 'status'], { encoding: 'utf8',
    env: { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, CLAUDE_PROJECT_DIR: path.dirname(r.store), SESSIONS_STORE: '' } });
  assert.equal(out.status, 0, out.stderr);
  assert.deepEqual(out.stdout.trim().split('\n'), [
    '🎼 Bach (bach): session_01HolderBach0001, since 2026-12-01T09:00:00Z',
    '    earlier: session_01EarlierBach001, an unrecorded time to 2026-12-01T09:00:00Z',
    '✂️ Fénéon (feneon): session_01HolderFeneon01, since an unrecorded time',
    '⚙️ Code (code): session_01HolderCode0001, since an unrecorded time',
  ]);
});
