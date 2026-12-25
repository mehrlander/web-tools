// Explicit capture records preserve source snapshots while live links stay checked.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, unlinkSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const script = path.join(repoRoot, 'python', 'dead-links.py');
const raw = '[old helper](https://github.com/example/capture-test-store/blob/main/gone.py)\n';
const blob = text => createHash('sha1').update(`blob ${Buffer.byteLength(text)}\0`).update(text).digest('hex');
const source = `https://github.com/example/recorded-source/blob/${'a'.repeat(40)}/frozen.md`;

function withFixture(fn) {
  const dir = mkdtempSync(path.join(tmpdir(), 'dead-links-captures-'));
  const root = path.join(dir, 'consumer');
  const store = path.join(dir, 'capture-test-store');
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  env.CAPTURE_TEST_STORE = store;
  env.PYTHONUTF8 = '1';
  mkdirSync(path.join(root, 'source'), { recursive: true });
  mkdirSync(store);
  const git = (...args) => execFileSync('git', ['-c', 'core.autocrlf=false', '-C', root, ...args], {
    env, encoding: 'utf8', stdio: 'pipe', windowsHide: true,
  });
  for (const file of ['source/frozen.md', 'source/neighbor.md', 'live.md']) {
    writeFileSync(path.join(root, file), raw);
  }
  git('init', '-q');
  git('add', '.');
  const manifest = path.join(root, 'captures.json');
  const data = { version: 1, captures: [{ path: 'source/frozen.md', git_blob: blob(raw), source }] };
  const save = (value = data) => writeFileSync(manifest, JSON.stringify(value));
  const run = (capture = true) => {
    const result = spawnSync('python3', [script, root, '--owner=example', '--check', ...(capture ? [`--captures=${manifest}`] : [])], {
      env, encoding: 'utf8', windowsHide: true,
    });
    assert.ifError(result.error);
    return { code: result.status, out: result.stdout + result.stderr };
  };
  try { return fn({ dir, root, data, save, run, git }); }
  finally {
    const resolved = path.resolve(dir);
    assert.equal(path.dirname(resolved), path.resolve(tmpdir()));
    assert.ok(path.basename(resolved).startsWith('dead-links-captures-'));
    rmSync(resolved, { recursive: true, force: true });
  }
}

test('without a manifest, captured and neighboring live links are all checked', () => withFixture(({ run }) => {
  const result = run(false);
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /dead-links: 3 dead/);
  assert.doesNotMatch(result.out, /== historical:/);
}));

test('an exact capture is historical while live and same-folder links still fail', () => withFixture(({ save, run }) => {
  save();
  const result = run();
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /dead-links: 2 dead/);
  assert.match(result.out, /== historical: 1 unchanged source capture/);
  assert.match(result.out, /live\.md:/);
  assert.match(result.out, /source\/neighbor\.md:/);
  assert.doesNotMatch(result.out, /source\/frozen\.md:\d/);
}));

test('a capture alone passes while reporting the historical coverage explicitly', () => withFixture(({ save, run, git }) => {
  git('rm', '-f', '--', 'live.md', 'source/neighbor.md');
  save();
  const result = run();
  assert.equal(result.code, 0, result.out);
  assert.match(result.out, /dead-links: 0 dead, 0 unverifiable/);
  assert.match(result.out, /current links not checked/);
}));

test('modified captures fail before scanning', () => withFixture(({ root, save, run }) => {
  save();
  writeFileSync(path.join(root, 'source/frozen.md'), raw + 'changed\n');
  const result = run();
  assert.equal(result.code, 2, result.out);
  assert.match(result.out, /capture changed: source\/frozen\.md/);
  assert.doesNotMatch(result.out, /== historical:/);
}));

test('missing captures fail before scanning', () => withFixture(({ root, save, run }) => {
  save();
  unlinkSync(path.join(root, 'source/frozen.md'));
  const result = run();
  assert.equal(result.code, 2, result.out);
  assert.doesNotMatch(result.out, /== historical:/);
}));

