// skills/hooks/merge-method-guard.sh: the PreToolUse refusal that keeps pull
// request merges to merge commits unless the owner's permission is quoted.
//
// Both halves are asserted. A guard that never fires lets sessions squash by
// habit, which was 23 of 71 pull request merges on main by 2026-12-01. A guard
// that fires on a merge commit, or on `git merge --squash` in a working tree,
// blocks ordinary work. The escape, a trailing comment quoting the owner, is
// asserted both ways too: an empty one must not pass.
//
// Driven as a subprocess: the contract is (hook JSON on stdin, decision on
// stdout, always exit 0).
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/merge-method-guard.sh');
const HOOKS_JSON = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
const run = (payload) => execFileSync('bash', [HOOK], { input: payload, encoding: 'utf8' }).trim();
const decide = (tool_name, tool_input) => {
  const out = run(JSON.stringify({ tool_name, tool_input }));
  return out ? JSON.parse(out).hookSpecificOutput.permissionDecision : 'silent';
};
const bash = (command) => decide('Bash', { command });

test('it refuses a squash or rebase merge, by API, gh or MCP', () => {
  assert.equal(bash('gh api -X PUT repos/o/r/pulls/12/merge -f merge_method=squash -f sha=abc'), 'deny');
  assert.equal(bash("gh api -X PUT repos/o/r/pulls/12/merge -f 'merge_method=rebase'"), 'deny');
  assert.equal(bash('gh pr merge 12 --squash'), 'deny');
  assert.equal(bash('gh pr merge 12 -r'), 'deny');
  assert.equal(decide('mcp__github__merge_pull_request', { merge_method: 'squash' }), 'deny');
  assert.equal(decide('mcp__mehrlander__merge_pull_request', { merge_method: 'rebase' }), 'deny');
});

test('the refusal says how to merge instead and how the owner\'s permission passes', () => {
  const out = JSON.parse(run(JSON.stringify({ tool_name: 'Bash', tool_input: { command: 'gh api -X PUT repos/o/r/pulls/1/merge -f merge_method=squash' } })));
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /merge_method=merge/);
  assert.match(out.hookSpecificOutput.permissionDecisionReason, /Squash-approved:/);
});

test('a merge commit, a merge with no method, and git merge --squash pass silently', () => {
  assert.equal(bash('gh api -X PUT repos/o/r/pulls/12/merge -f merge_method=merge'), 'silent');
  assert.equal(bash('gh api -X PUT repos/o/r/pulls/12/merge -f sha=abc'), 'silent');
  assert.equal(bash('git merge --squash feature'), 'silent');
  assert.equal(decide('mcp__github__merge_pull_request', {}), 'silent');
  assert.equal(decide('mcp__github__merge_pull_request', { merge_method: 'merge' }), 'silent');
});

test('a quoted permission passes, and an empty one does not', () => {
  assert.equal(bash('gh api -X PUT repos/o/r/pulls/12/merge -f merge_method=squash  # Squash-approved: "squash this one"'), 'silent');
  assert.equal(bash('gh api -X PUT repos/o/r/pulls/12/merge -f merge_method=squash  # Squash-approved:'), 'deny');
});

test('anything it was not aimed at passes, and bad input never fails a turn', () => {
  assert.equal(run('not json'), '');
  assert.equal(decide('Read', { file_path: 'pulls/1/merge merge_method=squash' }), 'silent');
});

test('the registered matcher reaches Bash and every MCP merge tool', () => {
  const entry = HOOKS_JSON.hooks.PreToolUse.find((e) => e.hooks.some((h) => h.command.includes('merge-method-guard.sh')));
  assert.ok(entry, 'registered');
  const re = new RegExp('^(?:' + entry.matcher + ')$');
  for (const n of ['Bash', 'mcp__github__merge_pull_request', 'mcp__mehrlander__merge_pull_request']) assert.ok(re.test(n), n);
  assert.ok(!re.test('mcp__github__create_pull_request'));
});
