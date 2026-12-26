// node/render/cdn.mjs, SHOT_GIT_API: answers taken from git at the ref asked
// for, which the Tending view's observe() is verified against in Chromium
// (node/render/scenarios/tending-findings.mjs). The repository asked about is a
// scratch one: main, and a branch `work` one commit ahead of it.

import test from 'node:test';
import assert from 'node:assert/strict';
import childProcess, { execFileSync } from 'node:child_process';
import { syncBuiltinESMExports } from 'node:module';
import { resolveCdn, REPO } from '../render/cdn.mjs';
import { scratchRepo } from './scratch-git.mjs';

const { dir, git, commit } = scratchRepo({ origin: true, files: {
  'README.md': 'scratch\n', 'lib/kits/findings.js': 'export const a = 1;\n', 'lib/kits/old.js': 'export const old = "a file that is only renamed";\n',
  'docs/loader.md': '# Loader\n', 'icon.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00, 0xfe]) } });
const main = git('rev-parse', 'HEAD');
git('checkout', '-q', '-b', 'work');
git('mv', 'lib/kits/old.js', 'lib/kits/new.js');
const head = commit('work', { 'lib/kits/findings.js': 'export const a = 2;\n' });
git('push', '-q', 'origin', 'work');
git('checkout', '-q', 'main');
const ask = (p) => resolveCdn(`https://api.github.com/repos/${REPO}/${p}`, dir, null, {});
const body = (r) => JSON.parse(String(r.body));

test('off by default: a ref-pinned listing is not answered from git', () => {
  delete process.env.SHOT_GIT_API;
  const r = ask('contents/lib?ref=work');
  assert.ok(!/git-api/.test(r.tag || ''), 'the git-backed answer must stay opt-in');
});

test('a folder listing at a ref carries git\'s blob and tree shas', () => {
  process.env.SHOT_GIT_API = '1';
  try {
    const r = ask('contents/lib?ref=work');
    assert.match(r.tag, /^git-api /);
    const list = body(r);
    const kits = list.find(e => e.name === 'kits');
    assert.equal(kits.type, 'dir');
    assert.equal(kits.sha, git('rev-parse', 'work:lib/kits'));
    const file = body(ask('contents/lib/kits?ref=work')).find(e => e.name === 'findings.js');
    assert.equal(file.type, 'file');
    assert.equal(file.sha, git('rev-parse', 'work:lib/kits/findings.js'));
  } finally { delete process.env.SHOT_GIT_API; }
});

test('a ref other than HEAD is answered from that ref', () => {
  const repo = scratchRepo({ files: { 'a.txt': 'first' } });
  repo.git('branch', 'old');
  repo.commit('second', { 'a.txt': 'second' });
  process.env.SHOT_GIT_API = '1';
  try {
    const at = (p) => body(resolveCdn(`https://api.github.com/repos/${REPO}/${p}`, repo.dir, null, {}));
    assert.equal(at('branches/old').commit.sha, repo.git('rev-parse', 'old'));
    assert.equal(at('contents/?ref=old')[0].sha, repo.git('rev-parse', 'old:a.txt'));
    assert.equal(Buffer.from(at('contents/a.txt?ref=old').content, 'base64').toString(), 'first');
  } finally { delete process.env.SHOT_GIT_API; }
});

test('a branch tip, a compare, and a miss', () => {
  process.env.SHOT_GIT_API = '1';
  try {
    assert.equal(body(ask('branches/work')).commit.sha, head);
    const same = body(ask(`compare/${head}...work`));
    assert.equal(same.status, 'identical');
    // The commit a three-dot compare diffs from, and the files that differ
    // from it, which the viewer's Changes mode reads.
    assert.equal(same.merge_base_commit.sha, head);
    assert.deepEqual(same.files, []);
    const ahead = body(ask('compare/main...work'));
    assert.deepEqual([ahead.status, ahead.ahead_by, ahead.behind_by, ahead.merge_base_commit.sha], ['ahead', 1, 0, main]);
    assert.deepEqual(ahead.files.map(f => [f.status, f.filename]).sort(), [['modified', 'lib/kits/findings.js'], ['renamed', 'lib/kits/new.js']]);
    const behind = body(ask('compare/work...main'));
    assert.deepEqual([behind.status, behind.ahead_by, behind.behind_by, behind.files], ['behind', 0, 1, []]);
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
    const paths = ['lib/kits/findings.js', 'docs/loader.md', 'icon.png'];
    ask(`contents/README.md?ref=${head}`);                  // looks the ref up
    for (const p of paths) {
      started.length = 0;
      const first = body(ask(`contents/${p}?ref=${head}`));
      assert.deepEqual(started, ['cat-file'], p);
      const again = body(ask(`contents/${p}?ref=${head}`));
      assert.equal(started.length, 1, 'the second read is served from memory');
      assert.deepEqual(again, first);
      assert.equal(first.sha, git('rev-parse', `work:${p}`));
      const bytes = execFileSync('git', ['-C', dir, 'show', `work:${p}`], { maxBuffer: 64 << 20 });
      assert.ok(Buffer.from(first.content, 'base64').equals(bytes), p);
      assert.equal(first.size, bytes.length);
    }
    assert.equal(ask(`contents/no-such-file-${Date.now()}?ref=${head}`).status, 404);
  } finally {
    childProcess.spawnSync = real; syncBuiltinESMExports();
    delete process.env.SHOT_GIT_API;
  }
});
