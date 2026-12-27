#!/usr/bin/env node
// node/testing/job-times.mjs: how long the Lenovo's Background jobs take.
//
//   npm run job-times                          the last 7 whole UTC days
//   npm run job-times -- --days 3              fewer days
//   npm run job-times -- --today               today's part day as well
//   npm run job-times -- --dir <folder>        journal files already on disk
//   npm run job-times -- --json <file>         also write the figures
//
// It reads the daemon's own journal, state/journal/YYYY-MM-DD.jsonl on
// web-tools-private's `background` branch, one GitHub API call a day of
// journal, and records nothing. sessions/tools/journal.py there defines a line.
// It gives readings and no verdict.
//
// JOBS are the journal's `row` lines, one per firing of a scheduled task. The
// median is over firings that ended ok; the longest is over every firing.
//
// PULL REQUEST CHECKS fire every few minutes and mostly find nothing to check.
// The journal does not say which firings ran a check, but their GitHub calls
// do: listing the heads is one call, and a check also reads the head's
// statuses and posts two, so an ok firing with CHECK_CALLS or more ran one.
//
// THE DAY is measured on the clock, so work that overlaps is counted once:
//   in jobs     rows and errands
//   working     those, and the daemon's own stages that did something
//   in a pass   passes that did something or failed, idle stages included
// A pass that timed out says when it was given up, not that work was going on.
// The daemon kills a pass at 60 minutes, so one that lasted past ASLEEP means
// the laptop was not running its timers, probably because it slept. Either
// pass's rows and errands count and the rest of it is `unclear`, outside every
// share. Idle passes in a row are one line with
// a `count`, so passes are counted by that and not by line.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { stats } from '../build/commit-times.mjs';

const REPO = 'mehrlander/web-tools-private';
const DAY = 86400e3;
export const CHECK_JOB = /-pr-(checks|verify)$/;
export const CHECK_CALLS = 3;
const FAILED = new Set(['failed', 'timeout']);
const ASLEEP = 65 * 60e3;

export function parseJournal(text) {
  const lines = [], bad = [];
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim()) continue;
    try {
      const r = JSON.parse(raw), a = Date.parse(r.started), b = Date.parse(r.ended);
      if (!(b >= a)) throw new Error('no times');
      lines.push({ ...r, a, b });
    } catch { bad.push(raw); }
  }
  return { lines, bad };
}

// Spans as sorted, non-overlapping spans; and the time two such lists share.
export function union(spans) {
  const out = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}
export const length = (spans) => spans.reduce((n, [a, b]) => n + b - a, 0);
export const clip = (spans, from, to) => spans.map(([a, b]) => [Math.max(a, from), Math.min(b, to)]).filter(([a, b]) => b > a);
export function minus(spans, cut) {
  let out = spans;
  for (const [c, d] of cut) out = out.flatMap(([a, b]) => (d <= a || c >= b ? [[a, b]] : [[a, c], [d, b]].filter(([x, y]) => y > x)));
  return out;
}

export function jobs(lines) {
  const by = new Map();
  for (const r of lines) if (r.kind === 'row') { if (!by.has(r.job)) by.set(r.job, []); by.get(r.job).push(r); }
  const secs = (rs) => stats(rs.map(r => (r.b - r.a) / 1000));
  return [...by].map(([job, rs]) => {
    const ok = rs.filter(r => r.outcome === 'ok');
    const checks = CHECK_JOB.test(job) ? ok.filter(r => r.api_calls_gh_traffic >= CHECK_CALLS) : null;
    const quiet = checks && ok.filter(r => !checks.includes(r));
    return { job, runs: rs.length, failed: rs.filter(r => FAILED.has(r.outcome)).length, ok: secs(ok), all: secs(rs),
      hours: length(rs.map(r => [r.a, r.b])) / 3600e3,
      ...(checks ? { checks: { runs: checks.length, ok: secs(checks) }, quiet: { runs: quiet.length, ok: secs(quiet) } } : {}) };
  }).sort((x, y) => y.hours - x.hours);
}

export function days(lines, from, to) {
  const span = (rs) => union(rs.map(r => [r.a, r.b]));
  const of = (kind) => lines.filter(r => r.kind === kind);
  const inJobs = span([...of('row'), ...of('errand')]);
  const lost = minus(span(of('pass').filter(r => r.outcome === 'timeout' || r.b - r.a > ASLEEP)), inJobs);
  const working = union([...inJobs, ...minus(span(of('stage').filter(r => r.outcome !== 'idle')), lost)]);
  const inPass = minus(span(of('pass').filter(r => r.outcome !== 'idle')), lost);
  const out = [];
  for (let t = from; t < to; t += DAY) {
    const end = Math.min(t + DAY, to), h = (spans) => length(clip(spans, t, end)) / 3600e3;
    // A part day ends with the last line read, which belongs to it.
    const passes = of('pass').filter(r => r.b >= t && (r.b < end || (r.b === end && end - t < DAY)));
    out.push({ day: new Date(t).toISOString().slice(0, 10), hours: (end - t) / 3600e3, inJobs: h(inJobs), working: h(working), inPass: h(inPass), unclear: h(lost),
      passes: passes.reduce((n, r) => n + (r.count || 1), 0), idle: passes.filter(r => r.outcome === 'idle').reduce((n, r) => n + (r.count || 1), 0) });
  }
  return out;
}

