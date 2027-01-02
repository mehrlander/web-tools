#!/usr/bin/env node
// npm run test:quick: the tests likeliest to catch a fault in this branch's
// changes, as many as fit in the time given (30 seconds unless --seconds says).
//
//   npm run test:quick [-- --list] [--seconds N] [--base REF] [--part I/N]
//
// It reads which files each test read in the last full run on main, and how long
// the test took, from data/tests/reach.json. Tests that changed come first. Then
// come the checks that hold the whole tree to a rule and the tests that read or
// list a changed path: those that few other tests share before those that most of
// the suite shares, and the quicker of two alike.
//
// It is quick and not complete. Replayed over 102 pull requests that failed in
// December 2026, a set like this held a failing test for 54 on one machine and 89 on
// eight. A pull request waits for the set on eight, and the full suite runs on main
// after the merge (.github/workflows/test.yml). What the set leaves out is named by
// count. A test longer than the limit by itself is left out unless it changed.
// test:diff is the thorough choice, with no limit.
import { spawnSync, execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { repoRoot } from '../repo-root.mjs';
import { parseCsv } from '../build/registries-load.mjs';
import { changesSince, testFiles } from './select.mjs';

export const SECONDS = 30;
// A test with no recorded time is taken to be this long, about the suite's mean.
const UNTIMED_MS = 2300;
// Seconds of recorded test time one 4-core machine gets through in a second. Over
// eight merges on a cloud container it ran from 2.4 to 3.3; this is the low end.
const SPEED = 2.4;
const within = (dir, file) => dir === '.' || file === dir || file.startsWith(dir + '/');

/** Every test with a reason to run, likeliest first: [{ path, ms, why, score }]. */
export function ranked({ rows, tests, gates = [], changed = [] }) {
  const byPath = new Map(rows.map((r) => [r.path, r])), gate = new Set(gates), touched = new Set(changed);
  const readers = new Map(changed.map((c) => [c, rows.filter((r) => r.files.includes(c)).length]));
  const stem = (f) => path.posix.basename(f).replace(/\.(test\.)?[^.]+$/, '');
  const out = [];
  for (const file of tests) {
    const row = byPath.get(file), ms = row?.elapsed_ms ?? UNTIMED_MS;
    let score = 0, why = '';
    const add = (n, reason) => { score += n; why ||= reason; };
    if (touched.has(file)) add(1000, 'changed');
    else if (!row) add(100, 'not in the last full run');
    for (const c of changed) {
      if (c === file) continue;
      if (stem(c).length > 3 && stem(file).includes(stem(c))) add(10, `named for ${c}`);
      if (row?.files.includes(c)) add(1 / readers.get(c), `reads ${c}`);
      else if (row?.missing.some((m) => within(m, c) || within(c, m))) add(0.5, `looks for ${c}`);
      else if (row?.directories.some((d) => d !== '.' && within(d, c))) add(0.05, `lists the folder of ${c}`);
    }
    if (gate.has(file)) add(1, 'holds the whole tree to a rule');
    if (score) out.push({ path: file, ms, why, score });
  }
  return out.sort((a, b) => b.score / Math.max(b.ms, 500) - a.score / Math.max(a.ms, 500) || (a.path < b.path ? -1 : 1));
}

/** The ranked tests that fit in `budget` ms of recorded time, none over `longest` by itself. A changed test always runs. */
export function fitting(list, budget, longest = Infinity) {
  const picked = [];
  let used = 0;
  for (const t of list) {
    if (t.why !== 'changed' && (t.ms > longest || used + t.ms > budget)) continue;
    picked.push(t); used += t.ms;
  }
  return { picked, used, left: list.length - picked.length };
}

/** Each test with its recorded time, for parts(). */
export const timed = (tests, rows) => {
  const ms = new Map(rows.map((r) => [r.path, r.elapsed_ms]));
  return tests.map((file) => ({ path: file, ms: ms.get(file) ?? UNTIMED_MS }));
};

/** Share the picked tests among n machines, longest first, each to the one with least to do. */
export function parts(picked, n) {
  const out = Array.from({ length: n }, () => ({ ms: 0, tests: [] }));
  for (const t of [...picked].sort((a, b) => b.ms - a.ms || (a.path < b.path ? -1 : 1))) {
    const p = out.reduce((a, b) => (b.ms < a.ms ? b : a));
    p.tests.push(t); p.ms += t.ms;
  }
  return out;
}

// The paths this branch changes: against where it left main, with uncommitted work.
export function branchChanges(root, base) {
  const git = (...args) => execFileSync('git', ['-C', root, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }).trim();
  try { return changesSince(root, git('merge-base', base, 'HEAD')); }
  catch (e) { throw new Error(`cannot compare this checkout with ${base}: ${String(e.stderr || e.message).trim()}. Fetch it, or name another with --base.`); }
}

function main() {
  const { values: o } = parseArgs({ options: { list: { type: 'boolean' }, seconds: { type: 'string', default: String(SECONDS) },
    base: { type: 'string', default: 'origin/main' }, part: { type: 'string', default: '1/1' } } });
  const seconds = Number(o.seconds), [part, of] = o.part.split('/').map(Number);
  if (!(seconds > 0) || !(part >= 1 && part <= of)) throw new Error('--seconds takes a number above 0, and --part takes I/N, such as 1/2');
  const reach = JSON.parse(readFileSync(path.join(repoRoot, 'data/tests/reach.json'), 'utf8'));
  const gates = parseCsv(readFileSync(path.join(repoRoot, 'docs/tests-authored.csv'), 'utf8')).filter((r) => r.kind === 'gate').map((r) => r.path);
  const changed = branchChanges(repoRoot, o.base), tests = testFiles(repoRoot);
  if (!changed.length) { console.log(`test:quick: nothing here differs from ${o.base}, so no test runs.`); return 0; }
  const all = ranked({ rows: reach.tests, tests, gates, changed });
  const { picked, left } = fitting(all, seconds * SPEED * 1000 * of, seconds * 1000);
  const mine = parts(picked, of)[part - 1].tests;
  if (o.list) for (const t of picked) console.log(`${(t.ms / 1000).toFixed(1).padStart(5)} s  ${t.path}  ${t.why}`);
  console.log(`test:quick: ${picked.length} of ${tests.length} test files for ${changed.length} changed path(s)${of > 1 ? `, ${mine.length} of them in part ${o.part}` : ''}. ` +
    `${left} more have some tie to the change and did not fit in ${seconds} s. The full suite runs on main after the merge.`);
  if (o.list || !mine.length) return 0;
  const began = performance.now();
  const r = spawnSync(process.execPath, ['--require', path.join(repoRoot, 'node/test/runtime-command.cjs'), '--test', '--test-reporter=spec',
    `--test-concurrency=${Math.min(8, Math.max(2, Math.round(availableParallelism() * 1.5)))}`, ...mine.map((t) => t.path)],
  { cwd: repoRoot, stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  console.log(`test:quick: ${((performance.now() - began) / 1000).toFixed(0)} s.`);
  return r.status ?? 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(); } catch (e) { console.error(`test:quick: ${e.message}`); process.exitCode = 2; }
}
