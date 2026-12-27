// skills/hooks/session-record.sh: the Stop hook the portable plugin
// ships. It fires on every turn of every session that installs the plugin, in
// repos that have nothing to do with session recording, so the behavior worth
// pinning is not "it records" but "it stays out of the way": find the store when
// a checkout declares one, do nothing otherwise, and never exit non-zero.
//
// The store's own runner (record.py, sync.sh) lives in whichever repo declares
// the store and is tested there. Here it is replaced by a stub that reports what
// it was handed, so this covers discovery and delegation only, hermetically.

import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { repoRoot } from '../repo-root.mjs';
import { git, scratch as folder, scratchRepo } from './scratch-git.mjs';
import { until } from './bootstrap.mjs';

const HOOK = join(repoRoot, 'skills/hooks/session-record.sh');
// Without a store of this machine's own, which the hook would run.
const { SESSIONS_STORE, ...ENV } = process.env;
const PAYLOAD = JSON.stringify({
  session_id: 'abcdef12-0000-0000-0000-000000000000',
  transcript_path: '/does/not/matter.jsonl',
  hook_event_name: 'Stop',
});

// A store whose runner records the payload it received instead of doing work.
function store(dir) {
  mkdirSync(join(dir, 'tools'), { recursive: true });
  writeFileSync(join(dir, 'tools', 'on-stop.sh'), `#!/usr/bin/env bash\ncat > "${dir}/received.json"\n`);
  return dir;
}

function manifest(repo, body) {
  mkdirSync(repo, { recursive: true });
  writeFileSync(join(repo, '.web-tools.json'), body);
  return repo;
}

// Run the hook with CLAUDE_PROJECT_DIR set to `root`. Returns the exit status and
// whatever the stub store received, if it ran at all.
function run(root, { env = {}, payload = PAYLOAD, receipt } = {}) {
  const res = spawnSync('bash', [HOOK], {
    input: payload,
    encoding: 'utf8',
    env: { ...ENV, CLAUDE_PROJECT_DIR: root, SESSIONS_SYNC_SECS: '0', ...env },
  });
  return {
    status: res.status,
    stdout: res.stdout,
    delegated: receipt ? existsSync(receipt) : false,
    received: receipt && existsSync(receipt) ? readFileSync(receipt, 'utf8') : null,
  };
}

// The project root is a folder down, since the hook also looks beside it.
function scratch(fn) {
  const top = mkdtempSync(join(tmpdir(), 'session-hook-')), dir = join(top, 'root');
  mkdirSync(dir);
  try {
    return fn(dir);
  } finally {
    rmSync(top, { recursive: true, force: true });
  }
}

// The three shapes a session actually takes. All three must find the store: the
// hook cannot know which one it is in, and getting this wrong is silent.
test('finds a declared store when the project root sits above the checkouts', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    store(join(repo, 'sessions'));
    const out = run(dir, { receipt: join(repo, 'sessions', 'received.json') });
    assert.equal(out.status, 0);
    assert.ok(out.delegated, 'store should have been found one level down');
  });
});

test('finds the store when the project root is the declaring repo itself', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    store(join(repo, 'sessions'));
    const out = run(repo, { receipt: join(repo, 'sessions', 'received.json') });
    assert.equal(out.status, 0);
    assert.ok(out.delegated, 'store should have been found at the root');
  });
});

test('finds the store when the project root is a sibling checkout', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    store(join(repo, 'sessions'));
    const sibling = manifest(join(dir, 'public'), '{"icon": "ph-wrench"}');
    const out = run(sibling, { receipt: join(repo, 'sessions', 'received.json') });
    assert.equal(out.status, 0);
    assert.ok(out.delegated, 'store should have been found beside the project root');
  });
});

// The payload is the only thing the runner gets, and record.py parses it for the
// transcript path. A mangled hand-off would look exactly like a missing store.
test('hands the payload through byte-identical', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    store(join(repo, 'sessions'));
    const receipt = join(repo, 'sessions', 'received.json');
    const awkward = JSON.stringify({
      session_id: 'x',
      transcript_path: '/tmp/a b/c.jsonl',
      note: 'quotes " backslash \\ dollar $HOME backtick ` newline \n done',
    });
    const out = run(dir, { payload: awkward, receipt });
    assert.equal(out.status, 0);
    assert.equal(out.received, awkward);
  });
});

// A store reports a failure by printing a hook JSON line; the hook must pass it
// through, and must return while the store's background publish is still running.
test('passes the store report through without waiting on its background job', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    const s = join(repo, 'sessions');
    mkdirSync(join(s, 'tools'), { recursive: true });
    writeFileSync(join(s, 'tools', 'on-stop.sh'),
      '#!/usr/bin/env bash\ncat >/dev/null\necho \'{"systemMessage":"Session record: test"}\'\n(sleep 5) &\nexit 0\n');
    const started = Date.now();
    const res = spawnSync('bash', [HOOK], {
      input: PAYLOAD,
      encoding: 'utf8',
      env: { ...ENV, CLAUDE_PROJECT_DIR: dir },
    });
    assert.equal(res.status, 0);
    assert.equal(res.stdout.trim(), '{"systemMessage":"Session record: test"}');
    assert.ok(Date.now() - started < 3000, 'the hook waited on the background job');
  });
});

