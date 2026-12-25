// node/render/cdn.mjs, SHOT_GIT_API: answers taken from git at the ref asked
// for, which the Tending view's observe() is verified against in Chromium
// (node/render/scenarios/tending-findings.mjs). Run against this checkout's HEAD.

import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { execFileSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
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

test('a ref other than HEAD is answered from that ref', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'shot-git-'));
  const run = (...a) => execFileSync('git', ['-C', root, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' }).trim();
  const commit = (text) => { writeFileSync(path.join(root, 'a.txt'), text); run('add', 'a.txt'); run('commit', '-qm', text); };
  process.env.SHOT_GIT_API = '1';
  try {
    run('init', '-q', '-b', 'main');
    commit('first'); run('branch', 'old'); commit('second');
    const at = (p) => body(resolveCdn(`https://api.github.com/repos/${REPO}/${p}`, root, null, {}));
    assert.equal(at('branches/old').commit.sha, run('rev-parse', 'old'));
    assert.equal(at('contents/?ref=old')[0].sha, run('rev-parse', 'old:a.txt'));
    assert.equal(Buffer.from(at('contents/a.txt?ref=old').content, 'base64').toString(), 'first');
  } finally { delete process.env.SHOT_GIT_API; rmSync(root, { recursive: true, force: true }); }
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

test('a file read starts one git process, a repeat starts none, and both carry git\'s bytes', () => {
  process.env.SHOT_GIT_API = '1';
  const real = childProcess.spawnSync, started = [];
  childProcess.spawnSync = (file, args, ...rest) => { started.push(args[2]); return real(file, args, ...rest); };
  syncBuiltinESMExports();
  try {
    const paths = ['lib/kits/findings.js', 'docs/loader.md', 'package.json'].filter(p => git('ls-tree', 'HEAD', p));
    const image = git('ls-files', '*.png', '*.ico', '*.woff2').split('\n')[0];
    if (image) paths.push(image);
    assert.ok(paths.length >= 2);
    ask(`contents/README.md?ref=${head}`);                  // looks the ref up
    for (const p of paths) {
      started.length = 0;
      const first = body(ask(`contents/${p}?ref=${head}`));
      assert.deepEqual(started, ['cat-file'], p);
      const again = body(ask(`contents/${p}?ref=${head}`));
      assert.equal(started.length, 1, 'the second read is served from memory');
      assert.deepEqual(again, first);
      assert.equal(first.sha, git('rev-parse', `HEAD:${p}`));
      const bytes = execFileSync('git', ['-C', repoRoot, 'show', `HEAD:${p}`], { maxBuffer: 64 << 20 });
      assert.ok(Buffer.from(first.content, 'base64').equals(bytes), p);
      assert.equal(first.size, bytes.length);
    }
    assert.equal(ask(`contents/no-such-file-${Date.now()}?ref=${head}`).status, 404);
  } finally {
    childProcess.spawnSync = real; syncBuiltinESMExports();
    delete process.env.SHOT_GIT_API;
  }
});
