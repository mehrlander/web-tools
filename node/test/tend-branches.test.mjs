// skills/tend/branches.py: the tend skill's branch classes, one fixture branch
// for each, through the real command line.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { GIT_ENV, git, put, scratch, scratchRepo } from './scratch-git.mjs';

const repo = (files) => scratchRepo({ files, origin: true }).dir;
const commit = (work, files, msg, date) => {
  put(work, files); git(work, 'add', '-A');
  execFileSync('git', ['commit', '-qm', msg], { cwd: work, env: { ...GIT_ENV, ...(date && { GIT_COMMITTER_DATE: date }) } });
};
const branch = (work, name, files) => {
  git(work, 'checkout', '-q', '-b', name, 'main'); commit(work, files, name);
  git(work, 'push', '-q', 'origin', name); git(work, 'checkout', '-q', 'main');
};

test('each branch lands in the class the skill table names', () => {
  const store = repo({ '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': JSON.stringify({ repos: { 'acme/ev': { openPRs: [{ number: 3, head: 'claude/open' }] } } }),
    'state/sessions.json': '{"rows":[]}' });
  const ev = repo({ 'a.md': 'one\n', 'shared.md': 'shared\n',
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
  put(ev, { 'p.md': 'Y\n' }); git(ev, 'add', '-A'); git(ev, 'commit', '-qm', 'resolve');
  // main takes c.md as the branch wrote it, and a.md past the branch's version.
  commit(ev, { 'c.md': 'picked\n', 'a.md': 'one\nx\ny\n' }, 'main moves'); git(ev, 'push', '-q', 'origin', 'main');
  git(ev, 'fetch', '-q', 'origin');

  const out = JSON.parse(execFileSync('python3', [path.join(repoRoot, 'skills/tend/branches.py'),
    '--store', path.join(store, 'notes'), '--json'],
    { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/ev': ev }) }, cwd: store }));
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
  const store = repo({ '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '',
    'state/activity.json': '{"repos":{}}', 'state/sessions.json': '{"rows":[]}' });
  const ev = repo({ 'a.md': 'one\n' });
  branch(ev, 'claude/named', { 'b.md': 'only here\n' });
  // An old branch: a window keyed to the previous pass would have skipped it.
  git(ev, 'checkout', '-q', '-b', 'claude/old', 'main');
  commit(ev, { 'c.md': 'old work\n' }, 'old', '2020-01-01T00:00:00Z');
  git(ev, 'push', '-q', 'origin', 'claude/old'); git(ev, 'checkout', '-q', 'main');
  git(ev, 'fetch', '-q', 'origin');
  const opts = { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/ev': ev }) }, cwd: store };
  const f = path.join(put(scratch(), { 'f2.json': { kind: 'unreached', title: 'Named', subjects: ['acme/ev@claude/named'], why: 'w', next: 'n' } }), 'f2.json');
  const id = execFileSync('python3', [path.join(repoRoot, 'skills/tend/findings.py'), '--store', path.join(store, 'notes'),
    '--author', 'claude/test', 'add', f], opts).split(' ')[0];
  const run = () => Object.fromEntries(JSON.parse(execFileSync('python3', [path.join(repoRoot, 'skills/tend/branches.py'),
    '--store', path.join(store, 'notes'), '--json'], opts)).map(r => [r.branch, r]));

  let rows = run();
  assert.equal(rows['claude/old'].class, 'novel');
  assert.equal(rows['claude/old'].covered, undefined);
  assert.deepEqual([rows['claude/named'].covered, rows['claude/named'].moved], [id, '']);
  // Whole seconds: the push is dated in a later one than the finding was written.
  git(ev, 'checkout', '-q', 'claude/named');
  commit(ev, { 'b.md': 'only here\nand more\n' }, 'more', new Date(Date.now() + 5000).toISOString());
  git(ev, 'push', '-q', 'origin', 'claude/named'); git(ev, 'checkout', '-q', 'main'); git(ev, 'fetch', '-q', 'origin');
  rows = run();
  assert.equal(rows['claude/named'].covered, id);
  assert.ok(rows['claude/named'].moved, 'a covered branch pushed after the finding is due again');
});

test('new work under a name main knows, and work that only takes away, are listed', () => {
  const store = repo({ '.web-tools.json': '{"notes":"notes"}\n', 'notes/.keep': '', 'state/activity.json': '{"repos":{}}' });
  const six = 'one\ntwo\nthree\nfour\nfive\nsix\n';
  const ev = repo({ 'keep.md': six, 'page.md': six, 'a/run.py': 'print(1)\n', 'b/guide.md': six, 'old/plan.txt': 'x\n' });
  git(ev, 'rm', '-q', 'old/plan.txt'); git(ev, 'commit', '-qm', 'drop the plan'); git(ev, 'push', '-q', 'origin', 'main');
  branch(ev, 'claude/same-name', { 'c/run.py': 'def new():\n  return 2\n' });
  branch(ev, 'claude/moved', { 'd/guide.md': six + 'seven\n' });
  branch(ev, 'claude/new-plan', { 'old/plan.txt': 'a new plan\n' });
  branch(ev, 'claude/deletes', { 'keep.md': null });
  branch(ev, 'claude/cuts', { 'page.md': 'one\n' });
  git(ev, 'fetch', '-q', 'origin');
  const list = (...a) => spawnSync('python3', [path.join(repoRoot, 'skills/tend/branches.py'), '--store', path.join(store, 'notes'), ...a],
    { encoding: 'utf8', env: { ...GIT_ENV, FINDINGS_CHECKOUTS: JSON.stringify({ 'acme/ev': ev }) }, cwd: store });
  const cls = Object.fromEntries(JSON.parse(list('--json').stdout).map(r => [r.branch, r.class]));
  assert.deepEqual(cls, { 'claude/same-name': 'novel', 'claude/moved': 'content-settled', 'claude/new-plan': 'novel',
    'claude/deletes': 'novel', 'claude/cuts': 'novel' });
  const plain = list();
  assert.match(plain.stdout, /acme\/ev@claude\/cuts [^\n]* 0 lines in 1 path\(s\), 5 taken away that main keeps/);
  assert.equal(plain.stderr, '');
  git(store, 'rm', '-q', 'state/activity.json'); git(store, 'commit', '-qm', 'x'); git(store, 'push', '-q', 'origin', 'main');
  assert.match(list().stderr, /open pull requests unknown: state\/activity\.json could not be read/);
});
