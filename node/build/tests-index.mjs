// docs/tests.csv, the test registry, whose every column is derived here; the
// two a person writes about a test sit beside it in docs/tests-authored.csv.
//
// The suite reports a pass count and nothing else, and a pass count is the
// weakest thing it knows. "1,098 pass" says nothing about what is being
// checked, how, or whether any of it would catch a real break. This module
// derives the part a machine can see, so the registry only has to author the
// part it cannot: what each file is FOR.
//
// Derived here, never authored:
//
//   test_count  how many top-level test() declarations the file makes, not the
//               assert.* checks inside them (named `assertions` until 2026-10-13).
//               Static, and a LOWER BOUND rather than the runner's figure: a
//               test() inside a loop is one call here and N tests at runtime.
//               Four files parameterize theirs, so `npm test` reports more
//               than this column sums to. The header used to claim the two
//               could be checked against each other; nothing did, and they
//               never matched.
//   test_names
//               what each of those calls is named, in source order. The names
//               are already read to count them and were being thrown away.
//               They are the file's own account of what it checks, authored
//               with the test and updated with it, so the registry does not
//               have to restate coverage in `protects` and cannot go stale
//               against the file the way a hand-written summary does. A
//               parameterized name is carried as its template text, `${...}`
//               and all, which is how a reader can tell one row stands for
//               several runtime tests.
//   method      how a test reaches its subject, which is the axis that
//               decides how much a pass is worth:
//                 kit     loads a lib/kits/*.js through the bootstrap and
//                         exercises its surface in the Node realm
//                 alpine  boots the component in jsdom and drives it
//                 spawn   runs a CLI script as a process and reads its output
//                 read    reads a file and asserts on its content
//                 pure    imports a function and calls it, nothing else
//               A file usually has several; the strongest present wins, in
//               that order, because that is the one carrying the real weight.
//   runner      `suite` for a *.test.mjs file, which `npm test` globs, or the
//               npm script that runs it. The browser-driven checks are named
//               without `.test.` on purpose, so the CI runner never installs a
//               browser; that convention is invisible from the pass count and
//               is exactly what this field makes visible.
//   boot_smoke  WHICH of the file's assertions only check that a component
//               mounts without warnings, as indices into test_names. Not a
//               criticism: a boot check catches real breakage cheaply. But it
//               is the lowest-information assertion in the suite, and a file
//               that is mostly boot smoke is claiming less than its count
//               suggests. Indices rather than a count because the property is
//               per assertion, so the count is an aggregate and a consumer that
//               wants one can take the length.
//
// Authored in docs/tests-authored.csv, because no derivation can supply it: `kind` (what
// genre of check this is) and `protects` (the one thing that breaks if it is
// deleted). `protects` is held to the same standard as the documents registry's
// `maintenance`: a row that cannot say what it protects is a test nobody has
// examined, and the gate counts those rather than banning them.
//
// `protects` and `test_names` answer different questions, and the split is
// why deriving the names does not make the authored field redundant. The names
// say WHAT the file asserts; `protects` says what BREAKS if it goes, which for
// a gate is not recoverable from any test name. What the names do
// retire is the inventory: `protects` had been absorbing coverage lists because
// coverage was invisible in the view, and twelve rows had grown past 300
// characters restating what the file already said better. One sentence here,
// the list derived beside it.
//
// The two files split on 2026-10-23 (task registry-authored-derived-split-v3qm2x).
// Until then this generator rewrote one file holding both halves, so a session
// that ran it and then wrote `protects` was hand-editing machine output, which
// is what happened on 2026-09-17. Now the generator writes tests.csv whole and
// touches the authored file only to keep its rows in step with the files: a
// new test gets a row with kind `behavior` and a blank `protects`, a deleted
// one loses its row, and no value a person wrote is ever changed.
//
// The two are written in two places (docs/commit-rules.csv). The commit hook
// runs --rows, which writes the authored file, since a person fills its rows in
// on the branch. docs/tests.csv is written on main, by `npm run tests-index`.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { readToRewrite, writeCsv } from './registries-load.mjs';
import { carryMovedRoles, renamesIn } from './tools-index.mjs';

