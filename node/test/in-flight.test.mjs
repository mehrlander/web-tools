// in-flight.py (skills/in-flight/) — the classification is the product, so these tests build real
// git repositories with a known answer and assert the script's reading of them.
// The four branch shapes that matter (merged, live, squash-landed, unrelated
// history) cannot be faked with stub data: each is a property of the object
// graph, which is exactly what the script measures.

import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { scratch } from './scratch-git.mjs';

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

// Replaces the records outright. Appending would let one test's records inflate
// the next test's counts, which is the failure mode a shared fixture invites.
function withRecords(dir, records) {
  const idir = path.join(dir, 'inquiries');
  rmSync(idir, { recursive: true, force: true });
  mkdirSync(idir, { recursive: true });
  for (const [name, body] of Object.entries(records)) writeFileSync(path.join(idir, `${name}.md`), body);
}

const record = ({ title, status = 'open', branch }) =>
  ['---', `id: ${title.toLowerCase().replace(/\W+/g, '-')}-aaaaaa`, `title: ${title}`,
    `status: ${status}`, ...(branch ? [`branch: ${branch}`] : []), '---', `# ${title}`, ''].join('\n');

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

test('a claim on a live branch is confirmed live', () => {
  withRecords(dir, { t: record({ title: 'Real work', branch: 'live-b' }) });
  const c = run(dir).claims;
  assert.equal(c.length, 1);
  assert.equal(c[0].verdict, 'live');
});

test('a claim on a merged branch is stale', () => {
  withRecords(dir, { t: record({ title: 'Already landed', branch: 'merged-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale');
  assert.match(c.why, /merged/);
});

test('a claim on a branch this repo lacks is unverifiable, since a record may name another repo\'s branch', () => {
  withRecords(dir, { t: record({ title: 'Gone', branch: 'deleted-branch' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'unverifiable');
  assert.match(c.why, /no such branch in this repo/);
});

test('a claim on a squash-landed branch is stale despite the ahead-count', () => {
  withRecords(dir, { t: record({ title: 'Squashed', branch: 'squashed-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale', 'ahead>0 alone must not read as in flight');
});

test('a claim on a pre-rewrite branch is stale', () => {
  withRecords(dir, { t: record({ title: 'Ancient', branch: 'orphan-b' }) });
  const [c] = run(dir).claims;
  assert.equal(c.verdict, 'stale');
  assert.match(c.why, /no history/);
});

test('an origin/ prefix on the branch still resolves', () => {
  withRecords(dir, { t: record({ title: 'Prefixed', branch: 'origin/live-b' }) });
  assert.equal(run(dir).claims[0].verdict, 'live');
});

test('a live branch idle past --quiet-days reads quiet, not live', () => {
  withRecords(dir, { t: record({ title: 'Old', branch: 'live-b' }) });
  assert.equal(run(dir, ['--quiet-days', '0']).claims[0].verdict, 'quiet');
});

test('only an open record that names a branch is a claim; the rest are counted, not listed', () => {
  withRecords(dir, {
    a: record({ title: 'Doing', branch: 'live-b' }),
    b: record({ title: 'No branch' }),
    c: record({ title: 'Finished', status: 'closed', branch: 'live-b' }),
  });
  const r = run(dir);
  assert.deepEqual(r.claims.map(c => c.title), ['Doing']);
  assert.equal(r.total_records, 3);
});

test('a retired tracker task claims nothing', () => {
  withRecords(dir, {});
  const tasks = path.join(dir, 'tracker/tasks');
  mkdirSync(tasks, { recursive: true });
  writeFileSync(path.join(tasks, 't.md'), '---\ntitle: Old\nstatus: in-progress\nsession: live-b\n---\n');
  try {
    const r = run(dir);
    assert.equal(r.claims.length, 0);
    assert.equal(r.total_records, 0);
  } finally { rmSync(path.join(dir, 'tracker'), { recursive: true, force: true }); }
});

test('a malformed record degrades to fewer keys, never to a crash', () => {
  withRecords(dir, {
    good: record({ title: 'Fine', branch: 'live-b' }),
    bad: '---\nnot: [valid, yaml\nstatus: open\nbranch: gone-b\ntitle: Ragged\n---\nbody',
    noFrontmatter: '# Just a heading\n',
  });
  const r = run(dir);
  assert.equal(r.total_records, 3);
  const ragged = r.claims.find((c) => c.title === 'Ragged');
  assert.ok(ragged, 'the parser contract keeps a file with one bad line readable');
  assert.equal(ragged.verdict, 'unverifiable');
});

test('a status carrying a trailing comment still parses', () => {
  withRecords(dir, { t: '---\ntitle: Commented\nstatus: open  # mid-flight\nbranch: live-b\n---\n' });
  assert.equal(run(dir).claims[0].verdict, 'live');
});

// ── paths and PRs ───────────────────────────────────────────────────────────

test('--paths reports only live branches touching the target, folders included', () => {
  withRecords(dir, {});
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
// Records live on the base branch by design, so that is the source. The bug this
// guards: reading the checked-out files reports a record closed on the base
// branch as still open for every session on a feature branch, which is every
// session. Observed on the real repo before the source moved.

function recordFixture() {
  const d = repoAt();
  commit(d, 'a.txt', 'a\n');
  mkdirSync(path.join(d, 'inquiries'), { recursive: true });
  writeFileSync(path.join(d, 'inquiries/t.md'),
    record({ title: 'Settled', status: 'closed', branch: 'feature' }));
  git(d, 'add', '-A'); git(d, 'commit', '-q', '-m', 'close it');
  publish(d, 'main');
  git(d, 'checkout', '-q', '-b', 'feature');
  commit(d, 'b.txt', 'b\n');
  publish(d, 'feature');
  // The branch still carries the pre-close copy, exactly as a feature branch cut
  // before the close does.
  writeFileSync(path.join(d, 'inquiries/t.md'),
    record({ title: 'Settled', status: 'open', branch: 'feature' }));
  return d;
}

test('claims come from the base branch, not the checked-out files', () => {
  const d = recordFixture();
  const r = run(d);
  assert.equal(r.claims.length, 0, 'the base branch says the record is closed');
  assert.equal(r.claims_source, 'base');
});

test('--worktree reads the checked-out files instead', () => {
  const d = recordFixture();
  const r = run(d, ['--worktree']);
  assert.equal(r.claims.length, 1, 'the branch copy still says open');
  assert.equal(r.claims_source, 'worktree');
});

test('records absent from the base branch are read from the working tree', () => {
  // A records folder that exists only on this branch is the one case where the
  // checked-out files are the only source there is.
  withRecords(dir, { t: record({ title: 'Branch-local', branch: 'live-b' }) });
  const r = run(dir);
  assert.equal(r.claims_source, 'worktree');
  assert.equal(r.claims.length, 1);
});
