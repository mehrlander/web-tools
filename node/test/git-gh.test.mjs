// Parity and fallback tests for node/git-gh.mjs against temporary local git
// repositories: trees, UTF-8 blobs and contents, commit history, compare shapes
// (diverged, renamed files, orphan noBase 404), first-parent session trailers,
// remote origin/* precedence, and REST fallback for GitHub-only endpoints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { GIT_BIN, createGitBatch, createGitClient, originRepo, parseGitRepoArgs } from '../git-gh.mjs';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, scratch, scratchRepo } from './scratch-git.mjs';

const { default: GH } = await import(pathToFileURL(path.join(repoRoot, 'lib/gh-api.js')).href);
const win = { GH };
globalThis.window = win;
new Function('window', readFileSync(path.join(repoRoot, 'lib/gh-fetch.js'), 'utf8'))(win);

function runGit(cwd, args, env = {}) {
  return execFileSync(GIT_BIN, ['-c', 'core.protectNTFS=false', ...args], {
    cwd,
    encoding: 'utf8',
    windowsHide: true,
    env: {
      ...GIT_ENV,
      ...env,
    },
  });
}

function makeFixtureRepo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'git-gh-test-'));
  runGit(dir, ['init', '-b', 'main']);
  writeFileSync(path.join(dir, 'README.md'), '# Root — café\nline two\n', 'utf8');
  mkdirSync(path.join(dir, 'docs'), { recursive: true });
  writeFileSync(path.join(dir, 'docs/guide.md'), 'Line one\nLine two\nLine three\nLine four\nLine five\nLine six\n', 'utf8');
  runGit(dir, ['add', '.']);
  runGit(dir, ['commit', '-m', 'Initial commit'], {
    GIT_AUTHOR_DATE: '2026-12-01T10:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-01T10:00:00Z',
  });
  const baseSha = runGit(dir, ['rev-parse', 'HEAD']).trim();

  // Feature branch with a session trailer on an earlier first-parent commit
  // AND a rename + edit, plus a merged main commit carrying another session.
  runGit(dir, ['checkout', '-b', 'feat/work']);
  mkdirSync(path.join(dir, 'docs/sub'), { recursive: true });
  renameSync(path.join(dir, 'docs/guide.md'), path.join(dir, 'docs/sub/guide-renamed.md'));
  writeFileSync(path.join(dir, 'docs/sub/guide-renamed.md'), 'Updated one\nLine two\nLine three\nLine four\nLine five\nLine six\nLine seven\n', 'utf8');
  runGit(dir, ['add', '-A']);
  runGit(dir, ['commit', '-m', 'Move and expand guide\n\nClaude-Session: https://claude.ai/code/session_FirstParent1'], {
    GIT_AUTHOR_DATE: '2026-12-02T12:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-02T12:00:00Z',
  });
  const featMidSha = runGit(dir, ['rev-parse', 'HEAD']).trim();

  // Advance main with a different session trailer so we test diverged + merged-side isolation.
  runGit(dir, ['checkout', 'main']);
  writeFileSync(path.join(dir, 'main-only.txt'), 'main work\n', 'utf8');
  runGit(dir, ['add', 'main-only.txt']);
  runGit(dir, ['commit', '-m', 'Advance main\n\nClaude-Session: https://claude.ai/code/session_MergedSideWrong'], {
    GIT_AUTHOR_DATE: '2026-12-03T12:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-03T12:00:00Z',
  });
  const mainTipSha = runGit(dir, ['rev-parse', 'HEAD']).trim();

  // Merge main into feat/work; tip merge commit has NO trailer, merged side has session_MergedSideWrong,
  // while first parent carries session_FirstParent1.
  runGit(dir, ['checkout', 'feat/work']);
  runGit(dir, ['merge', '--no-ff', 'main', '-m', 'Merge main into feat/work'], {
    GIT_AUTHOR_DATE: '2026-12-04T12:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-04T12:00:00Z',
  });
  const featTipSha = runGit(dir, ['rev-parse', 'HEAD']).trim();

  // Orphan branch with no common ancestor to main -> noBase 404 parity.
  runGit(dir, ['checkout', '--orphan', 'orphan/rewritten']);
  runGit(dir, ['rm', '-rf', '.']);
  writeFileSync(path.join(dir, 'orphan.md'), 'Standalone\n', 'utf8');
  runGit(dir, ['add', 'orphan.md']);
  runGit(dir, ['commit', '-m', 'Orphan history'], {
    GIT_AUTHOR_DATE: '2026-12-05T12:00:00Z',
    GIT_COMMITTER_DATE: '2026-12-05T12:00:00Z',
  });
  runGit(dir, ['checkout', 'main']);

  return { dir, baseSha, featMidSha, mainTipSha, featTipSha };
}

