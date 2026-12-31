#!/usr/bin/env node
// Wait for a pull request's checks at a pace that spends few API calls, and
// merge it once they pass when asked.
//
//   npm run -s pr-wait -- <number> [--merge] [--main] [--repo owner/name]
//                         [--checks <regex>] [--first 4] [--limit 40]
//
// --repo defaults to the origin of the folder it runs in, so from another
// repository: node <web-tools>/node/pr-wait.mjs <number>. --checks counts only
// the checks whose names match. --first and --limit are minutes: the wait
// before the first call, and the longest wait in all. In a Claude session run
// it in the background: it prints one line at the end and exits.
//
// --main waits for the full suite on main after the merge, which a web-tools pull
// request does not wait for: its checks run about 30 seconds of the tests nearest
// its change. With --merge it follows the merge; alone it reads one already made.
// The first look comes ten minutes after the merge is read, and --limit counts from
// there again. The session that merged repairs what fails.
//
// The pace: no call for the first four minutes, then one a minute. When GitHub
// refuses for its rate limit, no call until the time GitHub gives. A wait of
// about five minutes for checks costs three or four calls; a loop that asks
// every few seconds costs hundreds from the allowance the owner's jobs and
// browser share.
//
// The last line opens with the outcome: green, merged, conflict, failed,
// closed, none, late, refused or error. Exit code 0 for green and merged, else 1.
//
// GitHub starts no checks for a pull request that conflicts with its base, and
// says so nowhere, so the pull request itself is read first.
//
// A merge makes a merge commit, on the head whose checks passed. It first asks
// skills/hooks/merge-gate.py, which cannot see a merge made inside a script.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { originRepo } from './git-gh.mjs';

const MINUTE = 60000;
const GATE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'skills', 'hooks', 'merge-gate.py');

/** One `gh api` call: {status, body, retry}. `retry` is the ms to wait when GitHub refused for a rate limit, else null.
 * One cut off after `timeout` has status 0, as any call that got no answer. */
export function gh(method, route, fields = {}, now = Date.now(), timeout = MINUTE) {
  const args = ['api', '-i', '-X', method, route, ...Object.entries(fields).flatMap(([k, v]) => ['-f', `${k}=${v}`])];
  const r = spawnSync('gh', args, { encoding: 'utf8', maxBuffer: 64 << 20, windowsHide: true, timeout });
  const [head, ...rest] = String(r.stdout || '').split(/\r?\n\r?\n/);
  const status = Number(/^HTTP\/\S+ (\d{3})/.exec(head)?.[1] || 0);
  const h = (k) => new RegExp(`^${k}:\\s*(.+?)\\s*$`, 'im').exec(head)?.[1];
  let body = {};
  try { body = JSON.parse(rest.join('\n\n')); } catch {}
  if (!status) body.message = (r.stderr || r.error?.message || 'gh gave no answer').trim();
  let retry = null;
  if (status === 403 || status === 429) {
    if (h('retry-after')) retry = Number(h('retry-after')) * 1000;
    else if (h('x-ratelimit-remaining') === '0') retry = Math.max(0, Number(h('x-ratelimit-reset')) * 1000 - now) + 1000;
    else if (/rate limit/i.test(body.message || '')) retry = MINUTE;
  }
  return { status, body, retry };
}

