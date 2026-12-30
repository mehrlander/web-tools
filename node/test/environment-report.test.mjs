// .claude/environment-setup.sh and skills/hooks/environment-report.sh: the
// environment's setup script, saved and run by the first of two lines in
// claude.ai's environment settings, and the startup hook that reports which
// version of it built the container. The script's own contract (it records
// itself to ~/.claude/environment-setup.ran) is held by running it with stand-ins
// for `claude` and `git`. Both run against a temporary HOME.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = path.join(repoRoot, '.claude/environment-setup.sh');
const HOOK = path.join(repoRoot, 'skills/hooks/environment-report.sh');
const HOOKS = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8')).hooks;
const body = readFileSync(SCRIPT, 'utf8');

function withHome(fn) {
  const home = mkdtempSync(path.join(os.tmpdir(), 'env-report-'));
  try { return fn(home); } finally { rmSync(home, { recursive: true, force: true }); }
}
const homeEnv = (home, base = process.env) => ({ ...base, HOME: home, USERPROFILE: home, TMPDIR: home });
const run = (home) => execFileSync('bash', [HOOK], { input: '{}', encoding: 'utf8', env: homeEnv(home) }).trim();
const writeRan = (home, text) => {
  mkdirSync(path.join(home, '.claude'), { recursive: true });
  writeFileSync(path.join(home, '.claude', 'environment-setup.ran'),
    '# ran 2026-09-29T12:00:00Z\n# commit abcdef1234567890\n' + text);
};
const writeCurrent = (home, text) => {
  const dir = path.join(home, '.claude', 'plugins', 'marketplaces', 'web-tools', '.claude');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'environment-setup.sh'), text);
};

test('the setup script installs the plugin and records itself where the hook reads it', () => {
  withHome(home => {
    const bin = path.join(home, 'bin'), log = path.join(home, 'claude.log');
    mkdirSync(bin);
    writeFileSync(path.join(bin, 'claude'), `#!/bin/sh\necho "$@" >> '${log}'\n`, { mode: 0o755 });
    writeFileSync(path.join(bin, 'git'), '#!/bin/sh\nprintf "abcdef1234567890\\trefs/heads/main\\n"\n', { mode: 0o755 });
    const file = path.join(home, 's');
    writeFileSync(file, body);
    execFileSync('bash', [file], { env: { ...homeEnv(home), PATH: bin + path.delimiter + process.env.PATH }, stdio: 'pipe' });
    assert.match(readFileSync(log, 'utf8'), /^plugin install -s user portable@web-tools$/m);
    writeCurrent(home, body);
    assert.match(run(home), /^Environment built \d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ from \.claude\/environment-setup\.sh at abcdef1\.$/,
      'one line: the record is the text of the file that ran');
  });
});

test('the setup script allows add_repo in user settings, merged and idempotent', () => {
  const block = body.match(/python3 - <<'PY'\n([\s\S]*?)\nPY\n/);
  assert.ok(block, 'the allow rule is written by one python heredoc');
  withHome(home => {
    const file = path.join(home, '.claude', 'settings.json');
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify({ enabledPlugins: { 'portable@web-tools': true } }));
    const retainedProfile = path.join(home, 'retained-profile');
    const retainedSettings = path.join(retainedProfile, '.claude', 'settings.json');
    mkdirSync(path.dirname(retainedSettings), { recursive: true });
    const retained = JSON.stringify({ permissions: { allow: ['retained-fixture-rule'] } });
    writeFileSync(retainedSettings, retained);
    const env = homeEnv(home, { ...process.env, USERPROFILE: retainedProfile });
    const merge = () => execFileSync('python3', ['-'], { input: block[1], env });
    merge(); merge();
    const s = JSON.parse(readFileSync(file, 'utf8'));
    assert.deepEqual(s.permissions.allow, ['mcp__claude-code-remote__add_repo']);
    assert.equal(s.enabledPlugins['portable@web-tools'], true, 'the install\'s own settings survive');
    assert.equal(readFileSync(retainedSettings, 'utf8'), retained, 'the inherited profile is untouched');
  });
});

test('the hook is silent when no setup record exists', () => {
  withHome(home => assert.equal(run(home), ''));
});

test('the hook reports the build, and stays at one line while the script is unchanged', () => {
  withHome(home => {
    writeRan(home, body);
    writeCurrent(home, body);
    assert.equal(run(home), 'Environment built 2026-09-29T12:00:00Z from .claude/environment-setup.sh at abcdef1.');
  });
});

test('the hook says to rebuild when the script on main has moved since the build', () => {
  withHome(home => {
    writeRan(home, body);
    writeCurrent(home, body + '# a later change\n');
    const out = run(home).split('\n');
    assert.equal(out.length, 2);
    assert.match(out[1], /changed since; edit the environment settings to rebuild/);
  });
});

test('the hook is registered once at session start, in its own entry', () => {
  const e = (HOOKS.SessionStart || []).filter(x => x.hooks.some(h => h.command.includes('environment-report.sh')));
  assert.equal(e.length, 1);
  assert.equal(e[0].hooks.length, 1);
  assert.equal(e[0].matcher, 'startup|resume');
  assert.match(e[0].hooks[0].command, /\$\{CLAUDE_PLUGIN_ROOT\}/);
});

test('a hook that failed leaves its name, kind and line, never its words, and the next start counts it', () => {
  withHome(home => {
    const hook = path.join(repoRoot, 'skills/hooks/invocation.py');
    const list = path.join(home, 'web-tools-private/lists/invocations.json');
    mkdirSync(path.dirname(list), { recursive: true });
    writeFileSync(list, JSON.stringify({ items: ['a private word'] }));
    const fail = () => execFileSync('python3', [hook], { input: JSON.stringify({ prompt: 'SPUR', cwd: home }), encoding: 'utf8', env: homeEnv(home) });
    assert.equal(fail(), '');
    fail();
    const kept = readFileSync(path.join(home, 'web-tools-hook-failures.jsonl'), 'utf8');
    // own way: the file is what the hook wrote about its own failure, not code.
    assert.doesNotMatch(kept, /private word/);
    assert.equal(kept.trim().split('\n').length, 2);
    assert.match(run(home), /^2 hook failures in the last day, each of which went on without its output: invocation \(AttributeError at invocation\.py:\d+\)\. List: python3 \S+hook_log\.py$/);
  });
});
