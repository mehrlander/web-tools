// node/build/commit-rules.mjs: run the rules in docs/commit-rules.csv.
//
//   node node/build/commit-rules.mjs                 what .githooks/pre-commit runs
//   node node/build/commit-rules.mjs --all           every rule whose repair is yes
//   node node/build/commit-rules.mjs --kind <kind>   only that kind's rules
//   COMMIT_RULES_TIMES=1 git hook run pre-commit     also print each rule's time
//
// A rule is a Make rule: sources, a command, outputs. Without --all a rule runs
// when `git status --porcelain -- <sources>` lists anything, asked again before
// each rule so a rule sees what earlier rules staged; a rule with no sources
// runs every time. Rules run in file order. When a command succeeds its outputs
// are staged. A check has no outputs, and its command's output is printed when
// the command exits nonzero. Nothing here blocks a commit: every failure is a
// warning and the exit code is 0.

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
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
const sh = (command, stdio) => spawnSync(direct(command), { cwd: repoRoot, shell: true, encoding: 'utf8', stdio });

// `npm run <script>` runs the script's own command here, without npm, whose
// startup cost about 120ms a rule. The PATH below is the one npm would give it.
// A script with a pre- or post- script still goes through npm, which runs those.
let scripts;
function direct(command) {
  const m = command.match(/^npm run ([\w:.-]+)$/);
  if (!m) return command;
  try { scripts ??= JSON.parse(readFileSync(path.join(repoRoot, 'package.json'), 'utf8')).scripts || {}; }
  catch { scripts = {}; }
  const own = scripts[m[1]];
  return own && !scripts['pre' + m[1]] && !scripts['post' + m[1]] ? own : command;
}

// A missing output is reported rather than skipped: `git add X || true` cannot
// tell "nothing to stage" from "the generator writes somewhere else now".
function stage(rule) {
  for (const f of rule.outputs) {
    if (existsSync(path.join(repoRoot, f))) git('add', '--', f);
    else warn(`${rule.rule}: nothing at ${f} to stage; was it renamed, or does '${rule.command}' write elsewhere now?`);
  }
}

// COMMIT_RULES_TIMES=1 prints each rule that ran and how long it took.
const timed = process.env.COMMIT_RULES_TIMES ? (name, t0) =>
  process.stderr.write(`commit-rules: ${name} ${Math.round(performance.now() - t0)}ms\n`) : () => {};

export function run({ all = false, kind = '' } = {}) {
  const start = performance.now();
  for (const rule of readRules()) {
    if (kind && rule.kind !== kind) continue;
    const t0 = performance.now();
    if (all ? rule.repair !== 'yes' : rule.sources.length && !pending(rule.sources)) continue;
    if (rule.kind === 'check') {
      const r = sh(rule.command, 'pipe');
      if (r.status !== 0) {
        for (const line of ((r.stdout || '') + (r.stderr || '')).split('\n')) if (line.trim()) warn(line);
      }
    } else if (sh(rule.command, 'ignore').status === 0) stage(rule);
    else warn(`${rule.rule}: '${rule.command}' failed; ${rule.outputs.join(', ')} may be stale`);
    timed(rule.rule, t0);
  }
  timed('total', start);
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
  try {
    if (kind && !KINDS.includes(kind)) throw new Error(`--kind is one of ${KINDS.join(', ')}`);
    run({ all: args.includes('--all'), kind });
  } catch (e) {
    warn(e.message);
  }
}
