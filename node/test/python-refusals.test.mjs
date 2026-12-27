// The scans under python/ that a session or a check runs: one that read nothing,
// could not read what it was given or did not know an argument says so and does
// not exit 0, since its silence reads as a clean result.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { put, scratch, scratchRepo } from './scratch-git.mjs';

const run = (script, args, opts = {}) => spawnSync('python3', [path.join(repoRoot, 'python', script + '.py'), ...args],
  { encoding: 'utf8', cwd: repoRoot, ...opts });
const refused = (r, status, why) => {
  assert.equal(r.status, status, r.stdout + r.stderr);
  assert.match(r.stderr + r.stdout, why);
  assert.doesNotMatch(r.stderr, /Traceback/);
};

test('build-tree lists a folder the same way however it is written, linked from the top of its checkout', () => {
  const { dir } = scratchRepo({ files: { 'a/b/c.md': 'x', 'a/d.md': 'x' } });
  const lists = [['a'], ['./a/'], [path.join(dir, 'a')]].map(a => run('build-tree', [...a, '--repo', 'o/r'], { cwd: dir }).stdout);
  assert.match(lists[0], /o\/r\/blob\/main\/a\/b\/c\.md/);
  assert.equal(lists[1], lists[0]);
  assert.equal(lists[2], lists[0]);
  assert.equal(run('build-tree', ['.', '--repo', 'o/r'], { cwd: path.join(dir, 'a') }).stdout, lists[0]);
  refused(run('build-tree', [put(scratch(), { 'x.md': 'x' })]), 1, /--all/);
});

test('code-shape refuses a prefix that holds no code, and takes one with a slash', () => {
  const { dir } = scratchRepo({ files: { 'lib/a.js': 'const a = "\ufffd";\n', 'lib/b.js': new Uint8Array([47, 47, 32, 233, 10]) } });
  refused(run('code-shape', ['nope'], { cwd: dir }), 2, /no tracked code under nope/);
  const r = run('code-shape', ['--json', 'lib/'], { cwd: dir });
  assert.equal(r.status, 0, r.stderr);
  const text = run('code-shape', ['lib'], { cwd: dir }).stdout;
  assert.match(text.slice(text.indexOf('not in UTF-8')), /lib\/b\.js/);
  assert.doesNotMatch(text.slice(text.indexOf('not in UTF-8')).split('\n\n')[0], /lib\/a\.js/);
});

test('comment-blocks writes nothing when git fails, no comment is found or an option is unknown', () => {
  const dir = put(scratch(), { 'a.js': '// said\n', 'out.json': 'kept' });
  refused(run('comment-blocks', [dir, '--emit', 'out.json'], { env: { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(dir) } }), 1, /git could not list/);
  assert.equal(readFileSync(path.join(dir, 'out.json'), 'utf8'), 'kept');
  const { dir: repo } = scratchRepo({ files: { 'a.js': 'let a;\n' } });
  refused(run('comment-blocks', [repo, '--emit', 'out.json']), 1, /no comment found/);
  assert.equal(existsSync(path.join(repo, 'out.json')), false);
  refused(run('comment-blocks', [repo, '--emmit', 'out.json']), 2, /unrecognized/);
  put(repo, { 'a.js': '// This says what the file does.\nlet a;\n' });
  assert.equal(run('comment-blocks', [repo, '--emit', 'out.json']).status, 0);
  assert.deepEqual(readdirSync(repo).filter(f => f.endsWith('.tmp')), []);
});

test('text-carriers names an authored file it could not read, counts a supplied one, and refuses an empty prefix', () => {
  const vocab = readFileSync(path.join(repoRoot, 'docs/text-fields.csv'), 'utf8');
  const { dir } = scratchRepo({ files: { 'docs/text-fields.csv': vocab, 'README.md': 'docs/text-fields.csv\n', 'data/source/bad.json': '{bad' } });
  const fine = run('text-carriers', [dir, '--check']);
  assert.equal(fine.status, 0, fine.stdout + fine.stderr);
  assert.match(fine.stderr, /1 supplied file/);
  const { dir: own } = scratchRepo({ files: { 'docs/text-fields.csv': vocab, 'README.md': 'docs/text-fields.csv\n', 'mine.json': '{bad' } });
  refused(run('text-carriers', [own, '--check']), 1, /mine\.json could not be read/);
  refused(run('text-carriers', [own, 'nope']), 2, /no data file under nope/);
});

test('every address this repository declares in .web-tools.json resolves', () => {
  const r = run('declared-paths', ['.', '--check']);
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
