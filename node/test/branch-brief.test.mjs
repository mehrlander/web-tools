// kits/branch-brief.js — the model behind pages/branch.html.
//
// Two layers, tested separately because they are independent by design: the
// derived layer assembles from API responses and can never be stale, and the
// authored layer is an optional envelope that only ever adds. A branch with no
// envelope has to render completely, which is what lets the page ship before
// any authoring convention exists.

import test from 'node:test';
import assert from 'node:assert/strict';
import { runLib, withReads } from './bootstrap.mjs';
import { fakeGH } from './fake-gh.mjs';


// The kit reads window.BranchStatus for compareFields, so both load into one
// stub window, exactly as the page's gh.load chain arranges them.
const win = runLib(withReads({ GH: {} }), 'lib/kits/branch-status.js', 'lib/kits/branch-brief.js');
const BB = win.BranchBrief;
const brief = (gh, at) => { BB.forget(); return BB.readBrief(gh, at); };
const refusing = (status) => Object.assign(new Error('GitHub Error ' + status), { status });

const SESS = (id) => `https://claude.ai/code/session_${id}`;
const commit = (sha, msg, date) => ({ sha, commit: { message: msg, committer: { date } } });

const compare = (over = {}) => ({
  ahead_by: 2, behind_by: 1, total_commits: 2,
  commits: [
    commit('aaa1111', `first\n\nClaude-Session: ${SESS('S1')}`, '2026-07-20T00:00:00Z'),
    commit('bbb2222', `second\n\nClaude-Session: ${SESS('S1')}`, '2026-07-24T00:00:00Z'),
  ],
  files: [{ filename: 'lib/a.js', status: 'modified', additions: 3, deletions: 1, patch: '@@ -1 +1 @@' }],
  ...over,
});

// ── state ───────────────────────────────────────────────────────────────────

test('state: ahead of the base is live', () => {
  assert.equal(BB.state(compare()), 'live');
});

test('state: zero ahead is landed, whatever the branch is called', () => {
  assert.equal(BB.state(compare({ ahead_by: 0 })), 'landed');
});

test('state: a compare with no ahead count reads as landed', () => {
  assert.equal(BB.state({ commits: [], files: [] }), 'landed');
  assert.equal(BB.assemble({ repo: 'a/b', branch: 'x', base: 'main', compare: { commits: [], files: [] } }).state, 'landed');
});

test('state: no compare at all means no merge base, so unrelated', () => {
  assert.equal(BB.state(null), 'unrelated');
});

// ── the derived layer ───────────────────────────────────────────────────────

test('assemble derives the whole branch from one compare', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'feature', base: 'main', compare: compare() });
  assert.equal(b.state, 'live');
  assert.equal(b.ahead, 2);
  assert.equal(b.behind, 1);
  assert.equal(b.files.length, 1);
  assert.equal(b.files[0].path, 'lib/a.js');
  assert.equal(b.commitCount, 2);
});

// The commit the three-dot compare diffs from. A card comparing against it
// shows the change the file list names; the base branch's tip reads a
// squash-merged branch as unchanged.
test('assemble keeps the merge base the compare diffed from', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main',
    compare: { ...compare(), merge_base_commit: { sha: 'abc1234def567' } } });
  assert.equal(b.mergeBase, 'abc1234def567');
  const unread = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main' });
  assert.equal(unread.mergeBase, '', 'empty until the compare is read');
});

test('the lifespan runs oldest unique commit to newest', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare() });
  assert.equal(b.firstDate, '2026-07-20T00:00:00Z');
  assert.equal(b.lastDate, '2026-07-24T00:00:00Z');
});

test('commits come back newest first, the order a reader scans', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare() });
  assert.deepEqual(b.commits.map(c => c.sha), ['bbb2222', 'aaa1111']);
});

test('sessions come off the compare, deduped', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare() });
  assert.deepEqual(b.sessions, [SESS('S1')]);
  assert.equal(b.sessionsExact, true);
  assert.equal(b.sessionsFrom, 'compare');
});

