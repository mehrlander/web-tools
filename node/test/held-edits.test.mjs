// skills/hooks/held-edits.py: the held edits on a document, read from the open
// documentation calls in a user-call store beside the checkout. Each case is a
// throwaway origin, a clone of it, and a store whose origin/main holds the
// calls, since the script reads only local git objects.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { repoRoot } from '../repo-root.mjs';

const SCRIPT = join(repoRoot, 'skills/hooks/held-edits.py');
const ENV = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't',
              GIT_COMMITTER_EMAIL: 't@t', GIT_CONFIG_GLOBAL: '/dev/null' };

function git(cwd, ...args) {
  const r = spawnSync('git', ['-C', cwd, ...args], { encoding: 'utf8', env: ENV });
  if (r.status) throw new Error(`git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout;
}
function put(root, files) {
  for (const [p, body] of Object.entries(files)) {
    mkdirSync(join(root, dirname(p)), { recursive: true });
    writeFileSync(join(root, p), body);
  }
}
function repo(box, name, files) {
  const origin = join(box, name + '.git');
  const work = join(box, name);
  mkdirSync(origin, { recursive: true });
  git(origin, 'init', '-q', '--bare', '-b', 'main');
  git(box, 'clone', '-q', origin, work);
  git(work, 'checkout', '-q', '-b', 'main');
  put(work, files);
  git(work, 'add', '-A');
  git(work, 'commit', '-qm', 'seed');
  git(work, 'push', '-q', 'origin', 'main');
  git(work, 'fetch', '-q', 'origin');
  return work;
}

/** o/r as the checkout (its origin path ends o/r.git), and a store o/s beside
 *  it holding `calls` and `answers` ({id: answer line}). */
function sandbox(calls = [], answers = {}) {
  const box = mkdtempSync(join(tmpdir(), 'held-edits-'));
  const work = repo(join(box, 'o'), 'r', { 'README.md': 'x\n', 'docs/guide.md': 'x\n', 'docs/free.md': 'x\n' });
  const files = { '.web-tools.json': JSON.stringify({ 'user-calls': 'user-calls' }) };
  for (const c of calls) files[`user-calls/${c.id}.json`] = JSON.stringify(c);
  for (const [id, a] of Object.entries(answers)) files[`user-calls/${id}.answers.jsonl`] = JSON.stringify(a) + '\n';
  repo(join(box, 'o'), 's', files);
  const env = { ...ENV, CLAUDE_PROJECT_DIR: work, TMPDIR: box };
  const run = (args, input) => {
    const r = spawnSync('python3', [SCRIPT, ...args], { cwd: work, encoding: 'utf8', env, input });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  const hook = (rel, session = 's1') => {
    const r = run(['--hook'], JSON.stringify({ session_id: session, tool_input: { file_path: join(work, rel) } }));
    return r.out.trim() ? JSON.parse(r.out).hookSpecificOutput.additionalContext : '';
  };
  return { work, run, hook, git: (...a) => git(work, ...a), done: () => rmSync(box, { recursive: true, force: true }) };
}

const call = (id, branch, path, extra = {}) => ({ id, kind: 'documentation', status: 'open', base: 'main',
  question: `Reword ${path}?`, brief: `The ${path} edit.`, file: `o/r@${branch}:${path}`, ...extra });

test('a held document lists its branch, call, state, summary and both pages', () => {
  const s = sandbox([call('abcd1234-guide', 'claude/docs/docs', 'docs/guide.md')]);
  try {
    const r = s.run(['docs/guide.md']);
    assert.equal(r.status, 0);
    assert.match(r.out, /proposals, not adopted on main/);
    assert.match(r.out, /claude\/docs\/docs {2}abcd1234-guide \(open, unanswered\)/);
    assert.match(r.out, /The docs\/guide\.md edit\./);
    assert.match(r.out, /branch\.html#gh=o\/r@claude\/docs\/docs&base=main&file=docs\/guide\.md/);
    assert.match(r.out, /user-call\.html#src=o\/s:user-calls\/abcd1234-guide\.json/);
  } finally { s.done(); }
});

test('closed calls, other kinds and other repos hold nothing', () => {
  const s = sandbox([
    call('c1-closed', 'claude/docs/docs', 'docs/guide.md', { status: 'closed' }),
    call('c2-decision', 'claude/docs/docs', 'docs/guide.md', { kind: 'decision' }),
    { ...call('c3-other', 'claude/docs/docs', 'docs/guide.md'), file: 'o/x@claude/docs/docs:docs/guide.md' },
  ]);
  try {
    assert.match(s.run(['docs/guide.md']).out, /No held edits on docs\/guide\.md/);
  } finally { s.done(); }
});

test('an answered call shows its answer, and --json gives one row per call', () => {
  const s = sandbox([call('a1-guide', 'claude/docs/docs', 'docs/guide.md'),
                     call('a2-guide', 'claude/other', 'docs/guide.md')],
                    { 'a1-guide': { answer: '1 confirmed', at: '2026-12-02T08:05:25Z' } });
  try {
    const rows = JSON.parse(s.run(['docs/guide.md', '--json']).out);
    assert.deepEqual(rows.map(r => r.call), ['a1-guide', 'a2-guide']);
    assert.equal(rows[0].state, 'open, answered "1 confirmed" 2026-12-02');
  } finally { s.done(); }
});

test('with no path, the files the current branch changes are checked', () => {
  const s = sandbox([call('b1-guide', 'claude/docs/docs', 'docs/guide.md'),
                     call('b2-free', 'claude/docs/docs', 'docs/free.md')]);
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    put(s.work, { 'docs/guide.md': 'y\n' });
    const out = s.run([]).out;
    assert.match(out, /b1-guide/);
    assert.doesNotMatch(out, /b2-free/);
  } finally { s.done(); }
});

test('the read hook speaks once per document per session, and not on the holding branch', () => {
  const s = sandbox([call('h1-guide', 'claude/docs/docs', 'docs/guide.md')]);
  try {
    const first = s.hook('docs/guide.md');
    assert.match(first, /^Held edits: docs\/guide\.md has wording pending the owner's sign-off on claude\/docs\/docs \(call h1-guide\); it is a proposal, not adopted on main\./);
    assert.equal(first.split('\n').length, 1);
    assert.equal(s.hook('docs/guide.md'), '', 'silent on the second read');
    assert.match(s.hook('docs/guide.md', 's2'), /h1-guide/, 'a new session hears it again');
    assert.equal(s.hook('docs/free.md'), '', 'silent on a document nothing holds');
    s.git('checkout', '-q', '-b', 'claude/docs/docs');
    assert.equal(s.hook('docs/guide.md', 's3'), '', 'silent on the branch that holds it');
  } finally { s.done(); }
});
