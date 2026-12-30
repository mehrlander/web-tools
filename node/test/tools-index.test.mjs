// node/build/tools-index.mjs, the builder of docs/harness.csv: the two parts
// of it that a drift check cannot see. The derived-artifacts gate proves the
// registry matches what the builder writes; it cannot prove the builder writes
// the right route for the setup script, or that a moved file keeps its role,
// since a registry that lost both would still match its own builder.

import test from 'node:test';
import assert from 'node:assert/strict';
import { deriveTools, carryMovedRoles } from '../build/tools-index.mjs';
import { repoRoot } from '../repo-root.mjs';
import { scratchRepo } from './scratch-git.mjs';

test('the environment setup script, and nothing else, routes as env:build', () => {
  const derived = deriveTools(repoRoot);
  const env = [...derived].filter(([, d]) => d.invocation === 'env:build').map(([p]) => p);
  assert.deepEqual(env, ['.claude/environment-setup.sh']);
});

test('a role follows a move when exactly one dropped and one added path share a basename', () => {
  const byPath = new Map([
    ['.claude/skills/hooks/guard.sh', { role: 'refuses the thing' }],
    ['skills/hooks/guard.sh', { role: '' }],
  ]);
  const carried = carryMovedRoles(byPath, ['skills/hooks/guard.sh'], ['.claude/skills/hooks/guard.sh']);
  assert.deepEqual(carried, ['.claude/skills/hooks/guard.sh -> skills/hooks/guard.sh']);
  assert.equal(byPath.get('skills/hooks/guard.sh').role, 'refuses the thing');
});

test('a role follows each file of a folder move', () => {
  const byPath = new Map([
    ['old/a.sh', { role: 'R-a' }], ['old/b.sh', { role: 'R-b' }],
    ['new/a.sh', { role: '' }], ['new/b.sh', { role: '' }],
  ]);
  const carried = carryMovedRoles(byPath, ['new/a.sh', 'new/b.sh'], ['old/a.sh', 'old/b.sh']);
  assert.deepEqual(carried, ['old/a.sh -> new/a.sh', 'old/b.sh -> new/b.sh']);
  assert.equal(byPath.get('new/a.sh').role, 'R-a');
  assert.equal(byPath.get('new/b.sh').role, 'R-b');
});

test('a role is not guessed when either side of a move is ambiguous', () => {
  const byPath = new Map([
    ['old/run.sh', { role: 'the old one' }],
    ['a/run.sh', { role: '' }],
    ['b/run.sh', { role: '' }],
    ['old/blank.sh', { role: '' }],
    ['new/blank.sh', { role: '' }],
    ['old/a/go.sh', { role: 'one' }],
    ['old/b/go.sh', { role: 'another' }],
    ['new/go.sh', { role: '' }],
  ]);
  const carried = carryMovedRoles(byPath,
    ['a/run.sh', 'b/run.sh', 'new/blank.sh', 'new/go.sh'], ['old/run.sh', 'old/blank.sh', 'old/a/go.sh', 'old/b/go.sh']);
  assert.deepEqual(carried, []);
  assert.equal(byPath.get('a/run.sh').role, '');
  assert.equal(byPath.get('b/run.sh').role, '');
  assert.equal(byPath.get('new/go.sh').role, '');
});