// The session has three sources and the mark is one unlabeled glyph, so the
// brief says which source answered rather than leaving the tooltip to guess.
// The body is the rung that was missing: a page holding an open PR whose
// footer names its session could still render no session at all.

test('the PR body names the session where the commits cannot', () => {
  const body = `summary\n\n${SESS('PRBODY')}`;

  // The deferred compare, which is the app's usual case: a host that lends
  // ahead/behind buys the head without the megabyte, and lends no session.
  const deferred = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null,
                                 pull: { number: 7, state: 'open', body } });
  assert.deepEqual(deferred.sessions, [SESS('PRBODY')]);
  assert.equal(deferred.sessionsFrom, 'pr');
  assert.equal(deferred.sessionsExact, false, 'a body names whichever session last synced it');

  // And a compare that was read and carries no trailer: a branch past the
  // 250-commit cap, or one whose commits are merges GitHub wrote.
  const merges = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main',
                               pull: { number: 7, state: 'open', body },
                               compare: compare({ commits: [
                                 commit('ccc3333', 'Merge pull request #7', '2026-07-25T00:00:00Z')] }) });
  assert.deepEqual(merges.sessions, [SESS('PRBODY')]);
  assert.equal(merges.sessionsFrom, 'pr');

  // A caller that hands the whole list and names no one PR reads the newest.
  const listed = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null,
                               pulls: [{ number: 9, state: 'closed', body }] });
  assert.deepEqual(listed.sessions, [SESS('PRBODY')]);
});

test('the compare outranks the body, and no session claims nothing', () => {
  const pull = { number: 7, state: 'open', body: `x\n\n${SESS('PRBODY')}` };
  const read = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare(), pull });
  assert.deepEqual(read.sessions, [SESS('S1')], 'the branch\'s own commits, not the body');
  assert.equal(read.sessionsFrom, 'compare');

  const none = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare({ commits: [] }),
                             pull: { number: 7, body: 'no session anywhere' } });
  assert.deepEqual(none.sessions, []);
  assert.equal(none.sessionsFrom, '', 'nothing to render, so nothing is claimed about it');
  assert.equal(none.sessionsExact, false);
});

test('past the commit cap the counts are a floor and say so', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main',
                          compare: compare({ total_commits: 400 }) });
  assert.equal(b.complete, false);
  assert.equal(b.commitCount, 400);
  assert.equal(b.sessionsExact, false);
});

// The two ways a compare can be absent, and they are opposite claims. A 404 is
// an ANSWER: no merge base, so the branch is on an unrelated line. A deferred
// read is a GAP: the compare has not been asked for, and saying "unrelated"
// there would be a warning badge on a perfectly ordinary branch. `noBase` is
// what separates them, and nothing else can: both arrive as `compare: null`.
test('a 404 compare assembles as unrelated, which is an answer', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'orphan', base: 'main',
                          compare: null, noBase: true });
  assert.equal(b.state, 'unrelated');
  assert.equal(b.pending, false);
  assert.deepEqual(b.files, []);
  assert.deepEqual(b.commits, []);
  assert.equal(b.authored, null);
});

test('an unread compare assembles as pending, which is a gap', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null });
  assert.equal(b.pending, true);
  assert.equal(b.state, '', 'no badge is honest; "unrelated" would be a false warning');
  assert.equal(b.ahead, null);
  assert.equal(b.commitCount, null, 'blank rather than 0, which a real answer could also be');
  assert.deepEqual(b.files, []);
});

