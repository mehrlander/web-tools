// node/render/cdn.mjs, the own-code raw rule: a raw.githubusercontent.com URL
// for this repo is answered from the working tree, and the ref inside it has
// to be stripped first. A branch name carries slashes, so with no --ref given
// the rule takes the first split that names a file here, as the sibling rule
// does. Dropping exactly one segment, as it did, turned a nested toss at
// claude/<slug> into a request for <slug>/lib/gh-api.js and a page that said
// only "gh is not defined".

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { resolveCdn, REPO } from '../render/cdn.mjs';
import { scratch } from './scratch-git.mjs';

const raw = (refAndPath, ref = null) =>
  resolveCdn(`https://raw.githubusercontent.com/${REPO}/${refAndPath}`, repoRoot, ref, {});

test('a one-segment ref is stripped as before', () => {
  assert.equal(raw('main/lib/gh-api.js').tag, 'raw lib/gh-api.js');
});

test('a slashed branch name with no --ref finds the file', () => {
  assert.equal(raw('claude/some-branch/lib/gh-api.js').tag, 'raw lib/gh-api.js');
  assert.equal(raw('a/b/c/lib/kits/land.js').tag, 'raw lib/kits/land.js');
});

test('a --ref still decides when it is given', () => {
  // Without the ref, the first split that names a file is lib/gh-api.js.
  assert.equal(raw('a/b/lib/gh-api.js', 'a').tag, 'MISS raw b/lib/gh-api.js');
});

test('a path that is not here is still a miss', () => {
  assert.match(raw('claude/some-branch/lib/no-such-file.js').tag, /^MISS raw /);
});

// The contents rule reads material at the ref asked for. A folder there is a
// tree, which `git show` printed as text and the rule sent as a file's bytes,
// so a page listing a folder at a ref got no listing.
test('a folder at a ref is listed as the contents API lists it', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'cdn-ref-'));
  try {
    const git = (...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, stdio: 'ignore' });
    mkdirSync(path.join(dir, 'd/sub'), { recursive: true });
    writeFileSync(path.join(dir, 'd/old.txt'), 'x');
    writeFileSync(path.join(dir, 'd/sub/in.txt'), 'x');
    git('init', '-b', 'main'); git('add', '.'); git('commit', '-m', 'x');
    renameSync(path.join(dir, 'd/old.txt'), path.join(dir, 'd/new.txt'));
    const r = resolveCdn(`https://api.github.com/repos/${REPO}/contents/d?ref=main`, dir, null, {});
    assert.deepEqual(JSON.parse(r.body).map(e => [e.type, e.path]), [['file', 'd/old.txt'], ['dir', 'd/sub']],
      'the folder as the ref has it, not as the disk does');
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// A contents request for a file that is not here answers 404, as GitHub does.
// It answered an empty 200, so a page that shows an absent state on a 404
// parsed nothing instead and rendered a different branch than it does live.
test('a contents path that is not here answers 404', () => {
  const r = resolveCdn(`https://api.github.com/repos/${REPO}/contents/no/such/file.json`, repoRoot, null, {});
  assert.equal(r.status, 404, r.tag);
  assert.match(r.tag, /^MISS api /);
  assert.equal(JSON.parse(r.body).message, 'Not Found');
});

// The queries that read files' texts (lib/gh-fetch.js) get what the same files
// get over REST, and any other query is refused.
test('a joined read of texts is answered from the checkouts, null for a file that is not there', () => {
  const dir = scratch('cdn-gql-'), root = path.join(dir, 'web-tools'), [owner, name] = REPO.split('/');
  for (const [p, text] of [['web-tools/docs/a b.md', 'été'], ['other/.git/x', ''], ['other/s/one.json', '{}'], ['other/s/two.bin', Buffer.from([0xff])]]) {
    mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); writeFileSync(path.join(dir, p), text);
  }
  const ask = (query, variables) => {
    const r = resolveCdn('https://api.github.com/graphql', root, null, {}, JSON.stringify({ query, variables }));
    return r.refused ? 'refused' : JSON.parse(r.body).data.repository;
  };
  const whole = (text, byteSize) => ({ text, byteSize, isTruncated: false });
  assert.deepEqual(ask('query FileTexts(', { owner, name, t0: 'nowhere:docs/a b.md', t1: 'nowhere:docs/none.md' }), { t0: whole('été', 5), t1: null });
  const { entries } = ask('query FolderTexts(', { owner, name: 'other', at: 'main:s' }).object;
  assert.deepEqual(entries.map((e) => [e.name, e.object]), [['one.json', whole('{}', 2)], ['two.bin', whole(null, 1)]]);
  assert.deepEqual(ask('query BlobTexts(', { owner, name: 'other', t0: entries[0].oid, t1: '0'.repeat(40) }), { t0: whole('{}', 2), t1: null });
  assert.equal(ask('query BranchesDated(', { owner, name }), 'refused');
});
