// in-flight.py (skills/in-flight/) — the classification is the product, so these tests build real
// git repositories with a known answer and assert the script's reading of them.
// The four branch shapes that matter (merged, live, squash-landed, unrelated
// history) cannot be faked with stub data: each is a property of the object
// graph, which is exactly what the script measures.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { rmSync, writeFileSync, mkdirSync, utimesSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { gitWith, scratch, scratchRepo } from './scratch-git.mjs';

// Deliberately not ./bootstrap.mjs: that pulls in jsdom, and this suite drives
// a stdlib-only python script through its CLI. Keeping the test's dependencies
// as narrow as the script's means it runs wherever the script does.
const SCRIPT = path.join(repoRoot, 'skills/in-flight/in-flight.py');

// One timestamp for the whole run, two days old: fixed enough that two commits
// sharing a tree, a parent, and a message still collide (see commit() below),
// but relative rather than a wall-clock date. A hardcoded date was the original
// form and it aged into a failure: the script calls a branch idle past
// --quiet-days quiet, so once the calendar passed the pinned date by a week,
// three tests expecting `live` got `quiet`. Two days is the age that keeps both
// sides testable: inside the 7-day default (live), outside --quiet-days 0
// (quiet), with no date to go stale.
const FIXTURE_DATE = new Date(Date.now() - 2 * 86400 * 1000).toISOString();

const ENV = {
  ...process.env,
  GIT_AUTHOR_NAME: 'T', GIT_AUTHOR_EMAIL: 't@e',
  GIT_COMMITTER_NAME: 'T', GIT_COMMITTER_EMAIL: 't@e',
  GIT_AUTHOR_DATE: FIXTURE_DATE,
  GIT_COMMITTER_DATE: FIXTURE_DATE,
};

const git = (cwd, ...args) =>
  execFileSync('git', ['-C', cwd, ...args], { env: ENV, encoding: 'utf8' }).trim();

// An empty repository on main with its origin set, removed when the file ends.
const repoAt = (origin = 'https://github.com/acme/widget.git') => {
  const d = scratch('inflight-');
  git(d, 'init', '-q', '-b', 'main');
  git(d, 'remote', 'add', 'origin', origin);
  return d;
};

// The message is a real parameter, not decoration. Commits here are fully
// deterministic (fixed author, committer, and dates), so two commits with the
// same tree, parent, and message hash to the same object and git silently
// treats the two branches as one. The squash fixture below needs a distinct
// commit carrying an identical tree, which only a different message gives it.
function commit(dir, file, body, msg) {
  const full = path.join(dir, file);
  mkdirSync(path.dirname(full), { recursive: true });
  writeFileSync(full, body);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', msg || `touch ${file}`);
  return git(dir, 'rev-parse', 'HEAD');
}

// Publish a local branch as a remote-tracking ref. The script reads only
// refs/remotes/origin, so this stands in for a real remote without a server.
const publish = (dir, name) =>
  git(dir, 'update-ref', `refs/remotes/origin/${name}`, git(dir, 'rev-parse', name));

function run(dir, extra = []) {
  const out = execFileSync('python3', [SCRIPT, dir, '--json', ...extra],
    { encoding: 'utf8', env: ENV });
  return JSON.parse(out)[0];
}

/**
 * A fixture carrying one branch of every shape the classifier must separate.
 *   merged-b      folded into main with a merge commit  -> landed
 *   live-b        two commits main does not have         -> live
 *   squashed-b    ahead, but its content is on main      -> live, 0 unlanded
 *   orphan-b      its own root commit                    -> unrelated
 */
