// skills/hooks/standing-pass.py: a session takes a standing role under the
// role's title, and the manifest keeps the earlier holders. The manifest is
// node/test/fixtures/standing-manifest.json, and the registry it is pushed to
// is a bare repository made here; nothing reads or writes GitHub.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, 'skills/hooks/standing-pass.py');
const FIXTURE = readFileSync(path.join(repoRoot, 'node/test/fixtures/standing-manifest.json'), 'utf8');
const tmp = mkdtempSync(path.join(os.tmpdir(), 'standing-pass-'));
after(() => rmSync(tmp, { recursive: true, force: true }));

const NEW = 'session_01NewSession0001';
const WHEN = '2026-12-22T18:40:00Z';
// The owner's date now, in the zone session-detail-caption.py reads.
const ownerDay = () => new Date().toLocaleDateString('en-CA', { timeZone: process.env.OWNER_TZ || 'America/Los_Angeles' });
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
for name, args, *more in json.loads(sys.argv[2]):
    try:
        got = getattr(ss, name)(*args) if name == "same_title" else getattr(sp, name)(*args, ss, **(more[0] if more else {}))
        out.append(got)
    except sp.Refused as why:
        out.append({"refused": str(why)})
print(json.dumps(out))
`, SCRIPT, JSON.stringify(calls)], { encoding: 'utf8' }));
}
const passed = (name, title, session = NEW, more = {}) => ['passed', [FIXTURE, name, session, title, WHEN], more];

test('a title is a role\'s when it is the emoji, a space and the label, accents and case aside', () => {
  const same = (a, b) => ['same_title', [a, b]];
  assert.deepEqual(call([
    same('🎼 Bach', '🎼 Bach'), same('✂️ Fénéon', '✂ Fénéon'), same('✂️ Fénéon', '✂️ Fe\u0301ne\u0301on'),
    same(' 🎼  Bach ', '🎼 Bach'), same('🎼 bach', '🎼 Bach'), same('✂️ Feneon', '✂️ Fénéon'), same('🐸 BASHO', '🐸 Bashō'),
    same('Bach', '🎼 Bach'), same('📜 Bach', '🎼 Bach'),
    same('🎼 Bach - retired 2026-12-22', '🎼 Bach'), same('✂️ Fénéons', '✂️ Fénéon'), same('', ''),
  ]), [true, true, true, true, true, true, true, false, false, false, false, false],
  'the variation selector, composition, spacing, case and accents are set aside; the emoji and a suffix count');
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

test('a session that is not newer than the holder is refused unless the owner\'s word overrides', () => {
  const EARLIER = 'session_01EarlierBach001';
  const [was, older, same, newer, unknown, [, , forced], [, , forcedOlder]] = call([
    passed('bach', '🎼 Bach', EARLIER),
    passed('bach', '🎼 Bach', NEW, { created: '2026-11-30T09:00:00Z' }),
    passed('bach', '🎼 Bach', NEW, { created: '2026-12-01T09:00:00Z' }),
    passed('bach', '🎼 Bach', NEW, { created: '2026-12-22T18:00:00+00:00' }),
    passed('feneon', '✂️ Fénéon', NEW, { created: '2020-01-01T00:00:00Z' }),
    passed('bach', '🎼 Bach', EARLIER, { override: true }),
    passed('bach', '🎼 Bach', NEW, { created: '2026-11-30T09:00:00Z', override: true }),
  ]);
  assert.match(was.refused, /held this role before and passed it on, so it is not newer than the holder, session_01HolderBach0001\. .*add --override$/);
  assert.match(older.refused, /was created 2026-11-30T09:00:00Z, before the holder took the role \(2026-12-01T09:00:00Z\).*add --override$/);
  for (const [text] of [same, newer, unknown]) assert.equal(typeof text, 'string', 'created at or after since, or a holder with no since, passes');
  assert.equal(forced.session, EARLIER);
  assert.deepEqual(forced.past.map(p => p.session), [EARLIER, 'session_01HolderBach0001'], 'the log keeps both tenures');
  assert.equal(forcedOlder.session, NEW);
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
  const bin = path.join(tmp, name, 'bin');
  mkdirSync(bin);
  writeFileSync(path.join(bin, 'gh'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const run = (args, session = 'cse_01NewSession0001') => {
    const env = { ...process.env, ...GIT_ENV, CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_REMOTE_SESSION_ID: session,
      TMPDIR: path.join(tmp, name), PATH: `${bin}${path.delimiter}${process.env.PATH}` };
    delete env.SESSIONS_STORE;
    if (session === null) delete env.CLAUDE_CODE_REMOTE_SESSION_ID;
    return spawnSync('python3', [SCRIPT, ...args], { encoding: 'utf8', env });
  };
  return { bare, store, manifest, run, dir: path.join(tmp, name) };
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
  const day = ownerDay();
  assert.match(out.stdout, /^session_01NewSession0001 now holds ✂️ Fénéon, taken from session_01HolderFeneon01\./);
  assert.ok(out.stdout.includes('1. Read the previous holder\'s title: get_session, session_id session_01HolderFeneon01. If it is still "✂️ Fénéon", ' +
    `accents and case aside, rename it: set_session_title, title "✂️ Fénéon - retired ${day}". If it carries another title, as after its own hand-off or an owner's rename, leave it as it is.`), out.stdout);
  assert.match(out.stdout, /\nWhat the role is: the manifest gives this role no description and no charter\./);
  const kept = JSON.parse(readFileSync(path.join(r.store, '.git', 'standing-declarations.json'), 'utf8'));
  assert.equal(kept.standing[1].session, 'session_01NewSession0001', 'the hooks that read the checkout see the new holder at once');
  assert.match(out.stdout, /\n2\. If this session's first message carried the previous holder's brief, read that and ask for none\. Otherwise ask for one: send_message, session_id session_01HolderFeneon01, /);
  assert.doesNotMatch(out.stdout, /Set this session's own title/, 'a session already under the exact title is not told to set it');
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

  // The earlier holder takes the role back only with the override: the log keeps both tenures.
  const refused = r.run(['take', 'feneon', '--title', '✂️ Fénéon'], 'cse_01HolderFeneon01');
  assert.deepEqual([refused.status, refused.stdout], [2, '']);
  assert.match(refused.stderr, /add --override/);
  const back = r.run(['take', 'feneon', '--title', '✂️ Fénéon', '--override'], 'cse_01HolderFeneon01');
  assert.equal(back.status, 0, back.stderr);
  assert.deepEqual(JSON.parse(r.manifest()).standing[1].past.map(p => p.session),
    ['session_01HolderFeneon01', 'session_01NewSession0001']);
});

