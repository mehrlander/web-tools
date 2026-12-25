// skills/hooks/held-edits.py: the held edits on a document, read from the held
// doc-release records in a store beside the checkout. Each case is a throwaway
// origin, a clone of it, and a store whose origin/main holds the records, since
// the script reads only local git objects.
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
 *  it holding `calls`, `answers` ({id: answer line}), `releases`, and `decisions`. */
function sandbox(calls = [], answers = {}, releases = [], decisions = {}, extra = {}) {
  const box = mkdtempSync(join(tmpdir(), 'held-edits-'));
  const work = repo(join(box, 'o'), 'r', { 'README.md': 'x\n', 'docs/guide.md': 'x\n', 'docs/free.md': 'x\n', ...extra });
  const files = { '.web-tools.json': JSON.stringify({ 'user-calls': 'user-calls', 'doc-releases': 'doc-releases' }) };
  for (const c of calls) files[`user-calls/${c.id}.json`] = JSON.stringify(c);
  for (const [id, a] of Object.entries(answers)) files[`user-calls/${id}.answers.jsonl`] = JSON.stringify(a) + '\n';
  for (const rel of releases) files[`doc-releases/${rel.id}.json`] = JSON.stringify(rel);
  for (const [id, d] of Object.entries(decisions)) files[`doc-releases/${id}.decisions.jsonl`] = JSON.stringify(d) + '\n';
  repo(join(box, 'o'), 's', files);
  const env = { ...ENV, CLAUDE_PROJECT_DIR: work, TMPDIR: box };
  const run = (args, input) => {
    const r = spawnSync('python3', [SCRIPT, ...args], { cwd: work, encoding: 'utf8', env, input });
    return { status: r.status, out: r.stdout, err: r.stderr };
  };
  const hook = (rel, session = 's1') => {
    const file_path = rel.startsWith('/') ? rel : join(work, rel);
    const r = run(['--hook'], JSON.stringify({ session_id: session, tool_input: { file_path } }));
    return r.out.trim() ? JSON.parse(r.out).hookSpecificOutput.additionalContext : '';
  };
  return { box, work, run, hook, git: (...a) => git(work, ...a), done: () => rmSync(box, { recursive: true, force: true }) };
}

// A held release that names the branch its edits sit on.
const onBranch = (id, branch, path, extra = {}) => ({ schema: 'doc-release/1', id, status: 'held', base: 'main',
  summary: `The ${path} edit.`, file: `o/r@${branch}:${path}`, ...extra });
// A documentation call as the user-call store held one: no longer read.
const call = (id, branch, path) => ({ id, kind: 'documentation', status: 'open', base: 'main',
  question: `Reword ${path}?`, file: `o/r@${branch}:${path}` });

