// The two scripts that fill an index from local checkouts,
// node/doc-index-seed.mjs and node/content-index-seed.mjs, over a small estate:
// a repository git cannot read to the end keeps the entry it has, since a file
// stored with no words would keep them for as long as it does not change.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, put, scratch, scratchRepo } from './scratch-git.mjs';

let estate, registry, held;
before(() => {
  estate = scratch('index-seeds-'); registry = path.join(estate, 'registry');
  // The scripts look for checkouts beside their own repository, so they run from a copy.
  const hub = path.join(estate, 'hub');
  mkdirSync(path.join(hub, '.git'), { recursive: true });
  for (const f of ['doc-index-seed', 'content-index-seed', 'git-gh', 'repo-root', 'workspace-paths', 'build/kit-shim'].map((n) => `node/${n}.mjs`)
    .concat(['file-index', 'doc-index', 'session-index', 'content-index'].map((n) => `lib/kits/${n}.js`))) cpSync(path.join(repoRoot, f), path.join(hub, f));

  const files = { 'a.md': 'alpha bravo\n', 'b.md': 'charlie delta echo\n' }, tips = {};
  tips['me/whole'] = scratchRepo({ at: path.join(estate, 'whole'), files }).git('rev-parse', 'HEAD');
  // One file's contents are gone, which git answers with a line and exit code 0.
  const holed = scratchRepo({ at: path.join(estate, 'holed'), files }), blob = holed.git('rev-parse', 'HEAD:b.md');
  tips['me/holed'] = holed.git('rev-parse', 'HEAD');
  rmSync(path.join(holed.dir, '.git/objects', blob.slice(0, 2), blob.slice(2)), { force: true });
  // A clone without contents whose remote is gone, where git stops part way.
  const far = scratchRepo({ at: path.join(estate, 'far'), files });
  far.git('config', 'uploadpack.allowFilter', 'true');
  tips['me/cut'] = far.git('rev-parse', 'HEAD');
  git(estate, 'clone', '-q', '--no-checkout', '--filter=blob:none', pathToFileURL(far.dir).href, 'cut');
  rmSync(far.dir, { recursive: true });

  held = { sha: 'before', docs: 1, words: 7, pending: 0, dirs: { '': { 'a.md': [7, 'b1'] } } };
  const names = ['me/cut', 'me/holed', 'me/whole'], entries = (e) => ({ repos: Object.fromEntries(names.map((n) => [n, e(n)])) });
  put(registry, { 'state/files.json': entries((n) => ({ sha: tips[n] })), 'state/docs.json': entries(() => held),
    'state/content-index.json': entries(() => ({ sha: 'before', docs: 1, pending: 0, shards: ['state/content-index/kept.json'] })) });
});

const seed = (script, ...args) => {
  const r = spawnSync(process.execPath, [path.join(estate, 'hub/node', script), '--registry', registry, ...args], { encoding: 'utf8', env: GIT_ENV });
  return { ...r, said: r.stdout + r.stderr };
};
const repos = (file) => JSON.parse(readFileSync(path.join(registry, file), 'utf8')).repos;
const refused = (r) => {
  assert.equal(r.status, 1, r.said);
  for (const n of ['cut', 'holed']) assert.match(r.said, new RegExp(`^me/${n}: not read to the end, left to the crawl`, 'm'));
};

test('the documents of a repository git could not read to the end are left as they were', () => {
  refused(seed('doc-index-seed.mjs'));
  refused(seed('doc-index-seed.mjs', '--write'));
  const now = repos('state/docs.json');
  assert.deepEqual([now['me/cut'], now['me/holed']], [held, held]);
  assert.deepEqual([now['me/whole'].docs, now['me/whole'].words], [2, 5]);
  assert.equal(seed('doc-index-seed.mjs', '--repo', 'me/whole').status, 0);
});

test('nor is its word index stored with no words', () => {
  refused(seed('content-index-seed.mjs'));
  refused(seed('content-index-seed.mjs', '--write'));
  const now = repos('state/content-index.json');
  assert.deepEqual([now['me/cut'].sha, now['me/holed'].sha, now['me/whole'].docs], ['before', 'before', 2]);
  const shard = JSON.parse(readFileSync(path.join(registry, now['me/whole'].shards[0]), 'utf8'));
  for (const w of ['alpha', 'echo']) assert.match(JSON.stringify(shard), new RegExp(w));
  assert.equal(seed('content-index-seed.mjs', '--repo', 'me/whole').status, 0);
});
