// repo-activity-cache.js — the pure activity-aggregate builders. Run the IIFE
// against a window stub, then exercise the material hash (timestamp-blind),
// per-repo merge (recent commits accumulate + cap, scan kept on a summary-only
// pass), whole-cache build (membership follows the crawl), the change detector
// that gates no-op commits, and the cross-repo recent stream.

import test from 'node:test';
import assert from 'node:assert/strict';
import { loadKit, runLib, withReads, STATE_FILES } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';

const A = loadKit('repo-activity-cache').RepoActivityCache;

const commit = (sha, day) => ({ sha, msg: 'c' + sha, date: `2026-07-${String(day).padStart(2, '0')}T00:00:00Z`, author: 'me' });

test('hashEntry ignores timestamps but tracks material fields', () => {
  const base = { pushedAt: 'p', defaultBranch: 'main', counts: { branches: 3 },
                 recentCommits: [commit('a', 5)], openPRs: [{ number: 1, updatedAt: 'u' }],
                 scan: { scannedAt: 't0', branches: [{ name: 'x', sha: 'S', group: 'landed' }] } };
  const restamped = { ...base, scan: { scannedAt: 'LATER', branches: base.scan.branches } };
  assert.equal(A.hashEntry(base), A.hashEntry(restamped)); // scannedAt is volatile
  const moved = { ...base, scan: { branches: [{ name: 'x', sha: 'S', group: 'stranded' }] } };
  assert.notEqual(A.hashEntry(base), A.hashEntry(moved));  // a group flip is material
  const ahead = { ...base, scan: { branches: [{ name: 'x', sha: 'S', group: 'landed', aheadBy: 3 }] } };
  assert.notEqual(A.hashEntry(base), A.hashEntry(ahead));  // an ahead-count change is material
});

test('mergeCommits unions by sha, newest-first, capped', () => {
  const prev = [commit('a', 5), commit('b', 4)];
  const fresh = [commit('c', 7), commit('a', 5)]; // a re-seen
  const out = A.mergeCommits(prev, fresh, 3);
  assert.deepEqual(out.map(c => c.sha), ['c', 'a', 'b']); // newest-first, deduped
  const capped = A.mergeCommits(prev, [commit('c', 7), commit('d', 6)], 2);
  assert.deepEqual(capped.map(c => c.sha), ['c', 'd']);   // oldest dropped past cap
});

test('mergeRepo accumulates commits and restamps generatedAt', () => {
  const a = A.mergeRepo(undefined, { pushedAt: 'p0', recentCommits: [commit('a', 5)],
                                     counts: { branches: 1 } }, 't0');
  assert.equal(a.recentCommits.length, 1);
  assert.equal(a.generatedAt, 't0');
  const b = A.mergeRepo(a, { pushedAt: 'p1', recentCommits: [commit('b', 6)] }, 't1');
  assert.deepEqual(b.recentCommits.map(c => c.sha), ['b', 'a']); // accumulated
  assert.equal(b.pushedAt, 'p1');
  assert.equal(b.generatedAt, 't1');
});

test('mergeRepo keeps the prior scan on a summary-only pass', () => {
  const withScan = A.mergeRepo(undefined, {
    recentCommits: [], scan: { scannedAt: 't0', branches: [{ name: 'x', sha: 'S', group: 'landed' }] },
  }, 't0');
  const summaryOnly = A.mergeRepo(withScan, { recentCommits: [commit('a', 5)] }, 't1'); // no scan key
  assert.ok(summaryOnly.scan, 'scan retained when the fresh crawl omits it');
  assert.equal(summaryOnly.scan.branches[0].name, 'x');
  const cleared = A.mergeRepo(withScan, { recentCommits: [], scan: null }, 't2'); // explicit clear
  assert.equal(cleared.scan, null);
});

test('buildCache tracks crawl membership', () => {
  const prev = A.buildCache(null, { 'o/a': { counts: { branches: 1 } }, 'o/b': {} }, 't0');
  const next = A.buildCache(prev, { 'o/a': { counts: { branches: 2 } }, 'o/c': {} }, 't1');
  assert.deepEqual(Object.keys(next.repos).sort(), ['o/a', 'o/c']); // b dropped, c added
});

