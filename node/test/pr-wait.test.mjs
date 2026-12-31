// node/pr-wait.mjs waits for a pull request's checks on a pace that spends few
// API calls, and merges when asked. The clock, GitHub and the merge gate are
// stand-ins here; the last tests run the real call and gate on a fake `gh`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scratch } from './scratch-git.mjs';
import { askGate, gh, parseArgs, prWait } from '../pr-wait.mjs';

const SHA = 'a'.repeat(40), NEW = 'b'.repeat(40);
const pr = (over = {}) => ({ state: 'open', merged: false, draft: false, mergeable_state: 'clean', head: { sha: SHA, ref: 'claude/x' }, base: { ref: 'main' }, ...over });
const check = (over = {}) => ({ name: 'test (1)', status: 'completed', conclusion: 'success', html_url: 'https://x', ...over });
const RUNNING = [check({ status: 'in_progress', conclusion: null })], GREEN = [check()];

/** Play prWait against `pulls` and `checks`, each a list whose last entry repeats. */
async function play({ pulls = [pr()], checks = [GREEN], put = { status: 200, body: { merged: true, sha: 'c1' } }, gate = () => '', ...opts }) {
  let t = 0; const seen = [];
  const next = (list) => list.length > 1 ? list.shift() : list[0];
  const answer = (x) => x?.status && x.body ? x : { status: 200, body: x };
  const api = (method, route, fields) => {
    seen.push({ at: t / 60000, method, route, fields });
    if (method === 'PUT') return { retry: null, ...put };
    if (method === 'POST') return { status: 200, body: {}, retry: null };
    const x = route.includes('/check-runs') ? next(checks) : next(pulls);
    return { retry: null, ...(Array.isArray(x) ? { status: 200, body: { check_runs: x } } : answer(x)) };
  };
  const r = await prWait({ repo: 'o/r', number: 5, ...opts }, { api, gate, now: () => t, sleep: async (ms) => { t += ms; } });
  return { ...r, seen, minutes: t / 60000 };
}

test('the wait makes no call for four minutes, then at most one a minute', async () => {
  const r = await play({ checks: [RUNNING, RUNNING, RUNNING, GREEN] });
  assert.equal(r.outcome, 'green');
  assert.deepEqual(r.seen.map(s => s.at), [4, 5, 6, 7, 8, 8], 'the closing read follows the last look at once');
  assert.equal(r.calls, 6);
  assert.ok(r.seen.every(s => s.method === 'GET'), 'no write without --merge');
});

test('--merge makes a merge commit on the head whose checks passed, and marks a draft ready first', async () => {
  const r = await play({ merge: true, pulls: [pr({ draft: true })] });
  assert.equal(r.outcome, 'merged');
  assert.deepEqual(r.seen.slice(-2).map(s => [s.method, s.route]), [['POST', 'repos/o/r/pulls/5/ccr/ready_for_review'], ['PUT', 'repos/o/r/pulls/5/merge']]);
  assert.deepEqual(r.seen.at(-1).fields, { merge_method: 'merge', sha: SHA });
});

test('a conflict is said at once: before the checks, after them, and when the merge meets it', async () => {
  const dirty = pr({ mergeable_state: 'dirty' });
  const first = await play({ pulls: [dirty], checks: [[]] });
  assert.deepEqual([first.outcome, first.calls], ['conflict', 1]);
  assert.match(first.text, /claude\/x conflicts with main.*Merge origin\/main into the branch/);
  assert.equal((await play({ pulls: [pr(), dirty], checks: [GREEN] })).outcome, 'conflict');
  const late = await play({ merge: true, pulls: [pr(), pr({ mergeable_state: 'unknown' }), dirty], put: { status: 405, body: { message: 'Pull Request has merge conflicts' } } });
  assert.equal(late.outcome, 'conflict');
});