function fixture() {
  const dir = repoAt();
  commit(dir, 'README.md', 'base\n');

  git(dir, 'checkout', '-q', '-b', 'merged-b');
  commit(dir, 'src/merged.txt', 'merged work\n');
  git(dir, 'checkout', '-q', 'main');
  git(dir, 'merge', '-q', '--no-ff', '-m', 'merge merged-b', 'merged-b');

  git(dir, 'checkout', '-q', '-b', 'live-b');
  commit(dir, 'src/live.txt', 'live work\n');
  commit(dir, 'docs/live.md', 'live doc\n');

  // Squash shadow: main gets the same bytes via a different commit, so the
  // branch stays ahead while nothing it touched still differs from main.
  git(dir, 'checkout', '-q', 'main');
  git(dir, 'checkout', '-q', '-b', 'squashed-b');
  commit(dir, 'src/squashed.txt', 'squashed work\n', 'on the branch');
  git(dir, 'checkout', '-q', 'main');
  commit(dir, 'src/squashed.txt', 'squashed work\n', 'squashed onto main');

  git(dir, 'checkout', '-q', '--orphan', 'orphan-b');
  git(dir, 'rm', '-rqf', '.');
  commit(dir, 'old/thing.txt', 'pre-rewrite\n');

  git(dir, 'checkout', '-q', 'main');
  for (const b of ['main', 'merged-b', 'live-b', 'squashed-b', 'orphan-b']) publish(dir, b);
  return dir;
}

// Replaces the tracker outright. Appending would let one test's tasks inflate
// the next test's counts, which is the failure mode a shared fixture invites.
function withTracker(dir, tasks) {
  const tdir = path.join(dir, 'tracker/tasks');
  rmSync(tdir, { recursive: true, force: true });
  mkdirSync(tdir, { recursive: true });
  for (const [name, body] of Object.entries(tasks)) {
    writeFileSync(path.join(tdir, `${name}.md`), body);
  }
}

const task = ({ title, status = 'in-progress', session, next }) =>
  ['---', `id: ${title.toLowerCase().replace(/\W+/g, '-')}-aaaaaa`, `title: ${title}`,
    `status: ${status}`, ...(session ? [`session: ${session}`] : []),
    ...(next ? [`next: ${next}`] : []), '---', `# ${title}`, ''].join('\n');

let dir;
test.before(() => { dir = fixture(); });

// ── branch classification ───────────────────────────────────────────────────

test('a branch merged into main is not live', () => {
  const r = run(dir);
  assert.equal(r.live.find((b) => b.branch === 'merged-b'), undefined);
  assert.equal(r.counts.landed >= 1, true);
});

test('a branch with commits main lacks is live, with an exact ahead-count', () => {
  const live = run(dir).live.find((b) => b.branch === 'live-b');
  assert.ok(live, 'live-b should be live');
  assert.equal(live.ahead, 2);
  assert.equal(live.touched, 2);
  assert.equal(live.unlanded, 2);
});

test('a branch on its own root is unrelated, never live', () => {
  const r = run(dir);
  assert.equal(r.counts.unrelated, 1);
  assert.equal(r.live.find((b) => b.branch === 'orphan-b'), undefined);
});

test('squash shadow: ahead of main, but nothing it touched still differs', () => {
  const sq = run(dir).live.find((b) => b.branch === 'squashed-b');
  assert.ok(sq, 'squashed-b is ahead, so it lands in the live set');
  assert.equal(sq.ahead > 0, true);
  assert.equal(sq.unlanded, 0, 'the content signal is what corrects the ahead-count');
});

test('every branch is classified exactly once', () => {
  const r = run(dir);
  const { live, landed, unrelated } = r.counts;
  assert.equal(live + landed + unrelated, r.total_branches);
  assert.equal(r.total_branches, 4, 'main is excluded from the estate it is the base of');
});

// ── claim reconciliation ────────────────────────────────────────────────────

