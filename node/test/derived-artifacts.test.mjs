// derived-artifacts.test.mjs — every deterministic derived artifact matches
// the source it is generated from.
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

test('docs/tooltips.csv matches the tooltips the code writes', () => {
  const r = spawnSync('python3', ['python/build-tooltips.py', '--check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'build-tooltips --check failed');
});

test('skills/peeves/peeves.csv matches lists/peeves.json', () => {
  const r = check(['node/build/peeves-csv.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'peeves-csv --check failed');
});

test("data/skill-flows/ matches the skills' Process sections", () => {
  const r = check(['node/build/skill-flows.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'skill-flows --check failed');
});

test('docs/README.md matches the documentation registry', () => {
  const r = check(['node/build/docs-readme.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'docs-readme --check failed');
});

test('the harness registry matches node/ and python/', () => {
  const r = check(['node/build/tools-index.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'tools-index --check failed');
});

test('the kits registry matches lib/kits/', () => {
  const r = check(['node/build/kits-index.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'kits-index --check failed');
});

test('the components registry matches lib/alpineComponents/', () => {
  const r = check(['node/build/components-index.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'components-index --check failed');
});

test('docs/examples/allotment-ledger.xlsx matches its generator', () => {
  // A .xlsx is a ZIP and a diff cannot show what changed inside one, so the
  // check is the only thing standing between the committed sample and a
  // generator that has moved on. It only works because every zip entry is
  // written with a pinned date; JSZip stamps `new Date()` by default.
  const r = check(['node/build/sample-workbook.mjs', '--check']);
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'sample-workbook --check failed');
});



test('docs/themes.csv matches the corpus the theme graph is read from', () => {
  const r = spawnSync('python3', ['python/duplicated-claims.py', '--emit', 'docs/themes.csv', '--check'],
                      { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'themes-graph --check failed');
});

test('docs/glossary/stats.csv matches the glossary and the prose it counts', () => {
  const r = spawnSync('python3', ['python/glossary-stats.py', '--emit', 'docs/glossary/stats.csv', '--check'],
                      { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'glossary-stats --check failed');
});

test('data/comments/web-tools.json matches the comment blocks in the code', () => {
  const r = spawnSync('python3', ['python/comment-blocks.py', '.', '--skip', 'archive/', '--skip', 'dump/', '--skip', 'research/',
                                  '--emit', 'data/comments/web-tools.json', '--check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(r.status, 0, (r.stderr || '').trim() || 'comment-blocks --check failed');
});


// The plugin carries its own copies of the two conventions docs so that
// injecting them is a file read instead of a fetch. A copy is the easiest kind
// of derived artifact to forget, because nothing about editing docs/ suggests
// that a second file exists, and a stale copy is silent: it injects confidently
// and governs the session with last month's rules.
