// The activity crawl on a tap, and the watermark that gates it elsewhere.
//
// In the app only Refresh crawls, and it crawls every repository of the estate:
// Actions keeps the file, gating each repository on its pushes and on its newest
// pull request (gh.prWatermark, node/activity-crawl.mjs), which is held below. A
// repository that could not be read keeps what is stored for it, and is named.
//
// No network, no pixels.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { repoRoot } from '../repo-root.mjs';
import { runLib } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';
import { makeShell } from './shell.mjs';

const REG = 'mehrlander/web-tools-private', ls = new Map();
globalThis.localStorage = { getItem: (k) => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) };
// The real shell over three repositories of an estate, the crawl of one replaced.
function activityShell(crawlRepo, files = {}) {
  const h = makeShell(), entry = (n) => ({ hash: 'old ' + n, note: 'old ' + n });
  h.gh = fakeGH({ files: {
    [REG + ':state/configs.json']: { repos: { 'me/a': { config: { estate: true } }, 'me/b': { config: { estate: true } }, 'me/c': { config: { estate: true } }, 'me/other': { config: {} } } },
    [REG + ':state/activity.json']: { repos: { 'me/a': entry('a'), 'me/b': entry('b'), 'me/c': entry('c') } }, ...files,
  }, answers: { '/user/repos': [] } });
  runLib(h.win, 'lib/kits/repo-config-cache.js', 'lib/kits/crawl-runs.js');
  const notes = h.notes = [];
  Object.assign(h.win, { GH: h.gh.GH, TOKEN: 't', __note: (e, { why }) => notes.push(why), BranchStatus: {},
    ActivityCrawl: { needsScan: () => true, crawlRepo },
    RepoActivityCache: { CACHE_PATH: 'state/activity.json',
      buildCache: (prev, fetched, now, cap, members) => ({ repos: Object.fromEntries(members.map((r) => [r, fetched[r] || prev.repos[r]])) }),
      changedRepos: (prev, next) => Object.keys(next.repos).filter((r) => next.repos[r].note !== prev.repos[r].note) } });
  return h;
}

test('Refresh crawls each repository of the estate, and one that failed keeps its entry and is named', async () => {
  const seen = [];
  const h = activityShell(async (repo) => {
    seen.push(repo);
    if (repo === 'me/b') throw Object.assign(new Error('GitHub Error 502'), { status: 502 });
    return { note: 'new', ...(repo === 'me/c' && { partial: true }) };
  });
  const warn = console.warn; console.warn = () => {};
  let r;
  try { r = await h.shell.refreshActivityCache(true); } finally { console.warn = warn; }
  assert.deepEqual(seen.sort(), ['me/a', 'me/b', 'me/c'], 'none is skipped, and one outside the estate is not read');
  assert.deepEqual([r.total, r.changed.sort(), r.failed.sort(), r.committed], [3, ['me/a', 'me/c'], ['me/b', 'me/c'], true]);
  const saved = h.gh.writes.at(-1).value;
  assert.equal(saved.repos['me/b'].note, 'old b');
  assert.equal(saved.runs.at(-1).failed, 2);
  assert.ok(h.notes.includes('A Refresh left me/b as it was'));
  h.shell.reportRefresh({ activity: r });
  assert.equal(h.toasts.at(-1).msg, 'Activity refreshed · 2 repos changed · 2 repos failed, see console');
});

test('a config cache that cannot be read is why the crawl stopped, not an estate with no members', async () => {
  const h = activityShell(async () => assert.fail('nothing is crawled'), { [REG + ':state/configs.json']: 403 });
  const warn = console.warn; console.warn = () => {};
  try { h.shell.reportRefresh({ activity: await h.shell.refreshActivityCache(true) }); } finally { console.warn = warn; }
  assert.match(h.toasts.at(-1).msg, /^Activity refresh failed: .*Forbidden/);
  assert.deepEqual(h.notes, ['Not read: state/configs.json', 'The activity cache refresh stopped before it saved anything']);
});

test('an arrival crawls nothing and asks GitHub nothing', async () => {
  const h = activityShell(async () => assert.fail('nothing is crawled'));
  assert.equal((await h.shell.refreshActivityCache(false)).skipped, true);
  assert.deepEqual(h.gh.requests, []);
});

// ── The reader, run for real ──────────────────────────────────────────────
// gh-api is an ES module and gh-fetch extends its prototype, so it is imported
// and the extension applied by hand, the same way branches-dated-sessions does.

