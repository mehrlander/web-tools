import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { repoRoot } from '../repo-root.mjs';
import { publishRun, publishReach, catchUp, CATCH_UP, recordNote, reachSnapshot, baselineEligible, runLocation, githubContents } from '../testing/publish.mjs';
import { markdownSummary } from '../testing/summary.mjs';

const record = (id = '1', date = '2026-11-23T10:00:00Z') => ({
  schema: 'web-tools-test-run/1', source: { repo: 'mehrlander/web-tools', checkout_sha: 'a'.repeat(40), dirty: false },
  runtime: { node: '22.23.0', platform: 'linux', arch: 'x64', concurrency: 2, dependency_fingerprint: 'f'.repeat(64) },
  run: { id, attempt: '1', event: 'push' }, mode: 'full', complete: true, exit_code: 0,
  finished_at: date, wall_ms: 200, sum_process_wall_ms: 350,
  tests: [{ path: 'node/test/one.test.mjs', elapsed_ms: 350, complete: true, exit_code: 0, files: ['lib/one.js'], directories: [], missing: [], opaque: [] }],
});

function store(branch = 'background') {
  const files = new Map(), writes = [];
  let sequence = 0;
  return { files, writes, request: async (method, file, data) => {
    if (method === 'BLOB') return [...files.values()].find(held => held.sha === file);
    if (method === 'TREE') return { truncated: false, tree: [...files].filter(([name]) => name.startsWith(file + '/'))
      .map(([name, held]) => ({ path: name.slice(file.length + 1), type: 'blob', sha: held.sha })) };
    if (method === 'GET') {
      if (!files.has(file)) { const error = new Error('absent'); error.status = 404; throw error; }
      return files.get(file);
    }
    assert.equal(data.branch, branch);
    assert.equal(data.sha, files.get(file)?.sha);
    assert.match(data.message, /Co-Authored-By: Codex/);
    writes.push(file);
    files.set(file, { content: data.content, sha: String(++sequence) });
    return {};
  } };
}

test('capture retries are idempotent and never change historical run bytes', async () => {
  const held = store(), run = record();
  assert.deepEqual(await publishRun(run, held), { capturePath: runLocation(run), captured: true, latest: true, baseline: true, daily: true });
  const count = held.writes.length;
  assert.equal((await publishRun(run, held)).captured, false);
  assert.equal(held.writes.length, count);
  await assert.rejects(publishRun({ ...run, wall_ms: 999 }, held), /Refusing to alter captured run/);
});

test('an older capture is retained without rolling latest or baseline backwards', async () => {
  const held = store();
  await publishRun(record('2', '2026-11-24T10:00:00Z'), held);
  const result = await publishRun(record(), held);
  assert.equal(result.captured, true);
  assert.equal(result.latest, false);
  assert.equal(result.baseline, false);
});

test('failed, partial, selected and dirty runs cannot replace the selection baseline', async () => {
  for (const update of [{ exit_code: 1 }, { complete: false }, { mode: 'selected' }, { source: { ...record().source, dirty: true } }]) {
    const run = { ...record(), ...update }, held = store();
    assert.equal(baselineEligible(run), false);
    const result = await publishRun(run, held);
    assert.equal(result.captured, true);
    assert.equal(result.baseline, false);
  }
});

test('a racing pointer writer is reread before retrying', async () => {
  const held = store(); let collided = false;
  const request = async (method, file, data) => {
    if (method === 'PUT' && file === 'data/tests/latest.json' && !collided) {
      collided = true;
      held.files.set(file, { content: Buffer.from('{}').toString('base64'), sha: 'racer' });
      const error = new Error('race'); error.status = 409; throw error;
    }
    return held.request(method, file, data);
  };
  assert.equal((await publishRun(record(), { request, wait: async () => {} })).latest, true);
  assert.equal(collided, true);
});

test('run identities cannot escape their captured stream', () => {
  assert.throws(() => runLocation({ ...record(), run: { id: '../other', attempt: 1 } }), /identity/);
  assert.throws(() => runLocation({ ...record(), finished_at: 'unknown' }), /identity/);
});

