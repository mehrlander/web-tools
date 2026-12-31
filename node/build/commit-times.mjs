#!/usr/bin/env node
// node/build/commit-times.mjs: how long the commit hook and the builds take.
//
//   npm run commit-times                             every part, 5 runs each
//   npm run commit-times -- --runs 3 --case page     one change, 3 runs
//   npm run commit-times -- --rules code-map         those rules by themselves
//   npm run commit-times -- --part hook              hook, rules or both (default)
//   npm run commit-times -- --against origin/main    a second commit, run alternately
//   npm run commit-times -- --json times.json        also write every reading
//
// It times committed code, HEAD unless --ref names another commit, in a
// worktree it adds under the system's temp folder and removes when it ends, so
// this checkout's files and index are untouched. It gives readings and no
// verdict.
//
// Two parts, because they answer different questions. The hook part makes one
// of the CASES changes, stages it and runs the real hook with
// COMMIT_RULES_TIMES=1: its total is what a commit waits, and its times by rule
// include the wait for a processor the rules share. The rules part runs each
// rule's command with nothing else from the hook beside it, which is the figure
// to compare between versions. A build rule's row also gives its outputs' bytes.
//
// CPU is the processor time of the command and everything it started. It is
// read from /proc, so only Linux has it, and it holds steadier than elapsed
// time on a busy machine.
//
// Two rules can read less here than in a checkout: `thumbnails` and `anchors`
// look in sibling repositories, and a worktree in a temp folder has none.

import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { isMain, repoRoot } from '../repo-root.mjs';
import { direct, readRules } from './commit-rules.mjs';

// One change of each kind a commit commonly carries. The added text changes the
// file and nothing it means.
export const CASES = {
  'docs-csv': { file: 'docs/showing-mechanisms.csv', add: '\n' },
  document: { file: 'docs/showing.md', add: '\n<!-- timed -->\n' },
  kit: { file: 'lib/kits/csv.js', add: '\n// timed\n' },
  page: { file: 'pages/session.html', add: '\n<!-- timed -->\n' },
  component: { file: 'lib/alpineComponents/map.js', add: '\n// timed\n' },
};

// COMMIT_RULES_TIMES=1 output: each rule's milliseconds, the total, and the
// other lines the hook printed.
export function parseTimes(text) {
  const rules = {}, other = [];
  let total = null;
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^commit-rules: ([\w-]+) (\d+)ms$/);
    if (!m) { if (line.trim()) other.push(line); }
    else if (m[1] === 'total') total = Number(m[2]);
    else rules[m[1]] = Number(m[2]);
  }
  return { rules, total, other };
}