// The scope argument, and the reason it exists: a crawl that fails on one repo
// used to DELETE it from the shared cache, and `changedRepos` scored the
// deletion as a change, so the commit went through and the toast called it a
// successful refresh. Absence from `fetched` is not evidence about a repo.
test('buildCache carries an in-scope repo the crawl could not reach', () => {
  const prev = A.buildCache(null, { 'o/a': { counts: { branches: 1 } },
                                    'o/b': { counts: { branches: 7 } } }, 't0');
  const members = ['o/a', 'o/b'];                      // both in scope
  const next = A.buildCache(prev, { 'o/a': { counts: { branches: 1 } } }, 't1',
                            A.COMMIT_CAP, members);    // o/b threw mid-crawl
  assert.deepEqual(Object.keys(next.repos).sort(), ['o/a', 'o/b']);
  assert.equal(next.repos['o/b'].counts.branches, 7, 'kept its data');
  assert.deepEqual(next.repos['o/b'], prev.repos['o/b'], 'untouched, not restamped');
  assert.deepEqual(A.changedRepos(prev, next), [], 'and a failed crawl is not a change');
});

// The other half: out of scope still means gone, so a repo that leaves the
// estate is cleaned up rather than lingering forever.
test('buildCache prunes a repo that is no longer in scope', () => {
  const prev = A.buildCache(null, { 'o/a': { counts: { branches: 1 } },
                                    'o/gone': { counts: { branches: 3 } } }, 't0');
  const next = A.buildCache(prev, { 'o/a': { counts: { branches: 1 } } }, 't1',
                            A.COMMIT_CAP, ['o/a']);    // o/gone left the estate
  assert.deepEqual(Object.keys(next.repos), ['o/a']);
});

// The count behind the refresh toast, and the gate that skips the commit when
// it is empty.
test('changedRepos names movers and membership changes, sorted', () => {
  const a = A.buildCache(null, { 'o/a': { counts: { branches: 1 } }, 'o/b': { counts: { branches: 1 } } }, 't0');
  const same = A.buildCache(a, { 'o/a': { counts: { branches: 1 } }, 'o/b': { counts: { branches: 1 } } }, 't1');
  assert.deepEqual(A.changedRepos(a, same), []);
  const moved = A.buildCache(a, { 'o/a': { counts: { branches: 9 } }, 'o/b': { counts: { branches: 1 } } }, 't2');
  assert.deepEqual(A.changedRepos(a, moved), ['o/a']);
  const joined = A.buildCache(a, { 'o/a': { counts: { branches: 1 } }, 'o/b': { counts: { branches: 1 } },
                                   'o/c': { counts: { branches: 1 } } }, 't3');
  assert.deepEqual(A.changedRepos(a, joined), ['o/c']);        // a joiner counts
  const left = A.buildCache(a, { 'o/a': { counts: { branches: 1 } } }, 't4');
  assert.deepEqual(A.changedRepos(a, left), ['o/b']);          // so does a leaver
  const both = A.buildCache(a, { 'o/b': { counts: { branches: 2 } }, 'o/a': { counts: { branches: 2 } }, 'o/0': {} }, 't5');
  assert.deepEqual(A.changedRepos(a, both), ['o/0', 'o/a', 'o/b'], 'by name, whatever order the crawl met them in');
});

test('recentStream merges and caps across repos, newest-first, repo-tagged', () => {
  const cache = A.buildCache(null, {
    'o/a': { recentCommits: [commit('a', 7), commit('b', 3)] },
    'o/c': { recentCommits: [commit('c', 5)] },
  }, 't0');
  const stream = A.recentStream(cache, 2);
  assert.deepEqual(stream.map(c => [c.repo, c.sha]), [['o/a', 'a'], ['o/c', 'c']]);
});