// A session can outlive the checkout's tools by weeks, so the hook runs a copy
// of main's, made after one Stop for the next, and leaves the checkout alone.
test("runs main's tools once it has a copy, and leaves an old checkout as it is", async () => {
  const runner = (says) => ({ 'sessions/tools/on-stop.sh': `#!/usr/bin/env bash\ncat >/dev/null\necho "${says}"\n` });
  const root = join(folder('session-hook-main-'), 'root');
  mkdirSync(root);
  const repo = scratchRepo({ files: { '.web-tools.json': '{"sessions": "sessions"}', ...runner('old') }, origin: true, at: join(root, 'private') });
  git(repo.origin, 'config', 'uploadpack.allowFilter', 'true');
  git(repo.origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  const old = repo.git('rev-parse', 'HEAD');
  repo.commit('new', runner('new for $SESSIONS_CHECKOUT'));
  repo.git('push', '-q', 'origin', 'main');
  repo.git('reset', '-q', '--hard', old);

  assert.equal(run(root).stdout, 'old\n');
  await until(() => existsSync(join(repo.dir, '.git/sessions-tools/current')), 'the copy of the tools');
  assert.equal(run(root).stdout, `new for ${repo.dir}\n`);
  assert.equal(repo.git('status', '--porcelain'), '');
  assert.equal(repo.git('rev-parse', 'HEAD'), old);
});

// Everything below is the quiet path: the common case is a session with no store
// checked out at all, and it must cost nothing and say nothing.
test('does nothing when no checkout declares a store', () => {
  scratch((dir) => {
    manifest(join(dir, 'public'), '{"icon": "ph-wrench", "inbox": "inbox"}');
    const out = run(dir);
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

test('does nothing when there is no manifest anywhere', () => {
  scratch((dir) => {
    mkdirSync(join(dir, 'plain'), { recursive: true });
    const out = run(dir);
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

// A checkout can sit on a branch that declares the store but predates its
// tooling. That is an ordinary state, not a failure to report.
test('declines a declared store whose runner is missing', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    mkdirSync(join(repo, 'sessions'), { recursive: true });
    assert.deepEqual([run(dir).status, run(dir).stdout], [0, '']);
    // The search goes on to a later checkout that has one.
    const later = manifest(join(dir, 'z-private'), '{"sessions": "sessions"}');
    store(join(later, 'sessions'));
    const out = run(dir, { receipt: join(later, 'sessions', 'received.json') });
    assert.equal(out.status, 0);
    assert.ok(out.delegated);
  });
});

test('survives a malformed manifest that mentions the field', () => {
  scratch((dir) => {
    manifest(join(dir, 'broken'), '{"sessions": ');
    const out = run(dir);
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

test('ignores a sessions field of the wrong type', () => {
  scratch((dir) => {
    manifest(join(dir, 'wrong'), '{"sessions": true}');
    const out = run(dir);
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

test('empty stdin is not an error', () => {
  scratch((dir) => {
    const repo = manifest(join(dir, 'private'), '{"sessions": "sessions"}');
    store(join(repo, 'sessions'));
    const out = run(dir, { payload: '' });
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

// The escape hatch for a layout the bounded search would not reach.
test('SESSIONS_STORE overrides the search', () => {
  scratch((dir) => {
    const far = store(join(dir, 'elsewhere', 'store'));
    const bare = join(dir, 'bare');
    mkdirSync(bare, { recursive: true });
    const out = run(bare, {
      env: { SESSIONS_STORE: far },
      receipt: join(far, 'received.json'),
    });
    assert.equal(out.status, 0);
    assert.ok(out.delegated, 'the override should have been used');
  });
});

test('SESSIONS_STORE pointing nowhere is not an error', () => {
  scratch((dir) => {
    const out = run(dir, { env: { SESSIONS_STORE: join(dir, 'absent') } });
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });
});

// The hook is declared to the plugin loader, not merely present on disk. A file
// nobody wired up is the failure this whole change is fixing.
// The wiring this pins changed on 2026-07-30. The entry used to carry
// `"hooks": "./hooks/hooks.json"` and this test asserted it, on the reading
// that a marketplace entry accepts any plugin-manifest field. The loader
// rejects that form outright: `claude plugin list` reported "× failed to load
// / Hook load failed: hooks: the file-path and array forms are not yet
// supported in a marketplace entry", and removing the key flipped the same
// command to "√ enabled". So the assertion is inverted. The key must be
// ABSENT, and the file is found at the plugin root's default location instead,
// which is where it already sat. Asserting the absence is the point: the old
// declaration reads as diligence and would otherwise be added back.
test('the hook is wired at the default location, and the entry does not redeclare it', () => {
  const market = JSON.parse(readFileSync(join(repoRoot, '.claude-plugin/marketplace.json'), 'utf8'));
  const portable = market.plugins.find((p) => p.name === 'portable');
  assert.ok(portable, 'the portable plugin should still exist');
  assert.equal(portable.hooks, undefined,
    'a file-path `hooks` key in a marketplace entry fails the plugin load; the default location carries it');

  // Default discovery: `hooks/hooks.json` in the plugin root, and the plugin
  // root is the entry's source, not the repo root.
  const hooksPath = join(repoRoot, portable.source, 'hooks', 'hooks.json');
  const hooks = JSON.parse(readFileSync(hooksPath, 'utf8'));
  const commands = hooks.hooks.Stop.flatMap((g) => g.hooks.map((h) => h.command))
    .filter((c) => /session-record\.sh/.test(c));
  assert.equal(commands.length, 1);
  assert.match(commands[0], /\$\{CLAUDE_PLUGIN_ROOT\}/);
  assert.match(commands[0], /hooks\/session-record\.sh/);
  assert.ok(existsSync(HOOK), 'the script the declaration names should exist');
});
