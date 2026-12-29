// skills/hooks/partial-fetches.py: the SessionStart hook that deletes the
// tmp_pack_* files interrupted git fetches leave. Driven as a subprocess on a
// scratch workspace, with a scratch folder standing in for /proc.
import { test } from 'node:test';
import assert from 'node:assert';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync, truncateSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/partial-fetches.py');
const HOOKS_JSON = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
const OLD = 2 * 3600, NEW = 50 * 60;

const age = (file, seconds) => { const t = Date.now() / 1000 - seconds; utimesSync(file, t, t); };

// A workspace holding one checkout, and the processes a test says are running.
function workspace(processes = [['bash']]) {
  const dir = scratch('partial-fetches-');
  const root = path.join(dir, 'ws');
  const repo = scratchRepo({ files: { 'a.md': '# A\n' }, at: path.join(root, 'one') });
  const pack = path.join(root, 'one/.git/objects/pack');
  mkdirSync(pack, { recursive: true });
  put(dir, Object.fromEntries(processes.map((words, i) => [`proc/${i + 1}/cmdline`, words.join('\0') + '\0'])));
  mkdirSync(path.join(dir, 'proc'), { recursive: true });
  const add = (name, seconds, folder = pack) => {
    const file = path.join(folder, name);
    put(folder, { [name]: 'partial' });
    age(file, seconds);
    return file;
  };
  return { dir, root, repo, pack, add };
}

const run = (w, { root = w.root, env = {}, input } = {}) => execFileSync('python3', [HOOK], {
  input: input ?? JSON.stringify({ hook_event_name: 'SessionStart', source: 'startup', cwd: root }),
  encoding: 'utf8',
  env: { ...process.env, TMPDIR: w.dir, CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_REMOTE: 'true',
    PARTIAL_FETCH_PROC: path.join(w.dir, 'proc'), PARTIAL_FETCH_WAIT: '0', ...env },
});

test('an old partial download is deleted, and one line says how many and how much', () => {
  const w = workspace();
  const files = [w.add('tmp_pack_a', OLD), w.add('tmp_pack_b', OLD)];
  truncateSync(files[0], 1.5 * 1024 ** 3);   // sparse, so it takes no disk
  age(files[0], OLD);
  assert.equal(run(w), 'Deleted 2 partial downloads left by interrupted git fetches, freeing 1.5 GB.\n');
  assert.ok(!files.some(existsSync));
  assert.equal(run(w), '', 'and a second run has nothing to say');
});

test('everything else stays: a recent partial, packs, locks, links, folders and loose objects', () => {
  const w = workspace();
  const target = w.add('tmp_pack_target', OLD, w.dir);
  const link = path.join(w.pack, 'tmp_pack_link');
  symlinkSync(target, link);
  const folder = path.join(w.pack, 'tmp_pack_folder');
  mkdirSync(folder);
  const kept = [target, link, folder, w.add('tmp_pack_inner', OLD, folder), w.add('tmp_pack_new', NEW),
    w.add('pack-1.pack', OLD), w.add('pack-1.idx', OLD), w.add('tmp_idx_a', OLD), w.add('x.lock', OLD),
    w.add('tmp_pack_loose', OLD, path.dirname(w.pack)), w.add('tmp_pack_tree', OLD, path.join(w.root, 'one'))];
  age(folder, OLD);
  assert.equal(run(w), '');
  for (const file of kept) assert.ok(existsSync(file), file + ' was deleted');
});

test('nothing is deleted while a git process that writes packs is running', () => {
  for (const words of [['git', 'fetch', '-q'], ['/usr/bin/git', '-C', '/x', 'pull'], ['git', '-c', 'gc.auto=0', 'clone', 'u'],
    ['/usr/lib/git-core/git', 'index-pack', '--stdin'], ['git', 'unpack-objects'], ['git', 'repack', '-d'],
    ['git', 'gc', '--auto'], ['git-index-pack', '--stdin']]) {
    const w = workspace([['bash'], words]);
    const file = w.add('tmp_pack_a', OLD);
    assert.equal(run(w), '');
    assert.ok(existsSync(file), words.join(' ') + ' did not hold it back');
  }
});

test('a process list that cannot be read, or is empty, deletes nothing', () => {
  const w = workspace([]);
  const file = w.add('tmp_pack_a', OLD);
  assert.equal(run(w), '');
  assert.equal(run(w, { env: { PARTIAL_FETCH_PROC: path.join(w.dir, 'absent') } }), '');
  assert.ok(existsSync(file));
});

test('other processes, and git commands that write no pack, do not hold it back', () => {
  const w = workspace([['node', 'fetch'], ['git', 'status'], ['']]);
  const file = w.add('tmp_pack_a', OLD);
  assert.match(run(w), /^Deleted 1 partial download left .* under 0\.1 GB\.\n$/);
  assert.ok(!existsSync(file));
});

test('outside a cloud container nothing happens', () => {
  const w = workspace();
  const file = w.add('tmp_pack_a', OLD);
  for (const value of ['', 'false']) assert.equal(run(w, { env: { CLAUDE_CODE_REMOTE: value } }), '');
  assert.ok(existsSync(file));
});

test('a linked worktree counts its repository once, and a session rooted in it finds the files', () => {
  const w = workspace();
  w.repo.git('worktree', 'add', '-q', '-b', 'side', path.join(w.root, 'two'));
  w.add('tmp_pack_a', OLD);
  assert.match(run(w), /^Deleted 1 partial download /);
  const file = w.add('tmp_pack_b', OLD);
  assert.match(run(w, { root: path.join(w.root, 'two') }), /^Deleted 1 partial download /);
  assert.ok(!existsSync(file));
});

test('a checkout or object folder reached through a link is left alone', () => {
  const w = workspace();
  const away = path.join(w.dir, 'away/deep/other');
  scratchRepo({ files: { 'a.md': '# A\n' }, at: away });
  symlinkSync(away, path.join(w.root, 'linked'));
  const store = path.join(w.dir, 'away/store');
  mkdirSync(path.join(w.root, 'three/.git/objects'), { recursive: true });
  mkdirSync(store);
  symlinkSync(store, path.join(w.root, 'three/.git/objects/pack'));
  const kept = [w.add('tmp_pack_a', OLD, path.join(away, '.git/objects/pack')), w.add('tmp_pack_b', OLD, store)];
  assert.equal(run(w), '');
  for (const file of kept) assert.ok(existsSync(file), file + ' was deleted');
});

test('bad input and a broken checkout never fail a session start', () => {
  const w = workspace();
  put(w.root, { 'broken/.git': 'not a pointer', 'gone/.git': 'gitdir: /nowhere/at/all' });
  const file = w.add('tmp_pack_a', OLD);
  assert.match(run(w, { input: 'not json' }), /^Deleted 1 /);
  assert.ok(!existsSync(file));
  assert.equal(run(w, { root: path.join(w.dir, 'absent') }), '');
});

test('it is registered on SessionStart for startup and resume, in its own entry', () => {
  const start = HOOKS_JSON.hooks.SessionStart.filter(e => e.hooks.some(h => h.command.includes('partial-fetches.py')));
  assert.equal(start.length, 1);
  assert.equal(start[0].hooks.length, 1);
  assert.deepEqual(start[0].matcher.split('|').sort(), ['resume', 'startup']);
  assert.equal(start[0].hooks[0].command, 'python3 "${CLAUDE_PLUGIN_ROOT}/hooks/partial-fetches.py"');
});