// The gate that nearly swallowed firstDate: the material hash decides whether a
// crawl commits at all, so a CONTENT timestamp the crawl newly learns has to be
// in the projection. Were it not, the first crawl to read a branch's start
// would hash identically to the one before it, skip the commit, and the field
// would never reach the cache.
test('a newly-learned firstDate is material, on both scan rows and PRs', () => {
  const base = { pushedAt: 'p', defaultBranch: 'main', counts: {},
                 recentCommits: [], openPRs: [{ number: 1, updatedAt: 'u' }],
                 scan: { branches: [{ name: 'x', sha: 'S', group: 'stranded' }] } };
  const scanned = { ...base, scan: { branches: [{ ...base.scan.branches[0], firstDate: '2026-07-02T00:00:00Z' }] } };
  assert.notEqual(A.hashEntry(base), A.hashEntry(scanned));
  const pr = { ...base, openPRs: [{ ...base.openPRs[0], firstDate: '2026-07-02T00:00:00Z' }] };
  assert.notEqual(A.hashEntry(base), A.hashEntry(pr));
  // Still stable once learned: a re-crawl reading the same start is a no-op.
  assert.equal(A.hashEntry(scanned), A.hashEntry({ ...scanned, generatedAt: 'LATER' }));
});

// The same gate, for the renderable pages a branch row carries. A row's pages
// change only when its tip does, so the scan side would survive without this;
// the PR side would not, since a draft PR can sit at one head for days while
// the first crawl after the field ships learns it. Both ride, because the rule
// this file already states is that every compare-derived field does.
test('newly-learned pages are material, on scan rows and on PRs', () => {
  const base = { pushedAt: 'p', defaultBranch: 'main', counts: {},
                 recentCommits: [], openPRs: [{ number: 1, updatedAt: 'u' }],
                 scan: { branches: [{ name: 'x', sha: 'S', group: 'active' }] } };
  const scanned = { ...base, scan: { branches: [{ ...base.scan.branches[0], pages: ['pages/a.html'] }] } };
  assert.notEqual(A.hashEntry(base), A.hashEntry(scanned));
  const pr = { ...base, openPRs: [{ ...base.openPRs[0], pages: ['pages/a.html'] }] };
  assert.notEqual(A.hashEntry(base), A.hashEntry(pr));
  // And a second page is a different answer from one, so a branch that adds a
  // page to a head that already had one still commits.
  const two = { ...base, scan: { branches: [{ ...base.scan.branches[0], pages: ['pages/a.html', 'pages/b.html'] }] } };
  assert.notEqual(A.hashEntry(scanned), A.hashEntry(two));
});

// A PR's state is rendered, so a merge is material; its updatedAt moves on every
// comment and is not.
test('a branch PR state is material and its updatedAt is not', () => {
  const pr = s => ({ branchPRs: [{ head: 'x', number: 1, state: s, title: 't', updatedAt: 'u1' }] });
  assert.notEqual(A.hashEntry(pr('open')), A.hashEntry(pr('merged')));
  assert.equal(A.hashEntry(pr('open')),
    A.hashEntry({ branchPRs: [{ ...pr('open').branchPRs[0], updatedAt: 'u2' }] }));
});

// ── Declared checks in the cache ───────────────────────────────────────────
// The cache stores each check's FACT, never its verdict. These pin the reason:
// a verdict is time-derived, so hashing one would restamp and recommit every
// entry on every crawl forever, which is the same trap the crawl-timestamp
// exclusion in material() already avoids.

const factOf = (label, date) => ({
  check: { kind: 'content-date', label, path: 's.md', pattern: '(x)', staleAfterDays: 30 },
  fact: { date }, error: null,
});

test('an unchanged check fact hashes identically, so a quiet crawl skips the commit', () => {
  const fetched = { pushedAt: 'p', counts: {}, checks: [factOf('sweep', '2026-07-18')] };
  const a = A.mergeRepo(null, fetched, '2026-07-31T00:00:00Z');
  // A later crawl, same repo content: only the crawl stamp differs.
  const b = A.mergeRepo(a, fetched, '2026-09-30T00:00:00Z');
  assert.equal(a.hash, b.hash, 'a fact that did not change must not move the hash');
  assert.deepEqual(A.changedRepos({ repos: { r: a } }, { repos: { r: b } }), []);
});

