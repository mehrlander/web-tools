// derived-artifacts.test.mjs — every deterministic derived artifact matches
// the source it is generated from, or, where only main writes it, can still be
// written.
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
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { mainOnly, readRules } from '../build/commit-rules.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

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

// The files docs/commit-rules.csv has written on main only. refresh-derived.yml
// writes them after each push to main, so the tree's own copies are behind it
// and are never compared with their sources. A branch can still break the
// writing of them, and would then break it on main. So the command that
// workflow runs is run here, on a copy of the tree with those files emptied,
// and then a second time, which must change nothing.
test('the files written on main only can be written from this tree, in full, and the same twice', () => {
  const dir = scratch('main-only-');
  const run = (cmd, args, cwd = dir) => {
    const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
    assert.equal(r.status, 0, `${cmd} ${args.join(' ')}: ${r.stderr || r.stdout || r.error?.message}`);
    return r;
  };
  for (const f of run('git', ['ls-files', '-z', '-co', '--exclude-standard'], repoRoot).stdout.split('\0')) {
    if (!f || !existsSync(path.join(repoRoot, f))) continue;
    mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    copyFileSync(path.join(repoRoot, f), path.join(dir, f));
  }
  // own way: git add has to find this repository's own blobs, which scratchRepo would store again
  run('git', ['init', '-q']);
  writeFileSync(path.join(dir, '.git/objects/info/alternates'),
    run('git', ['rev-parse', '--path-format=absolute', '--git-path', 'objects'], repoRoot).stdout);
  run('git', ['add', '-Af']);
  symlinkSync(path.join(repoRoot, 'node_modules'), path.join(dir, 'node_modules'), 'junction');

  const outputs = [...new Set(readRules(repoRoot).filter(mainOnly).flatMap(r => r.outputs))];
  const edit = run('git', ['check-attr', '-z', 'edit', '--', ...outputs]).stdout.split('\0');
  const read = (root, f) => readFileSync(path.join(root, f), 'utf8');
  const rows = (f, text) => (f.endsWith('.csv') ? parseCsv(text) : f.endsWith('.json') ? JSON.parse(text).files : text.match(/^- \[/gm) || []).length;
  // A file with authored columns keeps its rows, and has its computed cells filled.
  outputs.forEach((f, i) => { if (edit[i * 3 + 2] === 'regenerated') writeFileSync(path.join(dir, f), ''); });

  const write = () => {
    const said = run(process.execPath, ['node/build/commit-rules.mjs', '--all', '--main']).stderr;
    assert.equal(said.split('\n').filter(l => l.startsWith('commit-rules:')).join('\n'), '');
    return outputs.map(f => read(dir, f));
  };
  const first = write();
  outputs.forEach((f, i) => {
    const n = rows(f, first[i]), held = rows(f, read(repoRoot, f));
    assert.ok(n && n * 2 >= held, `${f}: ${n} rows written, where the copy from main has ${held}`);
  });
  write().forEach((text, i) => assert.ok(text === first[i], `${outputs[i]}: a second run wrote different bytes`));

  // With the files current, the registries' own checks hold in full.
  const env = { ...process.env, MAIN_ONLY_FILES: 'current' };
  delete env.NODE_TEST_CONTEXT;
  const r = spawnSync(process.execPath, ['node/test/properties-registry.test.mjs'], { cwd: dir, env, encoding: 'utf8' });
  assert.equal(r.status, 0, 'written from this tree, a registry breaks a rule of properties-registry.test.mjs:\n' + r.stdout.slice(r.stdout.search(/^not ok/m)));
});
