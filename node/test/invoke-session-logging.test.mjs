// skills/hooks/invoke-session-logging.sh: the SessionStart directive that
// fires when a session should be recorded and its store is not checked out.
//
// The failure this guards was measured on 2026-09-21: a task-spawned session
// began in an empty working directory, attached one repo, and ran for hours
// with the recorder installed and firing and finding nothing, because nothing
// had put the store beside the project root. Both halves are asserted, as for
// invoke-default: silence when a runnable store IS present or when nothing
// declared that the session should be recorded, and speech when a pointer
// exists and the store does not.
//
// Driven as a subprocess with a built tree: the hook's contract is exactly
// (CLAUDE_PROJECT_DIR and SESSIONS_STORE_REPO in, stdout out, always exit 0).
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/invoke-session-logging.sh');

// Fixtures go INSIDE one temp root, never beside it: the hook scans the
// project root's siblings on purpose.
const tmp = mkdtempSync(path.join(os.tmpdir(), 'invoke-session-logging-'));
const build = (name, repos) => {
  const root = path.join(tmp, name);
  for (const [repo, files] of Object.entries(repos)) {
    for (const [rel, body] of Object.entries(files)) {
      const full = path.join(root, repo, rel);
      mkdirSync(path.dirname(full), { recursive: true });
      writeFileSync(full, body);
    }
  }
  return root;
};
const run = (root, env = {}) => execFileSync('bash', [HOOK], {
  env: { ...process.env, SESSIONS_STORE_REPO: '', ...env, CLAUDE_PROJECT_DIR: root },
  encoding: 'utf8', input: '',
}).trim();

const POINTER = { '.web-tools.json': '{"sessionsStore":"owner/store"}' };
// A store is "checked out" only when it declares the dir AND carries the
// runner, the same test session-record.sh applies before delegating.
const STORE = { '.web-tools.json': '{"sessions":"sessions"}', 'sessions/tools/on-stop.sh': '#!/bin/bash\n' };

test('a pointer with no store checked out gets the directive', () => {
  const root = build('pointer-only', { home: POINTER });
  const out = run(root);
  assert.match(out, /^Invoke \/portable:session-logging now/, 'the directive leads, so it survives a truncated preview');
  assert.match(out, /so this session is recorded/, 'says what invoking gets');
  assert.match(out, /owner\/store/, 'and names the one fact the action needs');
});

test('a runnable store beside the pointer silences it', () => {
  const root = build('store-present', { home: POINTER, 'web-tools-private': STORE });
  assert.equal(run(root), '', 'the Stop hook will find that store; nothing to fetch');
});

test('a store declared without its runner does not count as checked out', () => {
  const root = build('store-no-runner', {
    home: POINTER, 'web-tools-private': { '.web-tools.json': '{"sessions":"sessions"}' },
  });
  assert.notEqual(run(root), '', 'session-record.sh would decline this store too, so the directive still applies');
});

// Since 2026-09-27 the hook names the owner's store itself when nothing else
// does: web-tools working with web-tools-private is built in, so the setup
// script no longer has to set SESSIONS_STORE_REPO.
const DEFAULT_STORE = /mehrlander\/web-tools-private/;

test('no pointer anywhere falls back to the built-in store', () => {
  const root = build('no-pointer', { home: { '.web-tools.json': '{"conventions":"optout"}', 'CLAUDE.md': '# x\n' } });
  assert.match(run(root), DEFAULT_STORE, 'the hard-coded store speaks when nothing declared one');
});

// The shape a task-spawned session actually starts in: no checkout at all, so
// no manifest can speak. The environment variable is the only voice it has.
test('SESSIONS_STORE_REPO speaks for a session with no checkout at all', () => {
  const empty = path.join(tmp, 'does-not-exist');
  assert.match(run(empty), DEFAULT_STORE, 'a missing root with no env var gets the built-in store');
  assert.match(run(empty, { SESSIONS_STORE_REPO: 'owner/store' }), /owner\/store/,
    'with the env var set, the directive fires with nothing on disk');
});

test('the env var wins over a manifest, and a store still silences both', () => {
  const root = build('env-wins', { home: { '.web-tools.json': '{"sessionsStore":"owner/manifest"}' } });
  assert.match(run(root, { SESSIONS_STORE_REPO: 'owner/env' }), /owner\/env/);
  const quiet = build('env-store', { home: POINTER, 'web-tools-private': STORE });
  assert.equal(run(quiet, { SESSIONS_STORE_REPO: 'owner/env' }), '', 'a checked-out store is the end of the question');
});

test('the search is root, children and siblings, like the Stop hook', () => {
  // Root IS a checkout; the pointer sits on a sibling.
  const root = build('sibling', { home: { 'CLAUDE.md': '# home\n' }, other: POINTER });
  assert.match(run(path.join(root, 'home')), /owner\/store/, 'a sibling manifest is read');
  // Root IS a checkout; the store is a sibling.
  const sib = build('sib', { home: { '.web-tools.json': '{}' }, wtp: STORE });
  assert.equal(run(path.join(sib, 'home')), '', 'a sibling store is found');
  // Root above the checkouts; the store is a child.
  const above = build('above', { home: POINTER, 'web-tools-private': STORE });
  assert.equal(run(above), '', 'a child store is found');
});

test('a malformed manifest and a non-string pointer fail soft', () => {
  const bad = build('bad-json', { home: { '.web-tools.json': '{not json' } });
  assert.match(run(bad), DEFAULT_STORE, 'unparseable is not a pointer, so the built-in store speaks');
  const wrong = build('wrong-type', { home: { '.web-tools.json': '{"sessionsStore":42}' } });
  assert.match(run(wrong), DEFAULT_STORE, 'a pointer is an owner/repo string or nothing');
});

test('the plugin registers it as its OWN SessionStart entry, not inside the dispatcher', () => {
  const hooks = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const entries = hooks.hooks.SessionStart;
  const commands = entries.map(e => e.hooks.map(h => h.command).join(' '));
  const mine = commands.filter(c => c.includes('invoke-session-logging.sh'));
  assert.equal(mine.length, 1, 'registered exactly once');
  assert.equal(commands.filter(c => c.includes('session-dispatch.sh') && c.includes('invoke-session-logging.sh')).length,
    0, 'it does not share an entry with the dispatcher, so it does not share a budget');
  assert.match(mine[0], /\$\{CLAUDE_PLUGIN_ROOT\}/, 'addressed through the plugin root, like its siblings');
  // invoke-default, topic-context, inquiry-pending, standing-sessions and standing-context also fire on compact, to
  // give again what a compaction loses (their own tests hold that matcher).
  const AGAIN = ['invoke-default.sh', 'topic-context.py', 'inquiry-pending.py', 'standing-sessions.py', 'standing-context.py'];
  for (const e of entries.filter(e => !e.hooks.some(h => AGAIN.some(n => h.command.includes(n)))))
    assert.equal(e.matcher, 'startup|resume', 'every other entry fires on the same two events');
});

test('the directive fits the preview a truncated hook payload leaves', () => {
  const root = build('size', { home: POINTER });
  assert.ok(Buffer.byteLength(run(root)) < 500, 'one instruction and its reason');
});

process.on('exit', () => rmSync(tmp, { recursive: true, force: true }));