test('a changed check fact does move the hash, or the card would never update', () => {
  const a = A.mergeRepo(null, { counts: {}, checks: [factOf('sweep', '2026-07-18')] }, 'T');
  const b = A.mergeRepo(a, { counts: {}, checks: [factOf('sweep', '2026-08-02')] }, 'T');
  assert.notEqual(a.hash, b.hash);
});

test('a threshold edit moves the hash, since it changes what the card should say', () => {
  const strict = { check: { kind: 'content-date', label: 'sweep', path: 's.md', staleAfterDays: 7 }, fact: { date: '2026-07-18' } };
  const loose = { check: { kind: 'content-date', label: 'sweep', path: 's.md', staleAfterDays: 90 }, fact: { date: '2026-07-18' } };
  const a = A.mergeRepo(null, { counts: {}, checks: [strict] }, 'T');
  const b = A.mergeRepo(a, { counts: {}, checks: [loose] }, 'T');
  assert.notEqual(a.hash, b.hash, 'the declaration rides the hash, not just the fact');
});

test('a crawl that ran checks and found none CLEARS them; one that skipped keeps them', () => {
  const prior = A.mergeRepo(null, { counts: {}, checks: [factOf('sweep', '2026-07-18')] }, 'T');
  assert.equal(prior.checks.length, 1);

  // The repo retired its declarations. An empty array is a finding, not a gap:
  // falling back to the prior list here would haunt the card with a check the
  // repo no longer declares.
  const cleared = A.mergeRepo(prior, { counts: {}, checks: [] }, 'T');
  assert.deepEqual(cleared.checks, []);

  // A summary-only pass never looked, so it keeps what it had, the same way
  // scan does.
  const kept = A.mergeRepo(prior, { counts: {} }, 'T');
  assert.equal(kept.checks.length, 1);
});

test('a quick pass keeps the scan AND the counts that describe it', () => {
  const prev = { pushedAt: 'p0', defaultBranch: 'main',
                 counts: { branches: 100, active: 10, openPRs: 2, landed: 30, stranded: 4, scanned: 30 },
                 recentCommits: [], openPRs: [],
                 scan: { branches: [{ name: 'x', sha: 'S', group: 'stranded' }] } };
  // A quick crawl: no `scan` key at all, and counts that honestly report zero
  // for what it did not measure.
  const quick = { pushedAt: 'p1', defaultBranch: 'main', partial: true,
                  counts: { branches: 101, active: 12, openPRs: 3, landed: 0, stranded: 0, scanned: 0 },
                  recentCommits: [], openPRs: [] };
  const merged = A.mergeRepo(prev, quick, '2026-08-07T00:00:00Z');
  assert.deepEqual(merged.scan, prev.scan);        // the scan carries forward
  assert.equal(merged.counts.branches, 101);           // freshly measured wins
  assert.equal(merged.counts.active, 12);
  assert.equal(merged.counts.openPRs, 3);
  assert.equal(merged.counts.stranded, 4);             // scan-derived carries with the scan
  assert.equal(merged.counts.landed, 30);
  assert.equal(merged.counts.scanned, 30);
});

test('an entry that simply has no scan is NOT treated as partial', () => {
  // The distinction the `partial` flag exists to draw: absent scan means
  // "keep the old one", it does not mean "these counts are provisional".
  const prev = { counts: { landed: 30, stranded: 4, scanned: 30 }, recentCommits: [],
                 scan: { branches: [] } };
  const fetched = { counts: { branches: 5, active: 1, openPRs: 0, landed: 0, stranded: 0, scanned: 0 },
                    recentCommits: [], openPRs: [] };
  const merged = A.mergeRepo(prev, fetched, '2026-08-07T00:00:00Z');
  assert.equal(merged.counts.stranded, 0);   // taken at face value
  assert.deepEqual(merged.scan, prev.scan);
});

