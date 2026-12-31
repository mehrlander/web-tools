// The derived half of docs/harness.csv, the harness registry.
// (docs/tools.csv was taken: it is the curated Tools gallery manifest,
// the app's Tools view.)
//
// node/ and python/ are the two code layers docs/code-layers.md could name
// but not account for: at the 2026-08-08 count, 57 of the repo's 94 harness
// files were scenario drivers of which prose named 9. This module derives the
// part a machine can see, so the registry only has to author the part it
// cannot: what each file is FOR (`role`), scaffolded blank and counted, the
// same ledger discipline docs/tests.csv applies to `protects`.
//
// Derived here, never authored:
//
//   invocation  the route execution arrives on. The pull routes (someone
//               asks):
//                 npm:<script>  a package.json script invokes it
//                 driver        lives in node/render/scenarios/, the --script
//                               argument to `npm run shot`; drivers are passed
//                               by path, so no other route will ever name one
//                 imported      another harness file imports or invokes it
//                 argv          carries a shebang, or a document gives the command;
//                               run by hand
//               The push routes (an event asks), added 2026-09-10:
//                 env:build     the environment's setup script, fetched and
//                               run by bash from the claude.ai environment
//                               settings when a snapshot is built. Those
//                               settings live outside the repo, so the file is
//                               recognized by the curl line in its own header
//                               that fetches its own path into bash, piped
//                               (`| bash`) or saved first (`-o f && bash f`)
//                 git:<name>    lives in .githooks/; the filename is the event
//                 session:SessionStart  a .claude/hooks/session-*.sh, run by
//                               the plugin's dispatcher at session start
//                 hook:<event>  a plugin hook script; the event comes from the
//                               declaration in skills/hooks/hooks.json
//                 ci:<events>   a .github/workflows/ file; the events come from
//                               its top-level `on:` block, '+'-joined
//                 none found    no route the derivation can see
//   callers     what runs the file, semicolon-joined (added 2026-10-20): a
//               harness file that imports it, runs it by path (python3,
//               node, bash), runs its npm script, or finds it through the
//               hooks' plugin_script; node/build/commit-rules.mjs when a
//               commit rule's command runs it; node/test/ when the suite
//               imports it;
//               and a tracked .md that gives the command to run it, which
//               stands for a reader following that document. A file named
//               only in prose or a comment has no caller: a mention is not a
//               call. The Automation tab reads this to count a file under
//               the triggers of whatever runs it, so a helper the commit
//               hook calls counts as running on an event. A file that more
//               than MANY_CALLERS run names their top folders (`node/`)
//               instead: nearly every script imports node/repo-root.mjs, so
//               naming them all would have every new script rewrite its row.
//   loaded_by   the callers that only load the file for its functions, by an
//               import or as a module found by path, and never start it. The
//               Events view says "uses" for these and "runs" for the rest.
//   emits       writes a file (a generator rather than a reader); for a
//               workflow, runs `git push`, so its run lands a commit (added
//               2026-10-07: the file-write patterns below never match YAML, so
//               wsl-fetch.yml, which commits to main monthly, read as a reader)
//   named       its path or basename appears in any tracked .md file
//   tested      its basename appears in a file under node/test/
//   layer
//   lines       file length, about (counts.mjs)
//
// node/test/ is deliberately absent: docs/tests.csv is that folder's registry,
// and one file must not answer to two registries.
//
// A SCRIPT IN A SKILL'S OWN FOLDER has a row since 2026-12-30, with `skills` as
// its layer whatever the skill. A script with a guide beside it, <name>-guide.csv
// (what --help prints), takes its `role` from the guide's `does` line, so it is
// described in one place.
//
// Written in two places (docs/commit-rules.csv). The commit hook runs --rows,
// which keeps one row per file, since a person writes the new row's `role` on
// the branch; its other fields stay blank there. `npm run tools-index` fills
// them, on main.

import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { parseCsv, readToRewrite, writeCsv } from './registries-load.mjs';
import { matcher } from './needles.mjs';
import { countLines, keepCount } from './counts.mjs';

const MANY_CALLERS = 40;

// Fixed here so a restamp cannot reorder the file.
const HARNESS_COLS = ['path', 'role', 'layer', 'lines', 'invocation', 'callers', 'loaded_by', 'emits', 'named', 'tested'];
import { isMain, repoRoot } from '../repo-root.mjs';

