// One repo's activity crawl: the GitHub reads that fill a single entry of
// state/activity.json, lifted out of the app on 2026-09-19 so the
// browser and a headless runner call ONE crawler rather than two that have to
// agree. The pure fold on the other side of it is lib/kits/repo-activity-cache.js
// and the branch math beneath it is lib/kits/branch-status.js; this file is the
// fetch orchestration between them, and it belongs out here for the reason
// branch-status.js does: the shell is the one layer a caller outside a browser
// cannot have.
//
// Two callers. The app's refreshActivityCache keeps the estate loop
// (membership, progress ticks, the commit) and calls this
// once per repo; node/activity-crawl.mjs makes the same call from Node, so a
// merge to main refreshes the cache without waiting for someone to open the app
// and ask for it.
//
// What the caller supplies, none of it read off a global: `makeGH(repo, ref)`,
// a GH factory, so each caller owns its token; `B` and `checks`, the
// BranchStatus and RepoChecks kits; the repo's own
// .web-tools.json as `cfg`; and `caps`, where a caller wants other budgets than
// CAPS below. Neither does.
//
// ONE READ IS GRAPHQL, the branch walk (gh.branchesDatedSessions), and its REST
// stand-in has no dates: every branch classifies `older` and `active` reads zero.
// So a failed walk throws where the stored scan came from a walk that worked, and
// the caller keeps the stored entry. A repository with no such scan is listed by
// REST, so its branches still show, and the result says `undated`, which the
// caller counts as a failure. The next pass scans it again (needsScan).
//
// Attaches to window.ActivityCrawl, loaded via gh.load('kits/activity-crawl.js').
(() => {
  // The budgets this crawl spends, each per repository and pass.
  const CAPS = {
    // Newest commits fetched and stored. The behind arrow's card lists them, and
    // the estate's branches sit 20 to 40 behind.
    recentCommits: 40,
    // How deep the read of pull requests in any state goes (gh.branchPulls): a page
    // is 100 at most, about three weeks of the busiest repository.
    prReach: 100,
    // Older branches scanned, a request or two each, against older branches that
    // keep a row, which costs storage alone. 500 is all the branch walk returns.
    scanCap: 30,
    scanKeep: 500,
    // Rows whose scan failed, tried again. One that fails usually does so for good
    // (2026-08-17: 56 failures in a run of 183 calls), so three heal a passing one.
    errorRetry: 3,
    // Recent branches compared for the paths they change. Each is carried while its
    // tip holds, so a busy repository fills over several passes.
    pathsCap: 60,
  };

  // The margin the scan gate allows between GitHub's pushed_at and the client
  // clock that stamped scannedAt. Anything unmeasurable scans.
  const SCAN_SKEW_MS = 10 * 60 * 1000;

  // One tree read and one commit read per distinct path, shared across every
  // check in the batch: several checks routinely want the same tree, and a
  // lockstep check asks for its sources' dates one at a time. Null says the file
  // or its commit is not there; a read that failed, or a tree GitHub cut short,
  // rejects, and the check says it could not be read (RepoChecks.probe).
  function checkReader(gh, ref) {
    let treeP = null;
    const dates = new Map();
    return {
      text: async p => (await window.GH.found(gh.get(p)))?.text ?? null,
      tree: () => (treeP ||= gh.req(`git/trees/${encodeURIComponent(ref || 'main')}?recursive=1`).then(t => {
        if (t?.truncated) throw new Error('GitHub cut the file list short');
        return (t?.tree || []).filter(e => e.type === 'blob').map(e => ({ path: e.path }));
      })),
      lastCommitDate: p => {
        if (!dates.has(p)) dates.set(p, gh
          .req(`commits?sha=${encodeURIComponent(ref || 'main')}&path=${encodeURIComponent(p)}&per_page=1`)
          .then(cs => cs?.[0]?.commit?.author?.date || null));
        return dates.get(p);
      },
    };
  }

  // THE SCAN GATE, shared by both callers for the same reason the crawl itself
  // is: a repo not pushed since its last scan cannot have changed a branch
  // verdict (landed/stranded read git state alone, and a branch delete counts
  // as a push), so its stored rows carry forward and the tree reads go where
  // something moved. `entry` is the repo's stored cache entry, `pushedAt` the
  // live one from the repos listing.
  //
  // A stamp with no rows behind it is not a scan, and the gate must not read it
  // as one. That is how a repo stayed empty after the failed-read wipe of
  // 2026-08-17: the bad pass left `scannedAt` current and `branches` empty, so
  // "not pushed since the last scan" skipped it forever. Costs nothing where it
  // fires wrongly: a repo with no older branches scans an empty queue and makes
  // no calls at all. Nor is a scan of a list with no dates (`undatedScan`).
  const undatedScan = (scan) => scan?.listCapped === null;
  function needsScan(entry, pushedAt) {
    const stored = entry?.scan;
    if (!stored?.branches?.length || undatedScan(stored)) return true;
    const pushed = Date.parse(pushedAt || '');
    const seen = Date.parse(stored.scannedAt || '');
    if (!Number.isFinite(pushed) || !Number.isFinite(seen)) return true;
    return pushed >= seen - SCAN_SKEW_MS;
  }

  // What one compare of an open pull request's head answers, blank until one has.
  const COMPARED = { aheadBy: null, behindBy: null, firstDate: '', stats: null, pages: [] };
  // The same facts off the stored row: an optional one only where it was read.
  function compared(was) {
    const out = { ...COMPARED };
    for (const k of [...Object.keys(COMPARED), 'paths', 'pathsCapped', 'sessions', 'sessionsExact']) if (was?.[k] != null) out[k] = was[k];
    return out;
  }

  // One repo, one pass. `meta` is that repo's row from the account listing
  // (pushed_at, default_branch), `now` a millisecond clock, and the return is
  // the `fetched` shape RepoActivityCache.mergeRepo folds. Every field it
  // OMITS is a field the fold carries forward, which is the whole vocabulary
  // this function has for saying "I could not read that".
  async function crawlRepo(repo, meta, now, { makeGH, B, checks, cfg, deep = true, prev = null, caps = CAPS } = {}) {
    const def = meta?.default_branch || 'main';
    const g = makeGH(repo, def);
    const stored = prev?.repos?.[repo];
    // Probe the repo's declared checks in the same pass. Cheap when declared
    // (one tree read plus one commit read per distinct path, shared across the
    // batch by checkReader) and free when not: probe() short-circuits on an
    // empty list before touching the network, so a repo declaring nothing pays
    // nothing for a feature only some repos use.
    // A check whose read failed keeps the fact it had.
    const factOf = new Map((stored?.checks || []).map(c => [JSON.stringify(c.check), c]));
    const checkFacts = (Array.isArray(cfg?.checks) && cfg.checks.length && checks)
      ? (await checks.probe(cfg.checks, checkReader(g, def))).map(c => (c.unread && factOf.get(JSON.stringify(c.check))) || c)
      : [];
    const [recentCommits, openPRs, branchPulls, branchWalk] = await Promise.all([
      // A failure ends the pass, and the caller keeps the stored entry: the tip
      // here is what every index reads by, and a new `pushedAt` beside old commits
      // would read as nothing left to do. 409 is a repository with no commit yet.
      g.commits(caps.recentCommits).catch(e => { if (e?.status === 409) return []; throw e; }),
      g.pulls('open', 30).catch(() => null),
      // The PR each branch last had, in ANY state (gh.branchPulls). One call per
      // repo per crawl, and the one that makes a branch row able to say merged
      // rather than "no PR": the open read above cannot see a PR that merged,
      // which is the state most branches in the recent window are actually in.
      g.branchPulls(caps.prReach).catch(() => null),
      // The dated branch list AND the authoring session per branch, from one
      // walk of one refs connection (gh.branchesDatedSessions).
      g.branchesDatedSessions().catch(() => null),
    ]);
    // Errors beside the data mean part of the list is missing (gh.graphql).
    const undated = !branchWalk || !!branchWalk.errors;
    if (undated && stored?.scan && !undatedScan(stored.scan)) throw new Error('its branches did not read');
    const branchSessions = branchWalk?.sessions || {};
    // The open pull requests, as stored where this pass could not read them.
    const pulls = openPRs || stored?.openPRs || [];
    // The default branch's tip, this pass and last. Every verdict below is a
    // function of it and of one branch tip, so these two comparisons are what
    // let the crawl skip work rather than redo it.
    // A tip moved only by state writes holds (RepoActivityCache.contentHead), so
    // the registry's own cache commits do not send every branch back to a compare.
    const head = (commits) => window.RepoActivityCache?.contentHead?.(commits) || commits?.[0]?.sha || '';
    const mainSha = head(recentCommits);
    const prevMainSha = head(stored?.recentCommits);
    // Ahead/behind for each open PR head, so the Open view can show it without a
    // per-visit compare. The same response carries the branch's oldest unique
    // commit (BranchStatus.firstCommitDate), which is what lets the Open row
    // show a lifespan for a PR head the scan never reached. Bounded pool,
    // best-effort: a failure leaves it null.
    // Same two inputs as the scan, so the same gate: a compare of `main` to a
    // PR head cannot have moved while the PR has not been updated and the
    // default branch's tip is where it was. The stored row already holds the
    // answer, so this skips the call and carries it. (`updatedAt` moves on a
    // push to the head, so a branch that gained commits is never carried.)
    {
      const priorPR = new Map((stored?.openPRs || []).map(r => [r.number, r]));
      const queue = openPRs || [];
      const mainHeld = prevMainSha && mainSha && prevMainSha === mainSha;
      let pi = 0;
      const prAheadBehind = async () => {
        while (pi < queue.length){
          const p = queue[pi++];
          if (!p.head) continue;
          const was = priorPR.get(p.number);
          // `was.pages` and `was.paths` in the gate, not just carried fields, or a
          // row stored before they existed would answer "none" for as long as its
          // head holds. `was.unread` marks facts of an older head.
          if (mainHeld && was && !was.unread && was.updatedAt === p.updatedAt && was.aheadBy != null && was.pages && Array.isArray(was.paths)) {
            Object.assign(p, compared(was));
            continue;
          }
          try {
            const d = await g.compare(def, p.head);
            p.aheadBy = d.ahead_by ?? null; p.behindBy = d.behind_by ?? null;
            // What the branch changed and in what way, free from a response
            // already in hand: this is the compare the ahead/behind pair comes
            // from, and every file in it carries a status and a line count.
            // A floor rather than a total on a sweeping branch, since GitHub
            // caps a compare's file list at 300 and reports no total.
            p.stats = B.fileStats(d.files);
            // The renderable paths out of the same response. This is the one
            // compare a FRESH branch gets: recent branches are listed date-only
            // and never scanned (see `recent` below), so without this the rows
            // a session is actually working would be the rows with no pages.
            p.pages = B.renderablePages(d.files);
            // Every changed path, from the same response (BranchStatus.changedPaths).
            // Optional: a stale BranchStatus without it costs the field, not the row.
            if (B.changedPaths) Object.assign(p, B.changedPaths(d.files));
            // One compare, every field it can answer, through the one reader
            // that knows what each field does past GitHub's commit cap.
            Object.assign(p, B.compareFields(d));
          }
          catch { Object.assign(p, compared(was), { unread: true }); }
        }
      };
      await Promise.all(Array.from({ length: Math.min(4, queue.length) }, prAheadBehind));
    }
    // Branch scan: the same split the branches view runs (recent = date-only
    // active; older = scanned, capped), through the shared orchestrator.
    // `counts` stays null until all of it has been worked out.
    let branches = [], counts = null;
    let truncated = false;
    // Held outside the guarded block because the successful scan's coverage
    // travels in the returned cache entry below. Keeping this block-local made
    // every real deep scan throw while assembling its result, after all of its
    // GitHub reads had already succeeded.
    let scanned = null;
    try {
      // The walk above already fetched this; REST is the fallback for a repo
      // whose GraphQL read failed, and it carries no dates, which is why the
      // classifier treats a dateless branch as older rather than guessing.
      let list = branchWalk?.branches;
      if (!list) list = (await g.branches()).map(b => ({ name: b.name, date: '', ago: '', sha: b.commit?.sha || '', subject: '' }));
      const dated = list.filter(b => b.name !== def)
        .map(b => ({ ...b, daysAgo: b.date ? B.daysAgo(b.date, now) : Infinity }));
      const recent = dated.filter(b => b.daysAgo <= B.RECENT_DAYS).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      const older = dated.filter(b => b.daysAgo > B.RECENT_DAYS).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      // What the last scan saw, so a branch whose tip has not moved since is
      // carried rather than re-derived. `mainSha` is the default branch's tip
      // from the commits read above, and it is the scan's other input: while
      // both hold, a verdict cannot have changed. See BranchStatus.needsScan.
      const prior = new Map((stored?.scan?.branches || []).map(r => [r.name, r]));
      scanned = deep
        ? await B.scanOlder(g, { defaultRef: def, older, cap: caps.scanCap,
                                   keep: caps.scanKeep, pool: 3, now,
                                   prior, mainSha, priorMainSha: stored?.scan?.mainSha || '',
                                   errorRetry: caps.errorRetry })
        : { truncated: false, rows: [] };
      truncated = scanned.truncated;
      // THE PATHS EACH LIVE RECENT BRANCH CHANGES. Older rows have them from
      // the scan's compare and open PR heads from theirs above; a recent
      // branch without an open PR is the one row no compare reached, so it
      // gets one here. A branch whose PR merged is skipped: it is finished
      // work, and its three-dot set reads empty once main absorbs it.
      // Carried while the branch tip holds. The three-dot set is a function of
      // the tip and the merge base, and the merge base moves without the tip
      // only when main absorbs the branch, which is the merged case above.
      const pathsFor = new Map();
      if (deep && B.changedPaths) {
        for (const p of pulls) if (p.head && Array.isArray(p.paths)) pathsFor.set(p.head, { paths: p.paths, pathsCapped: !!p.pathsCapped });
        const prState = new Map((branchPulls?.rows || []).map(p => [p.head, p.state]));
        const toRead = [];
        for (const b of recent) {
          if (pathsFor.has(b.name) || prState.get(b.name) === 'merged') continue;
          const was = prior.get(b.name);
          if (was && b.sha && was.sha === b.sha && Array.isArray(was.paths)) pathsFor.set(b.name, { paths: was.paths, pathsCapped: !!was.pathsCapped });
          else toRead.push(b);
        }
        // Newest first (the order `recent` holds), so a budget that runs out
        // leaves the stalest branches unread, without `paths`, until a later pass.
        const queue = toRead.slice(0, caps.pathsCap ?? CAPS.pathsCap);
        let qi = 0;
        const readPaths = async () => {
          while (qi < queue.length) {
            const b = queue[qi++];
            try { pathsFor.set(b.name, B.changedPaths((await g.compare(def, b.name)).files)); }
            catch { /* left without `paths`: unread, not empty */ }
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, queue.length) }, readPaths));
      }
      const prByHead = Object.fromEntries(pulls.filter(p => p.head).map(p => [p.head, p]));
      // An exact compare that listed the branch's own commits and found no
      // trailer has answered: no Claude session made them. Testing only for a
      // non-empty list would let that answer fall through to the history walk's
      // guess, a session whose commits reached the branch through main.
      // A compare with nothing ahead (a merged branch) says nothing about who
      // wrote the branch, so it still falls through.
      const exactNone = r => !!r?.sessionsExact && !r.sessions?.length && r.aheadBy > 0;
      const sessionsFor = b => {
        if (b.sessions?.length) return { sessions: b.sessions, sessionsExact: !!b.sessionsExact };
        const p = prByHead[b.name];
        if (p?.sessions?.length) return { sessions: p.sessions, sessionsExact: true };
        if (exactNone(b) || exactNone(p)) return { sessions: [], sessionsExact: true };
        const g = branchSessions[b.name];
        return g ? { sessions: [g], sessionsExact: false } : { sessions: [], sessionsExact: false };
      };
      const trim = b => ({ name: b.name, date: b.date || '', firstDate: b.firstDate || '',
                           sha: b.sha || '', subject: b.subject || '', ago: b.ago || '',
                           // Only where there is no verdict: `error` or `unscanned`.
                           ...(b.state && b.state !== 'done' ? { state: b.state } : {}),
                           group: b.group, noBase: !!b.noBase, nUnique: b.nUnique || 0, nLanded: b.nLanded || 0,
                           nMissing: b.nMissing || 0, nDiffers: b.nDiffers || 0,
                           missingPaths: b.missingPaths || [], stats: b.stats || null,
                           pages: b.pages || [],
                           // Absent means unread. Landed rows drop theirs (the
                           // change is on main), and a no-merge-base row has none.
                           ...(Array.isArray(b.paths) && b.group !== 'landed' && !b.noBase
                             ? { paths: b.paths, pathsCapped: !!b.pathsCapped } : {}),
                           ...sessionsFor(b),
                           aheadBy: b.aheadBy ?? null, behindBy: b.behindBy ?? null });
      branches = [...recent.map(b => trim({ ...b, ...(pathsFor.get(b.name) || {}), group: 'active' })), ...scanned.rows.map(trim)];
      counts = {
        branches: list.length,
        active: recent.length,
        landed: scanned.rows.filter(r => r.group === 'landed').length,
        stranded: scanned.rows.filter(r => r.group === 'stranded').length,
        scanned: scanned.rows.filter(r => r.group).length,
        older: older.length,
        openPRs: openPRs ? openPRs.length : stored?.counts?.openPRs ?? 0,
      };
    } catch(e){ console.warn('activity scan', repo, e?.message || e); }

    return {
      pushedAt: meta?.pushed_at || '',
      defaultBranch: def,
      recentCommits,
      // EVERY FIELD BELOW IS OMITTED WHERE ITS READ FAILED, which makes mergeRepo
      // carry the stored one; an empty list would replace it with nothing.
      ...(openPRs ? { openPRs } : {}),
      // The any-state PR per branch, and how far back that read reached. Stored
      // beside openPRs rather than folded into it: the open rows carry the
      // guide body and the session, and this is a lean index whose only job is
      // to tell a branch row what became of its PR.
      ...(branchPulls ? { branchPRs: branchPulls.rows || [], prReach: branchPulls.reach || '' } : {}),
      // Read by mergeRepo and dropped there: it describes THIS PASS, not the
      // repo, so it must never reach the stored entry or the hash. A pass whose
      // branch list would not read is partial in exactly the same sense as a
      // quick pass: it knows less than the stored entry does.
      ...(deep && counts ? {} : { partial: true }),
      ...(undated ? { undated: true } : {}),
      ...(counts ? { counts } : {}),
      // A quick pass ran no scan, so it sends none either.
      //
      // `mainSha` is what makes the next pass able to skip: it names the default
      // branch this scan judged against, the other half of the pair (with
      // each row's own `sha`) that decides whether a verdict can have moved.
      // WHAT THIS PASS COULD NOT REACH, stored beside what it did, so the pane
      // can say how far along coverage is instead of implying it is finished.
      // `pending` is rows the budget ran out before deriving and falls to zero
      // over quiet crawls; `beyondHorizon` is what `keep` itself cut and does
      // not; `listCapped` is whether the walk stopped short of the oldest, null
      // where the walk failed.
      ...(deep && counts ? { scan: { scannedAt: new Date(now).toISOString(), cap: caps.scanCap,
                             keep: caps.scanKeep,
                             mainSha,
                             scanned: counts.scanned, older: counts.older, truncated,
                             pending: scanned.pending || 0,
                             beyondHorizon: scanned.beyondHorizon || 0,
                             listCapped: undated ? null : !!branchWalk.capped,
                             branches } } : {}),
      // Declared checks, PROBED not judged: the stored fact is time-independent
      // so the cache hash stays stable across crawls, and the card computes the
      // verdict against its own clock at render. Always an array, never
      // undefined, so a repo that dropped its declarations clears rather than
      // keeping a retired check alive through mergeRepo's snapshot fallback.
      checks: checkFacts,
    };
  }

  window.ActivityCrawl = { CAPS, SCAN_SKEW_MS, checkReader, needsScan, crawlRepo };
})();
