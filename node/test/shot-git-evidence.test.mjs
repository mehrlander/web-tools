// node/render/cdn.mjs, SHOT_GIT_API: answers taken from git at the ref asked
// for, which the Tending view's observe() is verified against in Chromium
// (node/render/scenarios/tending-findings.mjs). Run against this checkout's HEAD.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { repoRoot } from '../repo-root.mjs';
import { resolveCdn, REPO } from '../render/cdn.mjs';

const git = (...a) => execFileSync('git', ['-C', repoRoot, ...a], { encoding: 'utf8' }).trim();
const head = git('rev-parse', 'HEAD');
const ask = (p) => resolveCdn(`https://api.github.com/repos/${REPO}/${p}`, repoRoot, null, {});
const body = (r) => JSON.parse(String(r.body));

test('off by default: a ref-pinned listing is not answered from git', () => {
  delete process.env.SHOT_GIT_API;
  const r = ask('contents/lib?ref=HEAD');
  assert.ok(!/git-api/.test(r.tag || ''), 'the git-backed answer must stay opt-in');
});

test('a folder listing at a ref carries git\'s blob and tree shas', () => {
  process.env.SHOT_GIT_API = '1';
  try {
    const r = ask('contents/lib?ref=HEAD');
    assert.match(r.tag, /^git-api /);
    const list = body(r);
    const kits = list.find(e => e.name === 'kits');
    assert.equal(kits.type, 'dir');
    assert.equal(kits.sha, git('rev-parse', 'HEAD:lib/kits'));
    const file = body(ask('contents/lib/kits?ref=HEAD')).find(e => e.name === 'findings.js');
    assert.equal(file.type, 'file');
    assert.equal(file.sha, git('rev-parse', 'HEAD:lib/kits/findings.js'));
  } finally { delete process.env.SHOT_GIT_API; }
});

test('a branch tip, a compare, and a miss', () => {
  process.env.SHOT_GIT_API = '1';
  try {
    assert.equal(body(ask('branches/HEAD')).commit.sha, head);
    const same = body(ask(`compare/${head}...HEAD`));
    assert.equal(same.status, 'identical');
    // The commit a three-dot compare diffs from, and the files that differ
    // from it, which the viewer's Changes mode reads.
    assert.equal(same.merge_base_commit.sha, head);
    assert.deepEqual(same.files, []);
    const miss = ask('branches/no-such-branch-' + Date.now());
    assert.equal(miss.status, 404);
  } finally { delete process.env.SHOT_GIT_API; }
});
