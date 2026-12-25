import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { repoRoot } from '../repo-root.mjs';

const workflowPath = path.join(repoRoot, '.github', 'workflows', 'desktop.yml');
const workflow = yaml.load(readFileSync(workflowPath, 'utf8'));

const PREF_ERROR_ACTION = /^\$ErrorActionPreference\s*=\s*['"]Stop['"]\s*$/;
const PREF_NATIVE = /^\$PSNativeCommandUseErrorActionPreference\s*=\s*\$true\s*$/;

function parseRunLines(script) {
  return String(script || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'));
}

test('desktop workflow cancels stale runs, bounds job timeout, and uses pwsh', () => {
  assert.equal(workflow.concurrency?.['cancel-in-progress'], true,
    'desktop.yml concurrency must set cancel-in-progress: true');
  assert.ok(typeof workflow.concurrency?.group === 'string' && workflow.concurrency.group.length > 0,
    'desktop.yml concurrency must define a group');

  assert.ok(workflow.jobs?.desktop, 'desktop.yml must define the desktop job');
  for (const [name, job] of Object.entries(workflow.jobs)) {
    const timeout = job['timeout-minutes'];
    assert.ok(Number.isFinite(timeout) && timeout > 0 && timeout <= 60,
      `${name} job timeout-minutes must be finite and <= 60, got ${timeout}`);
    assert.equal(job.defaults?.run?.shell ?? workflow.defaults?.run?.shell, 'pwsh',
      `${name} job must default to pwsh so PS7 native error preference applies`);
  }
});

test('multi-command PowerShell blocks enable native error termination before running commands', () => {
  const steps = Object.values(workflow.jobs).flatMap((job) => job.steps || []);
  assert.ok(steps.length > 0, 'desktop job must define steps');

  for (const step of steps) {
    if (typeof step.run !== 'string') continue;
    const lines = parseRunLines(step.run);
    const commands = lines.filter((line) => !PREF_ERROR_ACTION.test(line) && !PREF_NATIVE.test(line));
    if (commands.length <= 1) continue;

    const firstCommandIndex = lines.findIndex((line) => !PREF_ERROR_ACTION.test(line) && !PREF_NATIVE.test(line));
    const errorActionIndex = lines.findIndex((line) => PREF_ERROR_ACTION.test(line));
    const nativeIndex = lines.findIndex((line) => PREF_NATIVE.test(line));

    assert.ok(errorActionIndex !== -1 && errorActionIndex < firstCommandIndex,
      `Step "${step.name}" must set $ErrorActionPreference = 'Stop' before its first command`);
    assert.ok(nativeIndex !== -1 && nativeIndex < firstCommandIndex,
      `Step "${step.name}" must set $PSNativeCommandUseErrorActionPreference = $true before its first command`);
  }
});
