// skills/hooks/inquiry-pending.py: the SessionStart hook that names the
// inquiry records waiting on the current session. Both halves are asserted:
// one line per draft its program's standing session keeps and per open record whose
// Next: names it, whichever web-tools checkout holds them, capped with a
// "+N more" tail; and silence for another session, a session with no cloud
// id, a root with no checkout, and an unreadable record.
//
// Driven as a subprocess with a built tree: the hook's contract is
// (CLAUDE_PROJECT_DIR and CLAUDE_CODE_REMOTE_SESSION_ID in, stdout out,
// always exit 0).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { repoRoot } from '../repo-root.mjs';

const HOOK = path.join(repoRoot, 'skills/hooks/inquiry-pending.py');

const record = (id, status, program) => `---
id: ${id}
title: Question ${id}
status: ${status}
program: ${program}
opened: 2026-11-28
---
# Question ${id}

Goal: a test record.

## Progress log

- 2026-11-28: Opened. Next: the ${program[0].toUpperCase() + program.slice(1)} standing session takes it up.
`;

// A checkout holding inquiries/ (such as web-tools-private); the hook
// finds it at the root, one level down, or as a sibling web-tools-private.
// The 'many' case below keeps the older tracker/inquiries/ layout, which the
// hook still reads where no inquiries/ folder exists.
const checkout = (dir, recs) => {
  mkdirSync(path.join(dir, 'inquiries'), { recursive: true });
  for (const [id, status, program] of recs) writeFileSync(path.join(dir, 'inquiries', `${id}.md`), record(id, status, program));
};
const programs = path.join(mkdtempSync(path.join(os.tmpdir(), 'inquiry-pending-programs-')), 'programs.json');
writeFileSync(programs, JSON.stringify({ programs: [{ name: 'alpha', session: 'session_04Prog' }, { name: 'lead', session: 'session_01Lead' }, { name: 'else', session: 'session_02Else' }] }));
const run = (root, remote, overrides = {}) => execFileSync('python3', [HOOK], {
  env: { ...process.env, CLAUDE_PROJECT_DIR: root, CLAUDE_CODE_REMOTE_SESSION_ID: remote, INQUIRY_PENDING_TODAY: '2026-12-02', WEB_TOOLS_PROGRAMS: programs, ...overrides },
  encoding: 'utf8', input: '{"session_id":"0a1b2c3d-0000"}',
}).replace(/\r\n/g, '\n').trim();

const tmp = mkdtempSync(path.join(os.tmpdir(), 'inquiry-pending-'));
const root = path.join(tmp, 'work');
checkout(path.join(root, 'web-tools'), [
  ['mine-aaaaaa', 'draft', 'lead'],
  ['other-bbbbbb', 'draft', 'else'],
  ['taken-cccccc', 'open', 'lead'],
]);

test('a draft of this session\'s program, and an open record whose Next: names its standing session, are each named in one line', () => {
  assert.equal(run(root, 'cse_01Lead'),
    'Draft inquiry your program keeps, not yet taken up: inquiries/mine-aaaaaa.md, "Question mine-aaaaaa" '
    + '(last log entry 2026-11-28, 4 days ago). Take it up and set status: open, per the inquiries skill. '
    + 'Page: https://mehrlander.github.io/web-tools/pages/inquiry.html#id=mine-aaaaaa\n'
    + 'Inquiry step naming you: inquiries/taken-cccccc.md, "Question taken-cccccc". '
    + 'Goal: a test record. Next: the Lead standing session takes it up. Take the step, or a better one toward the Goal. '
    + 'Page: https://mehrlander.github.io/web-tools/pages/inquiry.html#id=taken-cccccc');
});

test('the checkout may be the project root itself', () => {
  assert.match(run(path.join(root, 'web-tools'), 'cse_01Lead'), /mine-aaaaaa/);
});