export function stats(values) {
  const v = values.filter(x => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return { n: v.length, median: v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2, min: v[0], max: v[v.length - 1] };
}

const s = (ms) => (ms / 1000).toFixed(2);
export const cell = (values) => {
  const t = stats(values);
  return t ? `${s(t.median)} (${s(t.min)} to ${s(t.max)})` : '';
};

// /proc/self/stat after the command's closing parenthesis: field 14 is cutime
// and 15 cstime, the clock ticks (100 a second) of children already waited for.
export function childTicks(stat) {
  const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
  return Number(f[13]) + Number(f[14]);
}
const cpu = () => { try { return childTicks(readFileSync('/proc/self/stat', 'utf8')) * 10; } catch { return NaN; } };

function timed(run) {
  const c0 = cpu(), t0 = performance.now();
  const result = run();
  return { ms: performance.now() - t0, cpu: cpu() - c0, result };
}

function git(cwd, ...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')}: ${(r.stderr || r.error?.message || '').trim()}`);
  return r.stdout.trim();
}

const reset = (tree) => { git(tree, 'reset', '-q', '--hard'); git(tree, 'clean', '-qfd', '-e', 'node_modules'); };

export function addTree(ref, home) {
  const sha = git(repoRoot, 'rev-parse', '--verify', `${ref}^{commit}`);
  const tree = path.join(home, sha.slice(0, 9));
  git(repoRoot, 'worktree', 'add', '-q', '--detach', tree, sha);
  symlinkSync(path.join(repoRoot, 'node_modules'), path.join(tree, 'node_modules'), 'junction');
  return { ref, sha, tree };
}

const envFor = (tree, more = {}) => ({ ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8',
  PATH: path.join(tree, 'node_modules', '.bin') + path.delimiter + process.env.PATH, ...more });

function runHook(tree, change) {
  appendFileSync(path.join(tree, change.file), change.add);
  git(tree, 'add', '--', change.file);
  const t = timed(() => spawnSync('git', ['-c', 'core.hooksPath=.githooks', 'hook', 'run', 'pre-commit'],
    { cwd: tree, encoding: 'utf8', env: envFor(tree, { COMMIT_RULES_TIMES: '1' }) }));
  const read = parseTimes(t.result.stdout + t.result.stderr);
  reset(tree);
  if (read.total === null) throw new Error(`the hook printed no times:\n${read.other.join('\n')}`);
  return { ms: t.ms, cpu: t.cpu, ...read };
}

function runRule(tree, rule) {
  const t = timed(() => spawnSync(direct(rule.command, tree), { cwd: tree, shell: true, encoding: 'utf8', maxBuffer: 1 << 28, env: envFor(tree) }));
  const bytes = rule.kind !== 'build' ? [] : rule.outputs.map(f => {
    const data = readFileSync(path.join(tree, f));
    return { file: f, raw: data.length, gz: gzipSync(data).length };
  });
  reset(tree);
  return { ms: t.ms, cpu: t.cpu, status: t.result.status, bytes };
}

const table = (head, rows) => [head, head.map(() => '---'), ...rows].map(r => `| ${r.join(' | ')} |`).join('\n');

export function report({ machine, trees, hook, rules }) {
  const out = [`${machine.cpu}, ${machine.cpus} processors, Node ${machine.node}. Load average ${machine.load.map(x => x.toFixed(1)).join(' at the start, ')} at the end.`,
    'Seconds: median (lowest to highest).'];
  for (const t of trees) {
    const mark = `${t.sha.slice(0, 9)} (${t.ref})`;
    const h = hook?.[t.sha], r = rules?.[t.sha];
    if (h) {
      const cases = Object.keys(h);
      const names = [...new Set(cases.flatMap(c => h[c].flatMap(x => Object.keys(x.rules))))];
      const worst = (n) => Math.max(...cases.map(c => stats(h[c].map(x => x.rules[n]))?.median ?? 0));
      out.push(`## The hook, by change, at ${mark}`, table(['rule', ...cases], [
        ['**whole hook**', ...cases.map(c => cell(h[c].map(x => x.ms)))],
        ['**whole hook, CPU**', ...cases.map(c => cell(h[c].map(x => x.cpu)))],
        ...names.sort((a, b) => worst(b) - worst(a)).map(n => [n, ...cases.map(c => cell(h[c].map(x => x.rules[n])))])]));
      const said = [...new Set(cases.flatMap(c => h[c].flatMap(x => x.other)))];
      if (said.length) out.push('The hook also printed:', said.map(l => `    ${l}`).join('\n'));
    }
    if (r) {
      const names = Object.keys(r).sort((a, b) => stats(r[b].map(x => x.ms)).median - stats(r[a].map(x => x.ms)).median);
      out.push(`## Each rule by itself, at ${mark}`, table(['rule', 'elapsed', 'CPU', 'exit'],
        names.map(n => [n, cell(r[n].map(x => x.ms)), cell(r[n].map(x => x.cpu)), [...new Set(r[n].map(x => x.status))].join(', ')])));
      const built = names.flatMap(n => r[n].at(-1).bytes.map(b => [b.file, n, b.raw.toLocaleString('en-US'), b.gz.toLocaleString('en-US')]));
      if (built.length) out.push(`## What the builds write, at ${mark}`, table(['file', 'rule', 'bytes', 'gzipped'], built));
    }
  }
  return out.join('\n\n') + '\n';
}

function options(argv) {
  const o = { runs: 5, part: 'both', ref: 'HEAD', against: '', cases: Object.keys(CASES), rules: [], json: '' };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i], v = argv[i + 1];
    if (k === '--help') return null;
    if (v === undefined || !['--runs', '--part', '--ref', '--against', '--case', '--rules', '--json'].includes(k)) throw new Error(`${k}: see --help`);
    i++;
    if (k === '--case') o.cases = v.split(',');
    else if (k === '--rules') { o.rules = v.split(','); o.part = 'rules'; }
    else o[k.slice(2)] = k === '--runs' ? Number(v) : v;
  }
  if (!Number.isInteger(o.runs) || o.runs < 1) throw new Error('--runs takes a whole number');
  if (!['hook', 'rules', 'both'].includes(o.part)) throw new Error('--part is hook, rules or both');
  for (const c of o.cases) if (!CASES[c]) throw new Error(`--case is one of ${Object.keys(CASES).join(', ')}`);
  return o;
}

