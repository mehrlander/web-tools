// Every Python script that lists tracked files asks git for NUL-separated
// output (`git ls-files -z`). Without -z, git quotes and octal-escapes any path
// that is not plain ASCII, so a script receives a name that is not on disk:
// web-tools-private held fifteen such paths on 2026-10-20 (an emoji in three
// shortcut names, Danish in another), and ten of the fourteen wrappers here
// read them that way. dead-links.py also split on any whitespace, so a path
// with a space came back in pieces.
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

test('every python ls-files call passes -z', () => {
  const files = execFileSync('git', ['ls-files', 'python/*.py', 'python/**/*.py', 'skills/*.py', 'skills/**/*.py'], { cwd: repoRoot, encoding: 'utf8' })
    .split('\n').filter(Boolean);
  const offenders = [];
  for (const f of new Set(files)) {
    readFileSync(path.join(repoRoot, f), 'utf8').split('\n').forEach((line, i) => {
      if (/["']ls-files["'](?![^)]*["']-z["'])/.test(line)) offenders.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], 'these list files without -z; a non-ASCII path comes back quoted and escaped');
});

test('a path with a space or a letter outside ASCII comes back as it is on disk', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'ls-files-z-'));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('GIT_')));
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@e.st', ...args], { env, encoding: 'utf8' });
  const ask = (script, call) => JSON.parse(execFileSync('python3', ['-c', `
import importlib.util, json, pathlib, sys
spec = importlib.util.spec_from_file_location('m', sys.argv[1])
m = importlib.util.module_from_spec(spec); sys.modules['m'] = m; spec.loader.exec_module(m)
root = sys.argv[2]
print(json.dumps(sorted(${call})))`, path.join(repoRoot, script), root], { env, encoding: 'utf8' }));
  try {
    git('init', '-q', '-b', 'main');
    mkdirSync(path.join(root, 'docs'));
    const names = ['docs/M\u00f8de.md', 'docs/two words.md'];
    for (const n of names) writeFileSync(path.join(root, n), 'one\n');
    git('add', '-A');
    git('commit', '-qm', 'seed');
    assert.deepEqual(ask('skills/concept-index/vocab.py', 'm.repo_files(pathlib.Path(root))'), names);
    for (const n of names) writeFileSync(path.join(root, n), 'two\n');
    writeFileSync(path.join(root, 'docs/new note.md'), 'x\n');
    assert.deepEqual(ask('skills/hooks/held-edits.py', 'm.changed(root)'), [...names, 'docs/new note.md'].sort());
  } finally { rmSync(root, { recursive: true, force: true }); }
});
