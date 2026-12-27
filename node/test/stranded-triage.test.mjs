// python/stranded-triage.py — splitting a stranded branch's MISSING paths into
// the four things they can actually be.
//
// What is worth pinning is the CLASSIFIER, and specifically its ORDER. The
// branch scan's `missing` verdict means "the default branch has neither this
// path nor these bytes", which on this estate is mostly not a loss: measured
// 2026-09-09 over the eighteen branches the scan then called stranded, 33 of
// the 49 missing paths were retirements and 3 were moves, against 13 real ones.
// A cleanup pass acting on the raw count would have reopened settled work in
// budget-drs and re-landed two files main had deliberately retired.
//
// Every case below is one this script got wrong, or nearly did, on real data:
//
//   the bytes moved       a file renamed without an edit is `landed`, not
//                         `moved`, because the content test runs first
//   a common basename     `README.md` proposed three unrelated leads on home
//                         until COMMON_BASENAME gated it
//   a shallow clone       21 paths read `unknown` and became 13 `stranded` plus
//                         8 more retirements once history was complete. Turning
//                         "we cannot see" into "it was lost" is the one failure
//                         mode that costs somebody real work.
//
// Driven through a real git repository built in a temp dir, because the three
// git reads under test (a content-addressed tree, a deletion walk with rename
// detection off, and the shallow flag) are exactly what a stub would fake wrong.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { git, scratch, scratchRepo } from './scratch-git.mjs';

const SCRIPT = 'python/stranded-triage.py';

// A repo built in three stages, which is the shape every case here needs: what
// both sides share, what the branch then did, and what main then did, each as
// files to write, or null for one to delete. The main commit allows an empty
// tree, since "main did nothing" is itself a case.
function repo({ seed, branch, main }) {
  const r = scratchRepo({ files: { 'seed.txt': 'seed\n', ...seed } });
  r.git('checkout', '-q', '-b', 'work');
  r.commit('branch work', branch);
  r.git('checkout', '-q', 'main');
  r.commit('main moves on', main);
  return r.dir;
}

// Verdicts as { path: verdict }, read off what the script prints. The summary
// line is parsed too, since a path that reaches no line at all would otherwise
// look identical to one classified `landed`.
function triage(dir, branch = 'work', base = 'main') {
  const out = execFileSync('python3', [SCRIPT, dir, branch, '--base', base],
                           { encoding: 'utf8' });
  const rows = {};
  for (const line of out.split('\n')) {
    const m = /^ {4}(\w+) {2,}(\S+)(?:\s+-> (.*))?$/.exec(line);
    if (m) rows[m[2]] = { verdict: m[1], note: m[3] || '' };
  }
  return { rows, out };
}

test('a path main never had, and never deleted, is the real thing', () => {
  const dir = repo({ branch: { 'code/new-thing.bat': 'echo hi\n' } });
  const { rows } = triage(dir);
  assert.equal(rows['code/new-thing.bat'].verdict, 'stranded');
});

test('main deleting the path is a RETIREMENT, and the commit is named', () => {
  // The commonest case on this estate by a wide margin, and the one that turns
  // a cleanup pass into a re-landing of work somebody withdrew on purpose.
  const dir = repo({
    seed: { 'doomed.md': 'old\n' },
    branch: { 'doomed.md': 'branch edited it\n' },
    main: { 'doomed.md': null },
  });
  const { rows } = triage(dir);
  assert.equal(rows['doomed.md'].verdict, 'retired');
  assert.match(rows['doomed.md'].note, /main moves on/);
});

test('bytes that moved are LANDED, because the content test runs first', () => {
  // The order is the whole design. A file renamed without an edit is not
  // missing at all, and reporting it as `moved` would put settled work on a
  // list of things to go and look at.
  const dir = repo({
    branch: { 'here/same.txt': 'identical\n' },
    main: { 'elsewhere/same.txt': 'identical\n' },
  });
  const { rows } = triage(dir);
  assert.equal(rows['here/same.txt'], undefined,   // landed rows are not listed
               'a landed path should not appear in the actionable list');
  assert.match(triage(dir).out, /1 landed/);
});

