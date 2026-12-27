// node/test/blobless-store-writes.test.mjs
// Scripts that commit to a store's main by git plumbing (a private index,
// write-tree, commit-tree, push) must not download the store's other blobs.
// In a --filter=blob:none clone, a bare `git write-tree` checks every blob in
// the tree and fetches each one the clone lacks; `--missing-ok` skips that
// check. The first test drives skills/notes/note.py against a blobless clone
// and looks for an untouched blob in the local object store; the second holds
// every write-tree call in skills/ and python/ to the flag.
//
// The same scripts must store LF whatever machine runs them. The third test
// runs each writer that starts from a Python string, with subprocess.run
// standing in for a Windows text pipe, which writes CRLF for each LF.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const NOTE = path.join(repoRoot, 'skills', 'notes', 'note.py');
const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t',
  GIT_CONFIG_GLOBAL: '/dev/null',
};
const git = (cwd, ...args) => execFileSync('git', ['-c', 'gc.auto=0', ...args], { cwd, env: ENV, encoding: 'utf8' });
const localObjects = (repo) => new Set(
  git(repo, 'cat-file', '--batch-all-objects', '--batch-check=%(objectname)').trim().split('\n'));

test('note.py add in a blobless clone fetches no blob but the notes file', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'blobless-'));
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  const origin = path.join(tmp, 'origin.git');
  git(origin, 'config', 'uploadpack.allowFilter', 'true');
  git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
  git(tmp, 'clone', '-q', 'origin.git', 'seed');
  const seed = path.join(tmp, 'seed');
  writeFileSync(path.join(seed, '.web-tools.json'), '{"notes": "notes"}\n');
  execFileSync('mkdir', ['-p', path.join(seed, 'notes'), path.join(seed, 'other')]);
  writeFileSync(path.join(seed, 'notes', 'notes.jsonl'), '{"id":"n0"}\n');
  writeFileSync(path.join(seed, 'other', 'untouched.txt'), 'a blob the append has no use for\n');
  git(seed, 'add', '.');
  git(seed, 'commit', '-qm', 'seed');
  git(seed, 'push', '-q', 'origin', 'main');
  const untouched = git(seed, 'rev-parse', 'HEAD:other/untouched.txt').trim();

  git(tmp, 'clone', '-q', '--depth', '1', '--filter=blob:none', '--no-checkout',
    `file://${origin}`, 'store');
  const store = path.join(tmp, 'store');
  assert.equal(localObjects(store).has(untouched), false, 'the clone starts without the blob');

  const r = spawnSync('python3', [NOTE, '--store', path.join(store, 'notes'),
    'add', 'owner/repo', 'Blobless append.', '--author', 'claude/x'], { env: ENV, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);

  git(seed, 'fetch', '-q', 'origin');
  const lines = git(seed, 'show', 'origin/main:notes/notes.jsonl').trim().split('\n');
  assert.equal(lines.length, 2, 'the note landed on main');
  assert.equal(git(seed, 'rev-parse', 'origin/main:other/untouched.txt').trim(), untouched);
  assert.equal(localObjects(store).has(untouched), false, 'the append did not fetch an unrelated blob');
});

test('every write-tree in skills/ and python/ passes --missing-ok', () => {
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === '__pycache__' || name === 'node_modules') continue;
      const p = path.join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else if (p.endsWith('.py')) files.push(p);
    }
  };
  walk(path.join(repoRoot, 'skills'));
  walk(path.join(repoRoot, 'python'));
  const bare = [];
  for (const f of files) {
    readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/["']write-tree["']/.test(line) && !line.includes('--missing-ok')) {
        bare.push(`${path.relative(repoRoot, f)}:${i + 1}`);
      }
    });
  }
  assert.deepEqual(bare, [], 'a bare write-tree fetches every missing blob in a blobless clone');
});

test('the store writers commit LF when a text pipe writes CRLF, as it does on Windows', () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'store-lf-'));
  git(tmp, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
  git(tmp, 'clone', '-q', 'origin.git', 'store');
  const store = path.join(tmp, 'store');
  mkdirSync(path.join(store, 'lists'));
  writeFileSync(path.join(store, '.web-tools.json'), '{\n  "a": 1\n}\n');
  writeFileSync(path.join(store, 'lists', 'finds.json'), '{\n  "items": []\n}\n');
  git(store, 'add', '.');
  git(store, 'commit', '-qm', 'seed');
  git(store, 'push', '-q', 'origin', 'main');

  const r = spawnSync('python3', ['-c', `
import importlib.util, subprocess, sys
real = subprocess.run
def windows(cmd, *a, **kw):
    if not isinstance(kw.get('input'), str):
        return real(cmd, *a, **kw)
    kw = {k: v for k, v in kw.items() if k not in ('text', 'encoding')}
    done = real(cmd, *a, **{**kw, 'input': kw['input'].replace('\\n', '\\r\\n').encode('utf-8')})
    done.stdout, done.stderr = done.stdout.decode('utf-8'), done.stderr.decode('utf-8')
    return done
subprocess.run = windows
root, store = sys.argv[1:]
def load(rel):
    spec = importlib.util.spec_from_file_location('m', root + '/' + rel)
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m
load('skills/notes/note.py').append(store, 'notes', {'about': 'owner/repo', 'text': 'é'})
load('skills/find-session/finds.py').write(store, lambda doc: doc['items'].append({'id': 'f-é'}), 'find')
load('skills/notes/store_main.py').main_of(store, 'board.py').save(lambda: {'lists/board.json': '{\\n  "é": 1\\n}\\n'}, 'board')
load('python/look-link.py').push(store, 'looks/x.json', '{\\n  "é": 1\\n}\\n', 'look')
load('skills/hooks/standing-pass.py').publish(store + '/../origin.git', {}, lambda text: text.replace('1', '2'), 'pass')
`, repoRoot, store], { env: ENV, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);

  git(store, 'fetch', '-q', 'origin');
  const paths = git(store, 'ls-tree', '-r', '-z', '--name-only', 'origin/main').split('\0').filter(Boolean);
  assert.deepEqual(paths, ['.web-tools.json', 'lists/board.json', 'lists/finds.json', 'looks/x.json', 'notes/notes.jsonl']);
  assert.deepEqual(paths.filter((p) => git(store, 'show', `origin/main:${p}`).includes('\r')), [], 'stored with CRLF');
  assert.equal(git(store, 'rev-list', '--count', 'origin/main').trim(), '6', 'each writer committed once');
});