const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');
const sec = (n) => (n === undefined || n === null ? '' : String(Math.round(n)));
const pct = (n, of) => `${of ? (100 * n / of).toFixed(0) : 0}%`;

export function report({ from, to, jobs, days, bad }) {
  // A day with no journal is unknown, so its zeros count in no total.
  const known = days.filter(d => !d.missing), sum = (k) => known.reduce((n, d) => n + d[k], 0);
  const share = (d) => [d.inJobs, d.working, d.inPass].map(h => `${h.toFixed(1)} h, ${pct(h, d.hours)}`);
  const total = Object.fromEntries(['hours', 'inJobs', 'working', 'inPass', 'unclear', 'passes', 'idle'].map(k => [k, sum(k)]));
  const checks = jobs.filter(j => j.checks);
  return [`Background jobs, ${new Date(from).toISOString().slice(0, 16)}Z to ${new Date(to).toISOString().slice(0, 16)}Z (${((to - from) / DAY).toFixed(1)} days), from the daemon's journal.`,
    '## Jobs, by total time', table(['job', 'runs', 'failed', 'median ok, s', 'longest, s', 'total, h'],
      jobs.map(j => [j.job, j.runs, j.failed, sec(j.ok?.median), sec(j.all.max), j.hours.toFixed(2)])),
    ...(checks.length ? ['## Pull request checks: firings that ran a check, and firings with nothing to check',
      table(['job', 'ran a check', 'median, s', 'longest, s', 'nothing to check', 'median, s', 'failed firings'],
        checks.map(j => [j.job, j.checks.runs, sec(j.checks.ok?.median), sec(j.checks.ok?.max), j.quiet.runs, sec(j.quiet.ok?.median), j.failed]))] : []),
    '## The day', table(['UTC day', 'in jobs', 'working', 'in a pass', 'timed out or laptop probably asleep, h', 'passes', 'idle passes'],
      [...days, { day: '**all**', ...total }].map(d => d.missing ? [d.day, 'no journal', '', '', '', '', ''] : [d.day + (d.day !== '**all**' && d.hours < 24 ? ' (part)' : ''), ...share(d), d.unclear.toFixed(1), d.passes, d.idle])),
    ...(bad ? [`${bad} journal lines could not be read.`] : [])].join('\n\n') + '\n';
}

// A journal file is named for the day its lines ended, so work under way at the
// end of the window is in the next day's file.
export function names(from, to) {
  const out = [];
  for (let t = from; t <= to; t += DAY) out.push(new Date(t).toISOString().slice(0, 10) + '.jsonl');
  return out;
}

function read(name, dir) {
  if (dir) { const f = path.join(dir, name); return existsSync(f) ? readFileSync(f, 'utf8') : null; }
  const r = spawnSync('gh', ['api', '-H', 'Accept: application/vnd.github.raw', `repos/${REPO}/contents/state/journal/${name}?ref=background`],
    { encoding: 'utf8', maxBuffer: 1 << 28, windowsHide: true });
  if (r.status === 0) return r.stdout;
  if (/HTTP 404/.test(r.stderr || '')) return null;
  throw new Error(`gh api, ${name}: ${(r.stderr || r.error?.message || '').trim()}`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  try {
    const { values: v } = parseArgs({ options: { days: { type: 'string', default: '7' }, dir: { type: 'string' }, json: { type: 'string' },
      today: { type: 'boolean' }, help: { type: 'boolean' } } });
    if (v.help) {
      const head = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].split('\n').slice(1);
      console.log(head.map(l => l.replace(/^\/\/ ?/, '')).join('\n').trim());
      process.exit();
    }
    const n = Number(v.days), midnight = Math.floor(Date.now() / DAY) * DAY, from = midnight - n * DAY;
    if (!Number.isInteger(n) || n < 1) throw new Error('--days takes a whole number');
    const files = names(from, midnight).map(name => [name, read(name, v.dir)]);
    const missing = files.filter(([, t]) => t === null).map(([name]) => name);
    if (missing.length) console.error(`job-times: no journal for ${missing.join(', ')}`);
    const { lines, bad } = parseJournal(files.map(([, t]) => t || '').join('\n'));
    if (!lines.length) throw new Error('no journal lines in that window');
    const to = v.today ? Math.max(midnight, ...lines.map(r => r.b)) : midnight;
    const ended = lines.filter(r => r.b >= from && r.b < to + (v.today ? 1 : 0));
    const result = { from, to, jobs: jobs(ended), days: days(lines, from, to).map(d => missing.includes(d.day + '.jsonl') ? { ...d, missing: true } : d), bad: bad.length };
    if (v.json) writeFileSync(v.json, JSON.stringify(result, null, 1) + '\n');
    console.log(report(result));
  } catch (e) { console.error('job-times: ' + e.message); process.exitCode = 1; }
}