test('a container estate, its main checkout and a linked task all find the canonical inquiry store', () => {
  const estate = path.join(tmp, 'containers');
  const store = path.join(estate, 'web-tools-private', 'main');
  checkout(store, [['canonical-aaaaaa', 'draft', 'lead']]);
  mkdirSync(path.join(store, '.git'));
  const main = path.join(estate, 'web-tools', 'main');
  mkdirSync(path.join(main, '.git'), { recursive: true });
  for (const taskName of ['trial', 'main']) {
    const task = path.join(estate, 'web-tools', 'worktrees', taskName);
    mkdirSync(task, { recursive: true });
    writeFileSync(path.join(task, '.git'), 'gitdir: fixture-admin\n');
    assert.match(run(task, 'cse_01Lead'), /canonical-aaaaaa/, task);
  }
  for (const start of [estate, main, store, path.join(main, 'skills')]) {
    mkdirSync(start, { recursive: true });
    const output = run(start, 'cse_01Lead');
    assert.equal(output.split('\n').length, 1, start);
    assert.match(output, /canonical-aaaaaa/, start);
  }
});

test('the current private declarations supply program reminders without an override', () => {
  const estate = path.join(tmp, 'private-programs');
  const store = path.join(estate, 'web-tools-private', 'main');
  checkout(store, [['program-aaaaaa', 'open', 'fixture']]);
  writeFileSync(path.join(store, 'inquiries', 'program-aaaaaa.md'),
    record('program-aaaaaa', 'open', 'fixture'));
  writeFileSync(path.join(store, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'fixture', session: 'session_08Fixture' }] }));
  assert.match(run(estate, 'cse_08Fixture', { WEB_TOOLS_PROGRAMS: '' }), /program-aaaaaa/);
  assert.equal(run(estate, 'cse_08Fixture', { WEB_TOOLS_PROGRAMS: programs }), '', 'an explicit override remains authoritative');
});

test('a canonical private store wins over retained public trackers and legacy private clones', () => {
  const estate = path.join(tmp, 'coexisting-stores');
  const publicRoot = path.join(estate, 'web-tools');
  const legacy = path.join(estate, 'web-tools-private-main');
  const current = path.join(estate, 'web-tools-private', 'main');
  for (const [dir, id, session] of [
    [publicRoot, 'old-public-aaaaaa', 'session_01Old'],
    [legacy, 'old-private-bbbbbb', 'session_01Old'],
    [current, 'current-cccccc', 'session_08Current'],
  ]) {
    checkout(dir, [[id, 'open', 'fixture']]);
    mkdirSync(path.join(dir, '.git'));
    writeFileSync(path.join(dir, 'inquiries', `${id}.md`),
      record(id, 'open', 'fixture'));
    writeFileSync(path.join(dir, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'fixture', session }] }));
  }
  const checker = path.join(repoRoot, 'skills', 'inquiries', 'inquiry_check.py');
  for (const cwd of [estate, publicRoot, legacy, current]) {
    const output = run(cwd, 'cse_08Current', { WEB_TOOLS_PROGRAMS: '' });
    assert.equal(output.split('\n').length, 1, cwd);
    assert.match(output, /current-cccccc/, cwd);
    assert.doesNotMatch(output, /old-public|old-private/, cwd);
    assert.equal(run(cwd, 'cse_01Old', { WEB_TOOLS_PROGRAMS: '' }), '', cwd);
    const rows = JSON.parse(execFileSync('python3', [checker, '--json', 'pending', 'cse_08Current'], {
      cwd, encoding: 'utf8', env: { ...process.env, WEB_TOOLS_PROGRAMS: '' },
    }));
    assert.deepEqual(rows.next.map(row => row.id), ['current-cccccc'], cwd);
  }
});