test('untracked captures cannot exempt current links', () => withFixture(({ save, run, git }) => {
  git('rm', '--cached', '-q', '--', 'source/frozen.md');
  save();
  const result = run();
  assert.equal(result.code, 2, result.out);
  assert.match(result.out, /capture is not tracked/);
}));

test('Windows checkout line endings retain the recorded canonical Markdown blob', () => withFixture(({ root, save, run }) => {
  save();
  writeFileSync(path.join(root, 'source/frozen.md'), raw.replaceAll('\n', '\r\n'));
  const result = run();
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /== historical: 1/);
}));

test('paths must be canonical relative Markdown filenames, without patterns', () => withFixture(({ data, save, run }) => {
  for (const bad of ['../frozen.md', '/frozen.md', 'C:/frozen.md', 'source\\frozen.md',
    'source/*.md', 'source/?.md', 'source/[f].md', 'source//frozen.md', 'source/./frozen.md',
    'source/frozen.txt', 'source/\0.md']) {
    const value = structuredClone(data);
    value.captures[0].path = bad;
    save(value);
    const result = run();
    assert.equal(result.code, 2, `${JSON.stringify(bad)}: ${result.out}`);
    assert.match(result.out, /capture path must be a relative Markdown file/);
  }
}));

test('duplicate records, bad blobs and moving source references are rejected', () => withFixture(({ data, save, run }) => {
  const duplicate = structuredClone(data);
  duplicate.captures.push(structuredClone(duplicate.captures[0]));
  save(duplicate);
  assert.match(run().out, /duplicate capture/);
  for (const [field, value, why] of [['git_blob', 'not-a-blob', /invalid Git blob/],
    ['source', source.replace('a'.repeat(40), 'main'), /capture source must/], ['source', null, /must be strings/]]) {
    const bad = structuredClone(data);
    bad.captures[0][field] = value;
    save(bad);
    const result = run();
    assert.equal(result.code, 2);
    assert.match(result.out, why);
  }
}));

test('malformed manifests fail with a diagnostic and exit 2', () => withFixture(({ save, run }) => {
  for (const bad of [null, [], {}, { version: true, captures: [] }, { version: 2, captures: [] },
    { version: 1, captures: {} }, { version: 1, captures: [null] }]) {
    save(bad);
    const result = run();
    assert.equal(result.code, 2, result.out);
    assert.match(result.out, /FAIL:/);
  }
}));

test('the source URL is a recorded citation, not an assertion of remote verification', () => withFixture(({ data, save, run }) => {
  const citation = source.replace('a'.repeat(40), 'b'.repeat(40));
  data.captures[0].source = citation;
  save();
  const result = run();
  assert.equal(result.code, 1, result.out);
  assert.ok(result.out.includes(`recorded source ${citation}`));
}));

test('captured instruction references remain historical while live instructions fail', () => withFixture(({ root, data, save, run, git }) => {
  const text = '/portable:retired-capture-test-skill\n';
  writeFileSync(path.join(root, 'source/AGENTS.md'), text);
  writeFileSync(path.join(root, 'AGENTS.md'), text);
  git('add', '.');
  data.captures[0].path = 'source/AGENTS.md';
  data.captures[0].git_blob = blob(text);
  save();
  const result = run();
  assert.equal(result.code, 1, result.out);
  assert.match(result.out, /AGENTS\.md:1.*retired-capture-test-skill/);
  assert.doesNotMatch(result.out, /source\/AGENTS\.md:1/);
}));

test('a parent symlink or Windows junction cannot escape the scanned checkout', () => withFixture(({ dir, root, data, save, run, git }) => {
  const outside = path.join(dir, 'outside');
  mkdirSync(outside);
  writeFileSync(path.join(outside, 'frozen.md'), raw);
  symlinkSync(outside, path.join(root, 'escaped'), process.platform === 'win32' ? 'junction' : 'dir');
  git('update-index', '--add', '--cacheinfo', `100644,${blob(raw)},escaped/frozen.md`);
  data.captures[0].path = 'escaped/frozen.md';
  save();
  const result = run();
  assert.equal(result.code, 2, result.out);
  assert.match(result.out, /capture escapes the scanned checkout/);
}));