const CODE_EXT = ['.mjs', '.js', '.cjs', '.py', '.sh'];

function tracked(repoRoot) {
  return execFileSync('git', ['ls-files', '-z'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\0').filter(Boolean);
}

const read = (repoRoot, rel) => readFileSync(path.join(repoRoot, rel), 'utf8');

/** path -> npm script name, for files a package.json script invokes. */
function npmScriptMap(repoRoot) {
  const out = new Map();
  const scripts = JSON.parse(read(repoRoot, 'package.json')).scripts || {};
  for (const [name, cmd] of Object.entries(scripts)) {
    for (const m of cmd.matchAll(/[\w./-]+\.(?:mjs|js|cjs|py|sh)/g)) {
      const file = m[0].replace(/^\.\//, '');
      if (!out.has(file)) out.set(file, name);
    }
  }
  return out;
}

/**
 * Files another node file imports, so a helper is not read as dead. The
 * importers include node/test/, which is not itself a subject: a derivation
 * a gate imports has a route, and reading it as `none found` would report the
 * warning state on a file the suite runs on every push. It changes exactly one
 * row today, the other four helpers imported only by tests having an npm
 * script that outranks `imported` anyway.
 */
function importedSet(repoRoot, files) {
  const imported = new Set();
  for (const rel of files) {
    if (!/\.(mjs|js|cjs)$/.test(rel)) continue;
    const src = read(repoRoot, rel);
    for (const m of src.matchAll(/from\s+['"](\.[^'"]+)['"]/g)) {
      imported.add(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
    }
  }
  return imported;
}

/** basename -> event, from the plugin's hook declaration. A script in the
 *  bundle that hooks.json never names falls through to the later rules and
 *  usually lands on `imported` (the dispatcher or another hook invokes it). */
function pluginHookEvents(repoRoot) {
  const out = new Map();
  let decl;
  try { decl = JSON.parse(read(repoRoot, 'skills/hooks/hooks.json')).hooks || {}; }
  catch { return out; }
  for (const [event, entries] of Object.entries(decl)) {
    for (const e of entries) {
      for (const h of e.hooks || []) {
        const m = (h.command || '').match(/([\w.-]+\.(?:sh|py|mjs|js))/);
        if (m) out.set(m[1], event);
      }
    }
  }
  return out;
}

/** Whether a file's source carries the one-line install that fetches the file's
 *  own path and pipes it to bash, which is how the environment settings run the
 *  setup script. Without this rule the script read as `imported`, because the
 *  environment-report hook names it to compare its text, not to run it. */
function fetchesItselfIntoBash(rel, src) {
  const own = rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp('curl\\b[^\\n]*/' + own + '(?:\\s*\\|\\s*bash\\b|\\s+&&\\s*bash\\b)').test(src);
}

/** The top-level `on:` events of a workflow, '+'-joined. Reads the two YAML
 *  shapes the platform accepts (a nested block, or `on: [a, b]`) with a line
 *  scan rather than a YAML library, which the suite deliberately does not
 *  carry. */
function workflowEvents(src) {
  const lines = src.split('\n');
  const i = lines.findIndex(l => /^(['"]?)on\1:/.test(l));
  if (i < 0) return 'unknown';
  const inline = lines[i].match(/^\S+:\s*\[([^\]]+)\]/);
  if (inline) return inline[1].split(',').map(s => s.trim()).join('+');
  const events = [];
  for (let j = i + 1; j < lines.length; j++) {
    const m = lines[j].match(/^  (\w+):/);
    if (lines[j].trim() && !lines[j].startsWith('  ') && !lines[j].startsWith('#')) break;
    if (m) events.push(m[1]);
  }
  return events.join('+') || 'unknown';
}

// ── Callers: what runs each file ────────────────────────────────────────────
//
// Comments and docstrings are stripped first, because the file that most
// often names another in a comment is the one describing it, not calling it:
// this file names a dozen it never runs.
const stripJs = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1');
const stripPy = s => s.replace(/("""|\'\'\')[\s\S]*?\1/g, '').replace(/(^|\s)#[^\n]*/g, '$1');
const stripSh = s => s.replace(/(^|\s)#(?!!)[^\n]*/g, '$1');
function codeOf(rel, src) {
  if (rel.endsWith('.py')) return stripPy(src);
  if (/\.(sh|ya?ml)$/.test(rel) || rel.startsWith('.githooks/')) return stripSh(src);
  return stripJs(src);
}
// The commit rules' commands, which the file that runs them calls.
const COMMIT_RUNNER = 'node/build/commit-rules.mjs';
const ruleCommands = (repoRoot) => parseCsv(read(repoRoot, 'docs/commit-rules.csv')).map(r => r.command);
// A command that runs a file by path, as code or a document writes it.
const RUN = /\b(?:python3?|node|bash|sh)\s+(?:-\S+\s+)*["']?\.?\/?((?:[\w.$\{\}-]+\/)*([\w.-]+\.(?:py|mjs|js|cjs|sh)))\b/g;

/**
 * path -> { callers, loadedBy }, each sorted, for every subject. See the
 * header's `callers` and `loaded_by`.
 * @param {string} repoRoot
 * @param {string[]} subjects  the harness files
 * @param {string[]} files     every tracked file
 * @param {Map<string,string>} npm  file -> npm script
 */
export function deriveCallers(repoRoot, subjects, files, npm) {
  const known = new Set(subjects);
  const callers = new Map(subjects.map(p => [p, new Set()]));
  const starts = new Map(subjects.map(p => [p, new Set()]));
  const add = (target, from, loads = false) => {
    if (!callers.has(target) || target === from) return;
    const who = from.startsWith('node/test/') ? 'node/test/' : from;
    callers.get(target).add(who);
    if (!loads) starts.get(target).add(who);
  };
  const byScript = new Map();
  for (const rel of subjects) {
    const script = npm.get(rel) || npm.get(path.posix.basename(rel));
    if (script && !byScript.has(script)) byScript.set(script, rel);
  }
  const byRun = (from, ref, base) => {
    const plain = ref.replace(/^.*?\$\{?\w+\}?\//, '');
    for (const t of subjects) {
      if (t === ref || t.endsWith('/' + plain) || (ref.includes('$') && path.posix.basename(t) === base)) add(t, from);
    }
  };
  const sources = [...subjects, ...files.filter(f => f.startsWith('node/test/') && /\.(mjs|js|cjs)$/.test(f))];
  for (const from of sources) {
    const code = codeOf(from, read(repoRoot, from));
    const dir = path.posix.dirname(from);
    for (const m of code.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)) {
      add(path.posix.normalize(path.posix.join(dir, m[1])), from, true);
    }
    // A file node preloads: the path of the variable that --import names.
    for (const [, name] of code.matchAll(/--import \$\{(\w+)\}/g)) {
      const m = code.match(new RegExp('\\b' + name + ' = [^;\\n]*[\'"]([\\w./-]+)[\'"]'));
      if (m) add(m[1], from, true);
    }
    if (from.endsWith('.py')) {
      for (const m of code.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w.]+))/gm)) {
        const mod = (m[1] || m[2]).replace(/^\.+/, '').split('.');
        for (const base of [dir, 'python']) {
          const t = path.posix.join(base, ...mod) + '.py';
          if (known.has(t)) add(t, from, true);
        }
      }
    }
    // A hyphenated name cannot be imported, so such a module is loaded by
    // path through importlib, with the file named in a string. A shell hook
    // does so inside a heredoc.
    if (/\.(py|sh)$/.test(from) && code.includes('spec_from_file_location')) {
      for (const m of code.matchAll(/['"]([\w.-]+\.py)['"]/g)) {
        // Of several files with one name, the one whose folder the caller names too.
        const named = subjects.filter(t => t.endsWith('/' + m[1]));
        for (const t of named) if (named.length === 1 || code.includes(path.posix.basename(path.posix.dirname(t)))) add(t, from, true);
      }
    }
    // A command inside a string counts: checkout-setup.mjs registers git's
    // merge driver as a quoted command, and git runs it. The cost is that a
    // message telling a reader what to run counts too (showing.py's warning
    // names npm run build:app), which adds a caller that only advises.
    for (const m of code.matchAll(RUN)) byRun(from, m[1], m[2]);
    for (const m of code.matchAll(/npm (?:run(?: -s)? ([\w:.-]+)|test\b)/g)) {
      const t = byScript.get(m[1] || 'test');
      if (t) add(t, from);
    }
    for (const m of code.matchAll(/plugin_script\s+(hooks\/[\w.-]+)/g)) add('skills/' + m[1], from);
  }
  // A commit rule's command is a call the rule runner makes.
  for (const command of ruleCommands(repoRoot)) {
    for (const m of command.matchAll(RUN)) byRun(COMMIT_RUNNER, m[1], m[2]);
    for (const m of command.matchAll(/npm run ([\w:.-]+)/g)) {
      const t = byScript.get(m[1]);
      if (t) add(t, COMMIT_RUNNER);
    }
  }
  // A package.json script that runs another through npm run.
  const scripts = JSON.parse(read(repoRoot, 'package.json')).scripts || {};
  for (const [name, cmd] of Object.entries(scripts)) {
    const from = byScript.get(name);
    for (const m of cmd.matchAll(/npm run (?:-s )?([\w:.-]+)/g)) {
      const t = byScript.get(m[1]);
      if (from && t) add(t, from);
    }
  }
  // A document that gives the command stands for a reader running it. A skill's
  // own documents may give it by the script's name and what follows, with no
  // interpreter or folder: `doc-hold.py draft <path>`.
  const skillOf = p => (layerOf(p) === 'skills' ? p.split('/')[1] : '');
  for (const doc of files.filter(f => f.endsWith('.md'))) {
    const text = read(repoRoot, doc), own = skillOf(doc);
    for (const m of text.matchAll(RUN)) if (known.has(m[1])) add(m[1], doc);
    for (const t of own ? subjects.filter(p => skillOf(p) === own) : []) {
      const name = path.posix.basename(t).replace(/[.]/g, '\\.');
      if (new RegExp('(?:^|[`\\s/])' + name + '"? +[\\w<"\\[-]', 'm').test(text)) add(t, doc);
    }
  }
  const top = (c) => (c === 'node/test/' ? c : c.split('/')[0] + '/');
  const listed = (c) => [...(c.size > MANY_CALLERS ? new Set([...c].map(top)) : c)].sort();
  return new Map([...callers].map(([p, c]) => {
    const all = listed(c), started = new Set(c.size > MANY_CALLERS ? [...starts.get(p)].map(top) : starts.get(p));
    return [p, { callers: all, loadedBy: all.filter(x => !started.has(x)) }];
  }));
}

/** The folder a file sits in. The scripts in skills' own folders share one, `skills`. */
const layerOf = (p) => (/^skills\/(?!hooks\/)/.test(p) ? 'skills' : path.posix.dirname(p));

/** What a branch writes of a row: the layer, and the role where a guide beside the script says it. */
function rowOf(repoRoot, files, p) {
  const guide = p.replace(/\.\w+$/, '-guide.csv');
  const role = files.includes(guide) && parseCsv(read(repoRoot, guide)).find(r => r.command === '*' && r.name === 'does')?.text;
  return { layer: layerOf(p), ...(role && { role }) };
}

/** The files the registry has a row for, sorted. */
export const subjectsOf = (files) => files.filter(f =>
    ((f.startsWith('node/') || f.startsWith('python/') ||
      f.startsWith('.claude/') || f.startsWith('skills/')) &&
     !f.startsWith('node/test/') &&
     CODE_EXT.some(e => f.endsWith(e))) ||
    // Git hooks are extensionless by contract; the folder is the filter.
    (f.startsWith('.githooks/') && !path.posix.basename(f).includes('.')) ||
    (f.startsWith('.github/workflows/') && /\.ya?ml$/.test(f))).sort();

/**
 * Derive the machine-visible fields for every harness file on disk.
 * @param {string} repoRoot
 * @returns {Map<string, object>} path -> derived row fields
 */
export function deriveTools(repoRoot) {
  const files = tracked(repoRoot);
  const subjects = subjectsOf(files);
  const hookEvents = pluginHookEvents(repoRoot);
  const npm = npmScriptMap(repoRoot);
  const imported = importedSet(repoRoot, [...subjects, ...files.filter(f => f.startsWith('node/test/'))]);
  const callers = deriveCallers(repoRoot, subjects, files, npm);
  const prose = files.filter(f => f.endsWith('.md')).map(f => read(repoRoot, f)).join('\n');
  const tests = files.filter(f => f.startsWith('node/test/')).map(f => read(repoRoot, f)).join('\n');

  // A subject another subject invokes by name (a shell hook calling its
  // python half, the dispatcher running the injector) has a route the node
  // import scan cannot see. The name match alone also catches a comment that
  // mentions a command-line tool, so it counts only where deriveCallers
  // found code that runs the file.
  const srcs = new Map(subjects.map(rel => [rel, read(repoRoot, rel)]));
  const commands = ruleCommands(repoRoot).join('\n');
  const bases = subjects.map(rel => path.posix.basename(rel));
  const holders = matcher(bases).within([...srcs.values()]);
  const srcPaths = [...srcs.keys()];
  const invoked = new Set();
  for (const rel of subjects) {
    const base = path.posix.basename(rel);
    if (commands.includes(base)) { invoked.add(base); continue; }
    if (holders.get(base).some(i => srcPaths[i] !== rel)) invoked.add(base);
  }
  const inProse = matcher([...subjects, ...bases]).present(prose);
  const inTests = matcher(bases).present(tests);

  const out = new Map();
  for (const rel of subjects) {
    const src = srcs.get(rel);
    const base = path.posix.basename(rel);
    const { callers: by, loadedBy } = callers.get(rel);
    let invocation;
    if (rel.startsWith('node/render/scenarios/')) invocation = 'driver';
    else if (fetchesItselfIntoBash(rel, src)) invocation = 'env:build';
    else if (rel.startsWith('.githooks/')) invocation = 'git:' + base;
    else if (rel.startsWith('.claude/hooks/session-')) invocation = 'session:SessionStart';
    else if (hookEvents.has(base)) invocation = 'hook:' + hookEvents.get(base);
    else if (rel.startsWith('.github/workflows/')) invocation = 'ci:' + workflowEvents(src);
    else if (npm.has(rel) || npm.has(base)) invocation = 'npm:' + (npm.get(rel) || npm.get(base));
    // A skill gives the command, though another script may load the file too.
    else if (layerOf(rel) === 'skills' && by.some(c => c.endsWith('.md'))) invocation = 'argv';
    // A command only the suite imports is still a command a person runs.
    else if (imported.has(rel) && !(src.startsWith('#!') && by.every(c => c === 'node/test/' || c.endsWith('.md')))) invocation = 'imported';
    else if (invoked.has(base) && by.some(c => !c.endsWith('.md') && c !== 'node/test/')) invocation = 'imported';
    else if (src.startsWith('#!')) invocation = 'argv';
    else if (loadedBy.some(c => c !== 'node/test/')) invocation = 'imported';
    else invocation = 'none found';
    out.set(rel, {
      ...rowOf(repoRoot, files, rel),
      lines: countLines(src),
      invocation,
      callers: by.join(';'),
      loaded_by: loadedBy.join(';'),
      // yes/no rather than a raw boolean, which is the estate's CSV spelling
      // (manifest-fields.required, properties.exclusive) and is declared as a
      // closed domain so the gate holds it. Letting a JS boolean stringify
      // itself was how this column came out `true` while its one reader tested
      // for 'yes', and the Harness strip read 0 named of 147 for two days.
      // Both fs spellings, because the async one is the estate's default in
      // node/build/ and the sync-only pattern reported `no` for seven files
      // that plainly write, docs-readme, pages-index and snags-index among
      // them: three of the generators whose output the derived-artifacts gate
      // exists to hold. A field claiming "writes a file" was wrong about the
      // files most depended on being right.
      emits: (/writeFileSync|\bwriteFile\(|open\([^)]*['"][wa]/.test(src) ||
              (rel.startsWith('.github/workflows/') && /^[^#\n]*\bgit push\b/m.test(src))) ? 'yes' : 'no',
      named: (inProse.has(rel) || inProse.has(base)) ? 'yes' : 'no',
      tested: inTests.has(base) ? 'yes' : 'no',
    });
  }
  return out;
}

/**
 * A MOVED FILE KEEPS ITS ROLE. Rows are keyed by path, so a move reads as one
 * row dropped and one added blank, and the authored half is lost without a
 * word: moving the plugin's hooks into skills/hooks/ on 2026-09-27 blanked nine
 * roles that way. Carry a role across when exactly one dropped row and exactly
 * one added row share a basename, and never when either side is ambiguous,
 * since a guessed role is worse than a blank one.
 * @param {Map<string, {role?: string}>} byPath  registry rows by path, mutated
 * @param {string[]} added  paths new to the registry this run
 * @param {string[]} gone   paths no longer on disk
 * A file whose own name changed shares no basename, so git's reading of the
 * staged rename (renamesIn) answers for it.
 * @param {string[]} [cells]  the columns a person wrote
 * @param {Map<string, string>} [renames]  new path -> old path
 * @returns {string[]} one "from -> to" line per carried role
 */
export function carryMovedRoles(byPath, added, gone, cells = ['role'], renames = new Map()) {
  const byBase = (list) => {
    const m = new Map();
    for (const p of list) {
      const b = path.posix.basename(p);
      m.set(b, m.has(b) ? null : p);
    }
    return m;
  };
  const goneByBase = byBase(gone), addedByBase = byBase(added);
  const carried = [];
  const pairs = new Map([...addedByBase].filter(([b, to]) => to && goneByBase.get(b)).map(([b, to]) => [to, goneByBase.get(b)]));
  for (const to of added) if (gone.includes(renames.get(to))) pairs.set(to, renames.get(to));
  for (const [to, from] of pairs) {
    const held = byPath.get(from);
    if (!cells.some(c => held?.[c])) continue;
    for (const c of cells) byPath.get(to)[c] = held[c];
    carried.push(`${from} -> ${to}`);
  }
  return carried;
}

/** The renames staged in this checkout, new path -> old path. At 90% alike,
 *  since two short scripts can look like one another. */
export function renamesIn(repoRoot) {
  const out = execFileSync('git', ['diff', '--cached', '-M90%', '--diff-filter=R', '--name-status', '-z', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).split('\0');
  const map = new Map();
  for (let i = 0; i + 2 < out.length; i += 3) map.set(out[i + 2], out[i + 1]);
  return map;
}

// ── CLI: restamp docs/harness.csv, or with --rows only keep its rows in step ─

if (isMain(import.meta.url)) {
  const file = path.join(repoRoot, 'docs', 'harness.csv');
  const rowsOnly = process.argv.includes('--rows');
  const registry = { tools: readToRewrite(file, HARNESS_COLS) };
  // The folder is in the path itself, so --rows writes it too.
  const files = tracked(repoRoot);
  const derived = rowsOnly ? new Map(subjectsOf(files).map(p => [p, rowOf(repoRoot, files, p)]))
    : deriveTools(repoRoot);

  const byPath = new Map(registry.tools.map(t => [t.path, t]));
  const added = [];
  for (const [p] of derived) {
    if (!byPath.has(p)) {
      const row = { path: p, role: '' };
      byPath.set(p, row);
      added.push(p);
    }
  }
  const gone = [...byPath.keys()].filter(p => !derived.has(p));

  const carried = carryMovedRoles(byPath, added, gone, ['role'], added.length && gone.length ? renamesIn(repoRoot) : undefined);

  const rows = [...byPath.values()].filter(t => derived.has(t.path));

  for (const t of rows) {
    const d = derived.get(t.path);
    Object.assign(t, d, rowsOnly ? {} : { lines: keepCount(t.lines, d.lines) });
  }
  rows.sort((a, b) => a.path.localeCompare(b.path));
  registry.tools = rows;

  writeFileSync(file, writeCsv(registry.tools, HARNESS_COLS));

  const layers = {};
  for (const t of rows) layers[t.layer] = (layers[t.layer] || 0) + 1;
  const named = rows.filter(t => t.named === 'yes').length;
  const tested = rows.filter(t => t.tested === 'yes').length;
  const blank = rows.filter(t => !t.role).length;
  console.log(`tools-index: ${rows.length} files (` +
              Object.entries(layers).map(([l, n]) => `${n} ${l}`).join(', ') + `); ` +
              `${named} named, ${tested} tested`);
  for (const p of added) if (!byPath.get(p).role) console.log('  added   ' + p + '  (role is blank; say what it is for)');
  for (const p of gone) console.log('  dropped ' + p);
  for (const c of carried) console.log('  carried role ' + c);
  if (blank) console.log(`  ${blank} row(s) do not say what they are for`);
}