test('legacy sibling stores are supported and archive copies are not scanned', () => {
  const estate = path.join(tmp, 'legacy');
  const publicRoot = path.join(estate, 'web-tools');
  mkdirSync(path.join(publicRoot, '.git'), { recursive: true });
  checkout(path.join(estate, 'web-tools-private-main'), [['legacy-aaaaaa', 'draft', 'lead']]);
  checkout(path.join(estate, '_archive', 'old-private'), [['retired-aaaaaa', 'draft', 'lead']]);
  checkout(path.join(estate, 'web-tools-private', 'archive', 'old-private'), [['retired-bbbbbb', 'draft', 'lead']]);
  assert.match(run(publicRoot, 'cse_01Lead'), /legacy-aaaaaa/);
  const output = run(estate, 'cse_01Lead');
  assert.match(output, /legacy-aaaaaa/);
  assert.doesNotMatch(output, /retired-/);
});

test('a store still on the older tracker/inquiries/ layout is read; a program\'s standing session is named by its program, and the lines stop at six with a +N more tail', () => {
  const many = path.join(tmp, 'many');
  const d = path.join(many, 'tracker', 'inquiries');
  mkdirSync(d, { recursive: true });
  for (let i = 0; i < 8; i++) {
    const id = `step${i}-aaaaaa`;
    writeFileSync(path.join(d, `${id}.md`), record(id, 'open', 'other')
      .replace('Next: the Other standing session takes it up.', 'Next: the Alpha standing session lands it.'));
  }
  const lines = run(many, 'cse_04Prog').split('\n');
  assert.equal(lines.length, 6);
  assert.match(lines[0], /^Inquiry step naming you: tracker\/inquiries\/step0-aaaaaa\.md, .*Next: the Alpha standing session lands it\./);
  assert.equal(lines[5], '+3 more; `inquiry_check.py pending cse_04Prog --main` lists them all.');
});

// A checkout one push behind its origin/main: the checkout still gives the step
// to the Lead standing session, and main has it waiting on the owner.
const behind = (name) => {
  const estate = path.join(tmp, name);
  const store = path.join(estate, 'web-tools-private');
  const origin = path.join(estate, 'origin.git');
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_(DIR|WORK_TREE|INDEX_FILE|PREFIX|COMMON_DIR)$/.test(k)));
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { encoding: 'utf8', env, stdio: ['ignore', 'pipe', 'pipe'] });
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  checkout(store, [['done-aaaaaa', 'open', 'lead']]);
  git(store, 'init', '-q', '-b', 'main');
  git(store, 'remote', 'add', 'origin', origin);
  git(store, 'add', '.'); git(store, 'commit', '-qm', 'one'); git(store, 'push', '-q', 'origin', 'main');
  const other = path.join(estate, 'other');
  git(estate, 'clone', '-q', origin, other);
  const file = path.join(other, 'inquiries', 'done-aaaaaa.md');
  writeFileSync(file, `${readFileSync(file, 'utf8')}- 2026-11-29: Built. Next: the owner answers the call.\n`);
  checkout(other, [['new-bbbbbb', 'open', 'lead']]);
  git(other, 'add', '.'); git(other, 'commit', '-qm', 'two'); git(other, 'push', '-q', 'origin', 'main');
  return { estate, store, origin, git };
};

test('the records are read from a freshly fetched origin/main, and the checkout is left as it was', () => {
  const { estate, store, git } = behind('behind');
  const edited = path.join(store, 'inquiries', 'draft-note.txt');
  writeFileSync(edited, 'uncommitted');
  const was = [git(store, 'rev-parse', 'HEAD'), git(store, 'status', '--porcelain')];
  const output = run(estate, 'cse_01Lead');
  assert.match(output, /new-bbbbbb/, 'a step only main has');
  assert.doesNotMatch(output, /done-aaaaaa/, 'a step main has passed to the owner');
  assert.deepEqual([git(store, 'rev-parse', 'HEAD'), git(store, 'status', '--porcelain')], was);
  const pending = (...args) => JSON.parse(execFileSync('python3', [path.join(repoRoot, 'skills/inquiries/inquiry_check.py'), '--root', store, '--json', 'pending', 'cse_01Lead', ...args],
    { encoding: 'utf8', env: { ...process.env, WEB_TOOLS_PROGRAMS: programs } })).next.map(row => row.id);
  assert.deepEqual(pending('--main'), ['new-bbbbbb']);
  assert.deepEqual(pending(), ['done-aaaaaa'], 'by hand, the working tree is still the default');
});

