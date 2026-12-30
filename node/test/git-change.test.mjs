// node/test/git-change.test.mjs — tests for lib/kits/git-change.js:
//   - envelope validation and SHA-256 verification
//   - bundle header parsing (prerequisites, references)
//   - Git delta application (copy/insert opcodes)
//   - packfile decompression and object reconstruction
//   - thin bundle unpack with external base blob resolution (REF_DELTA)
//   - real Git bundle generation and round-trip verification
//   - safety bounds: corruption, truncation, path traversal, hash mismatch

import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, writeFileSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { RealGH, loadKit } from './bootstrap.mjs';
import { repoRoot } from '../repo-root.mjs';
import { githubOver, scratchRepo, sourceAndRemote } from './scratch-git.mjs';

const { GitChange } = loadKit('git-change');
const SCRIPT = path.join(repoRoot, 'node/git-change.mjs');

// A base commit, a head commit that adds file2 and changes large.txt enough to be
// packed as a delta, and the thin bundle between them.
function createTempGitBundle() {
  const { dir: tempDir, git, commit } = scratchRepo({ files: {
    'file1.txt': 'Hello Base World!\nLine 2 Base\nLine 3 Base\n', 'large.txt': 'A'.repeat(5000) + '\n' } });
  const baseSha = git('rev-parse', 'HEAD');
  const headMessage = 'Head commit with delta\n\nCo-Authored-By: Codex <codex@openai.com>';
  const headSha = commit(headMessage, { 'file2.txt': 'New File in Head\n', 'large.txt': 'A'.repeat(2500) + 'MODIFIED' + 'A'.repeat(2500) + '\n' });
  git('bundle', 'create', 'change.bundle', 'HEAD', `^${baseSha}`);
  return {
    tempDir, git, baseSha, headSha, headMessage,
    baseTreeSha: git('rev-parse', baseSha + '^{tree}'),
    headTreeSha: git('rev-parse', headSha + '^{tree}'),
    bundleBytes: new Uint8Array(readFileSync(path.join(tempDir, 'change.bundle'))),
  };
}

// ── Delta Application ────────────────────────────────────────────────────────

test('applyDelta: reproduces exact target bytes from base and copy/insert opcodes', () => {
  const baseText = 'The quick brown fox jumps over the lazy dog.';
  const base = new TextEncoder().encode(baseText);

  // Delta:
  // Base size: 44 (0x2c)
  // Target size: 50 (0x32)
  // Copy "The quick " (offset 0, size 10) -> 0x80 | 0x01 | 0x10 = 0x91, offset=0, size=10
  // Insert "super " (size 6) -> 0x06, "super "
  // Copy "brown fox jumps over the lazy dog." (offset 10, size 34) -> 0x91, offset=10, size=34
  const insertText = 'super ';
  const insertBytes = new TextEncoder().encode(insertText);

  const delta = new Uint8Array([
    44, // base size
    50, // target size
    // Copy 10 bytes from 0:
    0x80 | 0x01 | 0x10, 0, 10,
    // Insert "super ":
    6, ...insertBytes,
    // Copy 34 bytes from 10:
    0x80 | 0x01 | 0x10, 10, 34,
  ]);

  const result = GitChange.applyDelta(base, delta);
  const resultText = new TextDecoder().decode(result);
  assert.equal(resultText, 'The quick super brown fox jumps over the lazy dog.');
});

test('applyDelta: throws on base size mismatch or bounds violations', () => {
  const base = new Uint8Array([1, 2, 3]);
  const badBaseSizeDelta = new Uint8Array([5, 3, 1, 99]);
  assert.throws(() => GitChange.applyDelta(base, badBaseSizeDelta), /Delta base size mismatch/);

  const outOfBoundsCopy = new Uint8Array([3, 10, 0x91, 0, 20]);
  assert.throws(() => GitChange.applyDelta(base, outOfBoundsCopy), /out of base bounds/);
});

// ── Git Object Hashing ─────────────────────────────────────────────────────

test('hashGitObject: matches standard Git SHA-1 hashing', async () => {
  // "hello world\n" blob in git: echo "hello world" | git hash-object --stdin -> 3b18e512dba79e4c8300dd08aeb37f8e728b8dad
  const data = new TextEncoder().encode('hello world\n');
  const sha = await GitChange.hashGitObject('blob', data);
  assert.equal(sha, '3b18e512dba79e4c8300dd08aeb37f8e728b8dad');
});

