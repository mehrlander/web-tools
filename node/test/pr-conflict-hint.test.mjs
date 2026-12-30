// skills/hooks/pr-conflict-hint.py: the UserPromptSubmit notice that an open
// PR for a branch this session works on conflicts with its base. Driven as a
// subprocess over a scratch git checkout, with a stub `gh` first on PATH that
// answers from a JSON file the test writes, and TMPDIR pointed at a scratch
// folder so each test keeps its own marks.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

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

function setup(branch = 'claude/topic') {
  const dir = scratch('pr-conflict-hint-');
  const bin = path.join(dir, 'bin');
  const work = path.join(dir, 'work');
  put(bin, { gh: STUB }); chmodSync(path.join(bin, 'gh'), 0o755);
  scratchRepo({ at: path.join(work, 'web-tools'), branch })
    .git('remote', 'add', 'origin', 'http://proxy@127.0.0.1:1234/git/mehrlander/web-tools');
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
  return { dir, work, run, calls };
}
const context = (out) => {
  const d = JSON.parse(out).hookSpecificOutput;
  assert.equal(d.hookEventName, 'UserPromptSubmit');
  return d.additionalContext;
};
const SHA = 'abcdef1234567890abcdef1234567890abcdef12';

test('a dirty PR is announced once per head, with its number, repo and branch', () => {
  const s = setup();
  const msg = context(s.run({ number: 42, state: 'dirty', sha: SHA }));
  assert.match(msg, /^PR #42 in mehrlander\/web-tools \(branch claude\/topic\) conflicts with its base/);
  assert.match(msg, /conflicts with its base at abcdef12\. GitHub will not run CI on it/);
  assert.match(msg, /Merge the base into the branch locally and push/);
  assert.ok(s.calls()[0].includes('pulls?head=mehrlander:claude/topic&state=open'));
  assert.equal(s.run({ number: 42, state: 'dirty', sha: SHA }), '', 'the same head again is silent');
  assert.match(context(s.run({ number: 42, state: 'dirty', sha: 'f'.repeat(40) })), /base at ffffffff/,
    'a new head still in conflict speaks again');
});

test('a checkout beside the cwd is read too, as in a cloud session with added repos', () => {
  const s = setup();
  const beside = path.join(s.work, 'other-repo');
  mkdirSync(beside);
  assert.match(context(s.run({ number: 9, state: 'dirty', sha: SHA }, {}, beside)), /PR #9 in mehrlander\/web-tools/);
});

test('a clean read clears the mark, so a later conflict on the same head speaks', () => {
  const s = setup();
  context(s.run({ number: 7, state: 'dirty', sha: SHA }));
  assert.equal(s.run({ number: 7, state: 'clean', sha: SHA }), '');
  assert.match(context(s.run({ number: 7, state: 'dirty', sha: SHA })), /PR #7/);
});

test('clean, unstable, unknown and a null state say nothing', () => {
  const s = setup();
  for (const state of ['clean', 'unstable', 'unknown', 'blocked', null]) {
    assert.equal(s.run({ number: 3, state, sha: SHA }), '', String(state));
  }
});

test('no open PR, main, and the opt-out say nothing and the last two ask nothing', () => {
  const s = setup();
  assert.equal(s.run({ number: '' }), '');
  const m = setup('main');
  assert.equal(m.run({ number: 1, state: 'dirty', sha: SHA }), '');
  assert.deepEqual(m.calls(), []);
  const o = setup();
  assert.equal(o.run({ number: 1, state: 'dirty', sha: SHA }, { PR_CONFLICT_HINT: '0' }), '');
  assert.deepEqual(o.calls(), []);
});

test('within the interval a branch is not asked about again', () => {
  const s = setup();
  // An open PR, since "no open PR" is also remembered by pr_cache.py.
  for (let i = 0; i < 2; i++) s.run({ number: 42, state: 'clean', sha: SHA }, { PR_CONFLICT_HINT_INTERVAL: '300' });
  assert.equal(s.calls().filter((c) => c.endsWith('/pulls/42')).length, 1);
});

test('a read that gave no answer is tried again after a minute, not after five', () => {
  const env = { PR_CONFLICT_HINT_INTERVAL: '300' };
  for (const answer of [{ number: 42, state: 'unknown', sha: SHA }, { number: 42 }]) {
    const s = setup();
    assert.equal(s.run(answer, env), '');
    const asked = s.calls().length;
    s.run({ number: 42, state: 'dirty', sha: SHA }, env);
    assert.equal(s.calls().length, asked, 'the next prompt does not wait on it again');
    execFileSync('sh', ['-c', `for f in '${s.dir}'/pr-conflict-hint/*.polled; do touch -d "@$(($(stat -c %Y "$f") - 61))" "$f"; done`]);
    assert.match(s.run({ number: 42, state: 'dirty', sha: SHA }, env), /conflicts with its base/);
    s.run({ number: 42, state: 'dirty', sha: SHA }, env);
    const settled = s.calls().length;
    execFileSync('sh', ['-c', `for f in '${s.dir}'/pr-conflict-hint/*.polled; do touch -d "@$(($(stat -c %Y "$f") - 61))" "$f"; done`]);
    s.run({ number: 42, state: 'dirty', sha: SHA }, env);
    assert.equal(s.calls().length, settled, 'an answer holds for the whole interval');
  }
});

test('a failing gh or a garbled payload never fails a turn', () => {
  const s = setup();
  assert.equal(s.run({ number: 5, state: 'dirty', sha: SHA }, { GH_STUB: path.join(s.dir, 'missing.json') }), '');
  assert.equal(execFileSync('python3', [HOOK], { input: 'not json', encoding: 'utf8' }).trim(), '');
});

test('hooks.json runs it on UserPromptSubmit', () => {
  const cmds = HOOKS_JSON.hooks.UserPromptSubmit.flatMap((h) => h.hooks.map((x) => x.command));
  assert.ok(cmds.some((c) => c.includes('hooks/pr-conflict-hint.py')));
});
