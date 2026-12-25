// The watermark gate: the activity crawl skipping a repo that cannot have moved.
//
// The crawl used to pay for every estate repo on every pass. Measured
// 2026-08-21 off its own call log, a run over ten repos spent 231 calls, and
// only 168 of those were the branch scan the existing pushed_at gate already
// rations. The other ~62 were four calls per repo fired unconditionally, so a
// completely quiet estate still cost them. This gate closes that.
//
// The gate runs here through the shell harness, over fake-gh.mjs's GitHub: a
// whole `_crawlActivity` pass, with only the per-repo crawl replaced. Each case
// is a way the gate could be wrong that would look right, and the worst of them
// fails silently by serving stale data rather than by throwing.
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

const ls = new Map();
globalThis.localStorage = { getItem: k => ls.get(k) ?? null, setItem: (k, v) => ls.set(k, String(v)) };

// An estate whose repositories all sit where the last pass left them: pushed at
// P1, newest pull request at PR1, an entry stored and a mark recorded. A case
// moves one thing.
const PR = 'PR1', PUSHED = 'P1';
function estate(names, { stored = {}, marks = {}, pushed = {}, prs = {} } = {}) {
  ls.clear();
  const each = (fn) => Object.fromEntries(names.map(n => [n, fn(n)]).filter(([, v]) => v));
  const h = makeShell();
  h.gh = fakeGH({
    files: {
      'state/configs.json': { repos: each(() => ({ config: { estate: true } })) },
      'state/activity.json': { generatedAt: '', repos: each(n => n in stored ? stored[n] : { openPRs: [], recentCommits: [], hash: 'stored-' + n }) },
    },
    answers: {
      '/user/repos': names.map(n => ({ full_name: n, pushed_at: pushed[n] ?? PUSHED })),
      'pulls': (r) => prs[r.repo] ?? [{ number: 1, updated_at: PR }],
    },
  });
  Object.assign(h.win, { GH: h.gh.GH, TOKEN: 'tkn' });
  runLib(h.win, 'lib/kits/repo-config-cache.js', 'lib/kits/repo-activity-cache.js', 'lib/kits/activity-crawl.js', 'lib/kits/crawl-runs.js');
  h.shell.writeWatermarks(each(n => n in marks ? marks[n] : { pushedAt: PUSHED, prAt: PR }));
  h.crawled = [];
  h.ticks = [];
  h.shell.tickCrawl = (_, t) => h.ticks.push({ ...t });
  h.shell.crawlRepoActivity = async (repo) => { h.crawled.push(repo); return { openPRs: [], recentCommits: [] }; };
  h.pass = async (force = false) => { h.crawled.length = 0; h.out = await h.shell._crawlActivity(true, force); return h.crawled.sort(); };
  // The repositories whose newest pull request was asked for.
  h.probed = () => h.gh.requests.filter(r => r.path === 'pulls').map(r => r.repo).sort();
  return h;
}

test('the gate requires BOTH halves, which is the clause most easily dropped', async () => {
  // pushed_at cannot see a PR opening, merging or closing, and this cache
  // stores exactly that in openPRs, branchPRs and prReach. A gate on pushes
  // alone would freeze every branch row's PR verdict until something pushed,
  // and nothing on screen would look wrong.
  const h = estate(['me/quiet', 'me/pushed', 'me/pr'], {
    pushed: { 'me/pushed': 'P2' }, prs: { 'me/pr': [{ number: 2, updated_at: 'PR2' }] },
    stored: { 'me/pr': { openPRs: [{ number: 2 }], recentCommits: [] } },
  });
  assert.deepEqual(await h.pass(), ['me/pr', 'me/pushed']);
});

test('a forced pass is never quiet, or the Refresh button means nothing', async () => {
  const h = estate(['me/a']);
  assert.deepEqual(await h.pass(), []);
  assert.deepEqual(await h.pass(true), ['me/a']);
});

test('nothing to carry forward is never quiet', async () => {
  // A repo with no stored entry has nothing to serve from the cache, however
  // unmoved its watermarks are.
  const h = estate(['me/kept', 'me/no-entry', 'me/no-mark'], { stored: { 'me/no-entry': null }, marks: { 'me/no-mark': null } });
  assert.deepEqual(await h.pass(), ['me/no-entry', 'me/no-mark']);
});