test('a deep pass replaces the scan and its counts together', () => {
  const prev = { counts: { landed: 30, stranded: 4, scanned: 30 }, recentCommits: [],
                 scan: { branches: [{ name: 'x', sha: 'S', group: 'stranded' }] } };
  const deep = { counts: { branches: 101, active: 12, openPRs: 3, landed: 40, stranded: 0, scanned: 40 },
                 recentCommits: [], openPRs: [],
                 scan: { branches: [{ name: 'x', sha: 'S2', group: 'landed' }] } };
  const merged = A.mergeRepo(prev, deep, '2026-08-07T00:00:00Z');
  assert.equal(merged.counts.stranded, 0);   // a real zero from a real scan stands
  assert.equal(merged.counts.landed, 40);
  assert.deepEqual(merged.scan, deep.scan);
});

// The other half of the same trap, and it took a live estate to find it. The
// guard above covers a crawl that OMITS the scan; a crawl that read no branch
// list and sent `{ branches: [] }` walked straight through it, because an empty
// scan is a scan. Three repos lost their stored verdicts that way in one run
// (2026-08-17: home 89 rows, web-tools-private 25, fn-data 22) while the run
// reported success. The crawl's fix is to omit the key and mark the pass
// partial; these assertions pin what mergeRepo does with each shape, so the two
// halves cannot drift.
test('an empty scan CLEARS, which is why a failed read must omit the key', () => {
  const withScan = A.mergeRepo(undefined, {
    counts: { branches: 9, stranded: 2 },
    recentCommits: [], scan: { scannedAt: 't0', branches: [{ name: 'x', sha: 'S', group: 'stranded' }] },
  }, 't0');
  const wiped = A.mergeRepo(withScan, { recentCommits: [], scan: { branches: [] } }, 't1');
  assert.deepEqual(wiped.scan.branches, [], 'an empty scan is taken at its word');
  // The shape a failed read sends instead: no scan key, no counts, partial.
  const kept = A.mergeRepo(withScan, { recentCommits: [], partial: true }, 't2');
  assert.equal(kept.scan.branches[0].name, 'x', 'the stored verdicts survive');
  assert.equal(kept.counts.branches, 9, 'and so do the counts describing them');
});

// The loop this closes: the crawl's own commit to the registry moved the
// registry's recent commits and pushedAt, so the next pass read a change and
// committed again, every pass, for as long as a tab stayed open.
const STATE_SUBJECTS = [
  'Update activity cache (state/activity.json)',
  'Update activity cache (state/activity.json) via Actions',
  'Update file index (state/files.json)',
  'Update doc index (state/docs.json) via Actions',
  'Update content index (state/content-index.json) via Actions',
  'Update content index (state/content-index/mehrlander.home.0.json) via Actions',
  'Update config cache (state/configs.json)',
  'Update sessions cache (state/sessions.json) via Gemini daemon',
  'Update session menu index (state/session-menu.json)',
  'Update reply prints (state/reply-prints.json)',
  'Update session search index (state/sessions-index/2026-10.json)',
  'Log activity crawl calls (state/calls.json)',
  'Log tab traffic (logs/traffic)',
  'Store traffic (logs/traffic-store)',
  'Update activity cache (state/activity/) via Actions',
];
const ACTIVITY_SUBJECTS = ['sessions: 2026-10-29-7674990d', 'Merge pull request #12 from o/b',
  'notes: a finding', 'Update README.md', 'Snag: a daisyUI join drawn by x-for has a square left end'];

test('a state write is told from activity by its subject, as write-kinds.js classifies it', () => {
  for (const msg of STATE_SUBJECTS) assert.ok(A.stateWrite({ msg }), msg);
  for (const msg of ACTIVITY_SUBJECTS) assert.ok(!A.stateWrite({ msg }), msg);
  const kinds = loadKit('write-kinds');
  for (const msg of STATE_SUBJECTS) assert.ok(kinds.WriteKinds.classify({ msg, author: 'mehrlander' }).state, msg);
});