const { default: GH } = await import('../../lib/gh-api.js');
const fetchSrc = readFileSync(path.join(repoRoot, 'lib/gh-fetch.js'), 'utf8');
new Function('window', fetchSrc)({ GH });

const calls = [];
const reader = (rows) => ({ async req(p) { calls.push(p); return rows; } });

test('prWatermark reads one row of the list branchPulls already reads', async () => {
  calls.length = 0;
  const w = await GH.prototype.prWatermark.call(
    reader([{ updated_at: '2026-08-21T23:00:00Z', number: 7 }]));
  assert.deepEqual({ ...w }, { updatedAt: '2026-08-21T23:00:00Z', number: 7 });
  // Same endpoint and same sort as branchPulls, which is what makes it a probe
  // of that index rather than a second source that could disagree with it.
  assert.equal(calls[0], 'pulls?state=all&sort=updated&direction=desc&per_page=1');
});

test('a repo with no pull requests reads empty, not broken', async () => {
  const w = await GH.prototype.prWatermark.call(reader([]));
  // '' compares equal to itself next pass, so an empty repo is quiet rather
  // than permanently unreadable. null is reserved for a read that FAILED.
  assert.equal(w.updatedAt, '');
  assert.notEqual(w.updatedAt, null);
});

test('a null response is empty too, not a crash', async () => {
  const w = await GH.prototype.prWatermark.call(reader(null));
  assert.equal(w.updatedAt, '');
  assert.equal(w.number, 0);
});

// ── The deep-scan return boundary, run for real ───────────────────────────
// A successful scan carries BranchStatus.scanOlder's rows and coverage out of
// the crawl. The crawl moved to lib/kits/activity-crawl.js on 2026-09-19 (the
// headless runner is its second caller), so this loads the kit rather than
// slicing the method out of the shell, which is what it had to do while the
// crawl was an inline shell method.

const crawlWin = {};
new Function('window', readFileSync(path.join(repoRoot, 'lib/kits/activity-crawl.js'), 'utf8'))(crawlWin);
const { crawlRepo } = crawlWin.ActivityCrawl;

class ActivityGH {
  async commits(){ return [{ sha: 'main-sha', date: '2026-09-11T17:00:00Z' }]; }
  async pulls(){ return []; }
  async branchPulls(){ return { rows: [], reach: '' }; }
  async branchesDatedSessions(){
    return {
      branches: [
        { name: 'main', date: '2026-09-11T17:00:00Z', sha: 'main-sha', subject: 'main' },
        { name: 'codex/fresh-work', date: '2026-09-11T16:00:00Z', sha: 'topic-sha', subject: 'work' },
      ],
      sessions: {}, ordered: true, capped: false,
    };
  }
}

const crawl = async (B, gh = new ActivityGH()) => crawlRepo(
  'mehrlander/web-tools',
  { default_branch: 'main', pushed_at: '2026-09-11T17:32:58Z' },
  Date.parse('2026-09-11T18:00:00Z'),
  { makeGH: () => gh, B, checks: null, cfg: null, deep: true, prev: null,
    caps: { recentCommits: 40, prReach: 100, scanCap: 30, scanKeep: 200, errorRetry: 7 } },
);

test('a successful deep activity scan returns its rows and coverage', async () => {
  {
    const out = await crawl({
      RECENT_DAYS: 14,
      daysAgo: () => 30,
      async scanOlder(){
        return {
          truncated: true, pending: 3, beyondHorizon: 4,
          rows: [{ name: 'codex/fresh-work', date: '2026-09-11T16:00:00Z', sha: 'topic-sha', group: 'stranded' }],
        };
      },
    });

    assert.equal(out.partial, undefined, 'the completed scan is not reported partial');
    assert.equal(out.scan.pending, 3);
    assert.equal(out.scan.beyondHorizon, 4);
    assert.equal(out.scan.truncated, true);
    assert.equal(out.scan.listCapped, false);
    assert.deepEqual(out.scan.branches.map(b => b.name), ['codex/fresh-work']);
  }
});

test('a rejected deep scan stays partial instead of publishing an empty scan', async () => {
  const oldWarn = console.warn;
  console.warn = () => {};
  try {
    const out = await crawl({
      RECENT_DAYS: 14,
      daysAgo: () => 30,
      async scanOlder(){ throw new Error('compare unavailable'); },
    });

    assert.equal(out.partial, true);
    assert.equal(out.scan, undefined, 'mergeRepo will retain the prior scan');
  } finally {
    console.warn = oldWarn;
  }
});
