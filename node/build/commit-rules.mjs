// node/build/commit-rules.mjs: run the rules in docs/commit-rules.csv.
//
//   node node/build/commit-rules.mjs                 what .githooks/pre-commit runs
//   node node/build/commit-rules.mjs --all           every rule whose repair is yes, the main-only ones left out
//   node node/build/commit-rules.mjs --all --main    the main-only ones
//   node node/build/commit-rules.mjs --kind <kind>   only that kind's rules
//   COMMIT_RULES_TIMES=1 git hook run pre-commit     also print each rule's time
//
// A rule is a Make rule: sources, a command, outputs. Without --all a rule runs
// when `git status --porcelain -- <sources>` lists anything, asked when the
// rules before it that it depends on have finished, so a rule sees what they
// staged; a rule with no sources runs every time. When a command succeeds its
// outputs are staged. A check has no outputs, and its command's output is
// printed when the command exits nonzero. Nothing here blocks a commit: in the
// hook every failure is a warning and the exit code is 0. With --all, which a
// person or refresh-derived.yml runs, it is 1 when a rule that writes a file
// failed. A check that finds something is advice and never counts.
//
// WRITTEN ON MAIN. A rule whose `written` is main measures the whole tree, so
// two branches that share no source file would still both change its output. The
// hook leaves such a rule alone, and .github/workflows/refresh-derived.yml runs
// it on main after each push. A branch then holds main's copy as it stood when
// the branch last took main in. node/test/derived-artifacts.test.mjs runs the
// main-only rules on a copy of the tree, so a branch learns before it merges
// that one would fail. A branch whose change needs a new column in such a file
// runs the rule's command itself and commits the result.
//
// Rules run at the same time unless one depends on the other (dependsOn below).
// A rule that depends on an earlier one starts after it finishes, so it sees
// the same files it would see if every rule ran one after another in file
// order. Warnings print in file order.

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { isMain, repoRoot } from '../repo-root.mjs';
import { parseCsv } from './registries-load.mjs';

export const RULES_FILE = 'docs/commit-rules.csv';
export const KINDS = ['build', 'generate', 'package', 'check'];

const list = (s) => String(s || '').split(';').map(x => x.trim()).filter(Boolean);

export function readRules(root = repoRoot) {
  return parseCsv(readFileSync(path.join(root, RULES_FILE), 'utf8'))
    .map(r => ({ ...r, sources: list(r.sources), outputs: list(r.outputs) }));
}

const warn = (msg) => process.stderr.write('commit-rules: ' + msg + '\n');
const git = (...args) => spawnSync('git', args, { cwd: repoRoot, encoding: 'utf8' });

// What a git command printed. One that fails throws git's own words, since an
// empty answer would read as "nothing"; `quiet(result)` says which failures are
// an answer, and those give ''.
export function gitOut(root, args, quiet = () => false) {
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28, env: { ...process.env, LC_ALL: 'C' } });
  if (r.status === 0) return r.stdout;
  if (!r.error && quiet(r)) return '';
  throw new Error(`git ${args[0]} failed: ${(r.stderr || r.error?.message || r.signal || 'exit ' + r.status).trim().split('\n').slice(0, 3).join(' ')}`);
}

// The pending changes to files `specs` name, as [{ file, unstaged }]. -z, since
// git quotes a name with a space or an accent otherwise; a rename is followed
// by its old name.
export function changes(root, specs) {
  const out = [], parts = gitOut(root, ['status', '--porcelain', '-z', '--', ...specs]).split('\0');
  for (let i = 0; i < parts.length - 1; i++) {
    out.push({ file: parts[i].slice(3), unstaged: parts[i][1] !== ' ' });
    if (/[RC]/.test(parts[i].slice(0, 2))) i++;
  }
  return out;
}

