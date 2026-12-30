// derived-artifacts.test.mjs — every deterministic derived artifact matches
// the source it is generated from. main-only-files.test.mjs holds the files that
// only main writes; it is apart because it takes ten times as long as this one.
//
// CLAUDE.md says the configured git hooks own the refresh, and they do for
// ordinary commits and automatic local merge commits. The verification stays
// separate because setup can be skipped, --no-verify can bypass the hooks, and
// GitHub API/MCP/server-side writes have no local checkout in which to run them.
// Readiness proves the local mechanism is usable; it intentionally does not
// repair the artifact this test is meant to judge.
//
// So the invariant gets an owner that does not depend on the harness. These run
// the generators in --check mode, which compares bytes instead of writing. Both
// are deterministic, so a mismatch means the artifact is genuinely behind its
// source, not that the build is noisy.
//
// If one fails, run the command it names and commit the result.

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { repoRoot } from '../repo-root.mjs';

// Each file or folder, the builder that writes it, and what it is held to.
const CHECKS = [
  ['dist/web-tools.js matches lib/', 'build-lib.mjs'],
  ['dist/app.js matches lib/ and the app page', 'build-app.mjs'],
  ['dist/app.css matches the app\'s sources', 'build-app-css.mjs'],
  ['dist/pages.css matches the pages\' sources', 'build-pages-css.mjs'],
  ['dist/dictate.js matches lib/ and the dictation page', 'build.mjs', 'pages/dictate.html'],
  ['pages/toss-render.html\'s generated copies match their sources', 'toss-inline.mjs'],
  ['the app\'s prompts for an agent match lib/kits/agent-prompts-strings.csv', 'agent-prompts.mjs'],
  ['the page catalogs match pages/', 'pages-index.mjs'],
  // The plugin carries its own copies, so that injecting them is a file read
  // and not a fetch. A stale one is silent: it governs a session by old rules.
  ['the default skill\'s vendored docs match docs/', 'vendor-docs.mjs'],
  ['docs/house-policies.md matches its list', 'lists-md.mjs'],
  ['the h plugin\'s skills match docs/house-policies.md', 'policy-skills.mjs'],
  ['skills/peeves/peeves.csv matches lists/peeves.json', 'peeves-csv.mjs'],
  ['data/skill-flows/ matches the skills\' Process sections', 'skill-flows.mjs'],
  // An .xlsx is a ZIP, whose diff shows nothing, so this check alone holds the
  // committed sample to its generator. Every entry is written with one date.
  ['docs/examples/allotment-ledger.xlsx matches its generator', 'sample-workbook.mjs'],
];
describe('a generated file matches its sources', { concurrency: 4 }, () => {
  for (const [name, builder, ...args] of CHECKS) test(name, async () => {
    const child = spawn(process.execPath, ['node/build/' + builder, ...args, '--check'], { cwd: repoRoot, stdio: ['ignore', 'ignore', 'pipe'] });
    let said = '';
    child.stderr.on('data', (s) => { said += s; });
    const [code] = await once(child, 'close');
    assert.equal(code, 0, said.trim() || `${builder} --check failed`);
  });
});