test('where the fetch fails the last fetched origin/main is read, and with none the working tree', () => {
  const { estate, store, origin, git } = behind('offline');
  git(store, 'fetch', '-q', 'origin');
  rmSync(origin, { recursive: true });
  const output = run(estate, 'cse_01Lead');
  assert.match(output, /new-bbbbbb/);
  assert.doesNotMatch(output, /done-aaaaaa/);
  git(store, 'update-ref', '-d', 'refs/remotes/origin/main');
  assert.match(run(estate, 'cse_01Lead'), /done-aaaaaa/);
});

test('a fetch that hangs is not waited for past the limit', () => {
  const { estate, store, git } = behind('hangs');
  git(store, 'config', 'remote.origin.uploadpack', 'sleep 6; git-upload-pack');
  const from = Date.now();
  assert.match(run(estate, 'cse_01Lead'), /done-aaaaaa/, 'origin/main as last fetched');
  assert.ok(Date.now() - from < 4500, 'inside the 5 s hook timeout');
});

test('silent for another session, no cloud id, or no checkout', () => {
  assert.equal(run(root, 'cse_03None'), '');
  assert.equal(run(root, ''), '');
  const empty = path.join(tmp, 'empty');
  mkdirSync(empty);
  assert.equal(run(empty, 'cse_01Lead'), '');
});

test('a role that passed on GitHub\'s main moves its inquiry steps, though the checkout still names the earlier holder', () => {
  const estate = path.join(tmp, 'passed');
  const store = path.join(estate, 'web-tools-private');
  checkout(store, [['step-aaaaaa', 'open', 'fixture']]);
  writeFileSync(path.join(store, '.web-tools.json'), JSON.stringify({ programs: [{ name: 'fixture', session: 'session_08Earlier' }] }));
  const live = { WEB_TOOLS_PROGRAMS: '' };
  assert.match(run(estate, 'cse_08Earlier', live), /step-aaaaaa/, 'with nothing saved, the checkout is read');
  mkdirSync(path.join(store, '.git'));
  writeFileSync(path.join(store, '.git/standing-declarations.json'), JSON.stringify({ programs: [{ name: 'fixture', session: 'session_08Holder' }] }));
  assert.match(run(estate, 'cse_08Holder', live), /step-aaaaaa/);
  assert.equal(run(estate, 'cse_08Earlier', live), '');
});

test('silent and exit 0 when a record cannot be parsed or the programs file is unreadable', () => {
  const bad = path.join(tmp, 'bad');
  mkdirSync(path.join(bad, 'tracker', 'inquiries'), { recursive: true });
  writeFileSync(path.join(bad, 'tracker', 'inquiries', 'broken-aaaaaa.md'), Buffer.from([0xff, 0xfe, 0x00]));
  const out = execFileSync('python3', [HOOK], {
    env: { ...process.env, CLAUDE_PROJECT_DIR: bad, CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_01Lead', WEB_TOOLS_PROGRAMS: path.join(bad, 'missing.json') },
    encoding: 'utf8', input: '',
  });
  assert.equal(out, '');
});

test('hooks.json runs the hook at startup, resume and after a compaction, under a 5 s timeout', () => {
  const conf = JSON.parse(readFileSync(path.join(repoRoot, 'skills/hooks/hooks.json'), 'utf8'));
  const entry = conf.hooks.SessionStart.find((e) => e.hooks.some((h) => h.command.includes('inquiry-pending.py')));
  assert.equal(entry.matcher, 'startup|resume|compact');
  assert.equal(entry.hooks[0].timeout, 5);
});
