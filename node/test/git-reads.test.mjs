// The git-first reader (node/render/git-reads.mjs) must give a page what GitHub
// would: the committed file and not the working copy, a 404 only where the
// commit has no such path, and nothing at all for what git does not hold, so
// the caller goes on to GitHub. A wrong answer here would pass a walkthrough
// its reader cannot follow.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitReader } from '../render/git-reads.mjs';

const dir = mkdtempSync(path.join(os.tmpdir(), 'git-reads-'));
process.on('exit', () => rmSync(dir, { recursive: true, force: true }));
const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' }).trim();
const origin = path.join(dir, 'mehrlander', 'thing'), here = path.join(dir, 'thing');
mkdirSync(path.join(origin, 'docs'), { recursive: true });
git(origin, 'init', '-q', '-b', 'main');
writeFileSync(path.join(origin, 'a.txt'), 'as pushed\n');
writeFileSync(path.join(origin, 'docs', 'big.json'), 'x'.repeat((1 << 20) + 1));
git(origin, 'add', '-A'); git(origin, 'commit', '-qm', 'one');
execFileSync('git', ['clone', '-q', origin, here]);
writeFileSync(path.join(here, 'a.txt'), 'edited here, not pushed\n');
// Pushed after the clone, so only a fetch can know it.
writeFileSync(path.join(origin, 'docs', 'new.md'), '# new\n');
git(origin, 'add', '-A'); git(origin, 'commit', '-qm', 'two');

const read = gitReader({ own: here });
const ask = async (rest, accept = '') => {
  const g = await read('https://api.github.com/repos/mehrlander/thing/' + rest, accept);
  return g && { status: g.status, type: g.headers['content-type'], text: g.body.toString(), get json() { return JSON.parse(g.body); } };
};

test('a file is the one GitHub has, not the working copy, in either form', async () => {
  const j = (await ask('contents/a.txt?ref=main')).json;
  assert.equal(Buffer.from(j.content, 'base64').toString(), 'as pushed\n');
  assert.equal(j.sha, git(origin, 'rev-parse', 'main:a.txt'));
  assert.deepEqual([j.type, j.encoding, j.path, j.size], ['file', 'base64', 'a.txt', 10]);
  const raw = await ask('contents/a.txt', 'application/vnd.github.raw');
  assert.equal(raw.text, 'as pushed\n');
  assert.match(raw.type, /vnd\.github\.raw/, 'the type is what tells gh-api.js a raw answer from a JSON one');
});

test('a push made after the clone is seen, and a branch gives its commit id', async () => {
  assert.equal((await ask('contents/docs/new.md?ref=main', 'application/vnd.github.raw')).text, '# new\n');
  assert.equal((await ask('commits/main', 'application/vnd.github.sha')).text, git(origin, 'rev-parse', 'main'));
});

test('a folder, a tree and a blob carry the ids GitHub gives them', async () => {
  const list = (await ask('contents/docs?ref=main')).json;
  assert.deepEqual(list.map(e => [e.name, e.type, e.sha]), ['big.json', 'new.md'].map(n => [n, 'file', git(origin, 'rev-parse', 'main:docs/' + n)]));
  const tree = (await ask('git/trees/main:docs')).json;
  assert.equal(tree.sha, git(origin, 'rev-parse', 'main:docs'));
  assert.deepEqual(tree.tree.map(e => e.path), ['big.json', 'new.md']);
  const all = (await ask('git/trees/main?recursive=1')).json.tree;
  assert.deepEqual(all.map(e => [e.path, e.type]), [['a.txt', 'blob'], ['docs', 'tree'], ['docs/big.json', 'blob'], ['docs/new.md', 'blob']]);
  const blob = (await ask('git/blobs/' + tree.tree[1].sha)).json;
  assert.equal(Buffer.from(blob.content, 'base64').toString(), '# new\n');
});

test('over 1 MB the JSON form holds no content, as GitHub answers, and the raw form holds it all', async () => {
  const j = (await ask('contents/docs/big.json?ref=main')).json;
  assert.deepEqual([j.encoding, j.content, j.size], ['none', '', (1 << 20) + 1]);
  assert.equal((await ask('contents/docs/big.json?ref=main', 'application/vnd.github.raw')).text.length, (1 << 20) + 1);
});

test('404 is said only for a path the commit lacks; what git cannot settle is left to GitHub', async () => {
  assert.equal((await ask('contents/nope.txt?ref=main')).status, 404);
  for (const [rest, accept] of [['contents/a.txt?ref=no-such-branch'], ['git/blobs/' + '0'.repeat(40)], ['pulls'], ['pulls/3/files'], ['commits/main'],
    ['commits?path=a.txt'], ['contents/docs/new.md?ref=main', 'application/vnd.github.html']]) assert.equal(await ask(rest, accept), null, rest);
  assert.equal(await read('https://api.github.com/repos/mehrlander/not-here/contents/a.txt', ''), null);
  assert.equal(await read('https://api.github.com/repos/someone/thing/contents/a.txt', ''), null, 'another owner is another repository');
  assert.equal(await read('https://api.github.com/user', ''), null);
});

test('reading the default branch leaves a shallow checkout the history it had', async () => {
  const kept = path.join(dir, 'shallow', 'thing'), from = 'file://' + origin;
  execFileSync('git', ['clone', '-q', '--depth', '2', from, kept]);
  git(kept, 'remote', 'set-url', 'origin', 'https://github.com/mehrlander/thing.git');
  git(kept, 'config', `url.${from}.insteadOf`, 'https://github.com/mehrlander/thing.git');
  git(kept, 'remote', 'set-head', 'origin', '--delete');
  const held = git(kept, 'rev-parse', 'origin/main~1');
  const shallow = gitReader({ own: kept });
  assert.equal((await shallow('https://api.github.com/repos/mehrlander/thing/contents/docs/new.md', 'application/vnd.github.raw')).body.toString(), '# new\n');
  assert.equal(git(kept, 'rev-parse', 'origin/main~1'), held, 'the commit before main\'s newest is still there');
});