test('parseGitRepoArgs parses valid owner/repo=path pairs and rejects malformed inputs', () => {
  const m = parseGitRepoArgs(['mehrlander/web-tools=.', 'owner/other=sub/dir']);
  assert.equal(m.get('mehrlander/web-tools'), path.resolve('.'));
  assert.equal(m.get('owner/other'), path.resolve('sub/dir'));
  assert.throws(() => parseGitRepoArgs(['badformat']), /expected owner\/repo=path/);
  assert.throws(() => parseGitRepoArgs(['not-a-repo=path']), /Invalid repository name/);
});

test('an origin address names its GitHub repository, and any other address names none', () => {
  for (const url of ['https://github.com/me/site.io.git', 'https://x:y@github.com/me/site.io', 'git@github.com:me/site.io.git', 'ssh://git@github.com/me/site.io/',
    'git@github.com-work:me/site.io.git', 'http://local_proxy@127.0.0.1:4567/git/me/site.io\n']) assert.equal(originRepo(url), 'me/site.io', url);
  for (const url of ['', undefined, '/tmp/x/up', 'https://gitlab.com/me/site.io.git', 'https://github.com/me']) assert.equal(originRepo(url), '', String(url));
});

test('a read after git has ended is refused, where it used to wait for ever', { timeout: 20000 }, async () => {
  const nowhere = createGitBatch(scratch('not-a-repo-'));
  await assert.rejects(nowhere.read('HEAD'), /not a git repository/);
  await assert.rejects(nowhere.read('HEAD'), /not a git repository/);
  await assert.rejects(Promise.all([nowhere.read('HEAD'), nowhere.read('HEAD')]));
  await nowhere.close();
  // A type git cannot read ends the process in the middle of a queue.
  const { dir, git } = scratchRepo(), batch = createGitBatch(dir);
  assert.equal((await batch.read('HEAD:README.md')).content, 'scratch\n');
  const blob = git('rev-parse', 'HEAD:README.md');
  rmSync(path.join(dir, '.git/objects', blob.slice(0, 2), blob.slice(2)), { force: true });
  writeFileSync(path.join(dir, '.git/objects', blob.slice(0, 2), blob.slice(2)), 'not an object');
  const later = createGitBatch(dir), all = await Promise.allSettled([later.read(blob), later.read('HEAD'), later.read('HEAD')]);
  assert.equal(all.length, 3, 'every read is answered');
  await Promise.all([batch.close(), later.close()]);
});