test('a held document lists its branch, release, state, summary and both pages', () => {
  const s = sandbox([], {}, [onBranch('abcd1234-guide', 'docs/docs', 'docs/guide.md')]);
  try {
    const r = s.run(['docs/guide.md']);
    assert.equal(r.status, 0);
    assert.match(r.out, /proposals, not adopted on main/);
    assert.match(r.out, /docs\/docs {2}abcd1234-guide \(held, undecided\)/);
    assert.match(r.out, /The docs\/guide\.md edit\./);
    assert.match(r.out, /branch\.html#gh=o\/r@docs\/docs&base=main&file=docs\/guide\.md/);
    assert.match(r.out, /\?view=props&item=abcd1234-guide/);
  } finally { s.done(); }
});

test('documentation calls, closed releases and other repos hold nothing', () => {
  const s = sandbox([call('c0-call', 'docs/docs', 'docs/guide.md')], {}, [
    onBranch('c1-closed', 'docs/docs', 'docs/guide.md', { status: 'closed' }),
    onBranch('c3-other', 'docs/docs', 'docs/guide.md', { file: 'o/x@docs/docs:docs/guide.md' }),
  ]);
  try {
    assert.match(s.run(['docs/guide.md']).out, /No held edits on docs\/guide\.md/);
  } finally { s.done(); }
});

test('a decided release shows its decision, and --json gives one row per release', () => {
  const s = sandbox([], {}, [onBranch('a1-guide', 'docs/docs', 'docs/guide.md'),
                             onBranch('a2-guide', 'gemini/other', 'docs/guide.md')],
                    { 'a1-guide': { answer: '1 confirmed', at: '2026-12-02T08:05:25Z' } });
  try {
    const rows = JSON.parse(s.run(['docs/guide.md', '--json']).out);
    assert.deepEqual(rows.map(r => r.call), ['a1-guide', 'a2-guide']);
    assert.equal(rows[0].state, 'held, decision "1 confirmed" 2026-12-02');
  } finally { s.done(); }
});

test('with no path, the files the current branch changes are checked', () => {
  const s = sandbox([], {}, [onBranch('b1-guide', 'docs/docs', 'docs/guide.md'),
                             onBranch('b2-free', 'docs/docs', 'docs/free.md')]);
  try {
    s.git('checkout', '-q', '-b', 'claude/work');
    put(s.work, { 'docs/guide.md': 'y\n' });
    const out = s.run([]).out;
    assert.match(out, /b1-guide/);
    assert.doesNotMatch(out, /b2-free/);
  } finally { s.done(); }
});

test('the read hook speaks once per document per session, and not on the holding branch', () => {
  const s = sandbox([], {}, [onBranch('h1-guide', 'docs/docs', 'docs/guide.md')]);
  try {
    const first = s.hook('docs/guide.md');
    assert.match(first, /^Held edits: docs\/guide\.md has wording pending the owner's sign-off on docs\/docs \(release h1-guide\); it is a proposal, not adopted on main\./);
    assert.equal(first.split('\n').length, 1);
    assert.equal(s.hook('docs/guide.md'), '', 'silent on the second read');
    assert.match(s.hook('docs/guide.md', 's2'), /h1-guide/, 'a new session hears it again');
    assert.equal(s.hook('docs/free.md'), '', 'silent on a document nothing holds');
    s.git('checkout', '-q', '-b', 'docs/docs');
    assert.equal(s.hook('docs/guide.md', 's3'), '', 'silent on the branch that holds it');
  } finally { s.done(); }
});

test('a branch-free doc-release surfaces in CLI and read hook, with decision state', () => {
  const rel = {
    schema: 'doc-release/1', id: 'rel1-guide', status: 'held',
    base: 'main', summary: 'Branch-free guide edit', file: 'o/r:docs/guide.md',
  };
  const s = sandbox([], {}, [rel], { 'rel1-guide': { answer: 'keep', at: '2026-12-12T08:05:25Z' } });
  try {
    const out = s.run(['docs/guide.md']).out;
    assert.match(out, /rel1-guide \(held, decision "keep" 2026-12-12\)/);
    assert.match(out, /\?view=props&item=rel1-guide/);
    const rows = JSON.parse(s.run(['docs/guide.md', '--json']).out);
    assert.equal(rows[0].source, 'doc-release');
    assert.equal(rows[0].branch, 'doc-releases');
    const hook = s.hook('docs/guide.md');
    assert.match(hook, /sign-off in doc-releases\/ \(rel1-guide\)/);
  } finally { s.done(); }
});

test('the read hook shows a short held change inline, and the command alone over the cap', () => {
  const short = onBranch('i1-guide', '', 'docs/guide.md', { file: 'o/r:docs/guide.md',
    edits: [{ from: 'Run the tests before you merge.', to: 'Run the whole suite before you merge.' }] });
  const long = onBranch('i2-free', '', 'docs/free.md', { file: 'o/r:docs/free.md',
    edits: [{ from: 'x', to: 'word '.repeat(400) }] });
  const s = sandbox([], {}, [short, long]);
  try {
    const note = s.hook('docs/guide.md');
    assert.match(note, /it is a proposal, not adopted on main\. The held change/);
    assert.match(note, /i1-guide:\nRun the \[-tests-\]\{\+whole suite\+\} before you merge\./);
    assert.match(note, /\nFull listing: python3 \S+held-edits\.py \S+docs\/guide\.md$/);
    const over = s.hook('docs/free.md');
    assert.equal(over.split('\n').length, 1, 'over the cap: one line');
    assert.match(over, /Before editing or relying on this document, list them: python3 /);
  } finally { s.done(); }
});

test('the read hook fires on plugin copies: the cache, the marketplace clone and a vendored copy', () => {
  const extra = {
    '.claude-plugin/marketplace.json': JSON.stringify({ name: 'm', plugins: [{ name: 'portable', source: './skills' }] }),
    'docs/commit-rules.csv': 'order,rule,kind,sources,command,outputs,repair,description\n' +
      '1,plugin-copies,package,docs/guide.md;node/build/vendor-docs.mjs,npm run vendor-docs,skills/default/guide.md,yes,copies\n',
    'skills/default/guide.md': 'x\n', 'skills/hooks/note.md': 'x\n',
  };
  const s = sandbox([], {}, [onBranch('p1-guide', 'docs/docs', 'docs/guide.md'),
                             onBranch('p2-note', 'docs/docs', 'skills/hooks/note.md')], {}, extra);
  try {
    const plugins = join(s.box, 'home', '.claude', 'plugins');
    const clone = join(plugins, 'marketplaces', 'm');
    git(s.box, 'clone', '-q', join(s.box, 'o', 'r.git'), clone);
    put(plugins, { 'known_marketplaces.json': JSON.stringify({ m: { installLocation: clone } }),
                   'cache/m/portable/abc123/default/guide.md': 'x\n', 'cache/m/portable/abc123/hooks/note.md': 'x\n' });
    const cached = s.hook(join(plugins, 'cache/m/portable/abc123/default/guide.md'), 'c1');
    assert.match(cached, /^Held edits: docs\/guide\.md has wording pending the owner's sign-off on docs\/docs \(release p1-guide\); it is a proposal, not adopted on main\./);
    assert.match(cached, /plugin copy of o\/r docs\/guide\.md/);
    assert.match(cached, new RegExp(`held-edits\\.py ${s.work}/docs/guide\\.md`), 'listing runs in the workspace checkout');
    assert.equal(s.hook('docs/guide.md', 'c1'), '', 'one note per document across its copies');
    assert.match(s.hook(join(plugins, 'cache/m/portable/abc123/hooks/note.md'), 'c1'), /skills\/hooks\/note\.md .*p2-note/);
    assert.match(s.hook(join(clone, 'skills/default/guide.md'), 'c2'), /p1-guide/, 'marketplace clone, vendored copy');
    assert.match(s.hook(join(clone, 'docs/guide.md'), 'c3'), /p1-guide/, 'marketplace clone, source path');
    assert.match(s.hook('skills/default/guide.md', 'c4'), /p1-guide/, 'vendored copy in the checkout');
    assert.equal(s.hook(join(plugins, 'cache/m/other/abc123/default/guide.md'), 'c5'), '', 'a plugin the catalog does not list');
  } finally { s.done(); }
});