test("a repo's entry hashes the same when only state writes or pushedAt moved", () => {
  const own = (sha, day) => ({ ...commit(sha, day), msg: 'Update activity cache (state/activity.json)' });
  const base = { pushedAt: 'p1', defaultBranch: 'main', recentCommits: [own('o1', 6), commit('a', 5)] };
  const recommitted = { ...base, pushedAt: 'p2', recentCommits: [own('o2', 7), ...base.recentCommits] };
  assert.equal(A.hashEntry(base), A.hashEntry(recommitted));
  const worked = { ...recommitted, recentCommits: [commit('b', 8), ...recommitted.recentCommits] };
  assert.notEqual(A.hashEntry(recommitted), A.hashEntry(worked));
  assert.equal(A.contentHead(recommitted.recentCommits), 'a');
  assert.equal(A.contentHead(worked.recentCommits), 'b');
  assert.equal(A.contentHead([own('o3', 9)]), '');
});

// ── One file per repo beside the whole ─────────────────────────────────────

test('newly-learned paths are material, on scan rows and on PRs', () => {
  const row = { name: 'b', sha: 's', group: 'active' };
  const without = { scan: { branches: [row] }, openPRs: [{ number: 1 }] };
  const scanWith = { scan: { branches: [{ ...row, paths: ['a.js'] }] }, openPRs: [{ number: 1 }] };
  const prWith = { scan: { branches: [row] }, openPRs: [{ number: 1, paths: ['a.js'] }] };
  assert.notEqual(A.hashEntry(without), A.hashEntry(scanWith));
  assert.notEqual(A.hashEntry(without), A.hashEntry(prWith));
  assert.notEqual(A.hashEntry(scanWith), A.hashEntry({ scan: { branches: [{ ...row, paths: ['a.js'], pathsCapped: true }] }, openPRs: [{ number: 1 }] }));
});

test('a shard path names the repo in one file under state/activity/', () => {
  assert.equal(A.shardPath('mehrlander/budget-drs'), 'state/activity/mehrlander__budget-drs.json');
});

test('shardPlan writes movers and missing shards, and deletes the shards of departed repos', () => {
  const e = h => ({ hash: h });
  const prev = { repos: { 'o/a': e('1'), 'o/b': e('2') } };
  const next = { repos: { 'o/a': e('1'), 'o/b': e('3'), 'o/c': e('4') } };
  const listed = ['state/activity/o__a.json', 'state/activity/o__b.json', 'state/activity/o__gone.json'];
  assert.deepEqual(A.shardPlan(prev, next, listed), { write: ['o/b', 'o/c'], remove: ['state/activity/o__gone.json'] });
  // A first pass, with no folder, backfills every repo.
  assert.deepEqual(A.shardPlan(prev, prev, []).write, ['o/a', 'o/b']);
  assert.deepEqual(A.shardPlan(prev, prev, ['state/activity/o__a.json', 'state/activity/o__b.json']), { write: [], remove: [] });
});

const fakeReg = (files, calls = []) => ({
  constructor: { FRESH: { cache: 'no-store' } },
  async get(p){ calls.push(p); if (!(p in files)) throw Object.assign(new Error('404'), { status: 404 }); return { text: files[p] }; },
  async ls(dir){ return Object.keys(files).filter(p => p.startsWith(dir + '/')).map(path => ({ path, type: 'file' })); },
  async commitFiles(list, opts){ calls.push({ list, opts }); },
});

test('readRepo reads one repo’s shard, and the page\'s copy of the whole file only while the shard is missing', async () => {
  const gh = fakeGH({ files: { 'state/activity/o__a.json': { repo: 'o/a', hash: 'h' }, 'state/activity.json': { repos: { 'o/b': { hash: 'w' } } } } });
  const { readRepo } = runLib(withReads({ GH: gh.GH }), ...STATE_FILES, 'lib/kits/repo-activity-cache.js').RepoActivityCache;
  const reg = new gh.GH({ repo: 'me/registry', token: 't' }), read = () => gh.reads.splice(0).map(p => p.split(':')[1]);
  assert.deepEqual(await readRepo(reg, 'o/a'), { hash: 'h' });
  assert.deepEqual(read(), ['state/activity/o__a.json'], 'the whole file is not read');
  assert.deepEqual(await readRepo(reg, 'o/b'), { hash: 'w' });
  assert.equal(await readRepo(reg, 'o/c'), null);
  assert.equal(read().filter(p => p === 'state/activity.json').length, 1, 'once for both');
});

