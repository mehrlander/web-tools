// skills/hooks/standing-compact-window.py: the SessionStart hook that raises
// autoCompactWindow in ~/.claude/settings.json when the session is a program's
// standing session. Driven as a subprocess with HOME pointed at a scratch
// folder and a scratch session root holding a checkout with .web-tools.json.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/standing-compact-window.py');
const HOOKS_JSON = JSON.parse(
  readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));

const STANDING = 'session_01AbcStanding';
const MODEL = 'claude-test-model';

// A HOME with settings (null leaves the file out) and a session root whose
// sibling checkout declares one program with the standing session.
function scratch(settings) {
  const dir = mkdtempSync(path.join(tmpdir(), 'standing-window-'));
  const home = path.join(dir, 'home');
  mkdirSync(path.join(home, '.claude'), { recursive: true });
  if (settings !== null) {
    writeFileSync(path.join(home, '.claude', 'settings.json'), JSON.stringify(settings, null, 2));
  }
  mkdirSync(path.join(dir, 'root', 'web-tools'), { recursive: true });
  mkdirSync(path.join(dir, 'root', 'other'), { recursive: true });
  writeFileSync(path.join(dir, 'root', 'web-tools', '.web-tools.json'),
    JSON.stringify({ programs: [{ name: 'sessions', session: STANDING }] }));
  return { home, cwd: path.join(dir, 'root', 'other') };
}

// The project dir is a sibling of the declaring checkout, so the hook has to
// look beside it to find the manifest.
function run({ home, cwd }, { sid = 'cse_01AbcStanding', env = {}, input } = {}) {
  const out = execFileSync('python3', [HOOK], {
    input: input ?? JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd, model: MODEL }),
    encoding: 'utf8',
    env: { ...process.env, HOME: home, CLAUDE_PROJECT_DIR: cwd,
      CLAUDE_CODE_REMOTE_SESSION_ID: sid, STANDING_COMPACT_WINDOW: '', ...env },
  });
  return out;
}

const read = (home) => JSON.parse(readFileSync(path.join(home, '.claude', 'settings.json'), 'utf8'));

const PLATFORM = {
  permissions: { allow: ['x'] },
  modelSettings: { 'claude-a': { autoCompactWindow: 300000, other: 1 }, 'claude-b': { autoCompactWindow: 300000 } },
};

test('a standing session gets 400000 under every model key, and every other key stays', () => {
  const s = scratch(PLATFORM);
  assert.equal(run(s), '');
  const got = read(s.home);
  assert.deepEqual(got.permissions, PLATFORM.permissions);
  assert.deepEqual(got.modelSettings['claude-a'], { autoCompactWindow: 400000, other: 1 });
  assert.equal(got.modelSettings['claude-b'].autoCompactWindow, 400000);
  assert.equal(got.modelSettings[MODEL].autoCompactWindow, 400000);
});

test('with no modelSettings it adds one for the current model', () => {
  const s = scratch({ enabledPlugins: { p: true } });
  run(s);
  assert.deepEqual(read(s.home), { enabledPlugins: { p: true }, modelSettings: { [MODEL]: { autoCompactWindow: 400000 } } });
});

test('a session that is no program\'s standing session leaves the file alone', () => {
  const s = scratch(PLATFORM);
  run(s, { sid: 'cse_01SomeWorker' });
  assert.deepEqual(read(s.home), PLATFORM);
  run(s, { sid: '' });
  assert.deepEqual(read(s.home), PLATFORM);
});

test('STANDING_COMPACT_WINDOW overrides the value', () => {
  const s = scratch(PLATFORM);
  run(s, { env: { STANDING_COMPACT_WINDOW: '500000' } });
  assert.equal(read(s.home).modelSettings['claude-a'].autoCompactWindow, 500000);
});

test('a second run is a no-op that does not rewrite the file', () => {
  const s = scratch(PLATFORM);
  run(s);
  const file = path.join(s.home, '.claude', 'settings.json');
  const before = readFileSync(file, 'utf8'), mtime = statSync(file).mtimeMs;
  run(s);
  assert.equal(readFileSync(file, 'utf8'), before);
  assert.equal(statSync(file).mtimeMs, mtime);
});

test('bad input, a missing file or malformed settings never fail and print nothing', () => {
  const s = scratch(null);
  assert.equal(run(s, { input: 'not json' }), '');
  const bad = scratch(null);
  writeFileSync(path.join(bad.home, '.claude', 'settings.json'), '{ broken');
  assert.equal(run(bad), '');
  assert.equal(readFileSync(path.join(bad.home, '.claude', 'settings.json'), 'utf8'), '{ broken');
  const fresh = scratch(null);
  run(fresh);
  assert.ok(existsSync(path.join(fresh.home, '.claude', 'settings.json')));
});

test('it is registered on SessionStart for startup and resume, through the plugin root', () => {
  const start = (HOOKS_JSON.hooks.SessionStart || [])
    .filter(e => e.hooks.some(h => h.command.includes('standing-compact-window.py')));
  assert.equal(start.length, 1);
  assert.deepEqual(start[0].matcher.split('|').sort(), ['resume', 'startup']);
  assert.match(start[0].hooks[0].command, /^python3 "\$\{CLAUDE_PLUGIN_ROOT\}\/hooks\/standing-compact-window\.py"$/);
});

test('the declarations saved from GitHub\'s main are read in place of the checkout\'s manifest', () => {
  // The checkout's manifest predates a pass: main, as saved, names another holder.
  const s = scratch(PLATFORM);
  const git = path.join(s.cwd, '..', 'web-tools', '.git');
  mkdirSync(git);
  writeFileSync(path.join(git, 'standing-declarations.json'),
    JSON.stringify({ programs: [{ name: 'sessions', session: 'session_01NewHolder', past: [{ session: STANDING }] }] }));
  run(s);
  assert.equal(read(s.home).modelSettings['claude-a'].autoCompactWindow, 300000, 'the earlier holder is no longer standing');
  run(s, { sid: 'cse_01NewHolder' });
  assert.equal(read(s.home).modelSettings['claude-a'].autoCompactWindow, 400000, 'and the new holder is');
});
