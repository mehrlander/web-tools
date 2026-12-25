// The activity crawl as a kit: lib/kits/activity-crawl.js, the per-repo pass the
// app used to hold inline and now shares with the headless runner
// (node/activity-crawl.mjs), so a merge to main can refresh state/activity.json
// without a browser.
//
// Three things are worth holding here, and each is a way the pair could look
// right and be wrong:
//
//   * ONE crawler. The point of the extraction is that CI and the page run the
//     same code, so a test that only exercised the kit would pass while a copy
//     of it sat in the shell.
//   * ONE budget. The shell documents the caps beside its constants and
//     passes them in; the kit defaults to the same numbers for the runner. Two
//     copies drift silently, and the drift shows up as CI
//     scanning a different slice of branches than the app does.
//   * A FAILED READ CARRIES, never blanks. mergeRepo takes any array as a
//     snapshot, so a GraphQL failure that returned an empty PR index used to
//     replace a repo's whole index with nothing, and every branch row went back
//     to "no PR" over a cache that knew better.
//
// No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { repoRoot } from '../repo-root.mjs';
import { RealGH, loadKit } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { GIT_ENV, scratchRepo } from './scratch-git.mjs';
import { makeShell } from './shell.mjs';

const shellSrc = readFileSync(path.join(repoRoot, 'app', 'index.html'), 'utf8');
const runnerSrc = readFileSync(path.join(repoRoot, 'node', 'activity-crawl.mjs'), 'utf8');

const win = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/activity-crawl.js'), 'utf8'))(win);
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/repo-activity-cache.js'), 'utf8'))(win);
const { ActivityCrawl: C, RepoActivityCache: A } = win;

// Run the runner itself over a GitHub that answers only what is listed: a value
// as JSON, a number as a failing status, and 404 for the rest. `asked` is every
// path it asked for, in order.
const FETCH = `const known = JSON.parse(process.env.FAKE_GITHUB);
globalThis.fetch = async (url) => {
  const at = new URL(url).pathname, v = known[at] ?? 404;
  console.error('ASKED ' + at);
  return typeof v === 'number' ? Response.json({ message: 'refused' }, { status: v }) : Response.json(v);
};`;
const inRegistry = (p, doc) => ['/repos/mehrlander/web-tools-private/contents/' + p,
  { sha: 's', encoding: 'base64', content: Buffer.from(JSON.stringify(doc)).toString('base64') }];
const runner = (args, known) => {
  const r = spawnSync(process.execPath, ['--import', 'data:text/javascript,' + encodeURIComponent(FETCH), 'node/activity-crawl.mjs', ...args],
    { cwd: repoRoot, encoding: 'utf8', env: { ...GIT_ENV, GH_TOKEN: 'tkn', FAKE_GITHUB: JSON.stringify(known) } });
  return { ...r, asked: [...r.stderr.matchAll(/^ASKED (.*)$/gm)].map((m) => m[1]) };
};
const estate = (...names) => inRegistry('state/configs.json', { repos: Object.fromEntries(names.map((n) => [n, { config: { estate: true } }])) });

test('author refresh uses current PR heads over retained scans and keeps unresolved refs for lookup', () => {
  const body = runnerSrc.match(/^function authorRefs\(activity\) \{([\s\S]+?)^\}/m);
  assert.ok(body, 'the runner declares its author-ref selection');
  const authorRefs = new Function('activity', body[1]);
  const prev = { scan: { branches: [
    { name: 'docs/docs', sha: 'old-held' },
    { name: 'docs/docs.envelopes', sha: 'known-held' },
    { name: 'docs/missing', sha: '' },
    { name: 'codex/not-open', sha: 'not-needed' },
  ] } };
  const refreshed = A.mergeRepo(prev, { partial: true, openPRs: [
    { head: 'docs/docs', headSha: 'current-held' },
    { head: 'docs/docs.envelopes', headSha: '' },
    { head: 'docs/missing', headSha: '' },
    { head: 'codex/open', headSha: '' },
    { head: '', headSha: 'no-name' },
  ] }, '2026-12-10T21:00:00Z');
  assert.deepEqual(authorRefs(refreshed), {
    'docs/docs': 'current-held',
    'docs/docs.envelopes': 'known-held',
    'docs/missing': '',
    'codex/open': '',
  });
});

// ── One crawler ────────────────────────────────────────────────────────────