// ── Envelope Verification ──────────────────────────────────────────────────

test('verifyEnvelope: validates schema, size, and SHA-256 integrity', async () => {
  const bundlePayload = new Uint8Array([1, 2, 3, 4, 5]);
  const b64 = GitChange.toBase64(bundlePayload);
  const sha256 = await RealGH.sha256(bundlePayload);

  const validEnvelope = {
    schema: 'git-change/1',
    repository: 'mehrlander/web-tools',
    proposed_branch: 'codex/test-branch',
    base: '0123456789abcdef0123456789abcdef01234567',
    source_head: 'abcdef0123456789abcdef0123456789abcdef01',
    expected_tree: 'fedcba9876543210fedcba9876543210fedcba98',
    payload: {
      format: 'git-bundle',
      encoding: 'base64',
      byte_count: 5,
      sha256,
      data: b64,
    },
  };

  const verified = await GitChange.verifyEnvelope(JSON.stringify(validEnvelope));
  assert.equal(verified.bundleBytes.length, 5);
  assert.deepEqual(verified.bundleBytes, bundlePayload);

  // Checksum failure
  const corruptedEnvelope = JSON.parse(JSON.stringify(validEnvelope));
  corruptedEnvelope.payload.sha256 = '0000000000000000000000000000000000000000000000000000000000000000';
  await assert.rejects(() => GitChange.verifyEnvelope(corruptedEnvelope), /SHA-256 checksum mismatch/);

  // Unknown schema
  const badSchema = JSON.parse(JSON.stringify(validEnvelope));
  badSchema.schema = 'git-change/99';
  await assert.rejects(() => GitChange.verifyEnvelope(badSchema), /Unsupported schema/);

  // Byte count mismatch
  const badByteCount = JSON.parse(JSON.stringify(validEnvelope));
  badByteCount.payload.byte_count = 100;
  await assert.rejects(() => GitChange.verifyEnvelope(badByteCount), /byte count mismatch/);
});

// ── Real Git Bundle Unpack & Delta Resolution ──────────────────────────────

test('unpackPackfile & inspectChange: round-trips a real Git thin bundle with deltas', async () => {
  const fixture = createTempGitBundle();
  const { baseSha, headSha, headTreeSha, bundleBytes } = fixture;

  // 1. Bundle header parsing
  const header = GitChange.parseBundleHeader(bundleBytes);
  assert.equal(header.version, 2);
  assert.deepEqual(header.prerequisites, [baseSha]);
  assert.equal(header.references.length, 1);
  assert.equal(header.references[0].sha, headSha);
  assert.ok(header.packOffset > 0);

  // 2. Base blob fetcher mock for thin pack deltas
  // In our test, large.txt in HEAD was deltified against large.txt in BASE.
  // The base blob is not in the pack (thin bundle), so unpackPackfile calls fetchBaseBlob!
  const baseLargeBlobSha = fixture.git('rev-parse', `${baseSha}:large.txt`);
  const baseLargeText = 'A'.repeat(5000) + '\n';
  const baseLargeBytes = new TextEncoder().encode(baseLargeText);

  let fetchCalled = false;
  const fetchBaseBlob = async (sha) => {
    if (sha === baseLargeBlobSha) {
      fetchCalled = true;
      return { type: 'blob', data: baseLargeBytes, sha };
    }
    return null;
  };

  const sha256 = await RealGH.sha256(bundleBytes);
  const envelope = {
    schema: 'git-change/1',
    repository: 'test/repo',
    proposed_branch: 'codex/test-branch',
    base: baseSha,
    source_head: headSha,
    expected_tree: headTreeSha,
    commit: {
      subject: 'Head commit with delta',
      message: fixture.headMessage,
    },
    payload: {
      format: 'git-bundle',
      encoding: 'base64',
      byte_count: bundleBytes.length,
      sha256,
      data: GitChange.toBase64(bundleBytes),
    },
  };

  const github = githubOver(fixture.tempDir);
  const fetchBaseTree = async (sha) => (await github('git/trees/' + sha)).tree;
  const inspected = await GitChange.inspectChange(envelope, { fetchBaseBlob, fetchBaseTree, baseTree: fixture.baseTreeSha });
  assert.ok(inspected.valid);
  assert.equal(inspected.headTreeSha, headTreeSha);
  assert.equal(inspected.commit.subject, 'Head commit with delta');
  assert.ok(fetchCalled, 'fetchBaseBlob should have been called to resolve the thin delta');

  // Check changed files list
  assert.deepEqual(inspected.changedFiles.map(f => f.path).sort(), ['file2.txt', 'large.txt'], 'file1.txt did not change');

  // Check content of large.txt matches expected modified text
  const largeObj = inspected.objects.get(inspected.changedFiles.find(f => f.path === 'large.txt').sha);
  assert.ok(largeObj);
  const expectedLargeText = 'A'.repeat(2500) + 'MODIFIED' + 'A'.repeat(2500) + '\n';
  assert.equal(new TextDecoder().decode(largeObj.data), expectedLargeText);
});