// Fixed here so a restamp cannot reorder the file.
export const TEST_COLS = ['path', 'test_count', 'method', 'runner', 'boot_smoke', 'test_names'];
const AUTHORED_COLS = ['path', 'kind', 'protects'];
import { isMain, repoRoot } from '../repo-root.mjs';

// Two values, because `method` already answers the question the other five
// were answering. component/kit/tool glossed to `alpine`/`kit`/`spawn` word
// for word, and `guard` glossed to a convention check while three of its
// five rows were behaviour with a quiet failure mode. What is left is the
// one split method cannot recover: is the subject code being run, or a
// committed file's content? `read` does not predict it (41 behaviour rows
// read a file; 14 gates do too), which is the test of whether this column
// earns its place beside `method`.
export const KINDS = ['behavior', 'gate'];
export const METHODS = ['kit', 'alpine', 'spawn', 'read', 'pure'];

const TEST_DIR = 'node/test';
// Files in node/test/ that are harness machinery rather than checks. The
// browser-driven checks are still inventoried even though they omit `.test.`;
// a check the suite never runs is exactly the kind of thing that goes quietly
// stale. The CommonJS preload only normalizes host command spellings before
// those inventoried tests load.
// One name a line, in order, so two branches adding a helper seldom conflict.
export const NOT_A_TEST = new Set([
  'at-end.mjs',
  'bootstrap.mjs',
  'estate-source.mjs',
  'fab-source.mjs',
  'fake-browser.mjs',
  'fake-gh.mjs',
  'format-schema.mjs',
  'lift.mjs',
  'lists-github.mjs',
  'look-realm.mjs',
  'map-fixture.mjs',
  'map-page.mjs',
  'map-source.mjs',
  'one-home.mjs',
  'open-page.mjs',
  'page-loads.mjs',
  'part-facts.mjs',
  'program-source.mjs', 'stage-source.mjs',
  'python.mjs',
  'runtime-command.cjs',
  'scratch-git.mjs',
  'shell-draw.mjs',
  'shell.mjs',
  'viewer-source.mjs',
  'xlsx-parts.mjs',
]);

// A boot smoke assertion proves one thing: the component mounted and logged
// nothing. Two things changed here on 2026-08-10, and both are about level.
//
// It reads the derived NAMES rather than scanning the source a second time. The
// old pattern was anchored to `test('`, so it saw single-quoted names only and
// would have missed a boot check written with a double quote or a backtick,
// silently. The names are already extracted in every quote style and unescaped.
//
// And it returns INDICES, not a count. The property is per assertion: one
// test() call is a boot check or it is not, and a file-level number is an
// aggregate of that. Storing only the aggregate is what let the view render
// "19 smoke" without being able to say whether 19 counted files or assertions.
// Both were 19, because every file happens to carry exactly one, so nothing
// revealed the ambiguity and the first file to gain a second boot check would
// have made the label quietly wrong.
const BOOT_SMOKE = /mounts?.*(warning|error)|no startup warning/i;