/** merge-gate.py's reason to refuse this merge, '' for none, or null where the gate did not run. */
export function askGate(repo, number) {
  const command = `gh api -X PUT repos/${repo}/pulls/${number}/merge -f merge_method=merge`;
  const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', [GATE, '--hook'],
    { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', windowsHide: true, timeout: MINUTE });
  if (r.status !== 0) return null;
  try { return JSON.parse(r.stdout).hookSpecificOutput.permissionDecisionReason || ''; } catch { return ''; }
}

/** The runs that count. Opening a pull request and then editing its body starts a check twice, and GitHub cancels the first. */
const counted = (runs) => runs.filter(c => c.conclusion !== 'cancelled' || !runs.some(d => d.name === c.name && d.id > c.id));

const BAD = new Set(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);
const at = (ms) => new Date(ms).toISOString().slice(11, 16) + 'Z';

/** Wait, and merge when `merge`. Resolves to {outcome, text, calls}. */
export async function prWait({ repo, number, merge = false, main = false, checks = null, first = 4, limit = 40 },
  { api = gh, gate = askGate, now = Date.now, sleep = (ms) => new Promise(r => setTimeout(r, ms)) } = {}) {
  const pull = `repos/${repo}/pulls/${number}`;
  let end = now() + limit * MINUTE;
  let calls = 0, polled = false, note = '';
  const done = (outcome, text) => { throw { outcome, text: text + note }; };
  const call = async (method, route, fields) => { calls++; return api(method, route, fields); };

  // One read of the wait: after `first` minutes, then a minute apart.
  const look = async (route) => {
    for (;;) {
      const pause = polled ? MINUTE : first * MINUTE;
      if (now() + pause > end) done('late', `the checks had not finished after ${limit} minutes`);
      await sleep(pause);
      polled = true;
      const r = await call('GET', route);
      if (r.status === 200) return r.body;
      if (r.retry != null) {
        if (now() + r.retry > end) done('refused', `GitHub's rate limit is spent until ${at(now() + r.retry)}; run this again after that`);
        await sleep(r.retry);
      } else if (r.status >= 400 && r.status < 500) done('error', `GitHub answered ${r.status} for ${route}: ${r.body.message || ''}`);
      // Anything else is a passing fault: ask again a minute later.
    }
  };
  const settled = (p) => {
    if (p.merged) done('merged', `already merged at ${p.merged_at}`);
    if (p.state === 'closed') done('closed', 'the pull request is closed and was not merged');
    if (p.mergeable_state === 'dirty') done('conflict',
      `${p.head.ref} conflicts with ${p.base.ref}, and GitHub starts no checks on it. Merge origin/${p.base.ref} into the branch, push, and run this again`);
    return p;
  };

  // A read with no pause, for the moment the wait ends.
  const pullNow = async () => {
    const r = await call('GET', pull);
    return settled(r.status === 200 ? r.body : await look(pull));
  };

  // The full suite on the merge's own commit.
  const onMain = async (sha) => {
    [polled, first, end] = [false, 10, now() + limit * MINUTE];
    let runs = [];
    do runs = counted((await look(`repos/${repo}/commits/${sha}/check-runs?per_page=100`)).check_runs || []).filter(c => /^test\b/.test(c.name));
    while (runs.some(c => c.status !== 'completed'));
    const failed = runs.filter(c => BAD.has(c.conclusion));
    if (failed.length) done('failed', `merged, and main fails at ${sha.slice(0, 9)}: ${failed.map(c => `${c.name} (${c.conclusion}, ${c.html_url})`).join(', ')}`);
    if (!runs.length) done('none', `merged, and no suite has started on main at ${sha.slice(0, 9)}`);
    done('green', `merged, and main passed the full suite at ${sha.slice(0, 9)}`);
  };

  try {
    if (main && !merge) {
      const { status, body } = await call('GET', pull);
      if (!body.merged) done('error', status === 200 ? 'not merged, so main has no run of it; add --merge to merge it first' : `GitHub answered ${status}: ${body.message || ''}`);
      await onMain(body.merge_commit_sha);
    }
    let p = settled(await look(pull)), sha = null;
    // Follow the branch: a push during the wait starts the checks again.
    while (p.head.sha !== sha) {
      sha = p.head.sha;
      let runs = [], failed = [];
      do {
        const all = counted((await look(`repos/${repo}/commits/${sha}/check-runs?per_page=100`)).check_runs || []);
        runs = checks ? all.filter(c => new RegExp(checks).test(c.name)) : all;
        failed = runs.filter(c => BAD.has(c.conclusion));
      } while (runs.length && !failed.length && runs.some(c => c.status !== 'completed'));
      p = await pullNow();
      if (p.head.sha !== sha) continue;
      if (failed.length) done('failed', failed.map(c => `${c.name} (${c.conclusion}, ${c.html_url})`).join(', '));
      if (!runs.length) done('none', `no ${checks ? 'matching ' : ''}check has started on ${sha.slice(0, 9)}, and the branch has no conflict`);
    }
    if (!merge) done('green', `every check passed on ${sha.slice(0, 9)}`);
    const why = gate(repo, number);
    if (why) done('refused', why);
    if (why === null) note = '; the merge gate did not run';
    if (p.draft) {
      // The first is the Claude sandbox's own route; elsewhere gh does it.
      const r = await call('POST', `${pull}/ccr/ready_for_review`);
      if (r.status >= 300 || !r.status) spawnSync('gh', ['pr', 'ready', String(number), '--repo', repo], { windowsHide: true, timeout: MINUTE });
    }
    const m = await call('PUT', `${pull}/merge`, { merge_method: 'merge', sha });
    if (m.body.merged && main) await onMain(m.body.sha);
    if (m.body.merged) done('merged', `as ${m.body.sha}`);
    settled(await look(pull));
    done('refused', `GitHub answered ${m.status} to the merge: ${m.body.message || ''}`);
  } catch (e) {
    if (!e?.outcome) throw e;
    return { ...e, calls };
  }
}

export function parseArgs(argv) {
  const o = { merge: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--merge' || a === '--main') o[a.slice(2)] = true;
    else if (a === '--repo' || a === '--checks') o[a.slice(2)] = argv[++i];
    else if (a === '--first' || a === '--limit') o[a.slice(2)] = Number(argv[++i]);
    else if (/^\d+$/.test(a)) o.number = Number(a);
    else throw new Error(`pr-wait: unknown argument ${a}`);
  }
  if ('limit' in o && !(o.limit > 0 && o.limit < Infinity)) throw new Error('pr-wait: --limit takes a number of minutes above 0');
  if ('first' in o && !(o.first >= 0 && o.first < Infinity)) throw new Error('pr-wait: --first takes a number of minutes, 0 or more');
  if (!o.number) throw new Error('pr-wait: give the pull request number');
  if (!o.repo) {
    o.repo = originRepo(spawnSync('git', ['remote', 'get-url', 'origin'], { encoding: 'utf8', windowsHide: true, timeout: MINUTE }).stdout);
  }
  if (!/^[\w.-]+\/[\w.-]+$/.test(o.repo || '')) throw new Error('pr-wait: no GitHub origin here; give --repo owner/name');
  return o;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    const o = parseArgs(process.argv.slice(2));
    const r = await prWait(o);
    console.log(`${r.outcome}: ${o.repo}#${o.number}, ${r.text} (API calls: ${r.calls})`);
    process.exitCode = ['green', 'merged'].includes(r.outcome) ? 0 : 1;
  } catch (e) { console.error(e.message); process.exitCode = 2; }
}