test('a take under the title typed without its accents sets the session\'s own title to the exact one first', () => {
  const r = registry('plain');
  const out = r.run(['check', '--title', '✂️ feneon']);
  assert.equal(out.status, 0, out.stderr);
  assert.match(out.stdout, /^session_01NewSession0001 now holds ✂️ Fénéon, taken from session_01HolderFeneon01\./);
  assert.ok(out.stdout.includes('1. Set this session\'s own title to the role\'s exact one, which a sender\'s session_name must equal: ' +
    'set_session_title, session_id session_01NewSession0001, title "✂️ Fénéon".'), out.stdout);
  assert.match(out.stdout, /\n2\. Read the previous holder's title: /);
  assert.match(out.stdout, /\n3\. If this session's first message carried the previous holder's brief, /);
  assert.equal(JSON.parse(r.manifest()).standing[1].session, 'session_01NewSession0001');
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

test('check saves the title check, takes the role a parentless session\'s title names, and never takes for a session with a parent', () => {
  const r = registry('check');
  const saved = (id) => JSON.parse(readFileSync(path.join(r.dir, 'standing-title', `${id}.json`), 'utf8'));
  const child = r.run(['check', '--title', '⚙️ Code', '--created', '2026-12-22T18:00:00Z', '--parent', 'session_01HolderBach0001'], 'cse_01ChildWorker0001');
  assert.equal(child.status, 0, child.stderr);
  assert.match(child.stdout, /^Recorded: this session was created by session_01HolderBach0001, so it takes no role by its title and is not asked again\./);
  assert.deepEqual([saved('01ChildWorker0001').title, saved('01ChildWorker0001').parent], ['⚙️ Code', 'session_01HolderBach0001']);
  assert.equal(r.manifest(), FIXTURE);

  const other = r.run(['check', '--title', 'Fix the footer', '--parent', 'None'], 'cse_01OwnerStarted001');
  assert.equal(other.stdout, "No standing role has the title 'Fix the footer'. Nothing was changed.\n");
  assert.equal(saved('01OwnerStarted001').parent, '');
  assert.equal(r.manifest(), FIXTURE);

  const took = r.run(['check', '--title', '⚙️ Code', '--created', '2026-12-22T18:00:00Z']);
  assert.equal(took.status, 0, took.stderr);
  assert.match(took.stdout, /^session_01NewSession0001 now holds ⚙️ Code, taken from session_01HolderCode0001\./);
  assert.match(took.stdout, /\nWhat the role is: the program's charter, mehrlander\/web-tools-private:programs\/code\/README\.md\. Read it before the first step\./);
  assert.equal(JSON.parse(r.manifest()).programs[0].session, 'session_01NewSession0001');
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

test('hand-off has the holder write a brief, composes the prompt from it, and marks the session until a take', () => {
  const r = registry('hand-off');
  const gh = path.join(r.dir, 'bin', 'gh');
  const HOLDER = 'cse_01HolderCode0001';
  const off = (args = [], session = HOLDER) => r.run(['hand-off', ...args], session);
  const unread = off();
  assert.deepEqual([unread.status, unread.stdout], [1, ''], 'without GitHub\'s main it names no role, whatever the checkout says');
  writeFileSync(gh, `#!/bin/sh\nexec git -C '${r.bare}' show main:.web-tools.json\n`, { mode: 0o755 });

  const none = off([], 'cse_01SomeWorker0001'), past = off([], 'cse_01EarlierBach001');
  assert.deepEqual([none.status, none.stdout, past.status, past.stdout], [2, '', 2, '']);
  assert.match(none.stderr, /session_01SomeWorker0001 holds no standing role$/m);
  assert.match(past.stderr, /holds no standing role; it passed 🎼 Bach to session_01HolderBach0001/);

  const first = off();
  assert.equal(first.status, 0, first.stderr);
  assert.match(first.stdout, /^session_01HolderCode0001 holds ⚙️ Code\. To hand it off:\n1\. Write a brief /);
  assert.ok(first.stdout.includes(`python3 ${SCRIPT} hand-off --brief <that file>`), first.stdout);

  const brief = path.join(r.dir, 'brief.md'), day = ownerDay();
  const prompt = path.join(r.dir, `hand-off-code-${day}.md`), mark = path.join(r.dir, 'standing-title', '01HolderCode0001.json');
  writeFileSync(brief, ' \n');
  assert.equal(off(['--brief', brief]).status, 2, 'an empty brief is refused');
  const BRIEF = 'Draft #12 waits on {the owner}.\n```\ncode\n```';
  writeFileSync(brief, BRIEF + '\n');
  const dry = off(['--brief', brief, '--dry-run']);
  assert.match(dry.stdout, /^Dry run: nothing was written\./);
  assert.ok(!existsSync(prompt) && !existsSync(mark));

  const out = off(['--brief', brief]);
  assert.equal(out.status, 0, out.stderr);
  const text = readFileSync(prompt, 'utf8');
  assert.ok(dry.stdout.includes(text), 'the dry run prints the prompt the real run writes');
  assert.ok(text.endsWith(`# Brief from the retired session, ${day}\n\n${BRIEF}\n`), text);
  const order = ['Set this session\'s own title to exactly "⚙️ Code"', 'take code --title "⚙️ Code" --created <created_at>',
    'Read what take prints', 'Read the brief below. Do not ask the retired session',
    'recreate each one so that it fires into this session', 'send session_01HolderCode0001 one message naming the tasks recreated', '# Brief from'].map(s => text.indexOf(s));
  assert.ok(order[0] > 0 && order.every((at, i) => !i || at > order[i - 1]), `${order}`);
  assert.ok(out.stdout.includes(`1. Rename this session: set_session_title, session_id session_01HolderCode0001, title "⚙️ Code - retired ${day}".`), out.stdout);
  assert.ok(out.stdout.includes(`npm run -s stage-link -- ${prompt}`));
  assert.match(first.stdout, /scheduled tasks that fire into this session, other than its own idle prod, each with its trigger id, prompt and schedule/);
  assert.match(out.stdout, /\n3\. Give the owner the prompt .*the repositories, the environment, the model and the effort\. get_session with no id gives them \(sources, environment_id, model and effort_level\)/);
  assert.match(out.stdout, /\n4\. Leave the scheduled tasks the brief lists running, .*until the new session reports that it has recreated them\. Then disable each one here \(update_trigger, enabled false\)/);
  assert.deepEqual([JSON.parse(readFileSync(mark, 'utf8')).title, JSON.parse(readFileSync(mark, 'utf8')).prompt], [`⚙️ Code - retired ${day}`, prompt]);
  assert.equal(r.manifest(), FIXTURE, 'the manifest is the new holder\'s to write');

  const kept = r.run(['take', 'code', '--title', '⚙️ Code'], HOLDER);
  assert.match(kept.stdout, /already holds ⚙️ Code/);
  const now = JSON.parse(readFileSync(mark, 'utf8'));
  assert.deepEqual([now.title, now.prompt], ['⚙️ Code', undefined], 'the holder that keeps the role is no longer marked');
});

test('a day a person reads is the owner\'s, and a stored time stays in UTC', () => {
  const r = registry('day');
  writeFileSync(path.join(r.dir, 'bin', 'gh'), `#!/bin/sh\nexec git -C '${r.bare}' show main:.web-tools.json\n`, { mode: 0o755 });
  const brief = path.join(r.dir, 'brief.md');
  writeFileSync(brief, 'The brief.\n');
  // 03:00 UTC on 2 January, which is 19:00 on 1 January in Los Angeles. The
  // year is ahead of the run, since take stamps no earlier than the clock.
  const at = (zone) => JSON.parse(execFileSync('python3', ['-c', `
import argparse, importlib.util, json, os, sys
spec = importlib.util.spec_from_file_location("standing_pass", sys.argv[1])
sp = importlib.util.module_from_spec(spec)
spec.loader.exec_module(sp)
now, out = sp.instant("2099-01-02T03:00:00Z"), []
env = {**os.environ, "CLAUDE_CODE_REMOTE_SESSION_ID": "cse_01HolderCode0001"}
sp.hand_off(argparse.Namespace(brief=sys.argv[2], dry_run=False), env, now, out.append)
off = "\\n".join(out)
out.clear()
env["CLAUDE_CODE_REMOTE_SESSION_ID"] = "cse_01NewSession0001"
sp.take(argparse.Namespace(name="code", title="⚙️ Code", created="", override=False, dry_run=True), env, now, out.append)
print(json.dumps([off, "\\n".join(out)]))
`, SCRIPT, brief], { encoding: 'utf8', env: { ...process.env, ...GIT_ENV, OWNER_TZ: zone, TMPDIR: r.dir, SESSIONS_STORE: '',
    CLAUDE_PROJECT_DIR: path.dirname(r.store), PATH: `${path.join(r.dir, 'bin')}${path.delimiter}${process.env.PATH}` } }));
  for (const [zone, day] of [['America/Los_Angeles', '2099-01-01'], ['', '2099-01-01'], ['Nowhere/Atlantis', '2099-01-02']]) {
    const [off, took] = at(zone);
    const file = path.join(r.dir, `hand-off-code-${day}.md`);
    assert.ok(off.includes(`title "⚙️ Code - retired ${day}"`) && off.includes(file), off);
    assert.match(readFileSync(file, 'utf8'), new RegExp(`^# Brief from the retired session, ${day}$`, 'm'));
    assert.ok(took.includes(`title "⚙️ Code - retired ${day}"`), took);
    assert.match(took, /"since": "2099-01-02T03:00:00Z"/);
    assert.match(took, /"to": "2099-01-02T03:00:00Z"/);
    assert.equal(JSON.parse(readFileSync(path.join(r.dir, 'standing-title', '01HolderCode0001.json'), 'utf8')).at, '2099-01-02T03:00:00Z');
  }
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
