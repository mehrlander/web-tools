import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { RUN_SCHEMA } from './records.mjs';
import { runMeasures } from './summary.mjs';
import { planSelection } from './select.mjs';
import { DAILY_PATH, dailySample, foldDaily, foldSamples } from './daily.mjs';

const encode = value => Buffer.from(`${JSON.stringify(value, null, 2)}\n`).toString('base64');
const decode = value => JSON.parse(Buffer.from(value.content.replace(/\s/g, ''), 'base64').toString('utf8'));
const trailer = '\n\nCo-Authored-By: Codex <codex@openai.com>';
const SOURCE_REPOSITORY = 'mehrlander/web-tools';
const RUNS = 'data/tests/runs';

// The pause before the next try, longer each time and never the same for two
// writers that met: 0.5 to 1 s, then 1 to 2, 2 to 4 and 4 to 8.
const pause = attempt => new Promise(done => setTimeout(done, 500 * 2 ** (attempt - 1) * (1 + Math.random())));

// One read, compare and write, tried again from the read when another writer moved
// the branch or the file (409, 422).
async function contended(step, wait, tries = 5) {
  for (let attempt = 1; ; attempt++) {
    try { return await step(); }
    catch (error) { if (![409, 422].includes(error.status) || attempt === tries) throw error; }
    await wait(attempt);
  }
}

function publicationSource(record) {
  if (record?.source?.repo !== SOURCE_REPOSITORY)
    throw new Error('Unsupported publication source repository');
  return record.source.repo;
}

export function runLocation(record) {
  if (record?.schema !== RUN_SCHEMA || !/^\d+$/.test(String(record.run?.id)) ||
      !/^\d+$/.test(String(record.run?.attempt)) || !/^(?:[a-f\d]{40}|[a-f\d]{64})$/i.test(record.source?.checkout_sha || '') ||
      !Number.isFinite(Date.parse(record.finished_at))) throw new Error('Run identity, source or event time is invalid');
  return `${RUNS}/${record.finished_at.slice(0, 7)}/${record.run.id}-${record.run.attempt}.json`;
}

export function baselineEligible(record) {
  const possible = record?.schema === RUN_SCHEMA && record.mode === 'full' && record.exit_code === 0 &&
    record.complete === true && record.source?.dirty === false && Array.isArray(record.tests) && record.tests.length > 0 &&
    Number.isFinite(Date.parse(record.finished_at)) &&
    typeof record.runtime?.arch === 'string' && record.runtime.arch.length > 0 &&
    /^[a-f\d]{64}$/i.test(record.runtime?.dependency_fingerprint || '') &&
    Number.isInteger(record.runtime?.concurrency) && record.runtime.concurrency > 0;
  if (!possible) return false;
  try {
    return planSelection({ snapshot: record, tests: record.tests.map(row => row.path),
      gates: [], changedPaths: [], runtime: record.runtime }).mode === 'selected';
  } catch { return false; }
}

// What the daily series cannot say of a full run, in one line: why the run is left
// out, or, for a passing one, why its record is not whole. '' for any other.
export function recordNote(record) {
  if (record.mode !== 'full') return '';
  if (!dailySample(record)) return `${DAILY_PATH} does not hold this run: ${record.signal ? `it was stopped by ${record.signal}` : 'its record has no usable exit code, finish time or run id'}`;
  if (record.exit_code !== 0 || record.complete) return '';
  const errors = record.observation_errors || [], short = (record.tests || []).filter(row => !row.complete).map(row => row.path);
  return `The suite passed and its record is incomplete, so ${DAILY_PATH} marks the run incomplete and it cannot be the selection baseline: ${[...errors, ...short.map(p => 'no record of ' + p)].slice(0, 3).join('; ') || 'no reason was recorded'}` +
    (errors.length + short.length > 3 ? `; and ${errors.length + short.length - 3} more` : '');
}

export function reachSnapshot(record) {
  if (!baselineEligible(record)) throw new Error('A baseline needs a complete, passing, clean full run');
  return {
    schema: RUN_SCHEMA, source: record.source, runtime: record.runtime,
    mode: 'full', complete: true, exit_code: 0, finished_at: record.finished_at,
    tests: record.tests.map(row => ({
      path: row.path, complete: true, exit_code: 0,
      // To the tenth of a second: test:quick fits its tests to a time by it.
      elapsed_ms: Number.isFinite(row.elapsed_ms) ? Math.round(row.elapsed_ms / 100) * 100 : null,
      files: row.files, directories: row.directories, missing: row.missing, opaque: row.opaque,
      ...(Object.hasOwn(row, 'module_misses') ? { module_misses: row.module_misses } : {}),
    })),
  };
}

