// skills/hooks/pr-conflict-hint.py: the UserPromptSubmit notice that an open
// PR for a branch this session works on conflicts with its base. Driven as a
// subprocess over a scratch git checkout, with a stub `gh` first on PATH that
// answers from a JSON file the test writes, and TMPDIR pointed at a scratch
// folder so each test keeps its own marks.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/pr-conflict-hint.py');
const HOOKS_JSON = JSON.parse(
  readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));

// The stub prints the answer for the endpoint's PR list or PR read, and logs each call.
const STUB = `#!/usr/bin/env python3
import json, os, sys
a = json.load(open(os.environ["GH_STUB"]))
open(os.environ["GH_STUB"] + ".log", "a").write(sys.argv[2] + "\\n")
ep = sys.argv[2]
if "/pulls?" in ep:
    print(a.get("number", ""))
elif a.get("state") is not None or a.get("sha"):
    print(json.dumps([a.get("state"), a.get("sha", "0" * 40)]))
`;

function scratch(branch = 'claude/topic') {
  const dir = mkdtempSync(path.join(tmpdir(), 'pr-conflict-hint-'));
  const bin = path.join(dir, 'bin');
  const work = path.join(dir, 'work');
  const repo = path.join(work, 'web-tools');
  mkdirSync(bin); mkdirSync(repo, { recursive: true });
  writeFileSync(path.join(bin, 'gh'), STUB); chmodSync(path.join(bin, 'gh'), 0o755);
  const g = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' });
  g('init', '-q', '-b', branch);
  g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', 'init');
  g('remote', 'add', 'origin', 'http://proxy@127.0.0.1:1234/git/mehrlander/web-tools');
  const stub = path.join(dir, 'answer.json');
  const run = (answer, env = {}, cwd = work) => {
    writeFileSync(stub, JSON.stringify(answer));
    return execFileSync('python3', [HOOK], {
      input: JSON.stringify({ hook_event_name: 'UserPromptSubmit', cwd }),
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}`, TMPDIR: dir, GH_STUB: stub,
        PR_CONFLICT_HINT_INTERVAL: '0', ...env },
      encoding: 'utf8',
    }).trim();
  };
  const calls = () => { try { return readFileSync(stub + '.log', 'utf8').trim().split('\n'); } catch { return []; } };
  return { dir, work, run, calls, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const context = (out) => {
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.hookEventName, 'UserPromptSubmit');
  return d.additionalContext;
};
const SHA = 'abcdef1234567890abcdef1234567890abcdef12';

test('a dirty PR is announced once per head, with its number, repo and branch', () => {
  const s = scratch();
  try {
    const msg = context(s.run({ number: 42, state: 'dirty', sha: SHA }));
    assert.match(msg, /^PR #42 in mehrlander\/web-tools \(branch claude\/topic\) conflicts with its base/);
    assert.match(msg, /conflicts with its base at abcdef12\. GitHub will not run CI on it/);
    assert.match(msg, /Merge the base into the branch locally and push/);
    assert.ok(s.calls()[0].includes('pulls?head=mehrlander:claude/topic&state=open'));
    assert.equal(s.run({ number: 42, state: 'dirty', sha: SHA }), '', 'the same head again is silent');
    assert.match(context(s.run({ number: 42, state: 'dirty', sha: 'f'.repeat(40) })), /base at ffffffff/,
      'a new head still in conflict speaks again');
  } finally { s.done(); }
});

test('a checkout beside the cwd is read too, as in a cloud session with added repos', () => {
  const s = scratch();
  try {
    const beside = path.join(s.work, 'other-repo');
    mkdirSync(beside);
    assert.match(context(s.run({ number: 9, state: 'dirty', sha: SHA }, {}, beside)), /PR #9 in mehrlander\/web-tools/);
  } finally { s.done(); }
});

test('a clean read clears the mark, so a later conflict on the same head speaks', () => {
  const s = scratch();
  try {
    context(s.run({ number: 7, state: 'dirty', sha: SHA }));
    assert.equal(s.run({ number: 7, state: 'clean', sha: SHA }), '');
    assert.match(context(s.run({ number: 7, state: 'dirty', sha: SHA })), /PR #7/);
  } finally { s.done(); }
});

test('clean, unstable, unknown and a null state say nothing', () => {
  const s = scratch();
  try {
    for (const state of ['clean', 'unstable', 'unknown', 'blocked', null]) {
      assert.equal(s.run({ number: 3, state, sha: SHA }), '', String(state));
    }
  } finally { s.done(); }
});

test('no open PR, main, and the opt-out say nothing and the last two ask nothing', () => {
  const s = scratch();
  try { assert.equal(s.run({ number: '' }), ''); } finally { s.done(); }
  const m = scratch('main');
  try {
    assert.equal(m.run({ number: 1, state: 'dirty', sha: SHA }), '');
    assert.deepEqual(m.calls(), []);
  } finally { m.done(); }
  const o = scratch();
  try {
    assert.equal(o.run({ number: 1, state: 'dirty', sha: SHA }, { PR_CONFLICT_HINT: '0' }), '');
    assert.deepEqual(o.calls(), []);
  } finally { o.done(); }
});

test('within the interval a branch is not asked about again', () => {
  const s = scratch();
  try {
    s.run({ number: '' }, { PR_CONFLICT_HINT_INTERVAL: '300' });
    s.run({ number: '' }, { PR_CONFLICT_HINT_INTERVAL: '300' });
    assert.equal(s.calls().length, 1);
  } finally { s.done(); }
});

test('a failing gh or a garbled payload never fails a turn', () => {
  const s = scratch();
  try {
    assert.equal(s.run({ number: 5, state: 'dirty', sha: SHA }, { GH_STUB: path.join(s.dir, 'missing.json') }), '');
    assert.equal(execFileSync('python3', [HOOK], { input: 'not json', encoding: 'utf8' }).trim(), '');
  } finally { s.done(); }
});

test('hooks.json runs it on UserPromptSubmit', () => {
  const cmds = HOOKS_JSON.hooks.UserPromptSubmit.flatMap((h) => h.hooks.map((x) => x.command));
  assert.ok(cmds.some((c) => c.includes('hooks/pr-conflict-hint.py')));
});
