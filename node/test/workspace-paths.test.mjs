// Local checkout resolution across container, sibling and isolated CI layouts.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { py } from './python.mjs';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { findRepositoryCheckout, repositoryCandidates } from '../workspace-paths.mjs';

function fixture(run) {
  const root = mkdtempSync(path.join(tmpdir(), 'workspace-paths-'));
  const checkout = (name, linked = false) => {
    const result = path.join(root, name);
    mkdirSync(result, { recursive: true });
    if (linked) writeFileSync(path.join(result, '.git'), 'gitdir: fixture-admin\n');
    else mkdirSync(path.join(result, '.git'));
    return result;
  };
  try { run(root, checkout); } finally { rmSync(root, { recursive: true, force: true }); }
}

test('container main is selected before legacy checkouts', () => fixture((root, checkout) => {
  checkout('private-main');
  const expected = checkout('private/main');
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'private'), expected);
}));

test('legacy default checkout is selected before a feature clone', () => fixture((root, checkout) => {
  checkout('private');
  const expected = checkout('private-main', true);
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'private'), expected);
}));

test('a task nested beneath a container can find another repository', () => fixture((root, checkout) => {
  const expected = checkout('private/main', true);
  checkout('public/private'); // a clone inside the container is not the workspace's
  for (const name of ['task', 'main']) {
    const task = checkout('public/worktrees/' + name, true);
    assert.equal(findRepositoryCheckout(task, 'private'), expected);
  }
}));

test('plain containers are not returned as checkouts', () => fixture((root) => {
  mkdirSync(path.join(root, 'private'), { recursive: true });
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'private'), null);
}));

test('isolated owner/repository fixtures remain supported', () => fixture((root, checkout) => {
  const expected = checkout('owner/private');
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'owner/private'), expected);
}));

test('a canonical checkout resolves itself', () => fixture((root, checkout) => {
  const expected = checkout('private/main');
  assert.equal(findRepositoryCheckout(path.join(expected, 'tools'), 'private'), expected);
}));

test('a feature checkout resolves its canonical sibling before itself', () => fixture((root, checkout) => {
  const feature = checkout('private');
  const expected = checkout('private-main', true);
  assert.equal(findRepositoryCheckout(path.join(feature, 'tools'), 'private'), expected);
}));

test('an explicitly qualified repository wins over an ambiguous leaf', () => fixture((root, checkout) => {
  checkout('private/main');
  const expected = checkout('owner/private');
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'owner/private'), expected);
}));

test('an embedded clone does not replace the workspace dependency', () => fixture((root, checkout) => {
  const source = checkout('public');
  checkout('public/private');
  const expected = checkout('private/main');
  assert.equal(findRepositoryCheckout(source, 'private'), expected);
}));

test('a legacy checkout cannot masquerade as a plain repository container', () => fixture((root, checkout) => {
  checkout('private');
  checkout('private/main');
  const expected = checkout('private-main');
  assert.equal(findRepositoryCheckout(path.join(root, 'public'), 'private'), expected);
}));

test('repository identifiers cannot inject path traversal', () => {
  for (const invalid of ['../private', '/private', 'owner/../private', '.', '..', 'C:/private'])
    assert.throws(() => repositoryCandidates('.', invalid), TypeError);
});

test('the Python copy used without desktop/ keeps the checkouts beside a folder it cannot read', () => fixture((root, checkout) => {
  for (const name of ['a', 'b', 'c']) checkout(name + '/main');
  const found = py('python/web_tools_workspace_paths.py', `
m._layout, plain = None, m._plain
def refuse(p):
    if m.Path(p).name == 'b': raise PermissionError(p)
    return plain(p)
m._plain = refuse
[m.Path(p).parent.name for p in m.discover_checkouts(args)]`, { args: root });
  assert.deepEqual(found, ['a', 'c']);
}));
