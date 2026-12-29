// Every script that reads file names from git asks for NUL-separated output
// (`-z`). Without it git quotes and octal-escapes any path that is not plain
// ASCII or that holds a quote, a tab or a backslash, so a script receives a
// name that is not on disk: web-tools-private held fifteen such paths on
// 2026-10-20 (an emoji in three shortcut names, Danish in another), and ten of
// the fourteen Python wrappers here read them that way. dead-links.py also
// split on any whitespace, so a path with a space came back in pieces.
// `core.quotePath=false` is only half of it: a quote or a backslash in a name
// is escaped either way.
//
// The scripts stay self-contained rather than sharing a helper: the portable
// ones are fetched one file at a time into another repo's .web-tools-scripts/,
// where a sibling import would not resolve. So the rule is checked here, in
// each file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));

// The argument list around each quoted option that makes git print paths: the
// nearest bracket or parenthesis enclosing it. `git status` is not here, since
// most of its callers ask only whether the output is empty.
const LISTS = /(["'])(?:ls-files|ls-tree|--name-only|--name-status|--numstat)\1/g;
function withoutZ(src) {
  const lines = [];
  for (const { index } of src.matchAll(LISTS)) {
    let a = index, b = index, depth = 0;
    while (--a >= 0) {
      if (')]}'.includes(src[a])) depth++;
      else if ('([{'.includes(src[a]) && depth-- === 0) break;
    }
    for (depth = 0; ++b < src.length;) {
      if ('([{'.includes(src[b])) depth++;
      else if (')]}'.includes(src[b]) && depth-- === 0) break;
    }
    if (!/["']-r?z["']/.test(src.slice(a, b))) lines.push(src.slice(0, index).split('\n').length);
  }
  return [...new Set(lines)];
}

test('every script that lists paths from git passes -z', () => {
  // Tests and desktop checks are left out: they build their own trees, and
  // their fakes compare against these option names.
  const files = execFileSync('git', ['ls-files', '-z', '*.py', '*.mjs', '*.js', ':!node/test', ':!desktop/Checks', ':!dist'],
    { cwd: repoRoot, encoding: 'utf8' }).split('\0').filter(Boolean);
  assert.ok(files.length > 100, 'the listing found the scripts');
  const offenders = files.flatMap(f => withoutZ(readFileSync(path.join(repoRoot, f), 'utf8')).map(n => `${f}:${n}`));
  assert.deepEqual(offenders, [], 'these read file names without -z; a non-ASCII path comes back quoted and escaped');
});

test('the check finds a reader without -z on one line or several, and passes one with it', () => {
  assert.deepEqual(withoutZ(`git(repo, 'diff', '--name-only', a + f(b))`), [1]);
  assert.deepEqual(withoutZ(`run(["git", "log",\n     "--name-status", x], text=True)  # "-z"`), [2]);
  assert.deepEqual(withoutZ(`run(["git", "log",\n     "--name-status",\n     "-z", x])`), []);
  assert.deepEqual(withoutZ(`git(r, 'ls-tree', '-rz', ref)`), []);
  assert.deepEqual(withoutZ('// a comment on `git diff --name-only`'), []);
});

// A repository whose names hold a space, a quote, and letters outside ASCII.
const NAMES = ['docs/M\u00f8de.md', 'docs/a "quoted" name.md', 'docs/two words.md'];
function fixture(fn) {
  const root = mkdtempSync(path.join(tmpdir(), 'ls-files-z-'));
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@e.st', ...args], { env: ENV, encoding: 'utf8' });
  // A script's own function, called on the fixture. `m` is the module.
  const ask = (script, call, setup = '') => JSON.parse(execFileSync('python3', ['-c', `
import importlib.util, json, os, pathlib, sys
script = sys.argv[1]; sys.path.insert(0, os.path.dirname(script))
spec = importlib.util.spec_from_file_location('m', script)
m = importlib.util.module_from_spec(spec); sys.modules['m'] = m; spec.loader.exec_module(m)
root = sys.argv[2]
${setup}
print(json.dumps(${call}))`, path.join(repoRoot, script), root], { env: ENV, encoding: 'utf8' }));
  const write = (name, text) => { mkdirSync(path.dirname(path.join(root, name)), { recursive: true }); writeFileSync(path.join(root, name), text); };
  try {
    git('init', '-q', '-b', 'main');
    write('seed.txt', 'seed\n');
    git('add', '-A'); git('commit', '-qm', 'seed');
    fn({ root, git, ask, write });
  } finally { rmSync(root, { recursive: true, force: true }); }
}

test('a path with a space or a letter outside ASCII comes back as it is on disk', () => fixture(({ git, ask, write }) => {
  for (const n of NAMES) write(n, 'one\n');
  git('add', '-A'); git('commit', '-qm', 'names');
  assert.deepEqual(ask('skills/concept-index/vocab.py', 'sorted(m.repo_files(pathlib.Path(root)))'), [...NAMES, 'seed.txt'].sort());
  for (const n of NAMES) write(n, 'two\n');
  write('docs/new note.md', 'x\n');
  assert.deepEqual(ask('skills/hooks/held-edits.py', 'sorted(m.changed(root))'), [...NAMES, 'docs/new note.md'].sort());
}));

test('the readers of a branch\'s changes name such a path as it is on disk', () => fixture(({ root, git, ask, write }) => {
  const showing = 'm.ROOT = pathlib.Path(root)';
  git('checkout', '-qb', 'work');
  for (const n of NAMES) write(n, n + ' one\n');
  assert.deepEqual(ask('python/showing.py', 'm.uncommitted()', showing), ['docs/']);
  git('add', '-A');
  assert.deepEqual(ask('python/showing.py', 'sorted(m.uncommitted())', showing), NAMES);
  assert.deepEqual(ask('python/vendored-copies.py', '[m.main(["", "--staged"])]',
    `m.ROOT = pathlib.Path(root); m.copies = lambda: {${JSON.stringify(NAMES[0])}}; m.print = lambda *a: None`), [1]);
  git('commit', '-qm', 'names');
  assert.deepEqual(ask('python/showing.py', 'sorted(m.changed("main", "work"))', showing), NAMES);
  assert.deepEqual(ask('python/stranded-triage.py', 'sorted((r["path"], r["verdict"]) for r in m.triage(root, "work", "main")[0])'),
    NAMES.map(n => [n, 'stranded']));
  assert.deepEqual(ask('skills/in-flight/in-flight.py', 'm.content_signal(root, "main", "work")["unlanded"]',
    'g = m.must; m.must = lambda r, *a: g(r, *(x.replace("origin/", "") for x in a))'), NAMES);
  assert.deepEqual(ask('skills/hooks/doc-route.py',
    'sorted(m.name_status(m.git(root, "diff", "--name-status", "-z", "main", "work")))'), NAMES.map(n => ['A', n]));

  // A rename is one entry with two paths.
  git('mv', NAMES[0], 'docs/N\u00f8 two.md');
  assert.deepEqual(ask('python/showing.py', 'm.uncommitted()', showing), ['docs/N\u00f8 two.md']);
  assert.deepEqual(ask('python/annotate/anchors.py', 'm.staged(root)'), { [NAMES[0]]: 'R docs/N\u00f8 two.md' });
  git('commit', '-qm', 'rename');
  const repo = ask('python/doc-reads.py', '(lambda r: [r.alias, sorted(r.ever)])(m.Repo("o/r", root, "work"))');
  assert.deepEqual(repo, [{ [NAMES[0]]: 'docs/N\u00f8 two.md' }, [...NAMES, 'docs/N\u00f8 two.md'].sort()]);
}));