test('a host lends what it knows, and only until the compare answers', () => {
  const facts = { ahead: 3, behind: 1, firstDate: '2026-08-01T00:00:00Z',
                  lastDate: '2026-08-05T00:00:00Z', sessions: ['https://claude.ai/code/s'] };
  const lent = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null, facts });
  assert.equal(lent.ahead, 3);
  assert.equal(lent.behind, 1);
  assert.equal(lent.state, 'live', 'derived from the lent ahead through the same three-way call');
  assert.equal(lent.sessions.length, 1);
  assert.equal(lent.sessionsFrom, 'facts');
  assert.equal(lent.sessionsExact, false, 'a host that claims nothing is not taken to claim exact');

  // A host that ran the compare itself says so, and is believed: the app's
  // crawl reads each open PR through the same compareFields this page uses.
  const exact = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null,
                              facts: { ...facts, sessionsExact: true } });
  assert.equal(exact.sessionsExact, true);

  // Read, and the lent facts are gone rather than merged: this compare is 2/1,
  // and its commits name no session.
  const unnamed = compare({ commits: [commit('aaa1111', 'first', '2026-07-20T00:00:00Z')] });
  const read = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: unnamed, facts });
  assert.equal(read.ahead, 2);
  assert.equal(read.behind, 1);
  assert.equal(read.pending, false);
  assert.deepEqual(read.sessions, []);
});

test('a lent ahead of zero is landed, not a missing fact', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: null,
                          facts: { ahead: 0, behind: 4 } });
  assert.equal(b.state, 'landed');
});

test('an open PR attaches; its absence is not an error', () => {
  const withPr = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare(),
                               pull: { number: 7, title: 'T', draft: true, state: 'open' } });
  assert.equal(withPr.pr.number, 7);
  assert.equal(withPr.pr.draft, true);
  assert.equal(BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare() }).pr, null);
});

// ── every PR the branch has had ─────────────────────────────────────────────
// A merge ends a PR and not the branch, so post-merge work opens a second one.
// Reading only the newest showed one of them with no way to reach the other,
// which is the case these cover.

test('prs carries them newest-first, and a merged PR says merged', () => {
  const b = BB.assemble({
    repo: 'acme/w', branch: 'f', base: 'main', compare: compare(),
    pull: { number: 12, title: 'Second', state: 'open', draft: true },
    pulls: [
      { number: 12, title: 'Second', state: 'open', draft: true },
      { number: 7, title: 'First', state: 'closed', merged_at: '2026-08-01T00:00:00Z' },
    ],
  });
  assert.deepEqual(b.prs.map(p => p.number), [12, 7]);
  assert.equal(b.prs[0].state, 'open');
  // closed and merged are one state to the API and opposite facts to a reader.
  assert.equal(b.prs[1].state, 'merged');
  assert.equal(b.pr.number, 12, 'pr stays the one on display');
});

test('prs falls back to the single pull, so an old caller still renders', () => {
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare(),
                          pull: { number: 7, title: 'T', state: 'open' } });
  assert.deepEqual(b.prs.map(p => p.number), [7]);
  assert.deepEqual(BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare() }).prs, []);
});

