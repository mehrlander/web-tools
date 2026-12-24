import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUN_SCHEMA } from './records.mjs';

const seconds = value => Number.isFinite(value) ? `${(value / 1000).toFixed(2)} s` : 'unknown';
const kilobytes = value => Number.isFinite(value) ? `${(value / 1024).toFixed(1)} KB` : 'unknown';
const cell = value => String(value ?? 'unknown').replace(/[\r\n]/g, ' ').replaceAll('|', '\\|').replaceAll('`', "'");

// The test files whose worker exited nonzero, in record order.
export const failingFiles = record => (record?.tests || [])
  .filter(row => Number.isInteger(row.exit_code) && row.exit_code !== 0).map(row => row.path);

// What the shadow selection proposed for this run, beside the failures: its
// share, whether it fell back to the full suite and why, and which failing
// files it left out. Null when the run collected no proposal.
export function candidateReport(record) {
  const candidate = record?.candidate_selection;
  if (!candidate || !Array.isArray(candidate.tests)) return null;
  const picked = new Set(candidate.tests.map(row => row.path));
  return {
    mode: candidate.mode ?? null,
    reason: candidate.reason ?? null,
    selected: Number.isInteger(candidate.selected) ? candidate.selected : candidate.tests.length,
    total: Number.isInteger(candidate.total) ? candidate.total : record.tests.length,
    omitted_failures: failingFiles(record).filter(file => !picked.has(file)),
  };
}

const share = (selected, total) => `${selected}/${total}${total ? ` (${Math.round(100 * selected / total)}%)` : ''}`;

export function runMeasures(record) {
  if (record?.schema !== RUN_SCHEMA || !Array.isArray(record.tests)) throw new Error('Unsupported test run record');
  const known = record.tests.filter(row => Number.isFinite(row.elapsed_ms));
  const opaque = record.tests.filter(row => row.opaque?.length).length;
  const candidate = candidateReport(record);
  return {
    schema: 'web-tools-test-measures/1',
    generated: record.finished_at,
    source: record.source,
    runtime: record.runtime,
    run: record.run,
    summary: {
      columns: ['Measure', 'Value'],
      rows: [
        ['Suite wall time', seconds(record.wall_ms)],
        ['Runner total elapsed time', seconds(record.total_wall_ms)],
        ['Selection and startup elapsed time', seconds(record.selection_wall_ms)],
        ['Accumulated process elapsed time', seconds(record.sum_process_wall_ms)],
        ['Planned test files', record.tests.length],
        ['Files with elapsed observations', known.length],
        ['Files with opaque dependencies', opaque],
        ['Selected share', `${record.selection?.selected ?? record.tests.length}/${record.selection?.total ?? record.tests.length}`],
        ['Failing files', failingFiles(record).length],
        ['Candidate selected share', candidate ? share(candidate.selected, candidate.total) : 'not collected'],
        ['Candidate selection', candidate ? (candidate.mode === 'full' ? `full-suite fallback: ${candidate.reason ?? 'no reason recorded'}` : candidate.reason ?? candidate.mode ?? 'unknown') : 'not collected'],
        ['Candidate process elapsed time', seconds(record.candidate_sum_process_wall_ms)],
        ['Omitted failing files', candidate ? candidate.omitted_failures.length : 'not collected'],
        ['Run mode', record.mode],
        ['Exit code', record.exit_code ?? record.signal ?? 'unknown'],
        ['Worker observations', record.complete ? 'complete' : 'incomplete'],
        ...(record.bundles || []).map(row => [`Bundle ${row.path}`, `${kilobytes(row.bytes)} (${kilobytes(row.gzip_bytes)} gzip)`]),
      ],
    },
    caveats: [
      'Accumulated process elapsed time overlaps across concurrent workers and includes waiting; it is not CPU time or developer waiting.',
      'File reads are observed dependencies. Opaque tests run conservatively; a passing run is not a complete dependency proof.',
      'Durations describe the recorded venue, runtime, dependency fingerprint and concurrency.',
      'Selected, failed, dirty or incomplete runs cannot replace a passing full-run selection baseline.',
      'Candidate process time is a comparison within a full run, not a prediction of parallel elapsed time; omitted failures are file-level observations.',
      'Runner total elapsed time includes selection and Git preparation. The suite duration excludes those costs.',
    ],
  };
}

// One line per failing file, saying whether the proposed subset would have run it.
function failureLines(record) {
  const failing = failingFiles(record);
  if (!failing.length) return ['No test file failed.', ''];
  const candidate = candidateReport(record), omitted = new Set(candidate?.omitted_failures || []);
  const exits = new Map(record.tests.map(row => [row.path, row.exit_code]));
  const verdict = file => !candidate ? 'no proposal collected' : omitted.has(file) ? '**omitted**' : 'included';
  return [
    `Failing test files (${failing.length}):`, '',
    '| Test file | Exit code | Proposed subset |', '| --- | --- | --- |',
    ...failing.map(file => `| \`${cell(file)}\` | ${cell(exits.get(file))} | ${verdict(file)} |`), '',
  ];
}

export function markdownSummary(record) {
  const measures = runMeasures(record);
  const lines = [
    '### Test run observations', '',
    `Source: \`${cell(record.source?.checkout_sha)}\` · ${cell(record.runtime?.platform)}/${cell(record.runtime?.arch)} · Node ${cell(record.runtime?.node)} · concurrency ${cell(record.runtime?.concurrency)}`, '',
    ...failureLines(record),
    '| Measure | Value |', '| --- | --- |',
    ...measures.summary.rows.map(row => `| ${row.map(cell).join(' | ')} |`), '',
    'Observed process cost, largest first:', '',
    '| Test file | Process elapsed | Dependency limits |', '| --- | --- | --- |',
    ...record.tests.filter(row => Number.isFinite(row.elapsed_ms)).sort((a, b) => b.elapsed_ms - a.elapsed_ms).slice(0, 12)
      .map(row => `| \`${cell(row.path)}\` | ${seconds(row.elapsed_ms)} | ${cell(row.opaque?.join(', ') || 'none observed')} |`), '',
    ...measures.caveats.map(text => `- ${text}`), '',
  ];
  return lines.join('\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error('Pass the test run JSON path');
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    process.stdout.write(markdownSummary(record));
  } catch (error) { console.error(`Test summary: ${error.message}`); process.exitCode = 1; }
}
