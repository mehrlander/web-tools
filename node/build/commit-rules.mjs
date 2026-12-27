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
// printed when the command exits nonzero. Nothing here blocks a commit: every
// failure is a warning and the exit code is 0.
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
import { fileURLToPath } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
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
const pending = (sources) => (git('status', '--porcelain', '--', ...sources).stdout || '').trim() !== '';
// Through a shell, so `npm` and a python3 shim resolve on Windows as they do in a terminal.
const sh = (command, capture) => new Promise((resolve) => {
  const child = spawn(direct(command), { cwd: repoRoot, shell: true, windowsHide: true,
    stdio: ['ignore', capture ? 'pipe' : 'ignore', capture ? 'pipe' : 'ignore'] });
  let out = '';
  if (capture) for (const s of [child.stdout, child.stderr]) s.setEncoding('utf8').on('data', (d) => { out += d; });
  child.on('error', (e) => resolve({ status: 1, out: e.message }));
  child.on('close', (status) => resolve({ status, out }));
});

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
  const from = git('rev-parse', '-q', '--verify', 'MERGE_HEAD').status === 0 ? 'MERGE_HEAD'
    : Object.keys(process.env).map(k => (k.match(/^GITHEAD_([0-9a-f]{40,64})$/) || [])[1]).find(Boolean) || 'HEAD';
  const names = (r) => r.stdout.split('\0').filter(Boolean);
  const changed = names(git('diff', '--cached', '--name-only', '-z', from, '--', ...rules.flatMap(r => r.outputs)));
  if (!changed.length) return [];
  const edit = names(git('check-attr', '-z', 'edit', '--', ...changed));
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

export async function run({ all = false, main = false, kind = '' } = {}) {
  const start = performance.now();
  const every = readRules();
  const rules = every.filter(r => !kind || r.kind === kind);
  let free = Math.max(2, availableParallelism());
  const waiting = [];
  const slot = () => (free > 0 ? (free--, Promise.resolve()) : new Promise(r => waiting.push(r)));
  const release = () => (waiting.length ? waiting.shift()() : free++);
  const said = rules.map(() => []);
  const due = (rule) => (all ? rule.repair === 'yes' && mainOnly(rule) === main
    : !mainOnly(rule) && (!rule.sources.length || pending(rule.sources)));
  const finished = [];
  rules.forEach((rule, i) => {
    const before = rules.slice(0, i).map((a, j) => (dependsOn(rule, a, every) ? finished[j] : null)).filter(Boolean);
    finished.push(Promise.all(before).then(async () => {
      if (!due(rule)) return;
      await slot();
      const t0 = performance.now();
      try {
        const check = rule.kind === 'check';
        const r = await sh(rule.command, check);
        if (check) {
          if (r.status !== 0) for (const line of r.out.split('\n')) if (line.trim()) said[i].push(line);
        } else if (r.status === 0) said[i].push(...stage(rule));
        else said[i].push(`${rule.rule}: '${rule.command}' failed; ${rule.outputs.join(', ')} may be stale`);
      } finally {
        release();
      }
      if (timesOn) said[i].push(took(rule.rule, t0));
    }));
  });
  await Promise.all(finished);
  for (const lines of said) for (const line of lines) warn(line);
  if (!all) for (const line of strays(rules.filter(mainOnly))) warn(line);
  if (timesOn) warn(took('total', start));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const args = process.argv.slice(2);
  const at = args.indexOf('--kind');
  const kind = at >= 0 ? args[at + 1] : '';
  // npm adds node_modules/.bin to PATH and git does not, and checkout-setup can
  // put a python3 shim there.
  process.env.PATH = path.join(repoRoot, 'node_modules', '.bin') + path.delimiter + process.env.PATH;
  process.env.PYTHONUTF8 = '1';
  process.env.PYTHONIOENCODING = 'utf-8';
  // Rules run at the same time, and only this process may take the index lock:
  // a rule's own `git status` must not refresh the index while a stage runs.
  process.env.GIT_OPTIONAL_LOCKS = '0';
  try {
    if (kind && !KINDS.includes(kind)) throw new Error(`--kind is one of ${KINDS.join(', ')}`);
    await run({ all: args.includes('--all'), main: args.includes('--main'), kind });
  } catch (e) {
    warn(e.message);
  }
}
