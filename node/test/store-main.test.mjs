// skills/notes/store_main.py, through the three scripts that save with it:
// note.py, board.py and finds.py keep their files on main of a store that many
// sessions write to at once. A git that fails on cue stands in for a dropped
// connection, a refusal, a lost answer and another writer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, gitWith, put, scratch, scratchRepo } from './scratch-git.mjs';

const NOTE = { id: 'n1', at: '2026-12-01T00:00:00Z', author: 'claude/a', about: 'acme/x', text: 'First.' };
const FILES = { '.web-tools.json': { notes: 'notes' }, 'notes/notes.jsonl': JSON.stringify(NOTE) + '\n',
  'lists/board.json': { title: 'Board', items: [{ id: 'b1', title: 'A post', author: { persona: 'P' }, created_at: '2026-12-01T00:00:00Z' }] },
  'lists/finds.json': { title: 'Finds', items: [{ id: 'f-old', n: 1, text: 'Old', hits: [] }] } };
const makeStore = (files = {}) => scratchRepo({ origin: true, at: path.join(scratch('store-'), 'acme/board'), files: { ...FILES, ...files } });
const SAVES = {
  'note.py': ['notes/note.py', ['add', 'acme/x', 'Second.', '--author', 'claude/a'], 'notes/notes.jsonl', (t) => t.trim().split('\n').length],
  'board.py': ['notes/board.py', ['post', 'Another post', '--persona', 'P'], 'lists/board.json', (t) => JSON.parse(t).items.length],
  'finds.py': ['find-session/finds.py', ['add', 'New', '--ask', 'Which?'], 'lists/finds.json', (t) => JSON.parse(t).items.length],
};
const run = (store, script, args, env = GIT_ENV) => spawnSync('python3', [path.join(repoRoot, 'skills', script), ...args],
  { cwd: store.dir, encoding: 'utf8', env: { ...env, CLAUDE_PROJECT_DIR: store.dir, WEB_TOOLS_BOARD_REPO: 'acme/board' } });
const onMain = (store, file) => git(store.origin, 'show', 'main:' + file);
const count = (store) => Number(git(store.origin, 'rev-list', '--count', 'main'));

