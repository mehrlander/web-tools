// node/render/cdn.mjs reads a ref where it is newest. A session never moves
// the checkout's local `main`, so a render reading `main` from it showed a
// manifest days old (2026-10-24, the surfacing program's icon).

import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveCdn, REPO } from '../render/cdn.mjs';
import { scratchRepo } from './scratch-git.mjs';

// A repo whose `main` and `origin/main` hold different copies of a.txt, and
// whose working file is neither.
function repo(localIsBehind) {
  const r = scratchRepo({ files: { 'a.txt': 'old\n' } });
  const old = r.git('rev-parse', 'HEAD'), fresh = r.commit('new', { 'a.txt': 'new\n' });
  r.put({ 'a.txt': 'unsaved\n' });
  r.git('update-ref', 'refs/remotes/origin/main', localIsBehind ? fresh : old);
  r.git('update-ref', 'refs/heads/main', localIsBehind ? old : fresh);
  return r.dir;
}
const read = (root) => {
  const r = resolveCdn(`https://api.github.com/repos/${REPO}/contents/a.txt?ref=main`, root, null, {});
  return Buffer.from(JSON.parse(r.body).content, 'base64').toString();
};

test('a local main behind origin/main reads origin\'s copy', () => {
  assert.equal(read(repo(true)), 'new\n');
});

test('a local ref ahead of origin, with work not yet pushed, reads the local copy', () => {
  assert.equal(read(repo(false)), 'new\n');
});

test('where the history that joins the two is cut off, origin\'s copy is read', () => {
  const r = scratchRepo({ files: { 'a.txt': 'old\n' } });
  const old = r.git('rev-parse', 'HEAD'), tree = r.git('rev-parse', r.commit('new', { 'a.txt': 'new\n' }) + '^{tree}');
  r.git('update-ref', 'refs/remotes/origin/main', r.git('commit-tree', tree, '-m', 'new, its parent not fetched'));
  r.git('update-ref', 'refs/heads/main', old);
  assert.equal(read(r.dir), 'new\n');
});