test('summary distinguishes overlapping process durations from suite wall time', () => {
  const summary = markdownSummary(record());
  assert.match(summary, /Suite wall time \| 0\.20 s/);
  assert.match(summary, /Accumulated process elapsed time \| 0\.35 s/);
  assert.match(summary, /not CPU time or developer waiting/);
});

test('GitHub publication binds the target branch and does not print credentials on errors', async () => {
  const calls = [];
  const request = githubContents({ token: 'fake-secret', fetchImpl: async (url, options) => {
    calls.push({ url: String(url), options });
    return { ok: false, status: 403 };
  } });
  await assert.rejects(request('GET', 'data/tests/latest.json', { ref: 'background' }), error => {
    assert.equal(error.message.includes('fake-secret'), false); return true;
  });
  assert.match(calls[0].url, /ref=background/);
});

test('public reach retains dependencies, provenance and the time of each file to the tenth of a second', async () => {
  const run = record(), held = store('main');
  const snapshot = reachSnapshot(run);
  assert.deepEqual(snapshot.tests[0].files, ['lib/one.js']);
  assert.equal(snapshot.tests[0].elapsed_ms, 400);
  assert.equal(snapshot.wall_ms, undefined);
  assert.equal(snapshot.source.checkout_sha, run.source.checkout_sha);
  assert.equal((await publishReach(run, held)).published, true);
  assert.equal((await publishReach(run, held)).published, false);
  assert.equal((await publishReach({ ...run, complete: false }, held)).published, false);
});

test('external module misses survive private captures and public reach projection', async () => {
  const run = record(), module_misses = [{ specifier: 'canvas', parent: 'node_modules/jsdom/lib/jsdom/utils.js' }];
  run.tests[0].module_misses = module_misses;
  const privateStore = store();
  const result = await publishRun(run, privateStore);
  const read = (held, file) => JSON.parse(Buffer.from(held.files.get(file).content, 'base64').toString());
  assert.deepEqual(read(privateStore, result.capturePath).tests[0].module_misses, module_misses);
  assert.deepEqual(read(privateStore, 'data/tests/reach.json').tests[0].module_misses, module_misses);
  const publicStore = store('main');
  assert.equal((await publishReach(run, publicStore)).published, true);
  const published = read(publicStore, 'data/tests/reach.json');
  assert.deepEqual(published.tests[0].module_misses, module_misses);
  assert.equal(published.tests[0].elapsed_ms, 400);
  assert.equal(Object.hasOwn(reachSnapshot(record()).tests[0], 'module_misses'), false);
});

test('a newer run on the same source can refresh dependency and runtime observations', async () => {
  const held = store('main'), first = record();
  await publishReach(first, held);
  const next = { ...record('2', '2026-11-24T10:00:00Z'), runtime: { ...first.runtime, dependency_fingerprint: 'b'.repeat(64) } };
  assert.equal((await publishReach(next, held)).published, true);
});

test('malformed reach and incomplete runtime provenance cannot become baselines', async () => {
  for (const changed of [
    { source: { checkout_sha: 'bad', dirty: false } },
    { runtime: { ...record().runtime, dependency_fingerprint: '' } },
    { runtime: { ...record().runtime, arch: '' } },
    { tests: [{ ...record().tests[0], files: ['../outside'] }] },
    { tests: [{ ...record().tests[0], module_misses: [{ specifier: 'canvas', parent: 'lib/project.js' }] }] },
    { tests: [{ ...record().tests[0], module_misses: [{ specifier: '../canvas', parent: 'node_modules/jsdom/utils.js' }] }] },
    { tests: [{ ...record().tests[0], module_misses: null }] },
    { tests: [record().tests[0], record().tests[0]] },
    { finished_at: 'not a date' },
  ]) assert.equal(baselineEligible({ ...record(), ...changed }), false);
});

test('a late rerun of older source cannot replace a newer source baseline', async () => {
  const held = store('main');
  await publishReach(record(), held);
  const request = async (method, file, data) => method === 'COMPARE' ? { status: 'behind' } : held.request(method, file, data);
  const older = { ...record('3', '2026-11-25T10:00:00Z'), source: { ...record().source, checkout_sha: 'b'.repeat(40) } };
  assert.equal((await publishReach(older, { request })).published, false);
});