test('a brief sorts the PR list by number, not by whatever the API returned', async () => {
  const gh = {
    compare: async () => compare(),
    req: async () => [{ number: 7 }, { number: 12 }, { number: 9 }],
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  assert.deepEqual(r.pulls.map(p => p.number), [12, 9, 7]);
  assert.equal(r.pull.number, 12, 'the newest leads');
});

test('fetchPullTarget resolves a PR to the branch and the base it was opened against', async () => {
  const asked = [];
  const gh = { req: async (p) => {
    asked.push(p);
    return { number: 364, head: { ref: 'claude/x-1', repo: { full_name: 'acme/w' } },
             base: { ref: 'release-2', repo: { full_name: 'acme/w' } } };
  } };
  const t = await BB.fetchPullTarget(gh, 364);
  assert.deepEqual(asked, ['pulls/364']);
  assert.equal(t.branch, 'claude/x-1');
  // The base is the PR's own, not today's default branch: a PR merged long ago
  // compares against what it was actually opened against.
  assert.equal(t.base, 'release-2');
});

test('fetchPullTarget on a PR with no head returns null rather than half a target', async () => {
  const gh = { req: async () => ({ number: 1 }) };
  assert.equal(await BB.fetchPullTarget(gh, 1), null);
});

// ── the authored layer ──────────────────────────────────────────────────────

test('readAuthored takes the tagged envelope', () => {
  const a = BB.readAuthored({ schema: 'branch-brief/1', intent: 'why', open: ['a', 'b'] });
  assert.equal(a.intent, 'why');
  assert.deepEqual(a.open, ['a', 'b']);
});

test('readAuthored takes an untagged but recognisable block', () => {
  // Authored by hand as often as generated, so the tag is accepted rather than
  // demanded.
  assert.equal(BB.readAuthored({ intent: 'hand-written' }).intent, 'hand-written');
});

test('readAuthored rejects an unrelated document rather than rendering it', () => {
  for (const junk of [null, 'a string', [1, 2], { unrelated: true }, 42]) {
    assert.equal(BB.readAuthored(junk), null);
  }
});

test('a single string where a list belongs is accepted as one entry', () => {
  assert.deepEqual(BB.readAuthored({ intent: 'x', open: 'just one' }).open, ['just one']);
  assert.deepEqual(BB.readAuthored({ intent: 'x', open: [1, '', 'keep'] }).open, ['keep']);
});

test('a branch-review surface projects onto the same four fields', () => {
  // The profile is the format this page should eventually take; reading it now
  // is what lets that happen without the page changing.
  const a = BB.readAuthored({
    manifest: { profile: { name: 'branch-review', version: 1 }, description: 'fallback' },
    context: { notes: 'scrutinize the cache', open: ['confirm the query'] },
    items: [
      { role: 'intent', commentary: 'why this branch exists' },
      { role: 'changed', commentary: 'the load-bearing bit', target: { source: { path: 'lib/a.js' } } },
      { role: 'omitted', title: 'the FAB rewrite' },
    ],
  });
  assert.equal(a.intent, 'why this branch exists');
  assert.equal(a.notes, 'scrutinize the cache');
  assert.deepEqual(a.open, ['confirm the query']);
  assert.deepEqual(a.omitted, ['the FAB rewrite']);
  assert.equal(a.files['lib/a.js'], 'the load-bearing bit');
});

test('a surface with no intent item falls back to its description', () => {
  const a = BB.readAuthored({
    manifest: { profile: { name: 'branch-review', version: 1 }, description: 'the description' },
    items: [],
  });
  assert.equal(a.intent, 'the description');
});

test('the authored layer rides through assemble untouched', () => {
  const authored = BB.readAuthored({ kind: 'branch-brief/1', intent: 'why' });
  const b = BB.assemble({ repo: 'acme/w', branch: 'f', base: 'main', compare: compare(), authored });
  assert.equal(b.authored.intent, 'why');
});

// ── orchestration ───────────────────────────────────────────────────────────

test('a brief asks for the compare and the branch PR', async () => {
  const calls = [];
  const gh = {
    compare: async (b, h) => { calls.push(['compare', b, h]); return compare(); },
    req: async (p) => { calls.push(['req', p]); return [{ number: 9 }]; },
  };
  const r = await gh && await brief(gh, { repo: 'acme/w', branch: 'feature', base: 'main' });
  assert.deepEqual(calls[0], ['compare', 'main', 'feature']);
  assert.match(calls[1][1], /^pulls\?state=all&head=acme%3Afeature/);
  assert.equal(r.pull.number, 9);
});

test('a 404 compare is a finding, not a failure', async () => {
  const gh = {
    compare: async () => { throw Object.assign(new Error('404'), { status: 404 }); },
    req: async () => [],
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'orphan', base: 'main' });
  assert.equal(r.compare, null);
  assert.equal(r.noBase, true);
});

test('a branch GitHub does not have is told apart from one with no shared history', async () => {
  const compare404 = async () => { throw Object.assign(new Error('404'), { status: 404 }); };
  // own way: the first commits page answers 404 or one commit, by whether the branch exists
  const gh = (has) => ({ compare: compare404, req: async (p) => {
    if (!p.startsWith('commits?')) return [];
    if (!has) throw Object.assign(new Error('404'), { status: 404 });
    return [{ sha: 'x' }];
  } });
  const at = { repo: 'acme/w', base: 'main' };
  const gone = await brief(gh(false), { ...at, branch: 'typo' });
  assert.equal(BB.assemble({ ...at, ...gone, branch: 'typo' }).state, 'gone');
  const there = await brief(gh(true), { ...at, branch: 'foreign' });
  assert.equal(BB.assemble({ ...at, ...there, branch: 'foreign' }).state, 'unrelated');
});

