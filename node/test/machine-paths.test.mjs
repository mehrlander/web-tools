// skills/hooks/machine-paths.py — the machine-path gate, which refuses a commit
// whose added lines name a path into one machine's user folder, and which the
// suite runs over the whole tree so a commit that skipped the hook still fails.
//
// Like the consent gate beside it, a wrong refusal is the expensive answer: it
// teaches a session --no-verify. So the cases below hold the lines that must
// pass as firmly as the lines that must not: the cloud sandbox's /home/user/,
// a placeholder, a repository path inside a URL, the two exempt folders, and a
// line that carries the marker. Each staged case is a throwaway repository,
// because the gate reads the staged diff, not the working tree.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratch, scratchRepo } from './scratch-git.mjs';

const GATE = join(repoRoot, 'skills/hooks/machine-paths.py');

const gate = (mode, cwd) => {
  const r = spawnSync('python3', [GATE, mode], { cwd, encoding: 'utf8' });
  return { mode, status: r.status, err: r.stderr.trim() };
};

/** Stage `files` ({ path: body }) in a fresh repository and run the gate on them, as the hook does and over the tree. */
function staged(files) {
  const repo = scratchRepo();
  repo.put(files);
  repo.git('add', '-A');
  return [gate('--staged', repo.dir), gate('--tree', repo.dir)];
}

test('no tracked file names a path into one machine\'s user folder', () => {
  const r = gate('--tree', repoRoot);
  assert.equal(r.status, 0, r.err);
});

test('a path into a user folder is refused, in code and prose alike, naming the file and line', () => {
  for (const [rel, body, kind] of [
    ['node/render/crop.mjs', "const dir = 'C:/Users/someone/.gemini/x';\n", 'a Windows user folder'], // machine-path-ok
    ['tools/run.ps1', 'Set-Location C:\\Users\\someone\\Code\n', 'a Windows user folder'], // machine-path-ok
    ['notes.md', 'Saved under /Users/someone/Desktop/out.png\n', 'a macOS user folder'], // machine-path-ok
    ['research/probe-2026/notes.md', 'Saved under /Users/someone/Desktop/out.png\n', 'a macOS user folder'], // machine-path-ok
    ['tools/lower.ps1', 'cd c:/users/someone/x/f\n', 'a Windows user folder'], // machine-path-ok
    ['data/rows.csv', 'a,/home/someone/data.csv\n', 'a Linux home folder'], // machine-path-ok
    ['x.py', "ART = 'antigravity/brain/26c2bc15'\n", 'an Antigravity conversation folder'], // machine-path-ok
  ]) {
    for (const r of staged({ [rel]: body })) {
      assert.equal(r.status, 1, r.mode + ' ' + rel);
      assert.match(r.err, new RegExp(rel.replace(/[.\\]/g, '\\$&') + ':1  ' + kind), r.mode + ' ' + rel);
    }
  }
});

test('the cloud sandbox, a placeholder, a URL, the exempt folders and a marked line pass', () => {
  for (const [rel, body] of Object.entries({
    'node/render/out.mjs': "const out = '/home/user/web-tools/shot.png';\n",
    'tracker/task.md': 'nssm install Ollama "C:\\Users\\<user>\\AppData\\ollama.exe"\n',
    'node/fetch.mjs': "fetch('https://api.github.com/repos/mehrlander/home/contents/x')\n",
    'docs/environment/laptop.md': 'Clones live under `C:\\Users\\someone\\Code\\gh\\`.\n', // machine-path-ok
    'research/probe-2026/source/notes.md': 'Read /Users/someone/Downloads/report.pdf\n', // machine-path-ok
    'node/test/x.test.mjs': "rowOf({ path: 'C:\\\\Users\\\\me\\\\F.psm1' }); // machine-path-ok\n",
  })) {
    for (const r of staged({ [rel]: body })) assert.equal(r.status, 0, r.mode + ' ' + rel + ': ' + r.err);
  }
});

test('only the lines a commit adds are read, so an existing line never blocks an unrelated commit', () => {
  const old = "const dir = 'C:/Users/someone/x/';\n"; // machine-path-ok
  const repo = scratchRepo({ files: { 'old.mjs': old } });
  repo.put({ 'old.mjs': old + 'const more = 1;\n' });
  repo.git('add', '-A');
  const r = gate('--staged', repo.dir);
  assert.equal(r.status, 0, r.err);
});

test('a file is read whatever its name and the person\'s settings for a diff', () => {
  const body = 'Saved under /Users/someone/Desktop/out.png\n'; // machine-path-ok
  for (const name of ['caf\u00e9.md', 'two words.md', 'a"quote.md']) {
    for (const r of staged({ [name]: body })) assert.equal(r.status, 1, r.mode + ' ' + name);
  }
  for (const setting of ['diff.noprefix', 'diff.mnemonicPrefix']) {
    const repo = scratchRepo();
    repo.git('config', setting, 'true');
    repo.put({ 'p.md': '++ b/other\n' + body });
    repo.git('add', '-A');
    const r = gate('--staged', repo.dir);
    assert.equal(r.status, 1, setting);
    assert.match(r.err, /\n  p\.md:2  a macOS user folder/);
  }
});

test('a git that fails is not a clean check', () => {
  for (const mode of ['--staged', '--tree']) {
    const r = gate(mode, scratch('no-repo-'));
    assert.equal(r.status, 2, mode);
    assert.match(r.err, /^machine-paths: nothing was checked: git rev-parse: fatal: not a git repository/);
  }
});