test('the origin/HEAD symref is not a branch, so nothing counts it', () => {
  const d = repoAt();
  commit(d, 'README.md', 'base\n');
  git(d, 'checkout', '-q', '-b', 'merged-b');
  commit(d, 'src/merged.txt', 'merged work\n');
  git(d, 'checkout', '-q', 'main');
  git(d, 'merge', '-q', '--no-ff', '-m', 'merge merged-b', 'merged-b');
  git(d, 'checkout', '-q', '--orphan', 'orphan-b');
  git(d, 'rm', '-rqf', '.');
  commit(d, 'old/thing.txt', 'pre-rewrite\n');
  git(d, 'checkout', '-q', 'main');
  for (const b of ['main', 'merged-b', 'orphan-b']) publish(d, b);
  git(d, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  const r = run(d);
  assert.equal(r.counts.unrelated, 1, 'only orphan-b is on an unrelated history line');
  assert.equal(r.counts.landed, 1, 'only merged-b is fully merged');
  assert.equal(r.total_branches, 2, 'main is the base and origin/HEAD only points at it');
});

test('a claim on a live branch is confirmed live and keeps its next tag', () => {
  withTracker(dir, { t: task({ title: 'Real work', session: 'live-b', next: 'finish the parser' }) });
  const c = run(dir).claims;
  assert.equal(c.length, 1);
  assert.equal(c[0].verdict, 'live');
  assert.equal(c[0].next, 'finish the parser');
});

test('a claim on a merged branch is stale', () => {
  withTracker(dir, { t: task({ title: 'Already landed', session: 'merged-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale');
  assert.match(c.why, /merged/);
});

test('a claim on a branch that no longer exists is stale', () => {
  withTracker(dir, { t: task({ title: 'Gone', session: 'deleted-branch' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale');
  assert.match(c.why, /no longer exists/);
});

test('a claim on a squash-landed branch is stale despite the ahead-count', () => {
  withTracker(dir, { t: task({ title: 'Squashed', session: 'squashed-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale', 'ahead>0 alone must not read as in flight');
});

test('a claim on a pre-rewrite branch is stale', () => {
  withTracker(dir, { t: task({ title: 'Ancient', session: 'orphan-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale');
  assert.match(c.why, /no history/);
});

test('a claim naming no branch is unverifiable, not silently live', () => {
  withTracker(dir, { t: task({ title: 'Unowned' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'unverifiable');
});

test('an origin/ prefix on the session tag still resolves', () => {
  withTracker(dir, { t: task({ title: 'Prefixed', session: 'origin/live-b' }) });
  assert.equal(run(dir).claims[0].verdict, 'live');
});

test('a live branch idle past --quiet-days reads quiet, not live', () => {
  withTracker(dir, { t: task({ title: 'Old', session: 'live-b' }) });
  assert.equal(run(dir, ['--quiet-days', '0']).claims[0].verdict, 'quiet');
});

test('only in-progress tasks are claims; the rest are counted, not listed', () => {
  withTracker(dir, {
    a: task({ title: 'Doing', session: 'live-b' }),
    b: task({ title: 'Waiting', status: 'backlog' }),
    c: task({ title: 'Finished', status: 'done' }),
  });
  const r = run(dir);
  assert.equal(r.claims.length, 1);
  assert.equal(r.total_tasks, 3);
});

test('a malformed task file degrades to fewer keys, never to a crash', () => {
  withTracker(dir, {
    good: task({ title: 'Fine', session: 'live-b' }),
    bad: '---\nnot: [valid, yaml\nstatus: in-progress\ntitle: Ragged\n---\nbody',
    noFrontmatter: '# Just a heading\n',
  });
  const r = run(dir);
  assert.equal(r.total_tasks, 3);
  const ragged = r.claims.find((c) => c.title === 'Ragged');
  assert.ok(ragged, 'the parser contract keeps a file with one bad line readable');
  assert.equal(ragged.verdict, 'unverifiable');
});

test('an open inquiry naming a branch is a claim; a missing branch is unverifiable, not stale', () => {
  withTracker(dir, {});
  const idir = path.join(dir, 'inquiries');
  rmSync(idir, { recursive: true, force: true });
  mkdirSync(idir, { recursive: true });
  const rec = (id, status, branch) => ['---', `id: ${id}`, `title: ${id}`, `status: ${status}`,
    ...(branch ? [`branch: ${branch}`] : []), '---', `# ${id}`, ''].join('\n');
  writeFileSync(path.join(idir, 'live-aaaaaa.md'), rec('live-aaaaaa', 'open', 'live-b'));
  writeFileSync(path.join(idir, 'landed-aaaaaa.md'), rec('landed-aaaaaa', 'open', 'merged-b'));
  writeFileSync(path.join(idir, 'elsewhere-aaaaaa.md'), rec('elsewhere-aaaaaa', 'open', 'other-repo-branch'));
  writeFileSync(path.join(idir, 'closed-aaaaaa.md'), rec('closed-aaaaaa', 'closed', 'live-b'));
  writeFileSync(path.join(idir, 'nobranch-aaaaaa.md'), rec('nobranch-aaaaaa', 'open', ''));
  // Longer than the 8 KB a Markdown record's front matter is looked for in.
  const data = (id, branch) => JSON.stringify({ id, title: id, status: 'open', branch, goal: 'g '.repeat(6000) });
  writeFileSync(path.join(idir, 'data-aaaaaa.json'), data('data-aaaaaa', 'live-b'));
  writeFileSync(path.join(idir, 'elsewhere-aaaaaa.json'), data('elsewhere-aaaaaa', 'other-repo-branch'));
  try {
    const r = run(dir);
    assert.equal(r.total_tasks, 6, 'every record is counted, one with both forms once');
    const by = Object.fromEntries(r.claims.map((c) => [c.title, c]));
    assert.deepEqual(Object.keys(by).sort(), ['data-aaaaaa', 'elsewhere-aaaaaa', 'landed-aaaaaa', 'live-aaaaaa']);
    assert.equal(by['live-aaaaaa'].verdict, 'live');
    assert.equal(by['live-aaaaaa'].kind, 'inquiry');
    assert.equal(by['data-aaaaaa'].verdict, 'live');
    assert.equal(by['landed-aaaaaa'].verdict, 'stale');
    assert.match(by['landed-aaaaaa'].why, /close the inquiry/);
    assert.equal(by['elsewhere-aaaaaa'].verdict, 'unverifiable');
  } finally { rmSync(idir, { recursive: true, force: true }); }
});

test('a status carrying a trailing comment still parses', () => {
  withTracker(dir, { t: '---\ntitle: Commented\nstatus: in-progress  # mid-flight\nsession: live-b\n---\n' });
  assert.equal(run(dir).claims[0].verdict, 'live');
});

// ── paths and PRs ───────────────────────────────────────────────────────────

test('--paths reports only live branches touching the target, folders included', () => {
  withTracker(dir, {});
  const r = run(dir, ['--paths', 'docs/']);
  const live = r.live.find((b) => b.branch === 'live-b');
  assert.deepEqual(live.hits, ['docs']);
  assert.deepEqual(r.live.find((b) => b.branch === 'squashed-b').hits, []);
});

test('--paths matches an exact file without matching its prefix-siblings', () => {
  const r = run(dir, ['--paths', 'src/live.txt']);
  assert.deepEqual(r.live.find((b) => b.branch === 'live-b').hits, ['src/live.txt']);
  assert.deepEqual(r.live.find((b) => b.branch === 'squashed-b').hits, []);
});

// ── what could not be read ──────────────────────────────────────────────────
// "Clear" says no live branch touches a file, so it is said only where every
// branch was looked at.

const report = (d, extra = [], env = ENV) => {
  const r = spawnSync('python3', [SCRIPT, d, ...extra], { encoding: 'utf8', env });
  return { code: r.status, text: r.stdout, err: r.stderr };
};
// A bare origin with main and a branch that changes a.txt, and a clone of it.
function cloned(...how) {
  const at = scratch('inflight-origin-'), d = path.join(at, 'clone');
  const seed = scratchRepo({ files: { 'a.txt': 'base\n' }, origin: true, at: path.join(at, 'acme', 'widget') }), bare = seed.origin;
  seed.git('checkout', '-q', '-b', 'busy');
  commit(seed.dir, 'a.txt', 'changed\n');
  seed.git('push', '-q', 'origin', 'busy');
  git(at, 'clone', '-q', '-b', 'main', ...how, 'file://' + bare, d);
  return { d, bare };
}

test('a clone of main alone never says a file is clear', () => {
  const { d } = cloned('--single-branch');
  for (const extra of [[], ['--fetch']]) {
    const { text } = report(d, ['--paths', 'a.txt', ...extra]);
    assert.doesNotMatch(text, /Safe to start/);
    assert.match(text, /Not known for `a\.txt`[^]*this clone fetches only main/);
    assert.match(text, /git remote set-branches origin "\*" && git fetch origin/);
  }
  assert.doesNotMatch(report(d).text, /Any branch you find is history/);
  // One that fetches every branch finds the change, and is clear on the rest.
  const whole = cloned().d;
  assert.match(report(whole, ['--paths', 'a.txt']).text, /Collision on `a\.txt`[^]*busy/);
  assert.match(report(whole, ['--paths', 'b.txt']).text, /Clear on `b\.txt`[^]*Safe to start/);
});

test('a fetch that failed is said, with the age of the branches as they were', () => {
  const { d, bare } = cloned();
  git(d, 'fetch', '-q', 'origin');
  const old = (Date.now() - 3 * 86400 * 1000) / 1000;
  utimesSync(path.join(d, '.git/FETCH_HEAD'), old, old);
  rmSync(bare, { recursive: true });
  const { code, text } = report(d, ['--fetch', '--paths', 'b.txt']);
  assert.equal(code, 0);
  assert.match(text, /\*\*The fetch failed\*\* \(.+\), so the branches are as they were fetched 3d ago/);
  assert.doesNotMatch(text, /Safe to start|fetched 0m ago/);
  assert.doesNotMatch(report(d).text, /fetched 0m ago/, 'nor does the next run take the failed fetch for one');
  assert.doesNotMatch(report(cloned().d).text, /fetched never fetched|over an hour ago/);
});

test('a base that is not there, and a branch git cannot read, are no answer of clear', () => {
  const r = report(dir, ['--base', 'origin/mian', '--paths', 'src/live.txt']);
  assert.equal(r.code, 2);
  assert.equal(r.text, '');
  assert.match(r.err, /was not scanned: no such base branch origin\/mian/);
  const cut = report(dir, ['--paths', 'src/live.txt'], { ...ENV, PATH: gitWith('case "$*" in *"log --no-merges --format= "*origin/live-b*) echo "fatal: no answer" >&2; exit 128;; esac').PATH });
  assert.match(cut.text, /live-b[^\n]*\| not read \|/);
  assert.match(cut.text, /Not known for `src\/live\.txt`[^]*git could not read what live-b changed/);
});

test('a file whose change is on main already is no collision', () => {
  assert.match(report(dir, ['--paths', 'src/squashed.txt']).text, /Clear on `src\/squashed\.txt`/);
});

test('the branches are sorted by one git command, and the same where git is too old for it', () => {
  const log = path.join(scratch('calls-'), 'log');
  const calls = (d) => { rmSync(log, { force: true }); writeFileSync(log, '');
    const r = report(d, ['--json'], { ...ENV, PATH: gitWith(`echo "$*" >> "${log}"`).PATH });
    return [execFileSync('grep', ['-c', '', log], { encoding: 'utf8' }).trim(), JSON.parse(r.text)[0]]; };
  const many = fixture(), [few] = calls(many);
  for (let i = 0; i < 12; i++) git(many, 'update-ref', `refs/remotes/origin/landed-${i}`, git(many, 'rev-parse', 'merged-b'));
  const [same, now] = calls(many);
  assert.equal(same, few, 'twelve more merged branches cost no command');
  const old = JSON.parse(report(many, ['--json'], { ...ENV, PATH: gitWith('case "$*" in *ahead-behind*) echo "fatal: unknown field name" >&2; exit 128;; esac').PATH }).text)[0];
  assert.deepEqual(old.counts, now.counts);
  assert.deepEqual(old.live.map((b) => [b.branch, b.ahead]), now.live.map((b) => [b.branch, b.ahead]));
});

test('an open PR attaches to its live branch', () => {
  const prs = path.join(dir, 'prs.json');
  writeFileSync(prs, JSON.stringify([
    { number: 7, title: 'Live work', head: 'live-b', draft: true, html_url: 'u/7' },
  ]));
  const r = run(dir, ['--prs', prs]);
  assert.equal(r.live.find((b) => b.branch === 'live-b').pr.number, 7);
  assert.equal(r.orphan_prs.length, 0);
});

test('an open PR on a merged branch is reported as having nothing live', () => {
  const prs = path.join(dir, 'prs.json');
  writeFileSync(prs, JSON.stringify([{ number: 9, title: 'Done', head: 'merged-b' }]));
  const r = run(dir, ['--prs', prs]);
  assert.equal(r.orphan_prs.length, 1);
  assert.match(r.orphan_prs[0].why, /landed/);
});

test('a PR naming another repo does not attach to this one', () => {
  const prs = path.join(dir, 'prs.json');
  writeFileSync(prs, JSON.stringify([
    { number: 11, title: 'Elsewhere', head: 'live-b', repo: 'other/repo' },
  ]));
  const r = run(dir, ['--prs', prs]);
  assert.equal(r.live.find((b) => b.branch === 'live-b').pr, null);
  assert.equal(r.orphan_prs.length, 0);
});

test('the REST head shape (an object, not a string) is accepted', () => {
  const prs = path.join(dir, 'prs.json');
  writeFileSync(prs, JSON.stringify([
    { number: 13, title: 'Rest shape', head: { ref: 'live-b' }, html_url: 'u/13' },
  ]));
  assert.equal(run(dir, ['--prs', prs]).live.find((b) => b.branch === 'live-b').pr.number, 13);
});

// ── session resolution ──────────────────────────────────────────────────────

const SESS = (id) => `\n\nClaude-Session: https://claude.ai/code/session_${id}`;

test('a branch whose commits carry no trailer has no session', () => {
  const s = run(dir).live.find((b) => b.branch === 'live-b').sessions;
  assert.deepEqual(s, []);
});

test('sessions come back most-recent-first, counted per branch', () => {
  const d = repoAt();
  commit(d, 'a.txt', 'a\n');
  git(d, 'checkout', '-q', '-b', 'two-sessions');
  commit(d, 'b.txt', 'b\n', 'first pass' + SESS('AAA'));
  commit(d, 'c.txt', 'c\n', 'second pass' + SESS('BBB'));
  for (const b of ['main', 'two-sessions']) publish(d, b);
  const s = run(d).live.find((b) => b.branch === 'two-sessions').sessions;
  assert.equal(s.length, 2, 'a branch worked across two sessions reports both');
  assert.match(s[0], /session_BBB$/, 'newest first');
});

test('the session count stops at the branch point, not the base branch history', () => {
  // The regression this guards: reading a fixed window back from the tip runs
  // past the branch point and counts the base branch's sessions as this
  // branch's. Main here carries three sessions the branch never touched.
  const d = repoAt();
  commit(d, 'a.txt', 'a\n', 'base' + SESS('OLD1'));
  commit(d, 'b.txt', 'b\n', 'base' + SESS('OLD2'));
  commit(d, 'c.txt', 'c\n', 'base' + SESS('OLD3'));
  git(d, 'checkout', '-q', '-b', 'mine');
  commit(d, 'd.txt', 'd\n', 'my work' + SESS('MINE'));
  for (const b of ['main', 'mine']) publish(d, b);
  const s = run(d).live.find((b) => b.branch === 'mine').sessions;
  assert.equal(s.length, 1, 'only the branch own commits count');
  assert.match(s[0], /session_MINE$/);
});

test('a PR body supplies the session when no commit trailer does', () => {
  const prs = path.join(dir, 'prs-sess.json');
  writeFileSync(prs, JSON.stringify([{
    number: 21, title: 'From the body', head: 'live-b',
    body: 'work\n\nhttps://claude.ai/code/session_FROMPR',
  }]));
  const row = run(dir, ['--prs', prs]).live.find((b) => b.branch === 'live-b');
  assert.match(row.sessions[0], /session_FROMPR$/);
  assert.equal(row.session_from, 'pr', 'a PR-sourced link is marked, not passed off as the commit trailer');
});

test('the commit trailer wins over the PR body when both exist', () => {
  const d = repoAt();
  commit(d, 'a.txt', 'a\n');
  git(d, 'checkout', '-q', '-b', 'both');
  commit(d, 'b.txt', 'b\n', 'work' + SESS('COMMIT'));
  for (const b of ['main', 'both']) publish(d, b);
  const prs = path.join(d, 'prs.json');
  writeFileSync(prs, JSON.stringify([{ number: 5, title: 'x', head: 'both', session: 'https://claude.ai/code/session_PRBODY' }]));
  const row = run(d, ['--prs', prs]).live.find((b) => b.branch === 'both');
  assert.match(row.sessions[0], /session_COMMIT$/);
  assert.equal(row.session_from, 'commit');
});

test('the repo slug survives a proxied origin URL', () => {
  // The shape a Claude Code web sandbox rewrites origin to.
  const proxied = repoAt('http://local_proxy@127.0.0.1:41729/git/acme/widget');
  commit(proxied, 'a.txt', 'x\n');
  publish(proxied, 'main');
  assert.equal(run(proxied).slug, 'acme/widget');
});

// ── where claims are read from ──────────────────────────────────────────────
// Tracker state lives on the base branch by design, so that is the source. The
// bug this guards: reading the checked-out files reports a task closed on the
// base branch as still in progress for every session on a feature branch, which
// is every session. Observed on the real repo before the source moved.

function trackerFixture() {
  const d = repoAt();
  commit(d, 'a.txt', 'a\n');
  mkdirSync(path.join(d, 'tracker/tasks'), { recursive: true });
  writeFileSync(path.join(d, 'tracker/tasks/t.md'),
    task({ title: 'Settled', status: 'done', session: 'feature' }));
  git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'tracker: close it');
  publish(d, 'main');
  git(d, 'checkout', '-q', '-b', 'feature');
  commit(d, 'b.txt', 'b\n');
  publish(d, 'feature');
  // The branch still carries the pre-close copy, exactly as a feature branch cut
  // before the close does.
  writeFileSync(path.join(d, 'tracker/tasks/t.md'),
    task({ title: 'Settled', status: 'in-progress', session: 'feature' }));
  return d;
}

test('claims come from the base branch, not the checked-out files', () => {
  const d = trackerFixture();
  const r = run(d);
  assert.equal(r.claims.length, 0, 'the base branch says the task is done');
  assert.equal(r.claims_source, 'base');
});

test('--worktree reads the checked-out files instead', () => {
  const d = trackerFixture();
  const r = run(d, ['--worktree']);
  assert.equal(r.claims.length, 1, 'the branch copy still says in-progress');
  assert.equal(r.claims_source, 'worktree');
});

test('a tracker absent from the base branch falls back to the working tree', () => {
  // A task dir that exists only on this branch is the one case where the
  // checked-out files are the only source there is.
  withTracker(dir, { t: task({ title: 'Branch-local', session: 'live-b' }) });
  const r = run(dir);
  assert.equal(r.claims_source, 'worktree');
  assert.equal(r.claims.length, 1);
});
