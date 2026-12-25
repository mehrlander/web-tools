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

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mainOnly, readRules } from '../build/commit-rules.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { repoRoot } from '../repo-root.mjs';

const check = (args) => spawnSync(process.execPath, args, { cwd: repoRoot, encoding: 'utf8' });

test('dist/web-tools.js matches lib/', () => {
  const r = check(['node/build/build-lib.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build:lib --check failed');
});

test('dist/app.js matches lib/ and the app page', () => {
  const r = check(['node/build/build-app.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build:app --check failed');
});

test('dist/app.css matches the app\'s sources', () => {
  const r = check(['node/build/build-app-css.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build:app-css --check failed');
});

test('dist/pages.css matches the pages\' sources', () => {
  const r = check(['node/build/build-pages-css.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build:pages-css --check failed');
});

test('dist/dictate.js matches lib/ and the dictation page', () => {
  const r = check(['node/build/build.mjs', 'pages/dictate.html', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build:dictate --check failed');
});

test('pages/toss-render.html\'s generated copies match their sources', () => {
  const r = check(['node/build/toss-inline.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'toss-inline --check failed');
});

test('the page catalogs match pages/', () => {
  const r = check(['node/build/pages-index.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'pages-index --check failed');
});

test('the default skill\'s vendored docs match docs/', () => {
  const r = check(['node/build/vendor-docs.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'vendor-docs --check failed');
});

test('docs/house-policies.md matches its list', () => {
  const r = check(['node/build/lists-md.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'lists-md --check failed');
});

test('the h plugin\'s skills match docs/house-policies.md', () => {
  const r = check(['node/build/policy-skills.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'policy-skills --check failed');
});

test('skills/peeves/peeves.csv matches lists/peeves.json', () => {
  const r = check(['node/build/peeves-csv.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'peeves-csv --check failed');
});

test("data/skill-flows/ matches the skills' Process sections", () => {
  const r = check(['node/build/skill-flows.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'skill-flows --check failed');
});

test('docs/examples/allotment-ledger.xlsx matches its generator', () => {
  // A .xlsx is a ZIP and a diff cannot show what changed inside one, so the
  // check is the only thing standing between the committed sample and a
  // generator that has moved on. It only works because every zip entry is
  // written with a pinned date; JSZip stamps `new Date()` by default.
  const r = check(['node/build/sample-workbook.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'sample-workbook --check failed');
});


// The files docs/commit-rules.csv has written on main only. refresh-derived.yml
// writes them after each push to main, so the tree's own copies are behind it
// and are never compared with their sources. A branch can still break the
// writing of them, and would then break it on main. So the command that
// workflow runs is run here, on a copy of the tree with those files emptied,
// and then a second time, which must change nothing.
test('the files written on main only can be written from this tree, in full, and the same twice', (t) => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'main-only-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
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
  run('git', ['init', '-q']);
  // The blobs are this repository's already, so git add need not store them again.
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


// The plugin carries its own copies of the two conventions docs so that
// injecting them is a file read instead of a fetch. A copy is the easiest kind
// of derived artifact to forget, because nothing about editing docs/ suggests
// that a second file exists, and a stale copy is silent: it injects confidently
// and governs the session with last month's rules.