// A generator that hangs would hold the commit with nothing on screen, so each
// has a limit, far above the slowest build. The command runs through a shell,
// so its whole group is ended, or the generator would live on and write later.
const LIMIT = 1000 * (Number(process.env.COMMIT_RULES_LIMIT) || 300);
const live = new Set();
function end(child) {
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F']);
    else process.kill(-child.pid, 'SIGKILL');
  } catch { /* it has ended */ }
}
// Through a shell, so `npm` and a python3 shim resolve on Windows as they do in a terminal.
// `out` holds what it printed: a check's stdout and stderr, any other rule's stderr.
const sh = (command, check) => new Promise((resolve) => {
  const child = spawn(direct(command), { cwd: repoRoot, shell: true, windowsHide: true, detached: process.platform !== 'win32',
    stdio: ['ignore', check ? 'pipe' : 'ignore', 'pipe'] });
  let out = '', slow = false;
  live.add(child);
  const clock = setTimeout(() => { slow = true; end(child); }, LIMIT);
  const done = (r) => { clearTimeout(clock); live.delete(child); resolve({ slow, ...r }); };
  for (const s of [child.stdout, child.stderr]) s?.setEncoding('utf8').on('data', (d) => { out += d; });
  child.on('error', (e) => done({ status: 1, out: e.message }));
  child.on('close', (status) => done({ status, out }));
});

// The few lines of a failed command's stderr that say why: from its last error
// line on, or its last lines, without the stack.
function reason(out) {
  const lines = out.split('\n').filter(l => l.trim() && !/^\s+at |^Node\.js v/.test(l));
  const at = lines.findLastIndex(l => /^(Uncaught )?\w*(Error|Exception)\b.*:/.test(l));
  return (at < 0 ? lines.slice(-3) : lines.slice(at, at + 3)).map(l => '  ' + l.slice(0, 300));
}