test('callers are what runs a file, never a mention of it', () => {
  const { dir } = scratchRepo({ files: {
    'package.json': { scripts: { 'build:app': 'node node/build/build-app.mjs', setup: 'node node/setup.mjs' } },
    'docs/commit-rules.csv': 'rule,command\napp,npm run build:app\n',
    'docs/links.md': 'Check it with `python3 python/links.py x`. node/argv.mjs reads a branch.\n',
    '.githooks/commit-msg': 'plugin_script hooks/consent.py "$1"\n',
    '.githooks/pre-commit': '# node node/argv.mjs would do it too\nnode node/build/commit-rules.mjs\n',
    '.claude/hooks/session-start.sh': 'npm run setup\n',
    '.github/workflows/tasks.yml': 'on:\n  push:\njobs:\n  t:\n    steps:\n      - run: python3 python/tasks.py\n',
    'skills/hooks/consent.py': '', 'python/tasks.py': '', 'python/links.py': '', 'python/look-link.py': '',
    // own way: this is a fixture's text, a loader the index has to see
    'python/showing.py': "importlib.util.spec_from_file_location('look', HERE + 'look-link.py')\n",
    'node/build/build-app.mjs': '', 'node/build/commit-rules.mjs': '', 'node/setup.mjs': '', 'node/render/cdn.mjs': 'export const a = 1;\n',
    'node/argv.mjs': '#!/usr/bin/env node\n// node node/argv.mjs <branch>\nconsole.log(process.argv[2]);\n',
    'node/test/a.test.mjs': "// import '../argv.mjs' would run it\nimport { a } from '../render/cdn.mjs';\n",
  } });
  const rows = deriveTools(dir);
  const callers = Object.fromEntries([...rows].map(([p, d]) => [p, d.callers]).filter(([, c]) => c));
  assert.deepEqual(callers, {
    'skills/hooks/consent.py': '.githooks/commit-msg',            // the hooks' plugin_script
    'node/build/build-app.mjs': 'node/build/commit-rules.mjs',    // npm run in a commit rule
    'node/build/commit-rules.mjs': '.githooks/pre-commit',        // the commit hook runs the rule runner
    'node/setup.mjs': '.claude/hooks/session-start.sh',           // npm run in a session script
    'python/tasks.py': '.github/workflows/tasks.yml',             // python3 <path> in a workflow
    'node/render/cdn.mjs': 'node/test/',                          // an import from the suite
    'python/links.py': 'docs/links.md',                           // a document that gives the command
    'python/look-link.py': 'python/showing.py',                   // a module loaded by path through importlib
  });
  assert.equal(rows.get('node/argv.mjs').invocation, 'argv', 'a comment naming a command-line tool does not make it imported');
});

test('a script a package.json command loads by ./ path, a preloaded file and a shell hook\'s engine all have a route', () => {
  const { dir } = scratchRepo({ files: {
    'package.json': { scripts: { slow: 'node --require ./node/testing/slow.cjs x' } },
    'docs/commit-rules.csv': 'rule,command\n',
    'node/testing/slow.cjs': '', 'node/testing/block.mjs': '',
    'node/testing/browser.mjs': "const preload = path.join(root, 'node/testing/block.mjs');\nenv.X = `--import ${preload}`;\n",
    // own way: a fixture's text, a loader the index has to see
    'skills/hooks/guard.sh': 'python3 - <<PY\nimportlib.util.spec_from_file_location("e", "engine.py")\nPY\n', 'skills/hooks/engine.py': '',
    'node/seed.mjs': '#!/usr/bin/env node\n', 'node/test/s.test.mjs': "import '../seed.mjs';\nimport { a } from '../seed.mjs';\n",
  } });
  const rows = deriveTools(dir);
  assert.equal(rows.get('node/testing/slow.cjs').invocation, 'npm:slow');
  assert.equal(rows.get('node/testing/block.mjs').callers, 'node/testing/browser.mjs');
  assert.equal(rows.get('skills/hooks/engine.py').loaded_by, 'skills/hooks/guard.sh');
  assert.equal(rows.get('node/seed.mjs').invocation, 'argv', 'a test importing a command does not hide how it is run');
});

test('a script in a skill has a row: its skill gives the command by name, and its guide says what it does', () => {
  const { dir } = scratchRepo({ files: {
    'package.json': { scripts: {} }, 'docs/commit-rules.csv': 'rule,command\n', 'docs/harness.csv': 'path,role\nskills/a/old.py,what a person wrote\n',
    'skills/a/SKILL.md': 'Run `hold.py draft <path>`, which `lib.py` helps.\n', 'skills/b/SKILL.md': '`hold.py list` is another skill\'s.\n',
    'skills/a/hold.py': '#!/usr/bin/env python3\nimport lib\n', 'skills/a/old.py': 'import hold\n', 'skills/a/lib.py': '',
    'skills/a/hold-guide.csv': 'command,name,required,text\n*,does,,Holds a change.\ndraft,does,,Writes a draft.\n',
  } });
  const rows = deriveTools(dir), of = (p) => { const r = rows.get('skills/a/' + p + '.py'); return [r.layer, r.invocation, r.callers]; };
  assert.deepEqual(of('hold'), ['skills', 'argv', 'skills/a/SKILL.md;skills/a/old.py'], 'run by hand, though another script loads it');
  assert.deepEqual(of('lib'), ['skills', 'imported', 'skills/a/hold.py'], 'a name with nothing after it is no command');
  assert.deepEqual(['hold', 'old', 'lib'].map((p) => rows.get('skills/a/' + p + '.py').role), ['Holds a change.', undefined, undefined]);
});