test('git-backed client serves trees, UTF-8 contents, blobs, commits, compare shapes, and first-parent sessions with zero REST hits', async (t) => {
  const { dir, baseSha, featMidSha, mainTipSha, featTipSha } = makeFixtureRepo();
  let client;
  t.after(async () => {
    try { await client?.close(); } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  const realGH = new GH({ token: '', repo: 'mehrlander/web-tools', ref: 'main' });
  const networkCalls = [];
  realGH.req = async (p, o) => { networkCalls.push({ kind: 'req', p, o }); return p.startsWith('pulls') ? [] : { fallback: p }; };
  realGH._blobBytes = async (sha) => { networkCalls.push({ kind: '_blobBytes', sha }); return new Uint8Array([9]); };
  realGH.get = async (p) => { networkCalls.push({ kind: 'get', p }); return { text: 'net:' + p }; };

  client = createGitClient(realGH, dir);

  // 1. Recursive & non-recursive trees.
  const rec = await client.req('git/trees/main?recursive=1');
  assert.equal(rec.sha, mainTipSha);
  assert.equal(rec.truncated, false);
  assert.ok(rec.tree.some((e) => e.path === 'docs/guide.md' && e.type === 'blob' && e.size > 0));
  const subTree = await client.req('git/trees/main:docs');
  assert.deepEqual(subTree.tree.map((e) => e.path), ['guide.md']);

  // 2. get(), rawText(), contents/<file>, contents/<dir>, git/blobs/<sha>, _blobBytes(), and 404.
  const readme = await client.get('README.md');
  assert.equal(readme.text, '# Root — café\nline two\n');
  assert.equal(await client.rawText('README.md'), readme.text);
  assert.equal(new TextDecoder().decode(await client.rawBytes('README.md')), readme.text);
  const contentsFile = await client.req('contents/README.md?ref=main');
  assert.equal(contentsFile.encoding, 'base64');
  assert.equal(Buffer.from(contentsFile.content, 'base64').toString('utf8'), readme.text);
  const blobObj = await client.req(`git/blobs/${readme.sha}`);
  assert.equal(Buffer.from(blobObj.content, 'base64').toString('utf8'), readme.text);
  const blobBytes = await client._blobBytes(readme.sha);
  assert.equal(new TextDecoder().decode(blobBytes), readme.text);
  const docsDir = await client.req('contents/docs?ref=main');
  assert.deepEqual(docsDir.map((d) => [d.name, d.type]), [['guide.md', 'file']]);
  await assert.rejects(() => client.get('no/such/file.md'), (err) => err?.status === 404);

  // 3. git/ref/heads/<branch>, commits() list & path filter, single commit detail.
  const refRes = await client.req('git/ref/heads/feat%2Fwork');
  assert.equal(refRes.object.sha, featTipSha);
  const mainCommits = await client.commits(10);
  assert.equal(mainCommits[0].sha, mainTipSha);
  assert.equal(mainCommits[1].sha, baseSha);
  const pathCommits = await client.req('commits?sha=main&path=main-only.txt&per_page=5');
  assert.equal(pathCommits.length, 1);
  assert.equal(pathCommits[0].sha, mainTipSha);
  const detail = await client.req(`commits/${featMidSha}`);
  assert.equal(detail.files[0].status, 'renamed');
  assert.equal(detail.files[0].previous_filename, 'docs/guide.md');
  assert.equal(detail.files[0].filename, 'docs/sub/guide-renamed.md');
  assert.equal(detail.files[0].additions, 2);
  assert.equal(detail.files[0].deletions, 1);

  // 4. compare(): identical, ahead, behind, diverged (via prototype proxy), rename, orphan 404.
  const identical = await client.compare('main', 'main');
  assert.equal(identical.status, 'identical');
  assert.equal(identical.ahead_by, 0);
  assert.equal(identical.behind_by, 0);

  const ahead = await client.compare(baseSha, 'main');
  assert.equal(ahead.status, 'ahead');
  assert.equal(ahead.ahead_by, 1);
  assert.equal(ahead.behind_by, 0);

  const behind = await client.compare('main', baseSha);
  assert.equal(behind.status, 'behind');
  assert.equal(behind.ahead_by, 0);
  assert.equal(behind.behind_by, 1);

  const cmp = await client.compare('main', 'feat/work');
  assert.equal(cmp.status, 'ahead'); // main was merged into feat/work, so behind_by=0, ahead_by=2 (featMid + merge commit)
  assert.equal(cmp.ahead_by, 2);
  assert.equal(cmp.behind_by, 0);
  assert.equal(cmp.commits[0].sha, featMidSha, 'compare commits are ordered oldest-first');
  assert.equal(cmp.commits[1].sha, featTipSha);
  const renamed = cmp.files.find((f) => f.filename === 'docs/sub/guide-renamed.md');
  assert.equal(renamed.status, 'renamed');
  assert.equal(renamed.previous_filename, 'docs/guide.md');

  const diverged = await client.compare('main', featMidSha);
  assert.equal(diverged.status, 'diverged');
  assert.equal(diverged.ahead_by, 1);
  assert.equal(diverged.behind_by, 1);

  await assert.rejects(() => client.compare('main', 'orphan/rewritten'), (err) => err?.status === 404);

  // 5. branchesDatedSessions: newest-first ordering, capped flag, first-parent session isolation.
  const dated = await client.branchesDatedSessions(100, 2, 8);
  assert.equal(dated.capped, true);
  assert.equal(dated.branches.length, 2);
  assert.equal(dated.branches[0].name, 'orphan/rewritten');
  const fullDated = await client.branchesDatedSessions(100, 10, 8);
  assert.equal(fullDated.sessions['feat/work'], 'https://claude.ai/code/session_FirstParent1');
  assert.equal(fullDated.sessions['main'], 'https://claude.ai/code/session_MergedSideWrong');

  // 6. None of the local git calls above hit the REST client.
  assert.deepEqual(networkCalls, []);

  // 7. Fallback to REST for GitHub-only endpoints, merge commits, writes, and unknown/fork SHAs.
  await client.req('/repos/mehrlander/web-tools');
  await client.pulls('open', 30);
  await client.req(`commits/${featTipSha}`);
  await client.req('compare/main...deadbeefdeadbeefdeadbeefdeadbeefdeadbeef');
  await client.req('contents/README.md?ref=main', { method: 'PUT', body: '{}' });
  assert.deepEqual(networkCalls.map((c) => c.p), [
    '/repos/mehrlander/web-tools',
    'pulls?state=open&per_page=30',
    `commits/${featTipSha}`,
    'compare/main...deadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
    'contents/README.md?ref=main',
  ]);
});

test('git-backed client prefers origin/* remote refs over stale local refs/heads/*', async (t) => {
  const upstream = mkdtempSync(path.join(tmpdir(), 'git-gh-up-'));
  const clone = mkdtempSync(path.join(tmpdir(), 'git-gh-cl-'));
  let batch;
  let client;
  t.after(async () => {
    try {
      await client?.close();
      await batch?.close();
    } finally {
      rmSync(upstream, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      rmSync(clone, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  runGit(upstream, ['init', '-b', 'main']);
  writeFileSync(path.join(upstream, 'f.txt'), 'v1\n', 'utf8');
  runGit(upstream, ['add', 'f.txt']);
  runGit(upstream, ['commit', '-m', 'v1']);
  runGit(upstream, ['checkout', '-b', 'remote/only']);
  writeFileSync(path.join(upstream, 'r.txt'), 'remote\n', 'utf8');
  runGit(upstream, ['add', 'r.txt']);
  runGit(upstream, ['commit', '-m', 'remote only branch']);
  const remoteSha = runGit(upstream, ['rev-parse', 'HEAD']).trim();

  runGit(upstream, ['checkout', 'main']);
  execFileSync(GIT_BIN, ['clone', upstream, clone], { windowsHide: true });

  // Advance upstream main to v2 and fetch only origin/* so local refs/heads/main stays stale at v1.
  writeFileSync(path.join(upstream, 'f.txt'), 'v2\n', 'utf8');
  runGit(upstream, ['add', 'f.txt']);
  runGit(upstream, ['commit', '-m', 'v2']);
  const v2Sha = runGit(upstream, ['rev-parse', 'HEAD']).trim();
  const staleMainSha = runGit(clone, ['rev-parse', 'refs/heads/main']).trim();
  assert.notEqual(v2Sha, staleMainSha);
  runGit(clone, ['fetch', '--prune', 'origin', '+refs/heads/*:refs/remotes/origin/*']);

  batch = createGitBatch(clone);
  client = createGitClient(new GH({ token: '', repo: 'o/r', ref: 'main' }), clone, { batch });

  const list = await client.branches(50);
  const hit = list.find((b) => b.name === 'remote/only');
  assert.equal(hit?.commit?.sha, remoteSha);
  assert.equal(list.find((b) => b.name === 'main')?.commit?.sha, v2Sha);
  const got = await client.get('r.txt', { ref: 'remote/only' });
  assert.equal(got.text, 'remote\n');
  assert.equal((await client.get('f.txt', { ref: 'main' })).text, 'v2\n');
  assert.equal((await client.req('git/trees/main')).sha, v2Sha);
  assert.equal((await client.req('git/ref/heads/main')).object.sha, v2Sha);
});

test('git-backed client pages compare oldest-first across more than 250 commits', async (t) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'git-gh-long-'));
  let client;
  t.after(async () => {
    try { await client?.close(); } finally {
      rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  runGit(dir, ['init', '-b', 'main']);
  const lines = [];
  const totalAhead = 260;
  let mark = 1;
  const baseTime = Math.floor(Date.parse('2026-12-01T00:00:00Z') / 1000);
  const addCommit = (branch, msg, content, parentMark) => {
    const m = mark++;
    const buf = Buffer.from(content, 'utf8');
    lines.push(`commit refs/heads/${branch}`);
    lines.push(`mark :${m}`);
    lines.push(`committer Test Author <test@example.com> ${baseTime + m} +0000`);
    lines.push(`data ${Buffer.byteLength(msg, 'utf8')}`);
    lines.push(msg);
    if (parentMark) lines.push(`from :${parentMark}`);
    lines.push('M 100644 inline counter.txt');
    lines.push(`data ${buf.length}`);
    lines.push(content);
    lines.push('');
    return m;
  };
  const baseMark = addCommit('main', 'base', '0\n', null);
  let prev = baseMark;
  for (let i = 1; i <= totalAhead; i++) {
    prev = addCommit('long-branch', `step ${i}`, `${i}\n`, prev);
  }
  execFileSync(GIT_BIN, ['fast-import', '--quiet'], {
    cwd: dir,
    input: lines.join('\n') + '\n',
    windowsHide: true,
  });

  client = createGitClient(new GH({ token: '', repo: 'o/r', ref: 'main' }), dir);
  const p1 = await client.req('compare/main...long-branch?per_page=6&page=1');
  assert.equal(p1.total_commits, totalAhead);
  assert.deepEqual(p1.commits.map((c) => c.commit.message.trim()), ['step 1', 'step 2', 'step 3', 'step 4', 'step 5', 'step 6']);

  const p44 = await client.req('compare/main...long-branch?per_page=6&page=44');
  assert.equal(p44.total_commits, totalAhead);
  assert.deepEqual(p44.commits.map((c) => c.commit.message.trim()), ['step 259', 'step 260']);

  const full = await client.compare('main', 'long-branch');
  assert.equal(full.total_commits, totalAhead);
  assert.equal(full.commits.length, 250);
  assert.equal(full.commits[0].commit.message.trim(), 'step 11');
  assert.equal(full.commits[249].commit.message.trim(), 'step 260');
});

test('git-backed client falls back to REST for history endpoints in shallow clones', async (t) => {
  const upstream = mkdtempSync(path.join(tmpdir(), 'git-gh-shup-'));
  const shallow = mkdtempSync(path.join(tmpdir(), 'git-gh-sh-'));
  let client;
  t.after(async () => {
    try { await client?.close(); } finally {
      rmSync(upstream, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
      rmSync(shallow, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
    }
  });

  runGit(upstream, ['init', '-b', 'main']);
  writeFileSync(path.join(upstream, 'f.txt'), 'first\n', 'utf8');
  runGit(upstream, ['add', 'f.txt']);
  runGit(upstream, ['commit', '-m', 'first']);
  writeFileSync(path.join(upstream, 'f.txt'), 'second\n', 'utf8');
  runGit(upstream, ['add', 'f.txt']);
  runGit(upstream, ['commit', '-m', 'second']);

  const fileUrl = pathToFileURL(upstream).href;
  execFileSync(GIT_BIN, ['clone', '--depth', '1', fileUrl, shallow], { windowsHide: true });

  const realGH = new GH({ token: '', repo: 'o/r', ref: 'main' });
  const networkCalls = [];
  realGH.req = async (p, o) => { networkCalls.push({ kind: 'req', p, o }); return p.startsWith('commits?') ? [] : { fallback: p }; };
  realGH.branchesDatedSessions = async (per, max, depth) => {
    networkCalls.push({ kind: 'branchesDatedSessions', per, max, depth });
    return { branches: [], sessions: {}, ordered: false, capped: false };
  };

  client = createGitClient(realGH, shallow);
  assert.equal((await client.get('f.txt')).text, 'second\n');
  assert.ok((await client.req('git/trees/main')).sha);
  assert.deepEqual(networkCalls, []);

  await client.commits(10);
  await client.req('commits/main');
  await client.compare('main', 'main');
  await client.branchesDatedSessions(100, 10, 8);
  assert.deepEqual(networkCalls.map((c) => c.kind === 'req' ? c.p : c.kind), [
    'commits?per_page=10',
    'commits/main',
    'compare/main...main',
    'branchesDatedSessions',
  ]);
});
