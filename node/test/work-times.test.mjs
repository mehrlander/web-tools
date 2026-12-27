// The arithmetic behind the two timing commands, `npm run commit-times` and
// `npm run job-times`. Neither the hook nor the network runs here.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch } from './scratch-git.mjs';
import { CASES, cell, childTicks, parseTimes, report as commitReport, stats } from '../build/commit-times.mjs';
import { clip, days, jobs, length, minus, names, parseJournal, report, union } from '../testing/job-times.mjs';

test('the hook\'s times are read by rule, apart from its total and its warnings', () => {
  const r = parseTimes('commit-rules: app-css 400ms\ncommit-rules: x: \'npm run x\' failed; y may be stale\ncommit-rules: total 900ms\n');
  assert.deepEqual(r.rules, { 'app-css': 400 });
  assert.equal(r.total, 900);
  assert.deepEqual(r.other, ["commit-rules: x: 'npm run x' failed; y may be stale"]);
  assert.equal(parseTimes('nothing').total, null);
});

test('a median comes with its spread, and an absent reading is not a zero', () => {
  assert.deepEqual(stats([3, 1, 2]), { n: 3, median: 2, min: 1, max: 3 });
  assert.equal(stats([4, 1, 2, 3]).median, 2.5);
  assert.equal(stats([undefined, NaN]), null);
  assert.equal(cell([]), '');
  assert.equal(cell([1500, 1000, 2500]), '1.50 (1.00 to 2.50)');
});

test('child processor time is read past a command name that holds spaces and brackets', () => {
  const fields = ['S', ...Array(10).fill('0'), '5', '6', '70', '8', '20'];
  assert.equal(childTicks(`12 (a (b) c) ${fields.join(' ')}`), 78);
});

test('every timed change edits a file that exists', () => {
  for (const [name, c] of Object.entries(CASES)) assert.ok(existsSync(path.join(repoRoot, c.file)), `${name}: ${c.file}`);
});

test('the commit report gives the hook, the rules and the bytes the builds write', () => {
  const run = (ms, bytes = []) => ({ ms, cpu: ms, status: 0, bytes });
  const text = commitReport({ machine: { cpu: 'c', cpus: 4, node: 'v', load: [1, 2] }, trees: [{ ref: 'HEAD', sha: 'abcdef0123' }],
    hook: { abcdef0123: { kit: [{ ms: 5000, cpu: 9000, rules: { a: 1000, b: 4000 }, total: 5000, other: ['said'] }] } },
    rules: { abcdef0123: { a: [run(1000)], b: [run(3000, [{ file: 'dist/x.js', raw: 1234567, gz: 890 }])] } } });
  assert.match(text, /\| b \| 4\.00 [^\n]*\n\| a \| 1\.00/);
  assert.match(text, /\| b \| 3\.00 [^\n]*\n\| a \| 1\.00/);
  assert.match(text, /\| dist\/x\.js \| b \| 1,234,567 \| 890 \|/);
  assert.match(text, /    said/);
});

test('spans join, clip and subtract', () => {
  assert.deepEqual(union([[5, 6], [0, 2], [1, 3]]), [[0, 3], [5, 6]]);
  assert.equal(length(clip([[0, 3], [5, 6]], 2, 10)), 2);
  assert.deepEqual(minus([[0, 10]], [[2, 3], [9, 12]]), [[0, 2], [3, 9]]);
});

const T = Date.parse('2026-12-01T00:00:00Z'), H = 3600e3;
const at = (h) => new Date(T + h * H).toISOString();
const line = (kind, job, from, to, outcome = 'ok', more = {}) => JSON.stringify({ v: 1, kind, job, started: at(from), ended: at(to), outcome, ...more });

test('a line without times is counted as unread, not dropped', () => {
  const { lines, bad } = parseJournal(line('row', 'a', 0, 1) + '\n{"kind":"row"}\nnot json\n\n');
  assert.equal(lines.length, 1);
  assert.equal(bad.length, 2);
});

test('firings that ran a check are told from firings with nothing to check', () => {
  const { lines } = parseJournal([line('row', 'home-pr-verify', 0, 0.1, 'ok', { api_calls_gh_traffic: 4 }),
    line('row', 'home-pr-verify', 1, 1.001, 'ok', { api_calls_gh_traffic: 1 }),
    line('row', 'home-pr-verify', 2, 2.001, 'ok', { api_calls_gh_traffic: 1 }),
    line('row', 'home-pr-verify', 3, 4, 'failed', { api_calls_gh_traffic: 4 }),
    line('row', 'closings', 5, 5.01), line('stage', 'topics', 5, 6)].join('\n'));
  const [verify, closings, ...rest] = jobs(lines);
  assert.equal(rest.length, 0);
  assert.equal(verify.runs, 4);
  assert.equal(verify.failed, 1);
  assert.equal(Math.round(verify.all.max), 3600, 'the longest is over every firing');
  assert.equal(verify.checks.runs, 1);
  assert.equal(Math.round(verify.checks.ok.median), 360);
  assert.equal(verify.quiet.runs, 2);
  assert.equal(closings.checks, undefined);
});

