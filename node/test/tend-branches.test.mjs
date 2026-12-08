// skills/tend/branches.py: the tend skill's branch classes, one fixture branch
// for each, through the real command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const T = mkdtempSync(path.join(tmpdir(), 'tend-branches-'));
const GIT = { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_0: 'push.negotiate', GIT_CONFIG_VALUE_0: 'false',
              GIT_CONFIG_KEY_1: 'commit.gpgsign', GIT_CONFIG_VALUE_1: 'false',
              GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
const env = { ...process.env, ...GIT };
const git = (cwd, ...a) => execFileSync('git', ['-C', cwd, ...a], { encoding: 'utf8', env }).trim();
const write = (dir, f, text) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), text); };
const repo = (name, files) => {
  const bare = path.join(T, name + '.git'), work = path.join(T, name);
  execFileSync('git', ['init', '-q', '--bare', '-b', 'main', bare], { env });
  execFileSync('git', ['init', '-q', '-b', 'main', work], { env });
  for (const [f, text] of Object.entries(files)) write(work, f, text);
  git(work, 'add', '-A'); git(work, 'commit', '-qm', 'seed');
  git(work, 'remote', 'add', 'origin', bare); git(work, 'push', '-q', 'origin', 'main');
  return work;
};
const commit = (work, files, msg) => { for (const [f, t] of Object.entries(files)) write(work, f, t); git(work, 'add', '-A'); git(work, 'commit', '-qm', msg); };
const branch = (work, name, files) => {
  git(work, 'checkout', '-q', '-b', name, 'main'); commit(work, files, name);
  git(work, 'push', '-q', 'origin', name); git(work, 'checkout', '-q', 'main');
};

test('each branch lands in the class the skill table names', () => {
  const store = repo('store', { '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': JSON.stringify({ repos: { 'acme/ev': { openPRs: [{ number: 3, head: 'claude/open' }] } } }),
    'state/sessions.json': '{"rows":[]}' });
  const ev = repo('ev', { 'a.md': 'one\n', 'shared.md': 'shared\n',
    'p.md': 'base\n', 'x/README.md': 'x\n', 'y/README.md': 'y\n', 'z/README.md': 'z\n' });
  git(ev, 'branch', 'claude/ancestor'); git(ev, 'push', '-q', 'origin', 'claude/ancestor');
  branch(ev, 'claude/novel', { 'b.md': 'only here\nand here\n' });
  // A new folder whose README shares a name too common on main to mean a move,
  // and a new file whose bytes main already holds at another path.
  branch(ev, 'claude/new-folder', { 'w/README.md': 'a new probe\n' });
  branch(ev, 'claude/copied', { 'elsewhere/copy.md': 'shared\n' });
  branch(ev, 'claude/open', { 'o.md': 'under review\n' });
  branch(ev, 'claude/picked', { 'c.md': 'picked\n' });
  branch(ev, 'claude/echoed', { 'a.md': 'one\nx\n' });
  // main held p.md's bytes only on a side line a conflict merge resolved away.
  branch(ev, 'claude/merged-away', { 'p.md': 'X\n' });
  git(ev, 'checkout', '-q', '-b', 'side', 'main'); commit(ev, { 'p.md': 'X\n' }, 'side');
  git(ev, 'checkout', '-q', 'main'); commit(ev, { 'p.md': 'Z\n' }, 'main edits p');
  try { git(ev, 'merge', '-q', '--no-edit', 'side'); } catch {}
  write(ev, 'p.md', 'Y\n'); git(ev, 'add', '-A'); git(ev, 'commit', '-qm', 'resolve');
  // main takes c.md as the branch wrote it, and a.md past the branch's version.
  commit(ev, { 'c.md': 'picked\n', 'a.md': 'one\nx\ny\n' }, 'main moves'); git(ev, 'push', '-q', 'origin', 'main');
  git(ev, 'fetch', '-q', 'origin');

  const out = JSON.parse(execFileSync('python3', [path.join(repoRoot, 'skills/tend/branches.py'),
    '--store', path.join(store, 'notes'), '--json'],
    { encoding: 'utf8', env: { ...env, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/ev': ev }) }, cwd: store }));
  const cls = Object.fromEntries(out.map(r => [r.branch, r.class]));
  assert.deepEqual(cls, { 'claude/ancestor': 'ancestor', 'claude/novel': 'novel', 'claude/open': 'open',
    'claude/picked': 'content-settled', 'claude/echoed': 'residue-free',
    'claude/new-folder': 'novel', 'claude/copied': 'content-settled', 'claude/merged-away': 'content-settled' });
  const novel = out.find(r => r.branch === 'claude/novel');
  assert.equal(novel.residue, 2);  // added lines, not files with a unique line
  assert.deepEqual(novel.paths, ['b.md']);
  assert.deepEqual(out.find(r => r.branch === 'claude/new-folder').paths, ['w/README.md']);
});

test('a novel branch a finding names is covered until it is pushed again, and age skips nothing', () => {
  const store = repo('store2', { '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': '{"repos":{}}', 'state/sessions.json': '{"rows":[]}' });
  const ev = repo('ev2', { 'a.md': 'one\n' });
  branch(ev, 'claude/named', { 'b.md': 'only here\n' });
  // An old branch: a window keyed to the previous pass would have skipped it.
  git(ev, 'checkout', '-q', '-b', 'claude/old', 'main');
  write(ev, 'c.md', 'old work\n'); git(ev, 'add', '-A');
  execFileSync('git', ['-C', ev, 'commit', '-qm', 'old'], { env: { ...env, GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z' } });
  git(ev, 'push', '-q', 'origin', 'claude/old'); git(ev, 'checkout', '-q', 'main');
  git(ev, 'fetch', '-q', 'origin');
  const opts = { encoding: 'utf8', env: { ...env, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/ev': ev }) }, cwd: store };
  const f = path.join(T, 'f2.json');
  writeFileSync(f, JSON.stringify({ kind: 'unreached', title: 'Named', subjects: ['acme/ev@claude/named'], why: 'w', next: 'n' }));
  const id = execFileSync('python3', [path.join(repoRoot, 'skills/tend/findings.py'), '--store', path.join(store, 'notes'),
    '--author', 'claude/test', 'add', f], opts).split(' ')[0];
  const run = () => Object.fromEntries(JSON.parse(execFileSync('python3', [path.join(repoRoot, 'skills/tend/branches.py'),
    '--store', path.join(store, 'notes'), '--json'], opts)).map(r => [r.branch, r]));

  let rows = run();
  assert.equal(rows['claude/old'].class, 'novel');
  assert.equal(rows['claude/old'].covered, undefined);
  assert.deepEqual([rows['claude/named'].covered, rows['claude/named'].moved], [id, '']);
  // Whole seconds: push in a later second than the finding was written.
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100);
  git(ev, 'checkout', '-q', 'claude/named'); commit(ev, { 'b.md': 'only here\nand more\n' }, 'more');
  git(ev, 'push', '-q', 'origin', 'claude/named'); git(ev, 'checkout', '-q', 'main'); git(ev, 'fetch', '-q', 'origin');
  rows = run();
  assert.equal(rows['claude/named'].covered, id);
  assert.ok(rows['claude/named'].moved, 'a covered branch pushed after the finding is due again');
});