// Whether writing `out` can change a file the git pathspec `spec` names. A
// pattern's * crosses folders, as in a git pathspec. A pattern against an
// output folder is compared by its literal start, so *.md reaches any folder.
const glob = (s) => /[*?[]/.test(s);
const under = (a, b) => a === b || a.startsWith(b + '/');
function reaches(out, spec) {
  out = out.replace(/\/$/, '');
  if (!glob(spec)) { spec = spec.replace(/\/$/, ''); return under(out, spec) || under(spec, out); }
  let folder = false;
  try { folder = statSync(path.join(repoRoot, out)).isDirectory(); } catch {}
  if (folder) {
    const start = spec.slice(0, spec.search(/[*?[]/));
    return out.startsWith(start) || start.startsWith(out + '/');
  }
  const re = new RegExp('^' + spec.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
  return re.test(out);
}

// What a script's --check says when the generated files `files` are not what
// their sources give: the files, the sources and the command that writes them,
// the last two from the rules that write the files. `sources` and `command` are
// for a file no rule writes, and `note` is what else the script found.
export function behind(files, { sources = [], command = '', note = '' } = {}) {
  files = [files].flat().map(f => f.replaceAll('\\', '/'));
  const rules = readRules().filter(r => r.outputs.some(o => files.some(f => under(f, o.replace(/\/$/, '')))));
  const from = rules.length ? [...new Set(rules.flatMap(r => r.sources))].filter(s => !files.includes(s)) : sources;
  const run = rules.length ? [...new Set(rules.map(r => r.command))].join(' and ') : command;
  const named = files.length > 5 ? `${files.slice(0, 4).join(', ')} and ${files.length - 4} more` : files.join(', ');
  return `${named} ${files.length > 1 ? 'are behind their' : 'is behind its'} sources (${from.join(', ')})${note && ': ' + note}. Run ${run} and commit the result.`;
}

// What a rule reads: its sources, and the sources of every rule that runs the
// same command, since the command reads the same files whichever rule runs it.
const readsOf = (rule, rules) => [...new Set([rule, ...rules.filter(r => r.command === rule.command)].flatMap(r => r.sources))];

// Whether the later rule `b` must wait for the earlier rule `a`. Two checks
// write nothing and never wait for each other. A rule with no sources may read
// anything. Otherwise b waits when either writes what the other reads, or both
// write the same file.
export function dependsOn(b, a, rules) {
  if (!a.outputs.length && !b.outputs.length) return false;
  if (!a.sources.length || !b.sources.length) return true;
  const ra = readsOf(a, rules), rb = readsOf(b, rules);
  return a.outputs.some(o => rb.some(s => reaches(o, s)) || b.outputs.some(p => reaches(o, p)))
    || b.outputs.some(o => ra.some(s => reaches(o, s)));
}

// `npm run <script>` runs the script's own command here, without starting npm.
// The PATH below is the one npm would give it. A script with a pre or post
// script still goes through npm, which runs those.
const scriptsAt = new Map();
export function direct(command, root = repoRoot) {
  const m = command.match(/^npm run ([\w:.-]+)$/);
  if (!m) return command;
  if (!scriptsAt.has(root)) {
    let own = {};
    try { own = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).scripts || {}; } catch {}
    scriptsAt.set(root, own);
  }
  const scripts = scriptsAt.get(root), own = scripts[m[1]];
  return own && !scripts['pre' + m[1]] && !scripts['post' + m[1]] ? own : command;
}

export const mainOnly = (rule) => rule.written === 'main';

// Main-only files this commit changes. A merge is compared with the side it
// takes in: MERGE_HEAD, or, in the pre-merge-commit hook, which runs before git
// writes that, the GITHEAD_<commit> variable git sets. A file with authored
// columns (edit=in-place in .gitattributes) is a branch's to change.
function strays(rules) {
  if (!rules.length) return [];
  const from = gitOut(repoRoot, ['rev-parse', '-q', '--verify', 'MERGE_HEAD'], r => r.status === 1) ? 'MERGE_HEAD'
    : Object.keys(process.env).map(k => (k.match(/^GITHEAD_([0-9a-f]{40,64})$/) || [])[1]).find(Boolean) || 'HEAD';
  const names = (...args) => gitOut(repoRoot, args).split('\0').filter(Boolean);
  const changed = names('diff', '--cached', '--name-only', '-z', from, '--', ...rules.flatMap(r => r.outputs));
  if (!changed.length) return [];
  const edit = names('check-attr', '-z', 'edit', '--', ...changed);
  const files = changed.filter((_, i) => edit[i * 3 + 2] === 'regenerated');
  return files.length ? [`${files.join(', ')}: written on main only, and a copy of this branch's own will conflict with main's. `
    + `Unless this branch needs a new column there, put main's back: git restore --source=${from} --staged --worktree -- ${files.join(' ')}`] : [];
}

// A missing output is reported rather than skipped: `git add X || true` cannot
// tell "nothing to stage" from "the generator writes somewhere else now".
// Returns the warnings.
function stage(rule) {
  const said = [];
  for (const f of rule.outputs) {
    if (!existsSync(path.join(repoRoot, f))) {
      said.push(`${rule.rule}: nothing at ${f} to stage; was it renamed, or does '${rule.command}' write elsewhere now?`);
      continue;
    }
    let r = git('add', '--', f);
    // Another git process can hold the index lock for a moment; wait and retry.
    for (let n = 0; r.status !== 0 && /index\.lock/.test(r.stderr || '') && n < 40; n++) {
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
      r = git('add', '--', f);
    }
    if (r.status !== 0) said.push(`${rule.rule}: git add ${f} failed: ${(r.stderr || r.error?.message || r.signal || '').trim()}`);
  }
  return said;
}

// COMMIT_RULES_TIMES=1 prints each rule that ran and how long it took.
const timesOn = !!process.env.COMMIT_RULES_TIMES;
const took = (name, t0) => `${name} ${Math.round(performance.now() - t0)}ms`;

// Runs the rules, prints the warnings, and returns how many rules that write a
// file did not.
export async function run({ all = false, main = false, kind = '' } = {}) {
  const start = performance.now();
  const every = readRules();
  const rules = every.filter(r => !kind || r.kind === kind);
  let free = Math.max(2, availableParallelism());
  const waiting = [];
  const slot = () => (free > 0 ? (free--, Promise.resolve()) : new Promise(r => waiting.push(r)));
  const release = () => (waiting.length ? waiting.shift()() : free++);
  const said = rules.map(() => []);
  // Files a rule read as they are on disk, and this commit does not hold so.
  const loose = new Set(), blind = new Map();
  const due = (rule) => {
    if (all) return rule.repair === 'yes' && mainOnly(rule) === main;
    if (mainOnly(rule)) return false;
    if (!rule.sources.length) return true;
    const found = changes(repoRoot, rule.sources);
    if (rule.outputs.length) for (const c of found) if (c.unstaged) loose.add(c.file);
    return found.length > 0;
  };
  let failed = 0;
  const finished = [];
  rules.forEach((rule, i) => {
    const before = rules.slice(0, i).map((a, j) => (dependsOn(rule, a, every) ? finished[j] : null)).filter(Boolean);
    finished.push(Promise.all(before).then(async () => {
      try { if (!due(rule)) return; } catch (e) { blind.set(e.message, [...(blind.get(e.message) || []), rule.rule]); return; }
      await slot();
      const t0 = performance.now();
      try {
        const check = rule.kind === 'check';
        const r = await sh(rule.command, check);
        const stale = check ? '' : `; ${rule.outputs.join(', ')} may be stale`;
        if (r.slow) said[i].push(`${rule.rule}: '${rule.command}' was still running after ${LIMIT / 1000} s and was stopped${stale}`);
        else if (check) {
          if (r.status !== 0) for (const line of r.out.split('\n')) if (line.trim()) said[i].push(line);
        } else if (r.status === 0) said[i].push(...stage(rule));
        else said[i].push(`${rule.rule}: '${rule.command}' failed${stale}`, ...reason(r.out));
        if (!check && said[i].length) failed++;
      } finally {
        release();
      }
      if (timesOn) said[i].push(took(rule.rule, t0));
    }));
  });
  await Promise.all(finished);
  for (const [why, names] of blind) warn(`${why}; so these rules did not run: ${names.join(', ')}`);
  for (const lines of said) for (const line of lines) warn(line);
  if (loose.size) warn(`the generated files were made from the working tree, so they may hold changes this commit leaves out: ${[...loose].sort().join(', ')}`);
  if (!all) for (const line of strays(rules.filter(mainOnly))) warn(line);
  if (timesOn) warn(took('total', start));
  return failed;
}

if (isMain(import.meta.url)) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--kind');
  const kind = at >= 0 ? args[at + 1] : '', all = args.includes('--all');
  // npm adds node_modules/.bin to PATH and git does not, and checkout-setup can
  // put a python3 shim there.
  process.env.PATH = path.join(repoRoot, 'node_modules', '.bin') + path.delimiter + process.env.PATH;
  process.env.PYTHONUTF8 = '1';
  process.env.PYTHONIOENCODING = 'utf-8';
  // Rules run at the same time, and only this process may take the index lock:
  // a rule's own `git status` must not refresh the index while a stage runs.
  process.env.GIT_OPTIONAL_LOCKS = '0';
  // Each command has a process group of its own, which Ctrl-C does not reach.
  for (const [signal, n] of [['SIGINT', 2], ['SIGTERM', 15], ['SIGHUP', 1]])
    process.on(signal, () => { for (const child of live) end(child); process.exit(128 + n); });
  if (at >= 0 && !KINDS.includes(kind)) {
    warn(`--kind is one of ${KINDS.join(', ')}`);
    process.exit(2);
  }
  try {
    if (await run({ all, main: args.includes('--main'), kind }) && all) process.exitCode = 1;
  } catch (e) {
    warn(e.message);
    if (all) process.exitCode = 1;
  }
}