test('inspectChange: names a deleted path with a null sha, and a rename as a deletion and an addition', async () => {
  const { json, remote, git, baseSha } = sourceAndRemote({
    base: (dir) => { for (const f of ['keep', 'gone', 'old']) writeFileSync(path.join(dir, f + '.txt'), f + '\n'); },
    head: (dir, git) => { git('rm', '-q', 'gone.txt'); git('mv', 'old.txt', 'new.txt'); chmodSync(path.join(dir, 'new.txt'), 0o755); },
  });
  const github = githubOver(remote);
  const read = async (sha) => (await github('git/trees/' + sha)).tree;
  const baseTree = git('rev-parse', baseSha + '^{tree}');
  const { changedFiles } = await GitChange.inspectChange(json, { baseTree, fetchBaseTree: read });
  const old = git('rev-parse', baseSha + ':old.txt');
  assert.deepEqual(changedFiles.map(f => [f.path, f.sha, f.mode]).sort(), [['gone.txt', null, '100644'], ['new.txt', old, '100755'], ['old.txt', null, '100644']]);

  // A list that lost an entry would read as a deletion.
  await assert.rejects(GitChange.inspectChange(json, { baseTree, fetchBaseTree: async (sha) => (await read(sha)).slice(1) }), /read incompletely/);
  await assert.rejects(GitChange.inspectChange(json), /needs baseTree/);
});

// Adjacent pack entries are separate zlib members, not concatenated streams.
// The bootstrap's pinned pako-git alias matches the browser's Pako 2.1.0.
function adjacentBlobPack({ corruptChecksum = false } = {}) {
  const texts = ['alpha', '', 'beta'];
  const members = texts.map((text, i) => {
    const zipped = deflateSync(Buffer.from(text));
    if (corruptChecksum && i === 0) zipped[zipped.length - 1] ^= 1;
    return Buffer.concat([Buffer.from([0x30 | text.length]), zipped]);
  });
  const header = Buffer.alloc(12);
  header.write('PACK');
  header.writeUInt32BE(2, 4);
  header.writeUInt32BE(texts.length, 8);
  const body = Buffer.concat([header, ...members]);
  return { texts, bytes: new Uint8Array(Buffer.concat([body, createHash('sha1').update(body).digest()])) };
}

test('unpackPackfile: Pako 2 stops at each adjacent zlib member, including an empty blob', async () => {
  const { texts, bytes } = adjacentBlobPack();
  const { objects } = await GitChange.unpackPackfile(bytes);
  assert.equal(objects.size, texts.length);
  for (const text of texts) {
    const data = new TextEncoder().encode(text);
    const sha = await GitChange.hashGitObject('blob', data);
    assert.deepEqual(objects.get(sha).data, data);
  }
});

test('unpackPackfile: bounded member inflation still rejects an invalid Adler-32 checksum', async () => {
  const { bytes } = adjacentBlobPack({ corruptChecksum: true });
  await assert.rejects(GitChange.unpackPackfile(bytes), /Decompression failed for object 0.*incorrect data check/);
});

// ── Security & Edge Cases ──────────────────────────────────────────────────

