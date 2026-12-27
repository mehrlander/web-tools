import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUN_SCHEMA } from './records.mjs';
import { candidateReport, failingFiles } from './summary.mjs';

// main's full test runs, one entry a day, in the shape the program view's
// Measures tab draws: an outcome table, per-day counts under `runs`, and
// per-day medians under `values`. Each day keeps the samples its medians
// come from, so folding one more run into the file gives the same bytes as
// building it again from every captured record.
export const DAILY_SCHEMA = 'web-tools-test-daily/1';
export const DAILY_PATH = 'data/tests/daily.json';

const OUTCOMES = { passed: 'Passed', failed: 'Failed' };
const VALUES = {
  wall_s: 'Median suite wall time (s)',
  process_s: 'Median accumulated process time (s)',
  files: 'Median test files',
};
const tenths = ms => Math.round(ms / 100) / 10;
const median = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b), n = sorted.length;
  if (!n) return null;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
};
const order = (a, b) => a.finished_at < b.finished_at ? -1 : a.finished_at > b.finished_at ? 1 : a.run < b.run ? -1 : a.run > b.run ? 1 : 0;

// A record the series counts: a full run that finished, whatever its worker rows
// hold. A sample whose record is incomplete says so in `incomplete`. Where a test
// file has no whole row, the process time, the failing files and the failing files
// a proposal left out are unknown, and are null.
// A sample built before the failing files and the shadow selection's proposal were
// kept lacks those keys, read as not collected.
export function dailySample(record) {
  if (record?.schema !== RUN_SCHEMA || record.mode !== 'full' || record.signal || !Number.isInteger(record.exit_code) ||
      !Array.isArray(record.tests) || !Number.isFinite(Date.parse(record.finished_at)) ||
      !/^\d+$/.test(String(record.run?.id)) || !/^\d+$/.test(String(record.run?.attempt))) return null;
  const whole = record.tests.length > 0 && record.tests.every(row => row.complete);
  const candidate = candidateReport(record);
  return {
    run: `${record.run.id}-${record.run.attempt}`,
    finished_at: record.finished_at,
    exit_code: record.exit_code,
    wall_ms: Number.isFinite(record.wall_ms) ? record.wall_ms : null,
    process_ms: whole && Number.isFinite(record.sum_process_wall_ms) ? record.sum_process_wall_ms : null,
    files: record.tests.length,
    concurrency: Number.isInteger(record.runtime?.concurrency) ? record.runtime.concurrency : null,
    failing: whole ? failingFiles(record) : null,
    candidate: candidate && !whole ? { ...candidate, omitted_failures: null } : candidate,
    ...(record.complete === true ? {} : { incomplete: true }),
  };
}

export function dailySeries(samples) {
  const byRun = new Map();
  for (const s of samples) byRun.set(s.run, s);
  const all = [...byRun.values()].sort(order), byDay = new Map();
  for (const s of all) {
    const day = s.finished_at.slice(0, 10);
    if (!byDay.has(day)) byDay.set(day, []);
    byDay.get(day).push(s);
  }
  const days = [...byDay.entries()].map(([day, list]) => {
    const passing = list.filter(s => s.exit_code === 0), failed = list.length - passing.length;
    const wall = median(passing.map(s => s.wall_ms)), proc = median(passing.map(s => s.process_ms)), files = median(passing.map(s => s.files));
    return {
      day,
      runs: { ...(passing.length ? { passed: passing.length } : {}), ...(failed ? { failed } : {}) },
      values: {
        wall_s: wall === null ? null : tenths(wall),
        process_s: proc === null ? null : tenths(proc),
        files: files === null ? null : Math.round(files),
      },
      samples: list,
    };
  });
  const last = all[all.length - 1];
  const seconds = ms => Number.isFinite(ms) ? `${(ms / 1000).toFixed(2)} s` : 'unknown';
  // An absent list was never kept; a null one is of a run with a worker row missing.
  const list = files => files === undefined ? 'not collected' : files === null ? 'unknown' : files.join(', ') || 'none';
  const proposal = c => !c ? 'not collected'
    : c.mode === 'full' ? `full-suite fallback: ${c.reason ?? 'no reason recorded'}` : `${c.selected}/${c.total} test files`;
  return {
    schema: DAILY_SCHEMA,
    generated: last?.finished_at || null,
    outcomes: OUTCOMES,
    values: VALUES,
    days,
    latest: last ? {
      title: 'Latest full run',
      at: last.finished_at,
      path: `data/tests/runs/${last.finished_at.slice(0, 7)}/${last.run}.json`,
      rows: [
        ['Suite wall time', seconds(last.wall_ms)],
        ['Accumulated process time', seconds(last.process_ms)],
        ['Test files', last.files],
        ['Concurrency', last.concurrency ?? 'unknown'],
        ['Exit code', last.exit_code ?? 'unknown'],
        ['Failing files', list(last.failing)],
        ['Proposed subset', proposal(last.candidate)],
        ['Omitted failing files', list(last.candidate?.omitted_failures)],
        ...(last.incomplete ? [['Worker observations', 'incomplete']] : []),
      ],
    } : null,
    summary: {
      columns: ['Day', 'Median test files', 'Full runs', 'Passed', 'Failed', VALUES.wall_s, VALUES.process_s],
      rows: days.map(d => [d.day, d.values.files, d.samples.length, d.runs.passed || 0, d.runs.failed || 0, d.values.wall_s, d.values.process_s]),
    },
    caveats: [
      'A day is the UTC date a run finished. Every full run on main that finished and was captured is counted; a run that stopped before publishing leaves no record.',
      'Medians are over the day\'s passing runs. A day with no passing run has no medians. A run with a test file\'s worker row missing has no process time, so that median leaves it out.',
      'Accumulated process time overlaps across concurrent workers and includes waiting; it is not CPU time or developer waiting.',
      'Durations describe the recorded venue, runtime and concurrency, which change over time.',
    ],
  };
}

export const dailyFromRecords = records => dailySeries(records.map(dailySample).filter(Boolean));

// More samples folded into the file held. `left_out` names the captured runs that
// were read and are none to count, so no later publish reads them again.
export function foldSamples(held, more, leftOut = []) {
  if (held && held.schema !== DAILY_SCHEMA) throw new Error(`Refusing to replace ${DAILY_PATH} of another shape`);
  const samples = (held?.days || []).flatMap(d => Array.isArray(d.samples) ? d.samples : []);
  const left = [...new Set([...(held?.left_out || []), ...leftOut])].sort();
  return { ...dailySeries([...samples, ...more]), ...(left.length ? { left_out: left } : {}) };
}

// One more run folded into the file held: null when the run is not counted.
export function foldDaily(held, record) {
  const sample = dailySample(record);
  return sample && foldSamples(held, [sample]);
}

const recordsUnder = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  const file = path.join(dir, entry.name);
  return entry.isDirectory() ? recordsUnder(file) : entry.name.endsWith('.json') ? [JSON.parse(fs.readFileSync(file, 'utf8'))] : [];
});

// Rebuilt from a folder of captured records (data/tests/runs/ on background).
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const dir = process.argv[2];
    if (!dir) throw new Error('Pass the folder of captured run records');
    process.stdout.write(`${JSON.stringify(dailyFromRecords(recordsUnder(dir)), null, 2)}\n`);
  } catch (error) { console.error(`Test daily series: ${error.message}`); process.exitCode = 1; }
}