for (const [name, [script, args, file, held]] of Object.entries(SAVES)) {
  test(`${name}: a file that could not be read is not saved over`, () => {
    const store = makeStore();
    const r = run(store, script, args, gitWith(`case "$*" in *" show origin/main:${file}"*) echo "fatal: could not fetch" >&2; exit 128;; esac`));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, new RegExp(`^${name.replace('.', '\\.')}: git show failed: fatal: could not fetch`));
    assert.equal(held(onMain(store, file)), 1);
  });

  test(`${name}: a refused push stops at once with git's own words`, () => {
    const store = makeStore(), tries = path.join(scratch('tries-'), 'n');
    const r = run(store, script, args, gitWith(`case " $* " in *" push "*) echo x >> '${tries}'; echo "remote: Permission denied. The requested URL returned error: 403" >&2; exit 128;; esac`));
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /nothing was written: remote: Permission denied\. The requested URL returned error: 403/);
    assert.equal(readFileSync(tries, 'utf8'), 'x\n');
  });

  test(`${name}: a save that landed with its answer lost is not made twice`, () => {
    const store = makeStore(), once = path.join(scratch('once-'), 'x');
    const r = run(store, script, args, gitWith(`case " $* " in *" push "*) if [ ! -e '${once}' ]; then touch '${once}'; "$GIT" "$@"; echo "fatal: the remote end hung up unexpectedly" >&2; exit 128; fi;; esac`));
    assert.equal(r.status, 0, r.stderr);
    assert.ok(existsSync(once));
    assert.equal(held(onMain(store, file)), 2);
    assert.equal(count(store), 2);
  });

  test(`${name}: another writer's save on the same file stays when it lands first`, () => {
    const store = makeStore(), once = path.join(scratch('once-'), 'x');
    const other = path.join(scratch('other-'), 'store');
    git(store.dir, 'clone', '-q', store.origin, other);
    const more = { 'notes/notes.jsonl': JSON.stringify(NOTE) + '\n' + JSON.stringify({ ...NOTE, id: 'n2' }) + '\n',
      'lists/board.json': { ...FILES['lists/board.json'], items: [...FILES['lists/board.json'].items, { id: 'b2', title: 'Theirs' }] },
      'lists/finds.json': { title: 'Finds', items: [{ id: 'f-theirs', n: 2, text: 'Theirs', hits: [] }, ...FILES['lists/finds.json'].items] } };
    put(other, more); git(other, 'commit', '-qam', 'theirs');
    const r = run(store, script, args, gitWith(`case " $* " in *" push "*) if [ ! -e '${once}' ]; then touch '${once}'; "$GIT" -C '${other}' push -q origin HEAD:main; fi;; esac`));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(held(onMain(store, file)), 3);
  });

  test(`${name}: a shallow checkout keeps its history, and its branch its place on main`, () => {
    const store = makeStore();
    for (let i = 0; i < 6; i++) store.commit('more ' + i, { 'a.md': i + '\n' });
    store.git('push', '-q', 'origin', 'main');
    const at = path.join(scratch('shallow-'), 'acme/board');
    git(store.dir, 'clone', '-q', '--depth=5', 'file://' + store.origin, at);
    git(at, 'checkout', '-q', '-b', 'work', 'HEAD~2');
    const before = git(at, 'rev-list', '--count', 'origin/main');
    const r = run({ dir: at }, script, args);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(git(at, 'rev-list', '--count', 'origin/main'), before);
    assert.ok(git(at, 'merge-base', 'work', 'origin/main'));
    assert.equal(held(onMain(store, file)), 2);
  });
}

test('the first note, and the first post, of a store that has none can be written', () => {
  const store = makeStore();
  store.commit('empty', { 'notes/notes.jsonl': null, 'lists/board.json': null });
  store.git('push', '-q', 'origin', 'main');
  assert.equal(run(store, 'notes/note.py', ['list']).stdout, '');
  assert.equal(run(store, 'notes/board.py', ['show']).stdout, 'The board is empty.\n');
  for (const s of ['note.py', 'board.py']) {
    const [script, args, file, held] = SAVES[s], r = run(store, script, args);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(held(onMain(store, file)), 1);
  }
});

test('a board that does not parse is said to be unreadable, and no post replaces it', () => {
  const broken = '<<<<<<< ours\n{"items": []}\n';
  const store = makeStore({ 'lists/board.json': broken });
  for (const args of [['show'], SAVES['board.py'][1]]) {
    const r = run(store, 'notes/board.py', args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /^board\.py: the board could not be read/);
    assert.equal(r.stdout, '');
  }
  assert.equal(onMain(store, 'lists/board.json'), broken.trim());
});

test('a retired post and its reason are one save', () => {
  const store = makeStore();
  const r = run(store, 'notes/board.py', ['retire', 'b1', '--reason', 'Done.', '--persona', 'P']);
  assert.equal(r.stdout, 'retired b1\n', r.stderr);
  assert.equal(count(store), 2);
  assert.equal(JSON.parse(onMain(store, 'lists/board.json')).items[0].done, true);
  assert.match(onMain(store, 'notes/notes.jsonl'), /Retired: Done\./);
});

test('a note holding a Unicode line separator is read back whole', () => {
  const store = makeStore(), text = 'One\u2028two.';
  const r = run(store, 'notes/note.py', ['add', 'acme/x', text, '--author', 'claude/a']);
  assert.equal(r.status, 0, r.stderr);
  const list = run(store, 'notes/note.py', ['list']);
  assert.equal(list.status, 0, list.stderr);
  assert.ok(list.stdout.includes(text));
});