test('the shell delegates to the kit instead of holding its own copy', async () => {
  const { shell, win: page } = makeShell(), got = { from: 'the kit' }, asked = [];
  page.GH = fakeGH().GH;
  page.RepoChecks = {};
  page.ActivityCrawl = { crawlRepo: async (...a) => { asked.push(a); return got; }, checkReader: (...a) => [got, ...a] };
  const meta = {}, B = {}, cfg = {}, prev = {};
  assert.equal(await shell.crawlRepoActivity('me/r', meta, 5, B, cfg, false, prev), got);
  const [[repo, m, now, { makeGH, caps, ...rest }]] = asked;
  assert.deepEqual([repo, m, now, rest], ['me/r', meta, 5, { B, checks: page.RepoChecks, cfg, deep: false, prev }]);
  const g = makeGH('me/r', 'dev');
  assert.deepEqual([g.token, g.repo, g.ref], [page.TOKEN, 'me/r', 'dev']);
  // The scan gate and the batched check reader have a second caller too.
  assert.deepEqual(shell._checkReader('gh', 'dev'), [got, 'gh', 'dev']);
  assert.match(shellSrc, /window\.ActivityCrawl\.needsScan\(/);
});

test('the runner calls the kit, and preflights the GraphQL it needs', () => {
  assert.match(runnerSrc, /C\.crawlRepo\(repo, meta, now, \{/);
  // The preflight is the whole reason this runner is safe to point at the real
  // cache: two of the crawl's reads are GraphQL, and a caller without it writes
  // a wrong entry rather than failing. A Claude Code session is that caller.
  const r = runner(['--all'], { '/graphql': 403 });
  assert.equal(r.status, 1);
  assert.deepEqual(r.asked, ['/graphql'], 'it stops there');
  assert.match(r.stderr, /GraphQL is unreachable \(403\)/);
});

// ── One budget ─────────────────────────────────────────────────────────────

test('the kit defaults match the constants the shell documents and passes', () => {
  const { shell } = makeShell();
  assert.deepEqual(C.CAPS, {
    recentCommits: shell.ACTIVITY_RECENT_COMMITS,
    prReach: shell.ACTIVITY_PR_REACH,
    scanCap: shell.ACTIVITY_SCAN_CAP,
    scanKeep: shell.ACTIVITY_SCAN_KEEP,
    errorRetry: shell.ACTIVITY_ERROR_RETRY,
    pathsCap: shell.ACTIVITY_PATHS_CAP,
  });
});

test('the shell passes each crawl cap its own constant', async () => {
  // Each constant gets a value of its own, so two caps swapped would show.
  const { shell, win: page } = makeShell();
  const want = { recentCommits: 'ACTIVITY_RECENT_COMMITS', prReach: 'ACTIVITY_PR_REACH',
                 scanCap: 'ACTIVITY_SCAN_CAP', scanKeep: 'ACTIVITY_SCAN_KEEP',
                 errorRetry: 'ACTIVITY_ERROR_RETRY', pathsCap: 'ACTIVITY_PATHS_CAP' };
  for (const name of Object.values(want)) shell[name] = name;
  page.ActivityCrawl = { crawlRepo: async (repo, meta, now, { caps }) => caps };
  assert.deepEqual(await shell.crawlRepoActivity('me/r', {}, 0), want);
});

// ── The scan gate, now shared ──────────────────────────────────────────────

test('a stamp with no rows behind it is not a scan', () => {
  // The 2026-08-17 shape: a failed pass left scannedAt current and branches
  // empty, and "not pushed since the last scan" then skipped the repo forever.
  assert.equal(C.needsScan({ scan: { scannedAt: '2026-09-19T12:00:00Z', branches: [] } },
                           '2026-09-19T11:00:00Z'), true);
  assert.equal(C.needsScan(null, '2026-09-19T11:00:00Z'), true);
});

test('a repo pushed since its last scan scans, and a quiet one carries', () => {
  const scanned = { scan: { scannedAt: '2026-09-19T12:00:00Z', branches: [{ name: 'x' }] } };
  assert.equal(C.needsScan(scanned, '2026-09-19T13:00:00Z'), true, 'pushed after the scan');
  assert.equal(C.needsScan(scanned, '2026-09-19T11:00:00Z'), false, 'quiet since the scan');
  // Anything unmeasurable scans rather than guessing.
  assert.equal(C.needsScan(scanned, ''), true);
});

// ── A failed read carries ──────────────────────────────────────────────────

const GOOD_ROWS = [{ head: 'claude/a', number: 7, state: 'merged' }];

class CrawlGH {
  constructor(opts = {}){ this.opts = opts; }
  async commits(){ return [{ sha: 'main-sha', date: '2026-09-19T12:00:00Z' }]; }
  async pulls(){ return []; }
  async branchPulls(){
    if (this.opts.prIndexFails) throw new Error('GraphQL 403');
    return { rows: GOOD_ROWS, reach: '2026-08-01T00:00:00Z' };
  }
  async branchesDatedSessions(){
    return { branches: [{ name: 'main', date: '2026-09-19T12:00:00Z', sha: 'main-sha', subject: 'm' }],
             sessions: {}, ordered: true, capped: false };
  }
}

const B_STUB = {
  RECENT_DAYS: 14,
  daysAgo: () => 1,
  async scanOlder(){ return { truncated: false, rows: [], pending: 0, beyondHorizon: 0 }; },
};

const crawl = (opts) => C.crawlRepo(
  'mehrlander/web-tools',
  { default_branch: 'main', pushed_at: '2026-09-19T12:30:00Z' },
  Date.parse('2026-09-19T13:00:00Z'),
  { makeGH: () => new CrawlGH(opts), B: B_STUB, checks: null, cfg: null, deep: true, prev: null },
);

test('a read PR index is published whole', async () => {
  const out = await crawl({});
  assert.deepEqual(out.branchPRs, GOOD_ROWS);
  assert.equal(out.prReach, '2026-08-01T00:00:00Z');
});

test('a FAILED PR index is omitted, so the fold keeps the stored one', async () => {
  const out = await crawl({ prIndexFails: true });
  assert.equal('branchPRs' in out, false, 'omitted, not empty');
  assert.equal('prReach' in out, false);

  // What the omission buys, through the fold that reads it: an entry that knew
  // about a merged PR still knows after a pass whose index read failed.
  const prev = { branchPRs: GOOD_ROWS, prReach: '2026-08-01T00:00:00Z', counts: {}, recentCommits: [] };
  const merged = A.mergeRepo(prev, out, '2026-09-19T13:00:00Z');
  assert.deepEqual(merged.branchPRs, GOOD_ROWS);
  assert.equal(merged.prReach, '2026-08-01T00:00:00Z');
});

// ── An exact answer of "no session" stands ─────────────────────────────────
//
// #915 on 2026-10-07: gemini/repo-view-presentation was open, three commits
// ahead of main, none with a trailer, so the compare behind its PR row
// answered "no session", exactly. The history walk guessed session_013LbCHB
// off a commit main had merged, and the guess won because the exact answer
// was an empty list.

new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/branch-status.js'), 'utf8'))(win);
const BS = win.BranchStatus;

const crawlOne = ({ aheadBy, guess }) => {
  const head = 'gemini/repo-view-presentation';
  class OneBranch extends CrawlGH {
    async pulls(){ return [{ number: 915, head, updatedAt: '2026-10-07T20:29:31Z' }]; }
    async compare(){
      return { ahead_by: aheadBy, behind_by: 83, total_commits: aheadBy, files: [],
               commits: Array.from({ length: aheadBy }, (_, i) => ({ commit: { message: `own commit ${i}`, committer: { date: '2026-10-07T05:36:40Z' } } })) };
    }
    async branchesDatedSessions(){
      return { branches: [{ name: head, date: '2026-10-07T20:29:30Z', sha: '3ef6891', subject: 'fix(shell)' }],
               sessions: { [head]: guess }, ordered: true, capped: false };
    }
  }
  const B = { ...B_STUB, fileStats: BS.fileStats, renderablePages: BS.renderablePages, compareFields: BS.compareFields };
  return C.crawlRepo('mehrlander/web-tools', { default_branch: 'main', pushed_at: '2026-10-07T20:30:00Z' },
                     Date.parse('2026-10-07T20:32:00Z'),
                     { makeGH: () => new OneBranch(), B, checks: null, cfg: null, deep: true, prev: null })
    .then(out => out.scan.branches.find(b => b.name === head));
};

test('an exact compare that found no trailer is not overruled by the history walk', async () => {
  const row = await crawlOne({ aheadBy: 3, guess: 'https://claude.ai/code/session_013LbCHBfPqJKsZ6dioCN9Lu' });
  assert.deepEqual(row.sessions, []);
  assert.equal(row.sessionsExact, true);
});

test('a compare with nothing ahead says nothing about authorship, so the walk still answers', async () => {
  const guess = 'https://claude.ai/code/session_011JKNtBXapiLmbAr9wJ2iEh';
  const row = await crawlOne({ aheadBy: 0, guess });
  assert.deepEqual(row.sessions, [guess]);
  assert.equal(row.sessionsExact, false);
});

test('activity-cache skips reach.json pushes and --all gates quiet repos by pushedAt and PR watermark', () => {
  const yml = readFileSync(path.join(repoRoot, '.github/workflows/activity-cache.yml'), 'utf8');
  assert.match(yml, /paths-ignore:[\s\S]*data\/tests\/reach\.json/, 'reach.json pushes do not trigger an extra activity crawl');

  const at = '2026-09-19T11:00:00Z', stored = { pushedAt: at, scan: { scannedAt: '2026-09-19T12:00:00Z', branches: [{ name: 'x' }] },
    openPRs: [{ number: 1, updatedAt: '2026-09-01T00:00:00Z' }], branchPRs: [{ number: 2, updatedAt: '2026-09-02T00:00:00Z' }] };
  const names = ['me/quiet', 'me/pr-moved', 'me/pushed'];
  const r = runner(['--all', '--dry-run'], { '/graphql': {}, ...Object.fromEntries([
    estate(...names), inRegistry('state/activity.json', { repos: Object.fromEntries(names.map((n) => [n, stored])) }),
    ...names.map((n) => ['/repos/' + n, { default_branch: 'main', pushed_at: n === 'me/pushed' ? '2026-09-20T00:00:00Z' : at }]),
    ...names.map((n) => [`/repos/${n}/pulls`, [{ number: 2, updated_at: n === 'me/pr-moved' ? '2026-09-03T00:00:00Z' : '2026-09-02T00:00:00Z' }]]),
  ]) });
  assert.deepEqual([...r.stdout.matchAll(/^(\S+): unchanged/gm)].map((m) => m[1]), ['me/quiet']);
  const crawled = names.filter((n) => r.asked.includes(`/repos/${n}/commits`));
  assert.deepEqual(crawled, ['me/pr-moved', 'me/pushed']);
});

// ── The paths each live branch changes ─────────────────────────────────────
//
// A page about one file asks which branches change it, from the cache alone.
// Older rows get paths from the scan's compare, open PR heads from theirs, and
// a recent branch without a PR from a compare of its own that is carried while
// its tip holds. A merged branch is skipped.

const crawlPaths = ({ prev = null, calls = [] } = {}) => {
  class Paths extends CrawlGH {
    async pulls(){ return [{ number: 9, head: 'claude/pr', updatedAt: '2026-12-17T00:00:00Z' }]; }
    async branchPulls(){ return { rows: [{ head: 'claude/merged', number: 8, state: 'merged' }], reach: '' }; }
    async compare(base, head){
      calls.push(head);
      return { ahead_by: 1, behind_by: 0, files: [{ filename: `pages/${head.split('/')[1]}.html`, status: 'modified' },
                                                  { filename: 'b/new.js', previous_filename: 'a/old.js', status: 'renamed' }], commits: [] };
    }
    async branchesDatedSessions(){
      return { branches: ['claude/pr', 'claude/merged', 'claude/plain'].map(name => ({ name, date: '2026-12-16T00:00:00Z', sha: name + '-sha', subject: '' })),
               sessions: {}, ordered: true, capped: false };
    }
  }
  const B = { ...B_STUB, fileStats: BS.fileStats, renderablePages: BS.renderablePages, compareFields: BS.compareFields, changedPaths: BS.changedPaths };
  return C.crawlRepo('mehrlander/web-tools', { default_branch: 'main', pushed_at: '2026-12-17T00:00:00Z' },
                     Date.parse('2026-12-17T01:00:00Z'),
                     { makeGH: () => new Paths(), B, checks: null, cfg: null, deep: true, prev });
};

test('each live recent branch carries the paths it changes; a merged one is skipped', async () => {
  const calls = [];
  const out = await crawlPaths({ calls });
  const row = name => out.scan.branches.find(b => b.name === name);
  assert.deepEqual(row('claude/plain').paths, ['a/old.js', 'b/new.js', 'pages/plain.html']);
  assert.equal(row('claude/plain').pathsCapped, false);
  assert.deepEqual(row('claude/pr').paths, ['a/old.js', 'b/new.js', 'pages/pr.html'], 'from the PR compare');
  assert.equal('paths' in row('claude/merged'), false, 'absent: not read');
  assert.deepEqual(out.openPRs[0].paths, ['a/old.js', 'b/new.js', 'pages/pr.html']);
  assert.deepEqual(calls.sort(), ['claude/plain', 'claude/pr'], 'one compare each, none for the merged branch');
});

test('a recent branch whose tip has not moved carries its paths without a compare', async () => {
  const prev = { repos: { 'mehrlander/web-tools': { scan: { branches: [
    { name: 'claude/plain', sha: 'claude/plain-sha', group: 'active', paths: ['kept.md'], pathsCapped: false },
  ] } } } };
  const calls = [];
  const out = await crawlPaths({ prev, calls });
  assert.deepEqual(out.scan.branches.find(b => b.name === 'claude/plain').paths, ['kept.md']);
  assert.deepEqual(calls, ['claude/pr']);
});

test('changedPaths flags a list cut by its own cap or by the compare cap', () => {
  assert.equal(BS.changedPaths([{ filename: 'a' }, { filename: 'b' }], 1).pathsCapped, true);
  assert.equal(BS.changedPaths(Array.from({ length: 300 }, (_, i) => ({ filename: 'f' + i }))).pathsCapped, true);
  assert.equal(BS.changedPaths([{ filename: 'a' }]).pathsCapped, false);
});

test('activity-crawl supports --git-repo and activity-cache passes the checked-out repo on push', () => {
  const yml = readFileSync(path.join(repoRoot, '.github/workflows/activity-cache.yml'), 'utf8');
  assert.match(yml, /fetch-depth:\s*\$\{\{\s*github\.event_name == 'push' && '0' \|\| '1'\s*\}\}/);
  assert.match(yml, /--git-repo "\$THIS_REPO=\."/);

  const { dir } = scratchRepo({ origin: true }), meta = { default_branch: 'main', pushed_at: '2026-09-19T11:00:00Z' };
  const r = runner(['--repo', 'me/here', '--repo', 'me/away', '--git-repo', 'me/here=' + dir, '--dry-run'],
    { '/graphql': {}, ...Object.fromEntries([estate('me/here', 'me/away')]), '/repos/me/here': meta, '/repos/me/away': meta });
  const asks = (repo) => r.asked.some((p) => p === `/repos/${repo}/commits`);
  assert.deepEqual([asks('me/here'), asks('me/away')], [false, true], 'the checkout answers in place of GitHub');
  assert.match(runnerSrc, /^await closeBatches\(\);/m);
});

// ── Every read that fails leaves the stored entry as it was ────────────────
//
// One repository with one of everything the crawl reads, and one read refused at
// a time. What the pass could not read is what it must not change.

win.RepoChecks = loadKit('repo-checks').RepoChecks;
win.GH = RealGH;
const AT = Date.parse('2026-12-17T01:00:00Z');
const REPO = 'mehrlander/widget';
const refused = () => Object.assign(new Error('403'), { status: 403 });
const oldBranch = (i) => ({ name: 'claude/old-' + i, date: '2026-06-0' + (1 + i) + 'T00:00:00Z', sha: 'old-' + i, subject: '' });
// A small repository. `fail` names what is refused: a method, or `req` with the
// start of the path asked for.
const widget = (s, fail = '') => {
  const no = (what) => { if (fail && what.startsWith(fail)) throw refused(); };
  return { ago: () => '',
    async commits() { return [{ sha: s.main, date: '2026-12-17T00:00:00Z', msg: 'work' }]; },
    async pulls() { no('pulls'); return [{ number: 9, head: 'claude/pr', updatedAt: s.prAt }]; },
    async branchPulls() { return { rows: [], reach: '' }; },
    async branchesDatedSessions() { no('branches'); return { branches: [{ name: 'claude/pr', date: '2026-12-16T00:00:00Z', sha: 'pr', subject: '' }, ...s.old.map(oldBranch)], sessions: {}, ordered: true, capped: false }; },
    async branches() { throw refused(); },
    async compare(base, head) {
      s.compared.push(head); no('compare ' + head);
      return { ahead_by: s.ahead, behind_by: 1, total_commits: 1, commits: [], files: [{ filename: 'pages/a.html', status: 'modified', sha: 'x' }], merge_base_commit: { sha: 'base' } };
    },
    async get(p) { no('get ' + p); return { text: 'Reviewed 2026-12-01' }; },
    async req(p) { no('req ' + p); return p.startsWith('commits') ? [] : { tree: [] }; } };
};
const CFG = { checks: [{ kind: 'content-date', path: 'a.md', pattern: 'Reviewed (\\S+)', staleAfterDays: 30 }] };
const fresh = (x = {}) => ({ main: 'm1', prAt: 'u1', ahead: 1, old: [0, 1, 2], compared: [], ...x });
const pass = async (s, prev, { fail = '', caps = {} } = {}) => {
  s.compared.length = 0;
  const got = await C.crawlRepo(REPO, { default_branch: 'main', pushed_at: '' }, AT, { makeGH: () => widget(s, fail), B: BS, checks: win.RepoChecks, cfg: CFG, prev, caps: { ...C.CAPS, ...caps } });
  return A.buildCache(prev, { [REPO]: got }, new Date(AT).toISOString());
};
const entry = (cache) => cache.repos[REPO];

test('a refused read of the open pull requests keeps the stored ones and their count', async () => {
  const s = fresh(), one = await pass(s, null), two = await pass(s, one, { fail: 'pulls' });
  assert.equal(entry(two).openPRs.length, 1);
  assert.equal(entry(two).counts.openPRs, 1);
});

test('a refused compare of a pull request keeps what was known, and is asked again', async () => {
  const s = fresh(), one = await pass(s, null);
  Object.assign(s, { prAt: 'u2', ahead: 4 });
  const two = await pass(s, one, { fail: 'compare claude/pr' });
  const [pr] = entry(two).openPRs;
  assert.deepEqual([pr.aheadBy, pr.paths], [1, ['pages/a.html']], 'the last answer, not an empty one');
  const three = await pass(s, two);
  assert.equal(entry(three).openPRs[0].aheadBy, 4, 'and not taken for the answer about the new head');
  assert.equal('unread' in entry(three).openPRs[0], false);
});

test('a scan that fails after the branch list was read reports no counts', async () => {
  const s = fresh(), one = await pass(s, null);
  s.main = 'm2';
  const two = await pass(s, one, { fail: 'req git/trees/main' });
  assert.deepEqual(entry(two).counts, entry(one).counts, 'not zero branches');
  assert.deepEqual(entry(two).scan.branches, entry(one).scan.branches);
});

test('a check whose read is refused keeps its fact, and a file that is gone says so', async () => {
  const s = fresh(), one = await pass(s, null), two = await pass(s, one, { fail: 'get' });
  assert.deepEqual(entry(two).checks, entry(one).checks);
  assert.deepEqual(entry(one).checks[0].fact, { date: '2026-12-01' });
  const first = await pass(s, null, { fail: 'get' });
  assert.match(entry(first).checks[0].error, /^check errored/, 'with nothing stored it says it could not be read');
  const gone = widget(s);
  gone.get = async () => { throw Object.assign(new Error('404'), { status: 404 }); };
  assert.equal(await C.checkReader(gone, 'main').text('a.md'), null);
  gone.req = async () => ({ tree: [], truncated: true });
  await assert.rejects(C.checkReader(gone, 'main').tree(), /cut the file list short/);
});

test('a branch the budget did not reach is still unscanned on the next pass, and is reached', async () => {
  const s = fresh(), row = (cache, i) => entry(cache).scan.branches.find((b) => b.name === 'claude/old-' + i);
  const one = await pass(s, null, { caps: { scanCap: 1 } });
  assert.deepEqual([0, 1, 2].map((i) => row(one, i).state || 'read'), ['unscanned', 'unscanned', 'read'], 'the newest first');
  assert.equal(entry(one).counts.scanned, 1, 'only what has been read');
  const two = await pass(s, one, { caps: { scanCap: 1 } });
  assert.ok(row(two, 1).group, 'the next one, though main has not moved');
  assert.equal(entry(two).counts.scanned, 2);
});

test('a branch whose scan failed is stored as failed and tried again', async () => {
  const s = fresh({ old: [0] }), row = (cache) => entry(cache).scan.branches.find((b) => b.name === 'claude/old-0');
  const one = await pass(s, null, { fail: 'compare claude/old-0' });
  assert.equal(row(one).state, 'error');
  const two = await pass(s, one, { caps: { errorRetry: 0 } });
  assert.equal(row(two).state, 'error', 'carried as failed, not as read');
  const three = await pass(s, two);
  assert.ok(row(three).group, 'and healed');
  assert.notEqual(A.hashEntry(entry(one)), A.hashEntry({ ...entry(one), scan: { branches: entry(one).scan.branches.map(({ state, ...b }) => b) } }), 'the failure is worth a commit');
});