export async function measure(o, say = () => {}) {
  const load = [os.loadavg()[0]];
  const home = mkdtempSync(path.join(os.tmpdir(), 'commit-times-'));
  const trees = [], hook = {}, rules = {};
  // `finally` does not run on a signal, and a worktree left behind stays
  // registered in the owner's checkout. The signal is taken between two runs.
  let stopped = '';
  const stop = (signal) => { stopped = signal; };
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, stop);
  const turn = async () => { await new Promise(r => setImmediate(r)); if (stopped) throw new Error(`stopped by ${stopped}`); };
  try {
    const refs = [o.ref, o.against].filter(Boolean), at = refs.map(r => git(repoRoot, 'rev-parse', '--verify', r + '^{commit}').trim());
    if (at[1] && at[0] === at[1]) throw new Error(`${refs.join(' and ')} are the same commit, ${at[0].slice(0, 10)}`);
    for (const ref of refs) trees.push(addTree(ref, home));
    // The first run of each command fills the disk cache, and is not kept.
    for (let n = 0; n <= o.runs; n++) {
      const order = n % 2 ? trees : [...trees].reverse();
      if (o.part !== 'rules') for (const c of o.cases) for (const t of order) {
        const r = runHook(t.tree, CASES[c]);
        await turn();
        if (n) ((hook[t.sha] ??= {})[c] ??= []).push(r);
      }
      if (o.part !== 'hook') {
        const known = Object.fromEntries(trees.map(t => [t.sha, readRules(t.tree)]));
        const names = o.rules.length ? o.rules : known[trees[0].sha].map(r => r.rule);
        for (const name of names) for (const t of order) {
          const rule = known[t.sha].find(r => r.rule === name);
          if (!rule) throw new Error(`no rule ${name} at ${t.ref}`);
          const r = runRule(t.tree, rule);
          await turn();
          if (n) ((rules[t.sha] ??= {})[name] ??= []).push(r);
        }
      }
      say(n ? `run ${n} of ${o.runs} done` : 'warm-up done');
    }
  } finally {
    for (const signal of ['SIGINT', 'SIGTERM']) process.off(signal, stop);
    for (const t of trees) {
      // The link goes first, so no removal can follow it into node_modules.
      rmSync(path.join(t.tree, 'node_modules'), { force: true });
      try { git(repoRoot, 'worktree', 'remove', '--force', t.tree); } catch (e) { say(e.message); }
    }
    rmSync(home, { recursive: true, force: true });
  }
  load.push(os.loadavg()[0]);
  const machine = { cpu: os.cpus()[0]?.model || 'unknown processor', cpus: os.availableParallelism(), node: process.version, load };
  return { at: new Date().toISOString(), machine, trees: trees.map(({ ref, sha }) => ({ ref, sha })),
    hook: Object.keys(hook).length ? hook : null, rules: Object.keys(rules).length ? rules : null };
}

if (isMain(import.meta.url)) {
  try {
    const o = options(process.argv.slice(2));
    if (!o) {
      const head = readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\nimport ')[0].split('\n').slice(1);
      console.log(head.map(l => l.replace(/^\/\/ ?/, '')).join('\n').trim());
    } else {
      const result = await measure(o, (line) => process.stderr.write(line + '\n'));
      if (o.json) writeFileSync(o.json, JSON.stringify(result, null, 1) + '\n');
      console.log(report(result));
    }
  } catch (e) {
    console.error('commit-times: ' + e.message);
    process.exitCode = 1;
  }
}