test('a reading that failed is never quiet', async () => {
  // The distinction between null and '' carries this: a repo with no pull
  // requests reads '' and is quiet, a repo whose read threw records null and
  // is crawled. Gating on a guess is worse than the calls it saves.
  const open = { openPRs: [{ number: 1 }], recentCommits: [] };
  const h = estate(['me/none', 'me/refused', 'me/undated'], {
    stored: { 'me/none': open, 'me/refused': open }, pushed: { 'me/undated': '' },
    prs: { 'me/none': [], 'me/refused': 403 },
    marks: { 'me/none': { pushedAt: PUSHED, prAt: '' }, 'me/refused': { pushedAt: PUSHED, prAt: null }, 'me/undated': { pushedAt: '', prAt: PR } },
  });
  assert.deepEqual(await h.pass(), ['me/refused', 'me/undated']);
});

test('a failed crawl records no watermark, or the failure becomes permanent', async (t) => {
  // A mark for a repo whose crawl threw would make the next pass call it quiet
  // and carry forward the entry the failed pass never refreshed.
  t.mock.method(console, 'warn', () => {});
  const h = estate(['me/ok', 'me/broken'], { pushed: { 'me/ok': 'P2', 'me/broken': 'P2' } });
  const crawl = h.shell.crawlRepoActivity;
  h.shell.crawlRepoActivity = async (repo) => { await crawl(repo); if (repo === 'me/broken') throw new Error('500'); return { openPRs: [], recentCommits: [] }; };
  assert.deepEqual(await h.pass(), ['me/broken', 'me/ok']);
  assert.deepEqual(h.out.failed, ['me/broken']);
  assert.deepEqual(h.shell.readWatermarks(), { 'me/ok': { pushedAt: 'P2', prAt: PR } });
  assert.deepEqual(await h.pass(), ['me/broken'], 'and it is crawled again');
});

test('a skipped repo keeps its stored entry rather than losing it', async () => {
  // buildCache already had to answer "what about a repo I did not fetch", for
  // failures; the skip takes the same path. `members` is the carry scope.
  const h = estate(['me/quiet', 'me/pushed'], { pushed: { 'me/pushed': 'P2' } });
  await h.pass();
  assert.deepEqual(h.out.skipped, ['me/quiet']);
  const saved = h.gh.writes.find(w => w.path === 'state/activity.json').value;
  assert.equal(saved.repos['me/quiet'].hash, 'stored-me/quiet');
  assert.deepEqual(h.shell.readWatermarks()['me/quiet'], { pushedAt: PUSHED, prAt: PR }, 'a skip carries its mark forward');
});

test('the progress bar still counts a skipped repo', async () => {
  // The denominator is every member, so a pass that skips two of three must
  // still finish its bar rather than stalling at one.
  const h = estate(['me/a', 'me/b', 'me/pushed'], { pushed: { 'me/pushed': 'P2' } });
  await h.pass();
  assert.deepEqual([h.ticks.at(-1).done, h.ticks.at(-1).total], [3, 3]);
});

test('watermark reader gates dormant repos with no pushes or open PRs', async () => {
  const h = estate(['me/dormant', 'me/open', 'me/pushed', 'mehrlander/home'], {
    stored: { 'me/open': { openPRs: [{ number: 1 }], recentCommits: [] } }, pushed: { 'me/pushed': 'P2' },
  });
  await h.pass();
  assert.deepEqual(h.probed(), ['me/open', 'me/pushed', 'mehrlander/home'], 'a core repo is always asked about');
});

test('a moved pull-request mark is not quiet even when the push mark matches', async () => {
  const h = estate(['mehrlander/home'], { prs: { 'mehrlander/home': [{ number: 1, updated_at: 'PR2' }] } });
  assert.deepEqual(await h.pass(), ['mehrlander/home']);
  assert.deepEqual(await h.pass(), [], 'and its new mark is the one the next pass compares');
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
    assert.equal(out.scan.listOrdered, true);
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