test('the day counts overlapping work once, folds idle passes, and sets a timed-out pass apart', () => {
  const { lines } = parseJournal([
    line('row', 'a', 1, 2), line('stage', 'scheduled', 0.5, 2.5), line('stage', 'topics', 2.5, 3, 'idle'),
    ...[[0.5, 1.5], [1.5, 2.5], [2.5, 3]].map(([a, b]) => line('pass', 'poller', a, b, 'ok', { count: 1 })),
    line('pass', 'poller', 3, 4, 'idle', { count: 3 }),
    line('row', 'b', 20, 21), line('stage', 'scheduled', 20, 30), line('pass', 'poller', 20, 30, 'timeout', { count: 1 }),
  ].join('\n'));
  const [one, two] = days(lines, T, T + 48 * H);
  assert.equal(one.inJobs, 2);
  assert.equal(one.working, 3);
  assert.equal(one.inPass, 3.5);
  assert.equal(one.unclear, 3);
  assert.equal(one.passes, 6);
  assert.equal(one.idle, 3);
  assert.equal(two.unclear, 6);
  assert.equal(two.working, 0);
  const text = report({ from: T, to: T + 48 * H, jobs: jobs(lines), days: [one, two], bad: 1 });
  assert.match(text, /\| \*\*all\*\* \| 2\.0 h, 4% \| 3\.0 h, 6% \| 3\.5 h, 7% \| 9\.0 \| 7 \| 3 \|/);
  assert.match(text, /1 journal lines could not be read/);
});

test('a pass far past its 60-minute limit is the laptop asleep, however it ended', () => {
  const { lines } = parseJournal([line('stage', 'scheduled', 1, 6), line('pass', 'poller', 1, 6, 'ok', { count: 1 })].join('\n'));
  const [day] = days(lines, T, T + 24 * H);
  assert.deepEqual([day.unclear, day.working, day.inPass], [5, 0, 0]);
});

test('the window reads one file past its end, where work under way at midnight is', () => {
  assert.deepEqual(names(T, T + 24 * H), ['2026-12-01.jsonl', '2026-12-02.jsonl']);
});

test('a part day counts the pass it ends with, and a whole day leaves a pass that ends at midnight to the next', () => {
  const { lines } = parseJournal([line('pass', 'poller', 1, 2, 'ok', { count: 1 }), line('pass', 'poller', 2, 5, 'idle', { count: 200 })].join('\n'));
  assert.deepEqual(days(lines, T, T + 5 * H).map(d => [d.passes, d.idle]), [[201, 200]]);
  const midnight = parseJournal(line('pass', 'poller', 23, 24, 'ok', { count: 1 })).lines;
  assert.deepEqual(days(midnight, T, T + 48 * H).map(d => d.passes), [0, 1]);
});

const jobTimes = (...args) => spawnSync(process.execPath, [path.join(repoRoot, 'node/testing/job-times.mjs'), ...args], { encoding: 'utf8' });

test('a day with no journal is said to have none and lowers no share', () => {
  const dir = scratch('job-times-');
  const midnight = Math.floor(Date.now() / 86400e3) * 86400e3, day = (n) => new Date(midnight - n * 86400e3).toISOString();
  put(dir, { [day(1).slice(0, 10) + '.jsonl']: JSON.stringify({ kind: 'row', job: 'a', outcome: 'ok', started: day(1), ended: day(0.5) }) + '\n' });
  const r = jobTimes('--days', '2', '--dir', dir);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.stdout.includes(`| ${day(2).slice(0, 10)} | no journal |`), r.stdout);
  assert.match(r.stdout, /\| \*\*all\*\* \| 12\.0 h, 50% \|/);
  assert.match(r.stdout, /\(2\.0 days\)/);
});

test('job-times refuses an option it does not know or that lacks its value', () => {
  for (const args of [['--day', '3'], ['--dir'], ['--days=x']]) {
    const r = jobTimes(...args);
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /^job-times: /);
  }
  assert.match(jobTimes('--help').stdout, /npm run job-times/);
});