test('parseTree: rejects illegal path names and directory traversal', () => {
  // Tree entry: mode name\0<20-byte-sha>
  const shaBytes = new Uint8Array(20).fill(1);
  const maliciousEntry = new Uint8Array([
    ...new TextEncoder().encode('100644 ../etc/passwd\0'),
    ...shaBytes,
  ]);
  assert.throws(() => GitChange.parseTree(maliciousEntry), /Illegal filename in tree entry/);

  const dotDotEntry = new Uint8Array([
    ...new TextEncoder().encode('100644 ..\0'),
    ...shaBytes,
  ]);
  assert.throws(() => GitChange.parseTree(dotDotEntry), /Illegal filename in tree entry/);

  const backslashEntry = new Uint8Array([
    ...new TextEncoder().encode('100644 ..\\..\\evil.txt\0'),
    ...shaBytes,
  ]);
  assert.throws(() => GitChange.parseTree(backslashEntry), /Illegal filename in tree entry/);
});

test('inspectChange: rejects mismatch between commit tree and expected_tree', async () => {
  const fixture = createTempGitBundle();
  const { baseSha, headSha, headTreeSha, bundleBytes } = fixture;
  const sha256 = await RealGH.sha256(bundleBytes);

  const baseLargeBlobSha = fixture.git('rev-parse', `${baseSha}:large.txt`);
  const baseLargeBytes = new TextEncoder().encode('A'.repeat(5000) + '\n');
  const fetchBaseBlob = async (sha) => sha === baseLargeBlobSha ? { type: 'blob', data: baseLargeBytes, sha } : null;

  const envelope = {
    schema: 'git-change/1',
    repository: 'test/repo',
    proposed_branch: 'codex/test-branch',
    base: baseSha,
    source_head: headSha,
    expected_tree: '0000000000000000000000000000000000000000', // incorrect tree
    payload: {
      format: 'git-bundle',
      encoding: 'base64',
      byte_count: bundleBytes.length,
      sha256,
      data: GitChange.toBase64(bundleBytes),
    },
  };

  await assert.rejects(() => GitChange.inspectChange(envelope, { fetchBaseBlob }), /Tree SHA mismatch/);

  // Near miss: same 8-char prefix as the real tree, differs from char 9 on.
  const nearMiss = headTreeSha.slice(0, 8) + (headTreeSha[8] === '0' ? '1' : '0') + '0'.repeat(31);
  await assert.rejects(
    () => GitChange.inspectChange({ ...envelope, expected_tree: nearMiss }, { fetchBaseBlob }),
    /Tree SHA mismatch/,
  );
});

// ── Creation Helper CLI (node/git-change.mjs) ───────────────────────────

test('node/git-change.mjs: generates a valid envelope and Web Tools Stage link', () => {
  const fixture = createTempGitBundle();
  const { baseSha, headSha, tempDir } = fixture;
  const outFile = path.join(tempDir, 'output.git-change.json');

  const stdout = execFileSync('node', [
    SCRIPT,
    '--base', baseSha,
    '--head', headSha,
    '--branch', 'codex/test-cli-branch',
    '--out', outFile,
    '--repo', 'mehrlander/web-tools',
    '--pr-base', 'main',
    '--pr-title', 'Test PR Title',
  ], { cwd: tempDir, encoding: 'utf8' });

  assert.ok(stdout.includes('Created Git change package:'));
  assert.ok(stdout.includes('Web Tools Stage Link:'));
  assert.ok(stdout.includes('#gz='));

  const content = readFileSync(outFile, 'utf8');
  const parsed = JSON.parse(content);
  assert.equal(parsed.schema, 'git-change/1');
  assert.equal(parsed.repository, 'mehrlander/web-tools');
  assert.equal(parsed.proposed_branch, 'codex/test-cli-branch');
  assert.equal(parsed.base, baseSha);
  assert.equal(parsed.source_head, headSha);
  assert.equal(parsed.draft_pr?.title, 'Test PR Title');
  assert.equal(parsed.payload.format, 'git-bundle');
  assert.ok(parsed.payload.data.length > 0);
});


test('node/git-change.mjs: names the repository of the origin, and stops where there is none', () => {
  const { baseSha, tempDir, git } = createTempGitBundle(), outFile = path.join(tempDir, 'named.git-change.json');
  const run = () => execFileSync('node', [SCRIPT, '--base', baseSha, '--out', outFile], { cwd: tempDir, encoding: 'utf8', stdio: 'pipe' });
  assert.throws(run, /names no GitHub repository/);
  assert.ok(!existsSync(outFile));
  for (const url of ['https://github.com/me/site.io.git', 'http://local_proxy@127.0.0.1:4567/git/me/site.io']) {
    git('remote', 'add', 'origin', url);
    run();
    assert.equal(JSON.parse(readFileSync(outFile, 'utf8')).repository, 'me/site.io', url);
    git('remote', 'remove', 'origin');
  }
});