test('a failed check ends the wait and is named; nothing merges', async () => {
  const r = await play({ merge: true, checks: [[check({ name: 'edit-policy', conclusion: 'failure' }), ...RUNNING]] });
  assert.equal(r.outcome, 'failed');
  assert.match(r.text, /edit-policy \(failure/);
  assert.ok(r.seen.every(s => s.method === 'GET'));
});

test('a cancelled run counts only while no newer run of that check exists', async () => {
  const off = check({ name: 'walkthrough', id: 1, conclusion: 'cancelled' });
  assert.equal((await play({ checks: [[off, check({ name: 'walkthrough', id: 2 })]] })).outcome, 'green');
  assert.equal((await play({ checks: [[off]] })).outcome, 'failed', 'cancelled and never run again');
  const twice = [check({ name: 'test', id: 1, conclusion: 'failure' }), check({ name: 'test', id: 2 })];
  assert.equal((await play({ checks: [twice] })).outcome, 'failed', 'two workflows may share a name, so a failure is never set aside');
});

test('a push during the wait is followed to its own checks', async () => {
  const moved = pr({ head: { sha: NEW, ref: 'claude/x' } });
  const r = await play({ merge: true, pulls: [pr(), moved, moved], checks: [[check({ conclusion: 'cancelled' })], RUNNING, GREEN] });
  assert.equal(r.outcome, 'merged');
  assert.equal(r.seen.at(-1).fields.sha, NEW);
});

test('no checks, a closed pull request, a wrong number and the time limit each end with their own word', async () => {
  assert.equal((await play({ checks: [[]] })).outcome, 'none');
  assert.equal((await play({ pulls: [pr({ state: 'closed' })] })).outcome, 'closed');
  assert.equal((await play({ pulls: [pr({ state: 'closed', merged: true, merged_at: 'x' })] })).outcome, 'merged');
  assert.equal((await play({ pulls: [{ status: 404, body: { message: 'Not Found' } }] })).outcome, 'error');
  const late = await play({ checks: [RUNNING], limit: 20 });
  assert.deepEqual([late.outcome, late.minutes <= 20, late.calls], ['late', true, 17]);
});

const MERGED = pr({ merged: true, state: 'closed', merge_commit_sha: NEW });

test('--main waits ten minutes, then for the suite on the merge commit, and names a failure there', async () => {
  const other = check({ name: 'route', conclusion: 'failure' });
  const good = await play({ main: true, pulls: [MERGED], checks: [RUNNING, [...GREEN, other]] });
  assert.equal(good.outcome, 'green', 'only the suite counts');
  assert.deepEqual(good.seen.map(s => s.at), [0, 10, 11]);
  assert.ok(good.seen[1].route.includes(NEW));
  const bad = await play({ main: true, pulls: [MERGED], checks: [[check({ name: 'test (0)', conclusion: 'failure' })]] });
  assert.equal(bad.outcome, 'failed');
  assert.match(bad.text, /main fails at bbbbbbbbb: test \(0\) \(failure, https:\/\/x\)/);
});

test('--main never calls a run it did not see finish a pass', async () => {
  assert.equal((await play({ main: true, pulls: [MERGED], checks: [[]] })).outcome, 'none');
  assert.equal((await play({ main: true, pulls: [MERGED], checks: [RUNNING] })).outcome, 'late');
  assert.equal((await play({ main: true })).outcome, 'error', 'a pull request not merged has no run on main');
});

test('--merge --main merges, then waits for main', async () => {
  const r = await play({ merge: true, main: true });
  assert.equal(r.outcome, 'green'); assert.match(r.text, /main passed the full suite at c1/);
  assert.deepEqual(r.seen.slice(-2).map(s => [s.method, s.route.includes('/commits/c1/')]), [['PUT', false], ['GET', true]]);
});

test('--checks counts only the checks it names', async () => {
  const slow = check({ name: 'measures', status: 'queued', conclusion: null });
  assert.equal((await play({ checks: [[check(), slow]], limit: 10 })).outcome, 'late');
  let t = 0;
  const r = await prWait({ repo: 'o/r', number: 5, checks: '^test' }, { gate: () => '', now: () => t, sleep: async (ms) => { t += ms; },
    api: (m, route) => ({ status: 200, retry: null, body: route.includes('check-runs') ? { check_runs: [check(), slow] } : pr() }) });
  assert.equal(r.outcome, 'green');
});

test('after a rate-limit refusal no call is made until GitHub allows it', async () => {
  const no = { status: 403, body: { message: 'API rate limit exceeded' }, retry: 15 * 60000 };
  const r = await play({ pulls: [no, pr()] });
  assert.equal(r.outcome, 'green');
  assert.deepEqual(r.seen.map(s => s.at), [4, 20, 21, 21]);
  const never = await play({ pulls: [{ ...no, retry: 50 * 60000 }] });
  assert.deepEqual([never.outcome, never.calls], ['refused', 1]);
});

test('the merge gate can stop the merge', async () => {
  const r = await play({ merge: true, gate: () => 'Merge refused: docs/a.md has no cited owner approval' });
  assert.equal(r.outcome, 'refused');
  assert.ok(r.seen.every(s => s.method === 'GET'));
});

test('a merge whose gate did not run goes ahead, and says so', { skip: process.platform === 'win32' }, async () => {
  const r = await play({ merge: true, gate: () => null });
  assert.deepEqual([r.outcome, r.text], ['merged', 'as c1; the merge gate did not run']);
  assert.equal((await play({ merge: true })).text, 'as c1');
  const dir = scratch('pr-wait-'), old = process.env.PATH;
  try {
    process.env.PATH = dir;
    assert.equal(askGate('o/r', 5), null, 'a machine without python3');
    writeFileSync(path.join(dir, 'python3'), '#!/bin/sh\nexit 1\n'); chmodSync(path.join(dir, 'python3'), 0o755);
    assert.equal(askGate('o/r', 5), null, 'a gate that crashed');
  } finally { process.env.PATH = old; }
});

test('a real gh call reads the status, the body and how long a refusal lasts', { skip: process.platform === 'win32' }, () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'pr-wait-')), old = process.env.PATH;
  const fake = (text, code = 0) => { writeFileSync(path.join(dir, 'gh'), `#!/bin/sh\ncat <<'X'\n${text}\nX\nexit ${code}\n`); chmodSync(path.join(dir, 'gh'), 0o755); };
  try {
    process.env.PATH = dir + path.delimiter + old;
    fake('HTTP/2.0 200 OK\nX-Ratelimit-Remaining: 7\n\n{"merged": true}');
    assert.deepEqual(gh('GET', 'x'), { status: 200, body: { merged: true }, retry: null });
    fake('HTTP/1.1 403 Forbidden\nX-Ratelimit-Remaining: 0\nX-Ratelimit-Reset: 100\n\n{"message":"API rate limit exceeded"}', 1);
    assert.equal(gh('GET', 'x', {}, 40000).retry, 61000);
    fake('HTTP/1.1 429 Too Many Requests\nRetry-After: 30\n\n{}', 1);
    assert.equal(gh('GET', 'x').retry, 30000);
    fake('HTTP/1.1 403 Forbidden\nX-Ratelimit-Remaining: 90\n\n{"message":"Resource not accessible"}', 1);
    assert.equal(gh('GET', 'x').retry, null, 'a refusal of permission is not a wait');
    writeFileSync(path.join(dir, 'gh'), "#!/bin/sh\nsleep 5\nprintf 'HTTP/2.0 200 OK\\n\\n{}'\n");
    assert.equal(gh('GET', 'x', {}, 0, 200).status, 0, 'a call that hangs is cut off, and read as one with no answer');
  } finally { process.env.PATH = old; rmSync(dir, { recursive: true, force: true }); }
});