test('large captured records read blob bytes when the Contents API omits inline content', async () => {
  const calls = [];
  const request = githubContents({ token: 'fake', fetchImpl: async url => {
    calls.push(String(url));
    return { ok: true, json: async () => calls.length === 1
      ? { sha: 'a'.repeat(40), encoding: 'none', content: '' }
      : { encoding: 'base64', content: Buffer.from('{"retained":true}').toString('base64') } };
  } });
  const read = await request('GET', 'data/tests/reach.json', { ref: 'background' });
  assert.equal(JSON.parse(Buffer.from(read.content, 'base64').toString()).retained, true);
  assert.match(calls[1], /git\/blobs\//);
});

test('private baseline promotion compares commits in the public source repository', async () => {
  const held = store();
  await publishRun(record(), held);
  let compared = null;
  const request = async (method, file, data) => {
    if (method === 'COMPARE') { compared = { file, repository: data.repository }; return { status: 'ahead' }; }
    return held.request(method, file, data);
  };
  const next = { ...record('2', '2026-11-24T10:00:00Z'), source: { ...record().source, checkout_sha: 'b'.repeat(40) } };
  assert.equal((await publishRun(next, { request })).baseline, true);
  assert.deepEqual(compared, { file: `${'a'.repeat(40)}...${'b'.repeat(40)}`, repository: 'mehrlander/web-tools' });
});

test('GitHub adapter separates private contents from allowlisted source comparisons', async () => {
  const urls = [];
  const request = githubContents({ token: 'fake', repository: 'mehrlander/web-tools-private', fetchImpl: async url => {
    urls.push(String(url));
    return { ok: true, json: async () => ({ status: 'ahead' }) };
  } });
  await request('GET', 'data/tests/reach.json', { ref: 'background' });
  await request('COMPARE', `${'a'.repeat(40)}...${'b'.repeat(40)}`, { repository: 'mehrlander/web-tools' });
  assert.match(urls[0], /repos\/mehrlander\/web-tools-private\/contents\/data\/tests\/reach\.json/);
  assert.match(urls[1], /repos\/mehrlander\/web-tools\/compare\//);
  await assert.rejects(request('COMPARE', 'unused', { repository: 'other/repository' }), /Unsupported comparison/);
  const held = store();
  await assert.rejects(publishRun({ ...record(), source: { ...record().source, repo: 'other/repository' } }, held), /Unsupported publication/);
  await assert.rejects(publishReach({ ...record(), source: { ...record().source, repo: 'other/repository' } }, held), /Unsupported publication/);
  assert.equal(held.writes.length, 0);
  assert.equal(urls.length, 2);
});

test('the daily series folds runs in any order into the bytes a rebuild gives', async () => {
  const { dailyFromRecords, DAILY_PATH } = await import('../testing/daily.mjs');
  const runs = [record('1', '2026-11-23T10:00:00Z'), { ...record('2', '2026-11-23T12:00:00Z'), wall_ms: 400, sum_process_wall_ms: 900 },
    { ...record('3', '2026-11-23T13:00:00Z'), exit_code: 1, wall_ms: 50 }, record('4', '2026-11-24T09:00:00Z'),
    { ...record('5', '2026-11-24T10:00:00Z'), signal: 'SIGTERM', complete: false }, { ...record('6', '2026-11-24T11:00:00Z'), mode: 'selected' }];
  const rebuilt = dailyFromRecords(runs);
  for (const sequence of [runs, [...runs].reverse()]) {
    const held = store();
    for (const run of sequence) await publishRun(run, held);
    await publishRun(runs[0], held);
    const file = held.files.get(DAILY_PATH);
    assert.deepEqual(JSON.parse(Buffer.from(file.content, 'base64').toString('utf8')), rebuilt);
  }
  assert.deepEqual(rebuilt.days.map(d => [d.day, d.runs, d.values]), [
    ['2026-11-23', { passed: 2, failed: 1 }, { wall_s: 0.3, process_s: 0.6, files: 1 }],
    ['2026-11-24', { passed: 1 }, { wall_s: 0.2, process_s: 0.4, files: 1 }],
  ]);
  assert.equal(rebuilt.latest.path, 'data/tests/runs/2026-11/4-1.json');
});

test('the daily series refuses to replace a file of another shape', async () => {
  const { foldDaily } = await import('../testing/daily.mjs');
  assert.throws(() => foldDaily({ schema: 'other' }, record()), /another shape/);
  assert.equal(foldDaily(null, { ...record(), signal: 'SIGTERM', complete: false }), null);
});

// A full run with two failing files, beside the shadow selection's proposal.
const failingRun = (candidate, id = '7') => {
  const row = (file, exit_code) => ({ path: file, elapsed_ms: 100, complete: true, exit_code, files: [], directories: [], missing: [], opaque: [] });
  return { ...record(id, '2026-12-08T10:00:00Z'), exit_code: 1,
    tests: [row('node/test/a.test.mjs', 1), row('node/test/b.test.mjs', 0), row('node/test/c.test.mjs', 1), row('node/test/d.test.mjs', 0)],
    ...(candidate ? { candidate_selection: candidate, candidate_sum_process_wall_ms: 100 } : {}) };
};
const subset = { mode: 'selected', reason: 'Selected from observed reach; full preflight remains required.', selected: 1, total: 4,
  tests: [{ path: 'node/test/a.test.mjs', reasons: ['Reads: lib/a.js'] }] };
const fallback = { mode: 'full', reason: 'Snapshot dependency fingerprint does not match this checkout.', selected: 4, total: 4,
  tests: ['a', 'b', 'c', 'd'].map(x => ({ path: `node/test/${x}.test.mjs`, reasons: ['fallback'] })) };

test('the summary lists each failing file and whether the proposed subset ran it', async () => {
  const { failingFiles, candidateReport } = await import('../testing/summary.mjs');
  const run = failingRun(subset);
  assert.deepEqual(failingFiles(run), ['node/test/a.test.mjs', 'node/test/c.test.mjs']);
  assert.deepEqual(candidateReport(run), { mode: 'selected', reason: subset.reason, selected: 1, total: 4, omitted_failures: ['node/test/c.test.mjs'] });
  const summary = markdownSummary(run);
  assert.match(summary, /Failing test files \(2\):/);
  assert.match(summary, /\| `node\/test\/a\.test\.mjs` \| 1 \| included \|/);
  assert.match(summary, /\| `node\/test\/c\.test\.mjs` \| 1 \| \*\*omitted\*\* \|/);
  assert.doesNotMatch(summary, /`node\/test\/b\.test\.mjs` \| 0 \|/);
  assert.match(summary, /Candidate selected share \| 1\/4 \(25%\)/);
  assert.match(summary, /Omitted failing files \| 1 \|/);
  assert.ok(summary.indexOf('Failing test files') < summary.indexOf('| Measure | Value |'), 'failures come before the measures');
});

test('the summary names a full-suite fallback and its reason, and a passing run says none failed', async () => {
  const summary = markdownSummary(failingRun(fallback));
  assert.match(summary, /Candidate selection \| full-suite fallback: Snapshot dependency fingerprint does not match this checkout\. \|/);
  assert.match(summary, /Omitted failing files \| 0 \|/);
  assert.match(summary, /\| `node\/test\/c\.test\.mjs` \| 1 \| included \|/);
  const unproposed = markdownSummary(failingRun(null));
  assert.match(unproposed, /\| 1 \| no proposal collected \|/);
  assert.match(unproposed, /Candidate selection \| not collected/);
  assert.match(markdownSummary(record()), /No test file failed\./);
});

test('the daily series keeps failing files and the proposal, and an older sample reads as not collected', async () => {
  const { dailyFromRecords, dailySample, foldDaily } = await import('../testing/daily.mjs');
  const sample = dailySample(failingRun(subset));
  assert.deepEqual(sample.failing, ['node/test/a.test.mjs', 'node/test/c.test.mjs']);
  assert.deepEqual(sample.candidate, { mode: 'selected', reason: subset.reason, selected: 1, total: 4, omitted_failures: ['node/test/c.test.mjs'] });
  assert.equal(dailySample(record()).candidate, null);
  const latest = Object.fromEntries(dailyFromRecords([failingRun(fallback)]).latest.rows);
  assert.equal(latest['Failing files'], 'node/test/a.test.mjs, node/test/c.test.mjs');
  assert.equal(latest['Proposed subset'], 'full-suite fallback: Snapshot dependency fingerprint does not match this checkout.');
  assert.equal(latest['Omitted failing files'], 'none');
  const { failing, candidate, ...older } = dailySample(record('8', '2026-12-08T09:00:00Z'));
  const held = { ...dailyFromRecords([]), days: [{ day: '2026-12-08', samples: [older] }] };
  const folded = foldDaily(held, failingRun(subset));
  assert.deepEqual(folded.days[0].samples.map(s => 'failing' in s), [false, true]);
  const lastRows = Object.fromEntries(foldDaily(held, { ...record('9', '2026-12-08T08:00:00Z') }).latest.rows);
  assert.equal(lastRows['Failing files'], 'not collected', 'the latest sample is the older one, built before failures were kept');
  assert.equal(lastRows['Proposed subset'], 'not collected');
});

test('a passing run whose record is not whole says why, and so does one left out; a counted or failed one says nothing', () => {
  const run = record();
  assert.equal(recordNote(run), '');
  assert.equal(recordNote({ ...run, exit_code: 1, complete: false }), '');
  assert.match(recordNote({ ...run, complete: false, observation_errors: ['a.json: Invalid path', 'b', 'c', 'd'] }), /cannot be the selection baseline: a\.json: Invalid path; b; c; and 1 more$/);
  assert.match(recordNote({ ...run, complete: false, tests: [{ path: 'node/test/one.test.mjs', complete: false }] }), /no record of node\/test\/one\.test\.mjs$/);
  assert.match(recordNote({ ...run, exit_code: 1, signal: 'SIGTERM', complete: false }), /daily\.json does not hold this run: it was stopped by SIGTERM$/);
});

const held = (files, name) => JSON.parse(Buffer.from(files.get(name).content, 'base64').toString());
const row = (file, more = {}) => ({ path: `node/test/${file}.test.mjs`, elapsed_ms: 100, complete: true, exit_code: 0, files: [], directories: [], missing: [], opaque: [], ...more });
const lost = file => row(file, { complete: false, exit_code: null, elapsed_ms: null, opaque: ['missing-observation'] });

test('a finished full run counts with a worker row missing, and what the missing row hides stays empty', async () => {
  const { dailyFromRecords, dailySample, DAILY_PATH } = await import('../testing/daily.mjs');
  const candidate_selection = { mode: 'selected', reason: 'reach', selected: 1, total: 2, tests: [{ path: 'node/test/a.test.mjs' }] };
  const short = { ...record('2', '2026-11-23T12:00:00Z'), exit_code: 1, complete: false, sum_process_wall_ms: 100, tests: [row('a', { exit_code: 1 }), lost('b')], candidate_selection };
  const sample = dailySample(short);
  assert.deepEqual([sample.incomplete, sample.exit_code, sample.wall_ms, sample.files], [true, 1, 200, 2]);
  assert.deepEqual([sample.process_ms, sample.failing, sample.candidate.omitted_failures], [null, null, null]);
  const kept = store();
  const result = await publishRun(short, kept);
  assert.deepEqual([result.daily, result.baseline], [true, false]);
  const latest = Object.fromEntries(held(kept.files, DAILY_PATH).latest.rows);
  for (const name of ['Accumulated process time', 'Failing files', 'Omitted failing files']) assert.equal(latest[name], 'unknown', name);
  assert.equal(latest['Worker observations'], 'incomplete');

  // A passing run short of a row counts as passed and leaves the process median to the others.
  const [day] = dailyFromRecords([record(), { ...record('3', '2026-11-23T13:00:00Z'), wall_ms: 400, complete: false, sum_process_wall_ms: 1, tests: [row('a'), lost('b')] }, short]).days;
  assert.deepEqual([day.runs, day.values], [{ passed: 2, failed: 1 }, { wall_s: 0.3, process_s: 0.4, files: 2 }]);
});

test('a run with a stray worker row keeps its figures, since every test file has its own', async () => {
  const { dailySample } = await import('../testing/daily.mjs');
  const stray = dailySample({ ...record(), complete: false, observation_errors: ['x.json: Invalid path'] });
  assert.deepEqual([stray.incomplete, stray.process_ms, stray.failing], [true, 350, []]);
  assert.equal('incomplete' in dailySample(record()), false, 'a whole sample keeps the bytes it had');
});

// Captured runs that never reached the daily series.
async function behind(count) {
  const kept = store();
  await publishRun(record('1000'), kept);
  for (let i = 1; i <= count; i++) {
    const run = record(String(1000 - i), '2026-11-22T10:00:00Z');
    kept.files.set(runLocation(run), { content: Buffer.from(JSON.stringify(run)).toString('base64'), sha: 'run' + i });
  }
  return kept;
}
const daily = files => held(files, 'data/tests/daily.json').days.flatMap(day => day.samples.map(sample => sample.run));

test('a publish folds in the captured runs the daily series lacks, newest first, a fixed number at a time', async () => {
  const kept = await behind(CATCH_UP + 3), wait = async () => {};
  const first = await catchUp({ ...kept, wait });
  assert.deepEqual([first.missing, first.added.length, first.left], [CATCH_UP + 3, CATCH_UP, 3]);
  assert.deepEqual(first.added.slice(0, 2), ['999-1', '998-1']);
  assert.equal(daily(kept.files).length, CATCH_UP + 1);
  assert.deepEqual((await catchUp({ ...kept, wait })).left, 0);
  const writes = kept.writes.length;
  assert.deepEqual(await catchUp({ ...kept, wait }), { missing: 0, added: [], leftOut: [], left: 0, failed: [] });
  assert.equal(kept.writes.length, writes, 'nothing missing, nothing written');
});

test('newest is by run number, not by its spelling', async () => {
  const kept = await behind(3);
  assert.deepEqual((await catchUp({ ...kept, limit: 1 })).added, ['999-1']);
  const older = record('99', '2026-11-22T10:00:00Z');
  const fresh = store();
  await publishRun(record('1000'), fresh);
  for (const run of [older, record('100', '2026-11-22T10:00:00Z')]) fresh.files.set(runLocation(run), { content: Buffer.from(JSON.stringify(run)).toString('base64'), sha: run.run.id });
  assert.deepEqual((await catchUp({ ...fresh, limit: 1 })).added, ['100-1']);
});

test('a captured run that cannot be read or counted is named, and the others are folded in', async () => {
  const kept = await behind(3), wait = async () => {};
  const stopped = { ...record('998', '2026-11-22T10:00:00Z'), signal: 'SIGTERM' };
  kept.files.get(runLocation(stopped)).content = Buffer.from(JSON.stringify(stopped)).toString('base64');
  const request = (method, file, data) => method === 'BLOB' && file === 'run1' ? Promise.reject(new Error('HTTP 500')) : kept.request(method, file, data);
  const result = await catchUp({ request, wait });
  assert.deepEqual(result.added, ['997-1']);
  assert.deepEqual([result.failed, result.leftOut, result.left], [['999-1: HTTP 500'], ['998-1'], 1]);
  // The next one tries the unread run again and does not read the stopped one twice.
  await publishRun(record('1001'), kept);
  assert.deepEqual(await catchUp({ ...kept, wait }), { missing: 1, added: ['999-1'], leftOut: [], left: 0, failed: [] });
});

test('catching up stops reading at its time limit and refuses a list GitHub cut short', async () => {
  const kept = await behind(3);
  let clock = 0;
  const slow = await catchUp({ ...kept, seconds: 10, now: () => (clock += 4000) });
  assert.equal(slow.added.length, 2);
  assert.equal(slow.left, 1);
  await assert.rejects(catchUp({ request: async (method, ...rest) => method === 'TREE' ? { truncated: true, tree: [] } : kept.request(method, ...rest) }), /cut the list/);
});

test('a server error or a lost answer is tried again a fixed number of times, and a refusal is not', async () => {
  const run = async (answers, method = 'GET') => {
    const waits = [];
    let calls = 0;
    const request = githubContents({ token: 'fake', wait: async attempt => { waits.push(attempt); }, fetchImpl: async () => {
      const answer = answers[Math.min(calls++, answers.length - 1)];
      if (answer === 'timeout') throw new Error('The operation was aborted due to timeout');
      return { ok: answer === 200, status: answer, json: async () => ({ done: true }) };
    } });
    const outcome = await request(method, 'a.json', { ref: 'background' }).then(value => value.done, error => error.message);
    return { outcome, calls, waits };
  };
  assert.deepEqual(await run([502, 'timeout', 200]), { outcome: true, calls: 3, waits: [1, 2] });
  assert.deepEqual(await run([503]), { outcome: 'Run publication GET failed with HTTP 503', calls: 3, waits: [1, 2] });
  assert.deepEqual(await run([500, 200], 'BLOB'), { outcome: true, calls: 2, waits: [1] });
  assert.equal((await run([409, 200], 'PUT')).calls, 1);
  assert.equal((await run([403, 200])).calls, 1);
});

test('a listing for catching up is read through the git tree', async () => {
  const urls = [];
  const request = githubContents({ token: 'fake', fetchImpl: async url => { urls.push(String(url)); return { ok: true, json: async () => ({ tree: [] }) }; } });
  await request('TREE', 'data/tests/runs', { ref: 'background' });
  assert.deepEqual(urls, ['https://api.github.com/repos/mehrlander/web-tools-private/git/trees/background%3Adata%2Ftests%2Fruns?recursive=1']);
});

test('a writer that keeps meeting another waits before each try', async () => {
  const race = kept => async (method, ...rest) => { if (method === 'PUT') throw Object.assign(new Error('race'), { status: 409 }); return kept.request(method, ...rest); };
  for (const [publish, branch] of [[publishRun, 'background'], [publishReach, 'main']]) {
    const waits = [];
    await assert.rejects(publish(record(), { request: race(store(branch)), wait: async attempt => { waits.push(attempt); } }), /race/);
    assert.deepEqual(waits, [1, 2, 3, 4]);
  }
});

test('a missing token is named by the variable it was read from', () => {
  const file = path.join(repoRoot, 'package.json');
  for (const [name, args] of [['REGISTRY_WRITE_TOKEN', []], ['GITHUB_TOKEN', ['--public-reach']]]) {
    const env = { ...process.env, REGISTRY_WRITE_TOKEN: '', GITHUB_TOKEN: '' };
    const r = spawnSync(process.execPath, [path.join(repoRoot, 'node/testing/publish.mjs'), file, ...args], { env, encoding: 'utf8' });
    assert.equal(r.status, 1);
    assert.match(r.stderr, new RegExp(`${name} is absent`));
  }
});

test('a publish step that fails leaves main green and prints a warning', () => {
  const job = yaml.load(readFileSync(path.join(repoRoot, '.github/workflows/test.yml'), 'utf8')).jobs['publish-observations'];
  const lenient = job.steps.filter(step => step['continue-on-error']), say = job.steps.at(-1);
  assert.deepEqual(lenient.map(step => step.id), ['observations', 'retained', 'reach']);
  assert.ok(lenient.reduce((sum, step) => sum + (step['timeout-minutes'] || 0), 0) < job['timeout-minutes'], 'a step stops before its job does');
  assert.match(say.if, /always\(\)/);
  for (const { id } of lenient) {
    assert.ok(say.if.includes(`steps.${id}.outcome == 'failure'`), id);
    const [name] = Object.entries(say.env).find(([, value]) => value.includes(`steps.${id}.outcome`));
    const env = { ...process.env, ...Object.fromEntries(Object.keys(say.env).map(key => [key, 'success'])), [name]: 'failure' };
    const r = spawnSync('bash', ['-e', '-c', say.run], { env, encoding: 'utf8' });
    assert.equal(r.status, 0);
    assert.match(r.stdout, /^::warning title=[^\n]+\n$/, id);
  }
});