test('saveShards lands every write and deletion as one commit, and nothing when level', async () => {
  const calls = [];
  const next = { repos: { 'o/a': { hash: '1' } } }, whole = { 'state/activity.json': JSON.stringify(next) };
  const reg = fakeReg({ ...whole, 'state/activity/o__gone.json': '{}' }, calls);
  const plan = await A.saveShards(reg, next, next, { via: ' via Actions' });
  assert.deepEqual(plan, { write: ['o/a'], remove: ['state/activity/o__gone.json'] });
  const commit = calls.find(c => c.list);
  assert.equal(commit.opts.message, 'Update activity cache (state/activity/) via Actions');
  assert.deepEqual(commit.list.map(f => f.path), ['state/activity/o__a.json', 'state/activity/o__gone.json']);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(commit.list[0].bytes)), { repo: 'o/a', hash: '1' });
  assert.equal(commit.list[1].sha, null);
  const level = fakeReg({ 'state/activity/o__a.json': '{}' });
  assert.equal(await A.saveShards(level, next, next), null);
  const dry = [];
  assert.deepEqual(await A.saveShards(fakeReg(whole, dry), next, next, { dryRun: true }), { write: ['o/a'], remove: [] });
  assert.ok(!dry.some(c => c.list), 'a dry run writes nothing');
});

// A registry whose one-commit write can be refused, and a pass over it in the
// order both callers run one: the whole file where anything moved, then the shards.
const registry = () => {
  const gh = fakeGH({ methods: { async commitFiles(list) {
    if (gh.refuse) throw Object.assign(new Error('Update is not a fast forward'), { status: 422 });
    for (const f of list) if (f.sha === null) delete gh.files[f.path]; else gh.files[f.path] = new TextDecoder().decode(f.bytes);
  } } });
  const reg = new gh.GH({ repo: 'me/registry', token: 't' });
  const held = () => gh.files[A.CACHE_PATH] ? JSON.parse(gh.files[A.CACHE_PATH]) : null;
  const pass = (fetched, at, prev = held()) => {
    const next = A.buildCache(prev, fetched, at, A.COMMIT_CAP, Object.keys(prev?.repos || {}));
    if (A.changedRepos(prev, next).length) gh.files[A.CACHE_PATH] = JSON.stringify(next);
    return A.saveShards(reg, prev, next);
  };
  const shard = () => JSON.parse(gh.files['state/activity/o__r.json']);
  return { gh, held, pass, shard, shas: () => shard().recentCommits.map(c => c.sha) };
};
const read = (...commits) => ({ 'o/r': { recentCommits: commits } });

test('a shard whose commit failed is written by the next pass, though nothing moved in it', async () => {
  const { gh, held, pass, shard, shas } = registry(), wrote = { write: ['o/r'], remove: [] };
  assert.deepEqual(await pass(read(commit('a', 1)), 't1'), wrote);
  gh.refuse = true;
  await assert.rejects(pass(read(commit('b', 2)), 't2'), /fast forward/);
  gh.refuse = false;
  assert.deepEqual(shas(), ['a'], 'the shard is behind the whole file');
  assert.deepEqual(await pass(read(commit('b', 2)), 't3'), wrote);
  assert.deepEqual(shard(), { repo: 'o/r', ...held().repos['o/r'] }, 'the entry the whole file holds');
  assert.equal(await pass(read(commit('b', 2)), 't4'), null, 'level, so the same read again writes nothing');
  assert.equal(await pass({}, 't5'), null);
});

test('a pass that moved nothing does not put an older entry over a shard written since its read', async () => {
  const { held, pass, shas } = registry();
  await pass(read(commit('a', 1)), 't1');
  const early = held();
  await pass(read(commit('b', 2)), 't2');
  assert.equal(await pass({}, 't3', early), null);
  assert.deepEqual(shas(), ['b', 'a']);
});

test('any part of a check\'s declaration is material', () => {
  const entry = (check) => ({ checks: [{ check: { kind: 'tracker', path: 'a', ...check }, fact: { n: 1 } }] });
  assert.notEqual(A.hashEntry(entry({ awaitingOver: 5 })), A.hashEntry(entry({ awaitingOver: 6 })));
});