test('the real merge gate is asked: a modified document with no approval refuses, code alone does not', { skip: process.platform === 'win32' }, () => {
  // The gate looks for checkouts beside its project folder, so give it a folder of its own.
  const dir = mkdtempSync(path.join(tmpdir(), 'pr-wait-gate-')), project = path.join(dir, 'project'), old = { PATH: process.env.PATH, CLAUDE_PROJECT_DIR: process.env.CLAUDE_PROJECT_DIR };
  const fake = (file) => { writeFileSync(path.join(dir, 'gh'), `#!/bin/sh
case "$2" in
  */files*) echo '[{"filename":"${file}","status":"modified","sha":"1"}]';;
  */commits*) echo '[{"commit":{"message":"edit"}}]';;
  *) echo '{"head":{"ref":"claude/x"}}';;
esac
`); chmodSync(path.join(dir, 'gh'), 0o755); };
  try {
    mkdirSync(project);
    Object.assign(process.env, { PATH: dir + path.delimiter + old.PATH, CLAUDE_PROJECT_DIR: project });
    fake('docs/guide.md');
    assert.match(askGate('o/r', 5), /o\/r#5 modifies documentation with no cited owner approval: docs\/guide\.md/);
    fake('src/a.js');
    assert.equal(askGate('o/r', 5), '');
  } finally {
    for (const [k, v] of Object.entries(old)) if (v === undefined) delete process.env[k]; else process.env[k] = v;
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the arguments: a number, a repository or the origin here, and nothing unknown', () => {
  assert.deepEqual(parseArgs(['12', '--merge', '--repo', 'o/r', '--first', '0']), { merge: true, number: 12, repo: 'o/r', first: 0 });
  assert.throws(() => parseArgs(['--repo', 'o/r']), /give the pull request number/);
  for (const bad of [['--limit', '40m'], ['--limit', '0'], ['--limit'], ['--first', 'soon'], ['--first', '-1']])
    assert.throws(() => parseArgs(['12', '--repo', 'o/r', ...bad]), /takes a number of minutes/, bad.join(' '));
  assert.throws(() => parseArgs(['12', '--squash']), /unknown argument/);
  assert.throws(() => parseArgs(['12', '--repo', 'nope']), /owner\/name/);
});