test('a pull request closed without merging is closed, not unrelated', () => {
  const pull = { number: 1, state: 'closed', merged_at: null };
  assert.equal(BB.assemble({ repo: 'a/b', branch: 'c', base: 'main', compare: { ahead_by: 1, commits: [], files: [] }, prFallback: true, pull, pulls: [pull] }).state, 'closed');
});

test('a failed PR lookup leaves the rest of the page, is named, and is asked again', async () => {
  let refused = true;
  const gh = {
    compare: async () => compare(),
    req: async () => { if (refused) throw new Error('403'); return [{ number: 9 }]; },
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  assert.equal(r.pull, null);
  assert.ok(r.compare, 'the derived layer survives');
  assert.deepEqual(r.unread, [{ id: 'pull requests', error: '403' }], 'and says it is not a branch without one');
  refused = false;
  const next = await BB.readBrief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  assert.deepEqual([next.pull, next.unread], [{ number: 9 }, []], 'the failure was not kept for the minute');
  await assert.rejects(BB.readGuide({ req: async () => { throw refusing(0); } }, { repo: 'acme/w', branch: 'g' }), (e) => e.status === 0);
  assert.deepEqual((await BB.readGuide({ req: async () => [{ number: 3 }] }, { repo: 'acme/w', branch: 'g' })).pull, { number: 3 }, 'the failure was not kept');
});

test('a merged branch whose own commits did not read is not a branch without any', async () => {
  const pull = { number: 5, base: { sha: 'b5' }, head: { sha: 'h5' }, merged_at: '2026-09-20T00:00:00Z' };
  for (const [what, own] of [['no commits outside main', { ahead_by: 0, total_commits: 0, files: [], commits: [] }], ['no shared history', 404]]) {
    const { GH, answers } = fakeGH({ answers: { pulls: [pull], 'compare/main...m5': own, 'compare/b5...h5': 403 } }), gh = new GH({ repo: 'acme/w' });
    const at = { repo: 'acme/w', branch: 'm5', base: 'main' };
    await assert.rejects(brief(gh, at), (e) => e.status === 403, what);
    answers['compare/b5...h5'] = compare({ ahead_by: 3, total_commits: 3 });
    assert.equal((await BB.readBrief(gh, at)).compare.total_commits, 3, 'and the next read shows them');
  }
});

test('a non-404 compare error propagates rather than reading as unrelated', async () => {
  const gh = {
    compare: async () => { throw Object.assign(new Error('500'), { status: 500 }); },
    req: async () => [],
  };
  await assert.rejects(() => brief(gh, { repo: 'acme/w', branch: 'f', base: 'main' }));
});

// ── the two reads run together ──────────────────────────────────────────────
//
// The pulls call used to wait on the compare for no reason but the order they
// were written in. One page load hardly noticed; the swiper pays it once per
// step, which is where a spare round trip stops being free.

test('the compare and the PR list are in flight at the same time', async () => {
  let both = false;
  let comparePending = false;
  const gh = {
    async compare() {
      comparePending = true;
      await new Promise(r => setTimeout(r, 5));
      comparePending = false;
      return compare();
    },
    async req() { both = comparePending; return []; },
  };
  await brief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  assert.equal(both, true, 'the PR list went out while the compare was still open');
});

test('each side keeps its own failure rule when they run together', async () => {
  const gh = {
    compare: async () => { throw Object.assign(new Error('404'), { status: 404 }); },
    req: async () => { throw new Error('403'); },
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  assert.equal(r.noBase, true, 'a 404 compare is still a finding');
  assert.deepEqual(r.unread.map((u) => u.id), ['pull requests'], 'a failed PR lookup costs only the guide, and is not a branch without one');
});

// ── the read-through cache ──────────────────────────────────────────────────
//
// It exists for one surface: the swiper, which re-opens branches the reader
// stepped past and warms the ones they have not reached. A TTL rather than a
// session store, because this page's standing claim is that its facts are read
// at open time and only a cache describing ONE reading pass keeps that honest.

const counting = (over = {}) => {
  const n = { compare: 0, req: 0 };
  return { n, gh: {
    async compare() { n.compare++; return compare(); },
    async req() { n.req++; return []; },
    ...over,
  } };
};

test('readBrief: a second read inside the window does not touch GitHub', async () => {
  BB.forget();
  const { n, gh } = counting();
  const at = { repo: 'acme/w', branch: 'cached', base: 'main' };
  await BB.readBrief(gh, at);
  await BB.readBrief(gh, at);
  assert.equal(n.compare, 1);
  assert.equal(n.req, 1);
});

test('readBrief: a warm still in flight is joined, not re-issued', async () => {
  BB.forget();
  const { n, gh } = counting();
  const at = { repo: 'acme/w', branch: 'warm', base: 'main' };
  const [a, b] = await Promise.all([BB.readBrief(gh, at), BB.readBrief(gh, at)]);
  assert.equal(n.compare, 1, 'the prefetch and the arrival are one call');
  // The two halves are cached, not their composition, so readBrief builds a
  // fresh wrapper each time. What must be shared is the READ, and it is: both
  // wrappers carry the identical compare object off one joined promise.
  assert.equal(a.compare, b.compare, 'and one answer');
});

test('readBrief: the base is part of the identity', async () => {
  BB.forget();
  const { n, gh } = counting();
  await BB.readBrief(gh, { repo: 'acme/w', branch: 'f', base: 'main' });
  await BB.readBrief(gh, { repo: 'acme/w', branch: 'f', base: 'release' });
  assert.equal(n.compare, 2, 'a different comparison is a different reading');
});

test('readBrief: a failure is not the answer for a minute', async () => {
  BB.forget();
  let calls = 0;
  const gh = {
    async compare() {
      calls++;
      if (calls === 1) throw Object.assign(new Error('500'), { status: 500 });
      return compare();
    },
    async req() { return []; },
  };
  const at = { repo: 'acme/w', branch: 'flaky', base: 'main' };
  await assert.rejects(() => BB.readBrief(gh, at));
  const ok = await BB.readBrief(gh, at);
  assert.ok(ok.compare, 'the rejection evicted itself and the retry reached GitHub');
});

test('forget: one branch, or all of them', async () => {
  BB.forget();
  const { n, gh } = counting();
  const at = { repo: 'acme/w', branch: 'f', base: 'main' }, other = { ...at, branch: 'g' };
  const both = async () => { await BB.readBrief(gh, at); await BB.readBrief(gh, other); return n; };
  assert.deepEqual(await both(), { compare: 2, req: 2 });
  BB.forget('acme/w', 'f', 'main');
  assert.deepEqual(await both(), { compare: 3, req: 3 }, 'both reads of the one branch, and none of the other');
  BB.forget();
  assert.deepEqual(await both(), { compare: 5, req: 5 });
});

// ── PR fallback for merged and pruned branches ──────────────────────────────

test('a brief falls back to PR boundary SHAs when branch compare returns 404', async () => {
  const pull = {
    number: 42,
    base: { ref: 'main', sha: 'base111' },
    head: { ref: 'feature', sha: 'head222' },
    merged_at: '2026-09-20T00:00:00Z',
  };
  const gh = {
    async compare(base, head) {
      if (base === 'main' && head === 'feature') {
        throw Object.assign(new Error('404'), { status: 404 });
      }
      if (base === 'base111' && head === 'head222') {
        return compare({ ahead_by: 3, total_commits: 3 });
      }
      throw new Error(`unexpected compare: ${base}...${head}`);
    },
    async req(path) {
      if (path.startsWith('pulls?')) return [pull];
      return [];
    },
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'feature', base: 'main' });
  assert.equal(r.noBase, false);
  assert.equal(r.prFallback, true);
  assert.equal(r.compare?.total_commits, 3);
  assert.equal(r.pull?.number, 42);
});

test('a brief falls back to PR boundary SHAs when branch compare is 0 ahead on merged PR', async () => {
  const pull = {
    number: 55,
    base: { ref: 'main', sha: 'baseAAA' },
    head: { ref: 'merged-branch', sha: 'headBBB' },
    merged_at: '2026-09-22T00:00:00Z',
  };
  const gh = {
    async compare(base, head) {
      if (base === 'main' && head === 'merged-branch') {
        return { ahead_by: 0, behind_by: 0, total_commits: 0, files: [], commits: [] };
      }
      if (base === 'baseAAA' && head === 'headBBB') {
        return compare({ ahead_by: 2, total_commits: 2 });
      }
      throw new Error(`unexpected compare: ${base}...${head}`);
    },
    async req(path) {
      if (path.startsWith('pulls?')) return [pull];
      return [];
    },
  };
  const r = await brief(gh, { repo: 'acme/w', branch: 'merged-branch', base: 'main' });
  assert.equal(r.noBase, false);
  assert.equal(r.prFallback, true);
  assert.equal(r.compare?.total_commits, 2);
  assert.equal(r.pull?.number, 55);
});

test('assemble with prFallback marks state as landed and ahead as 0 while preserving files and commits', () => {
  const pull = {
    number: 77,
    title: 'shipped feature',
    merged_at: '2026-09-24T00:00:00Z',
    base: { sha: 'base777' },
    head: { sha: 'head777' },
  };
  const b = BB.assemble({
    repo: 'acme/w', branch: 'f', base: 'main',
    compare: compare({ ahead_by: 4, total_commits: 4 }),
    pull, prFallback: true,
  });
  assert.equal(b.state, 'landed');
  assert.equal(b.ahead, 0);
  assert.equal(b.behind, null, 'not measured here, so not said to be 0');
  assert.equal(BB.assemble({ repo: 'a/b', branch: 'x', base: 'main', compare: {}, pull, prFallback: true, behind: 7 }).behind, 7);
  assert.equal(b.commitCount, 4);
  assert.equal(b.files.length, 1);
  assert.equal(b.commits.length, 2);
  assert.equal(b.prFallback, true);
  assert.equal(b.mergeBase, 'base777');
});

test('fetchPullTarget falls back to head.sha when head.ref is absent', async () => {
  const gh = {
    async req(path) {
      if (path === 'pulls/88') {
        return {
          number: 88,
          head: { sha: 'sha888' },
          base: { ref: 'main', sha: 'base888' },
        };
      }
      return null;
    },
  };
  const t = await BB.fetchPullTarget(gh, 88);
  assert.ok(t);
  assert.equal(t.branch, 'sha888');
  assert.equal(t.base, 'main');
  assert.equal(t.pull?.number, 88);
});

test('readBrief caches and propagates fallback to subsequent readCompare', async () => {
  BB.forget();
  const pull = {
    number: 99,
    base: { ref: 'main', sha: 'b99' },
    head: { ref: 'pruned', sha: 'h99' },
    merged_at: '2026-09-23T00:00:00Z',
  };
  let calls = 0;
  const gh = {
    async compare(base, head) {
      calls++;
      if (base === 'main' && head === 'pruned') {
        throw Object.assign(new Error('404'), { status: 404 });
      }
      if (base === 'b99' && head === 'h99') {
        return compare({ ahead_by: 1, total_commits: 1 });
      }
      throw new Error(`unexpected compare: ${base}...${head}`);
    },
    async req(path) {
      if (path.startsWith('pulls?')) return [pull];
      return [];
    },
  };
  const at = { repo: 'acme/w', branch: 'pruned', base: 'main' };
  const r = await BB.readBrief(gh, at);
  assert.equal(r.prFallback, true);
  assert.equal(r.compare?.total_commits, 1);
  const cmp = await BB.readCompare(gh, at);
  assert.equal(cmp.prFallback, true);
  assert.equal(cmp.compare?.total_commits, 1);
  // Subsequent readCompare within TTL hits cache
  assert.equal(calls, 2);
});