export async function publishReach(record, { request, branch = 'main', wait = pause }) {
  const sourceRepository = publicationSource(record);
  if (!baselineEligible(record)) return { published: false, reason: 'Run is not eligible as a baseline' };
  const snapshot = reachSnapshot(record), file = 'data/tests/reach.json';
  return contended(async () => {
    let current = null;
    try { current = await request('GET', file, { ref: branch }); }
    catch (error) { if (error.status !== 404) throw error; }
    if (current) {
      const held = decode(current);
      let sourceAdvanced = false;
      if (held.source?.checkout_sha && held.source.checkout_sha !== snapshot.source.checkout_sha) {
        const comparison = await request('COMPARE', `${held.source.checkout_sha}...${snapshot.source.checkout_sha}`, { repository: sourceRepository });
        if (comparison.status !== 'ahead') return { published: false, reason: 'The source does not advance the retained baseline' };
        sourceAdvanced = true;
      }
      if (JSON.stringify(held) === JSON.stringify(snapshot) ||
          (!sourceAdvanced && Date.parse(held.finished_at) >= Date.parse(snapshot.finished_at)))
        return { published: false, reason: 'An equivalent or newer baseline is retained' };
    }
    await request('PUT', file, { branch, content: encode(snapshot),
      ...(current ? { sha: current.sha } : {}),
      message: `tests: retain observed reach for ${snapshot.source.checkout_sha.slice(0, 8)}${trailer}` });
    return { published: true, source: snapshot.source.checkout_sha };
  }, wait);
}

const reader = (request, branch) => async file => {
  try { return await request('GET', file, { ref: branch }); }
  catch (error) { if (error.status === 404) return null; throw error; }
};

// The caller supplies the Contents API adapter. Captures are immutable; only
// latest pointers are replaced, with SHA checks and a bounded retry on races.
export async function publishRun(record, { request, branch = 'background', wait = pause }) {
  const sourceRepository = publicationSource(record);
  const capturePath = runLocation(record), get = reader(request, branch);
  // A function value is a fold of the file held: reread on each attempt, and
  // written whenever it changes, whatever order the runs arrive in.
  const write = (file, given, { immutable = false, baseline = false } = {}) => contended(async () => {
    const current = await get(file), fold = typeof given === 'function';
    const value = fold ? given(current ? decode(current) : null) : given;
    if (value == null) return false;
    if (current) {
      const held = decode(current);
      if (JSON.stringify(held) === JSON.stringify(value)) return false;
      if (immutable) throw new Error(`Refusing to alter captured run ${file}`);
      let sourceAdvanced = false;
      if (baseline && held.source?.checkout_sha && held.source.checkout_sha !== value.source.checkout_sha) {
        const comparison = await request('COMPARE', `${held.source.checkout_sha}...${value.source.checkout_sha}`, { repository: sourceRepository });
        if (comparison.status !== 'ahead') return false;
        sourceAdvanced = true;
      }
      if (!fold && !sourceAdvanced && Date.parse(held.generated || held.finished_at) >= Date.parse(value.generated || value.finished_at)) return false;
    }
    await request('PUT', file, {
      branch, message: `tests: record ${record.run.id} attempt ${record.run.attempt}${trailer}`,
      content: encode(value), ...(current ? { sha: current.sha } : {}),
    });
    return true;
  }, wait);
  const captured = await write(capturePath, record, { immutable: true });
  const latest = await write('data/tests/latest.json', { ...runMeasures(record), record: capturePath });
  const baseline = baselineEligible(record) ? await write('data/tests/reach.json', record, { baseline: true }) : false;
  const daily = dailySample(record) ? await write(DAILY_PATH, held => foldDaily(held, record)) : false;
  return { capturePath, captured, latest, baseline, daily };
}

// Captured runs the daily series lacks, folded in: a publish that broke off after
// its capture leaves one, and so does a rule that once refused the run. The newest
// go first, by run number, which GitHub gives out in order. `limit` and `seconds`
// bound one call, since a record is several megabytes; the next publish goes on.
// They are listed through the git tree: a folder listing stops at 1,000 names and
// does not say so, and one month can hold that many.
export const CATCH_UP = 20;
export async function catchUp({ request, branch = 'background', wait = pause, limit = CATCH_UP, seconds = 90, now = Date.now }) {
  const get = reader(request, branch), current = await get(DAILY_PATH), until = now() + seconds * 1000;
  const series = current ? decode(current) : { days: [] };
  const held = new Set([...series.days.flatMap(day => (day.samples || []).map(sample => sample.run)), ...(series.left_out || [])]);
  const listed = await request('TREE', RUNS, { ref: branch });
  if (listed.truncated) throw new Error(`GitHub cut the list of ${RUNS} short`);
  const missing = listed.tree.flatMap(entry => {
    const [, run, id, attempt] = /(?:^|\/)((\d+)-(\d+))\.json$/.exec(entry.path) || [];
    return entry.type === 'blob' && run && !held.has(run) ? [{ run, id: BigInt(id), attempt: Number(attempt), sha: entry.sha }] : [];
  }).sort((a, b) => a.id > b.id ? -1 : a.id < b.id ? 1 : b.attempt - a.attempt);
  const samples = [], leftOut = [], failed = [];
  for (const { run, sha } of missing.slice(0, limit)) {
    if (now() >= until) break;
    try {
      const sample = dailySample(decode(await request('BLOB', sha)));
      if (sample) samples.push(sample); else leftOut.push(run);
    } catch (error) { failed.push(`${run}: ${error.message}`); }
  }
  if (samples.length || leftOut.length) await contended(async () => {
    const file = await get(DAILY_PATH);
    await request('PUT', DAILY_PATH, { branch, content: encode(foldSamples(file && decode(file), samples, leftOut)),
      ...(file ? { sha: file.sha } : {}), message: `tests: count ${samples.length} captured runs the daily series lacked${trailer}` });
  }, wait);
  return { missing: missing.length, added: samples.map(sample => sample.run), leftOut, left: missing.length - samples.length - leftOut.length, failed };
}