test('a renamed-AND-edited file is a MOVE, named by where it went', () => {
  const dir = repo({
    branch: { 'before/report.csv': 'a,b\n9,9\n' },
    main: { 'after/report.csv': 'a,b\n1,2\n' },
  });
  const { rows } = triage(dir);
  assert.equal(rows['before/report.csv'].verdict, 'moved');
  assert.equal(rows['before/report.csv'].note, 'after/report.csv');
});

test('a basename main carries everywhere proposes nothing', () => {
  // Three READMEs on main and the lead is worthless, which is what sent an
  // earlier run of this script to report `code/batch/README.md` as moved to
  // the repo root. Below the threshold it is a lead; at or above it is noise.
  const dir = repo({
    branch: { 'code/batch/README.md': 'a different doc\n' },
    main: { 'a/README.md': 'doc a\n', 'b/README.md': 'doc b\n', 'c/README.md': 'doc c\n' },
  });
  const { rows } = triage(dir);
  assert.equal(rows['code/batch/README.md'].verdict, 'stranded');
});

test('the branch DELETING a path strands nothing', () => {
  const dir = repo({ branch: { 'seed.txt': null } });
  const { out } = triage(dir);
  assert.match(out, /\(0 paths\)/);
});

test('main holding the path with other bytes is DIFFERS, not missing at all', () => {
  const dir = repo({
    seed: { 'shared.txt': 'original\n' },
    branch: { 'shared.txt': 'branch version\n' },
    main: { 'shared.txt': 'main version\n' },
  });
  const { rows } = triage(dir);
  assert.equal(rows['shared.txt'], undefined);
  assert.match(triage(dir).out, /1 differs/);
});

test('a shallow clone reads `unknown`, never `stranded`', () => {
  // The failure that cost real work: a truncated history cannot show a
  // deletion older than its horizon, so "missing" must not become "lost".
  const dir = repo({ branch: { 'new.bat': 'echo hi\n' } });
  const shallow = scratch('stranded-triage-shallow-');
  git(shallow, 'clone', '-q', '--depth', '2', '--no-single-branch', 'file://' + dir, '.');
  const { rows, out } = triage(shallow, 'origin/work', 'origin/main');
  assert.equal(rows['new.bat'].verdict, 'unknown');
  assert.equal(rows['new.bat'].note, 'history truncated');
  assert.ok(!Object.values(rows).some((r) => r.verdict === 'stranded'));
  assert.match(out, /shallow clone: .*fetch --unshallow/);
});

// Every row above came from a read that worked. A read that fails gave an empty
// answer, so the branch printed "nothing to report", which skills/tend reads as
// proof that it may be deleted.
const failing = (...args) => {
  const r = spawnSync('python3', [SCRIPT, ...args], { encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /COULD NOT READ: git /);
  assert.match(r.stdout, /1 read failed/);
  assert.doesNotMatch(r.stdout, /nothing to report/);
  return r.stdout;
};

test('a branch that is not there, and a folder that is no checkout, are failed reads', () => {
  const dir = repo({ branch: { 'new.txt': 'x\n' } });
  failing(dir, 'nosuchbranch', '--base', 'main');
  failing(scratch('stranded-triage-none-'), 'work', '--base', 'main');
});

test('a clone without file contents still names what the branch holds', () => {
  // A changed file moved to a new name makes git read contents to pair the two,
  // unless it is told not to look for renames.
  const body = Array.from({ length: 40 }, (_, i) => 'line ' + i).join('\n');
  const dir = repo({ seed: { 'old.txt': body }, branch: { 'old.txt': null, 'new.txt': body + '\nmore\n' } });
  git(dir, 'config', 'uploadpack.allowFilter', 'true');
  const bare = path.join(scratch('stranded-triage-blobless-'), 'clone');
  git(dir, 'clone', '-q', '--no-checkout', '--filter=blob:none', 'file://' + dir, bare);
  git(bare, 'remote', 'set-url', 'origin', 'file:///nowhere');
  const { rows } = triage(bare, 'origin/work', 'origin/main');
  assert.equal(rows['new.txt'].verdict, 'stranded');
});

test('a branch with no history in common says so, and is counted apart', () => {
  const dir = repo({ branch: { 'new.txt': 'x\n' } });
  git(dir, 'checkout', '-q', '--orphan', 'alone');
  git(dir, 'commit', '-q', '-m', 'alone');
  const { out } = triage(dir, 'alone');
  assert.match(out, /no merge base with main/);
  assert.match(out, /1 with no merge base/);
});