/** Count top-level test() calls. */
function testCount(src) {
  return (src.match(/^\s*test\(/gm) || []).length;
}

// The name of each of those calls. The quote class covers all three string
// forms, and `(?:\\.|(?!\1)[\s\S])*` steps over an escaped quote instead of
// ending on it, which matters more than it looks: test names here are prose and
// prose has apostrophes, so a naive `[^']*` truncates "the repo's own registry"
// to "the repo" and the row reads as a terse name rather than a clipped one.
// Anchored with the same `^\s*` as the counter so the two cannot disagree; the
// gate below asserts that they don't.
const TEST_NAME = /^\s*test\(\s*(['"`])((?:\\.|(?!\1)[\s\S])*)\1/gm;

function assertionNames(src) {
  return [...src.matchAll(TEST_NAME)]
    .map(m => m[2].replace(/\\(['"`\\])/g, '$1').replace(/\s+/g, ' ').trim());
}

function method(src) {
  if (/\bloadKit\s*\(/.test(src)) return 'kit';
  if (/startAlpine|makeWindow/.test(src)) return 'alpine';
  if (/spawnSync|execFileSync/.test(src)) return 'spawn';
  if (/readFileSync/.test(src)) return 'read';
  return 'pure';
}

function bootSmoke(names) {
  return names.flatMap((n, i) => (BOOT_SMOKE.test(n) ? [i] : []));
}

/**
 * Derive the machine-visible fields for every test file git tracks. The commit
 * hook stages the rows, and a row for a scratch file that is not in the commit
 * would name nothing on GitHub.
 * @param {string} repoRoot
 * @returns {Map<string, {test_count:number, test_names:string[], method:string, runner:string, boot_smoke:number}>}
 */
export function deriveTests(repoRoot) {
  const dir = path.join(repoRoot, TEST_DIR);
  const scripts = JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts || {};
  const out = new Map();
  const names = execFileSync('git', ['ls-files', '-z', '--', TEST_DIR], { cwd: repoRoot, encoding: 'utf8' }).split('\0')
    .filter(f => path.posix.dirname(f) === TEST_DIR && existsSync(path.join(repoRoot, f))).map(f => path.posix.basename(f));
  for (const name of names) {
    if (NOT_A_TEST.has(name) || !name.endsWith('.mjs')) continue;
    const rel = `${TEST_DIR}/${name}`;
    const src = readFileSync(path.join(dir, name), 'utf8');
    let runner = 'suite';
    if (!name.endsWith('.test.mjs')) {
      // A named script owns it, or nothing does. Both are worth seeing.
      const hit = Object.entries(scripts).find(([, cmd]) => cmd.includes(rel));
      runner = hit ? `npm run ${hit[0]}` : 'unrun';
    }
    // A browser check asserts with its own harness and exits nonzero; it has no
    // top-level test() calls, so counting them would report 0 and read as "this
    // checks nothing". Null says the unit does not apply, and the render must
    // not fold a null into a total. Same rule the traffic accounting follows:
    // no total absorbs a figure it could not measure.
    const suite = name.endsWith('.test.mjs');
    const said = suite ? assertionNames(src) : null;
    out.set(rel, {
      test_count: suite ? testCount(src) : null,
      test_names: said,
      method: method(src),
      runner,
      boot_smoke: said ? bootSmoke(said) : null,
    });
  }
  return out;
}

// ── CLI: write docs/tests.csv, or with --rows the rows of the authored half ──

if (isMain(import.meta.url)) {
  const derived = deriveTests(repoRoot);
  const paths = [...derived.keys()].sort((a, b) => a.localeCompare(b));
  if (process.argv.includes('--rows')) {
    const file = path.join(repoRoot, 'docs', 'tests-authored.csv');
    const held = new Map(readToRewrite(file, AUTHORED_COLS).map(a => [a.path, a]));
    // Scaffold rather than fail: a new test file gets a row saying plainly that
    // nobody has said what it protects yet.
    const rows = paths.map(p => held.get(p) || { path: p, kind: 'behavior', protects: '' });
    const added = paths.filter(p => !held.has(p)), gone = [...held.keys()].filter(p => !derived.has(p));
    // A renamed file keeps the words written about it.
    const carried = added.length && gone.length
      ? carryMovedRoles(new Map([...held, ...rows.map(r => [r.path, r])]), added, gone, ['kind', 'protects'], renamesIn(repoRoot)) : [];
    writeFileSync(file, writeCsv(rows, AUTHORED_COLS));
    for (const c of carried) console.log('  carried ' + c);
    for (const p of added) if (!rows.find(r => r.path === p).protects) console.log('  added   ' + p + '  (protects is blank; say what it is for)');
    for (const p of gone) console.log('  dropped ' + p);
  } else {
    const rows = paths.map(p => ({ path: p, ...derived.get(p) }));
    writeFileSync(path.join(repoRoot, 'docs', 'tests.csv'), writeCsv(rows, TEST_COLS));
    const sum = (f) => rows.reduce((s, t) => s + f(t), 0);
    console.log(`tests-index: ${rows.length} files, ${sum(t => t.test_count || 0)} tests (${sum(t => t.boot_smoke?.length || 0)} boot smoke)`);
  }
}