// A server error, a timeout or a dropped connection is tried again, TRIES times in
// all. A write that went through before its answer was lost is refused the second
// time (409 or 422), and `contended` then reads the file and finds it written.
const TRIES = 3;
export function githubContents({ token, repository = 'mehrlander/web-tools-private', fetchImpl = fetch, wait = pause }) {
  if (!token) throw new Error('No token to publish with');
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository)) throw new Error('Invalid destination repository');
  const call = async (url, what, options = {}) => {
    for (let attempt = 1; ; attempt++) {
      let error;
      try {
        const response = await fetchImpl(url, { ...options, signal: AbortSignal.timeout(30000),
          headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', ...options.headers } });
        if (response.ok) return await response.json();
        error = Object.assign(new Error(`Run publication ${what} failed with HTTP ${response.status}`), { status: response.status });
      } catch (cause) { error = new Error(`Run publication ${what} got no answer: ${cause.message}`, { cause }); }
      if (error.status < 500 || attempt === TRIES) throw error;
      await wait(attempt);
    }
  };
  return async (method, file, data) => {
    const git = `https://api.github.com/repos/${repository}/git`;
    if (method === 'BLOB') return call(`${git}/blobs/${file}`, 'blob read');
    if (method === 'TREE') return call(`${git}/trees/${encodeURIComponent(`${data.ref}:${file}`)}?recursive=1`, 'tree read');
    const comparison = method === 'COMPARE';
    // Contents belong to the capture store. Commit ancestry belongs to the
    // source repository; public source commits do not exist in the private store.
    if (comparison && data.repository !== SOURCE_REPOSITORY)
      throw new Error('Unsupported comparison source repository');
    const targetRepository = comparison ? data.repository : repository;
    const url = new URL(`https://api.github.com/repos/${targetRepository}/${comparison ? 'compare/' + encodeURIComponent(file) : 'contents/' + file.split('/').map(encodeURIComponent).join('/')}`);
    if (method === 'GET') url.searchParams.set('ref', data.ref);
    const result = await call(url, method, { method: comparison ? 'GET' : method,
      headers: { 'content-type': 'application/json', 'x-github-api-version': '2022-11-28' },
      ...(method === 'PUT' ? { body: JSON.stringify(data) } : {}) });
    if (method === 'GET' && result.encoding === 'none' && /^[a-f\d]{40,64}$/i.test(result.sha || '')) {
      const bytes = await call(`${git}/blobs/${result.sha}`, 'blob read');
      return { ...result, encoding: bytes.encoding, content: bytes.content };
    }
    return result;
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const file = process.argv[2];
    if (!file) throw new Error('Pass the full-run record path');
    const record = JSON.parse(fs.readFileSync(file, 'utf8'));
    const publicReach = process.argv.includes('--public-reach');
    const secret = publicReach ? 'GITHUB_TOKEN' : 'REGISTRY_WRITE_TOKEN';
    if (!process.env[secret]) throw new Error(`${secret} is absent`);
    const request = githubContents({ token: process.env[secret],
      repository: publicReach ? 'mehrlander/web-tools' : 'mehrlander/web-tools-private' });
    const result = publicReach ? await publishReach(record, { request }) : await publishRun(record, { request });
    console.log(JSON.stringify(result));
    if (!publicReach) {
      if (recordNote(record)) console.log(`::warning title=This run's record is not whole::${recordNote(record)}`);
      const caught = await catchUp({ request });
      console.log(JSON.stringify(caught));
      const said = [...caught.failed, ...caught.leftOut.map(run => `${run}: not a full run that finished`)];
      if (said.length) console.log(`::warning title=Captured runs not counted::${said.join('; ')}`);
    }
  } catch (error) { console.error(`Test observations: ${error.message}`); process.exitCode = 1; }
}