// Packaging describes a destination; it must not move a local branch to it.
for (const scenario of [
  { name: 'new destination', branch: 'codex/package-target' },
  { name: 'existing destination at another commit', branch: 'codex/package-target', target: 'base' },
  { name: 'destination already at source head', branch: 'codex/package-target', target: 'head' },
  { name: 'checked-out destination at a newer commit', branch: 'main', newer: true },
  { name: 'default current branch', branch: 'main', defaults: true },
  { name: 'output write failure', branch: 'codex/package-target', target: 'base', failure: 'output' },
  { name: 'invalid destination', branch: 'codex/invalid..branch', failure: 'branch' },
  { name: 'annotated tag source', branch: 'codex/package-target', target: 'base', failure: 'tag' },
]) {
  test(`node/git-change.mjs: preserves local Git state for ${scenario.name}`, () => {
    const fixture = createTempGitBundle();
    const { tempDir, git, baseSha, headSha } = fixture;
    if (scenario.target) git('branch', scenario.branch, scenario.target === 'base' ? baseSha : headSha);
    if (scenario.failure === 'tag') git('tag', '-a', 'source-tag', '-m', 'Annotated source', headSha);
    if (scenario.newer) {
      writeFileSync(path.join(tempDir, 'file1.txt'), 'A newer checked-out commit\n');
      git('add', 'file1.txt');
      git('commit', '-m', 'Newer checked-out commit');
    }
    const snapshot = () => ({
      refs: git('for-each-ref', '--format=%(refname) %(objectname) %(symref)'),
      head: git('rev-parse', 'HEAD'),
      branch: git('symbolic-ref', 'HEAD'),
      index: git('ls-files', '--stage', '-z'),
      status: git('status', '--porcelain', '-uno'),
    });
    const before = snapshot();
    assert.equal(before.status, '');
    const outFile = scenario.failure === 'output'
      ? path.join(tempDir, 'missing-directory', 'output.git-change.json')
      : path.join(tempDir, 'output.git-change.json');
    const args = [SCRIPT, '--base', baseSha,
      '--out', outFile, '--repo', 'test/repo'];
    if (!scenario.defaults) args.push('--head', scenario.failure === 'tag' ? 'source-tag' : headSha, '--branch', scenario.branch);
    const run = () => execFileSync(process.execPath, args, {
      cwd: tempDir, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (scenario.failure) {
      const error = scenario.failure === 'output' ? /ENOENT/
        : scenario.failure === 'tag' ? /Source head must name a commit object/ : /check-ref-format/;
      assert.throws(run, error);
    } else {
      run();
      const envelope = JSON.parse(readFileSync(outFile, 'utf8'));
      assert.equal(envelope.source_head, headSha);
      assert.equal(envelope.proposed_branch, scenario.branch);
      const bytes = Buffer.from(envelope.payload.data, 'base64');
      assert.equal(envelope.payload.byte_count, bytes.length);
      assert.equal(envelope.payload.sha256, createHash('sha256').update(bytes).digest('hex'));
      const bundle = path.join(tempDir, 'packaged.bundle');
      writeFileSync(bundle, bytes);
      const advertised = `${headSha} refs/heads/${scenario.branch}`;
      assert.equal(git('bundle', 'list-heads', bundle), advertised);
      git('bundle', 'verify', bundle);
      assert.equal(git('bundle', 'unbundle', bundle), advertised);
    }
    assert.deepEqual(snapshot(), before, 'packaging must preserve every ref, HEAD, index and tracked working-tree status');
  });
}

test('parseTree: tells a file, a folder, a link and a submodule apart', () => {
  const entry = (mode, name) => Buffer.concat([Buffer.from(mode + ' ' + name + '\0'), Buffer.alloc(20, 1)]);
  const rows = GitChange.parseTree(new Uint8Array(Buffer.concat([
    entry('100644', 'a.txt'), entry('40000', 'dir'), entry('120000', 'link'), entry('160000', 'sub')])));
  assert.deepEqual(Array.from(rows, r => [r.name, r.isBlob, r.isTree, r.isSymlink, r.isSubmodule]), [
    ['a.txt', true, false, false, false], ['dir', false, true, false, false],
    ['link', false, false, true, false], ['sub', false, false, false, true]]);
});
