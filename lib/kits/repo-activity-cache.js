// Activity aggregate for the web-tools ecosystem. The app crawls each estate
// repo on a throttle and folds a per-repo activity snapshot into one cache file
// (state/activity.json) in the private registry repo. This is a DERIVED cache,
// the sibling of state/configs.json (lib/kits/repo-config-cache.js): it trades the
// branches view's per-visit API fanout (~2 + 2N calls to scan N branches) for
// one occasional crawl, and it is what makes the all-repo Activity view and the
// estate freshness signals affordable, since neither could fan out live across
// every repo on load.
//
// Two tiers per repo:
//   summary  cheap, every crawl: pushedAt, default branch, counts, the newest
//            recent commits (ACCUMULATING and capped across crawls), open PRs,
//            and the any-state PR index (branchPRs / prReach) that tells a
//            branch row whether its PR merged, closed, or never existed.
//            This tier feeds the cross-repo reads.
//   scan   the capped landed/stranded rollup from lib/kits/branch-status.js,
//            computed once on the crawl and stored whole, so the per-repo
//            branches view renders from the cache instead of re-scanning.
//
// Pure builders live here; one repository's reads are kits/activity-crawl.js,
// run by the app (refreshActivityCache) and by node/activity-crawl.mjs. Attaches to
// window.RepoActivityCache, loaded via gh.load('kits/repo-activity-cache.js').
(() => {
  const CACHE_PATH = 'state/activity.json';
  const COMMIT_CAP = 30;   // recent commits accumulated per repo (newest kept)

  // ONE FILE PER REPO beside the whole, for a reader that wants one entry.
  // state/activity.json passed 2.6 MB in 2026-12, and a page about one file
  // read all of it to use one repo's entry. Each shard is that repo's entry
  // with its name, written by the same pass that writes the whole file (see
  // saveShards), so the two agree up to the moment between their commits.
  const SHARD_DIR = 'state/activity';
  const shardPath = repo => `${SHARD_DIR}/${String(repo).replace('/', '__')}.json`;

  // Deterministic short hash (djb2 over an order-preserving stringify), matching
  // repo-config-cache.hashConfig, so the change detector below reads the same.
  function hash(value) {
    const s = value == null ? ' null' : JSON.stringify(value);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // A commit that only refreshes derived state: a cache under state/ or a
  // crawl's own log, by any writer (the app, an Actions run, the Lenovo
  // daemon). These are the subjects write-kinds.js classifies as crawl,
  // whatever trailer follows. They are not activity. Counted as activity, the
  // crawl's own commit moved the registry it had just recorded, the next pass
  // found that change and committed again, and one open tab recommitted
  // activity.json and files.json about 800 times in 35 hours (2026-10-27 to 29).
  const STATE_WRITE = /^(Update [^()\n]+ \(state\/[\w./-]+\.json\)|Update activity cache \(state\/activity\/\)|(Log|Store) [^()\n]+ \((state\/calls\.json|logs\/traffic(-store)?)\))/;
  const stateWrite = c => STATE_WRITE.test(String(c?.msg || ''));
  // The newest commit that is not a state write: what a consumer keys "did this
  // repo change" on. Blank when every known commit is one.
  const contentHead = commits => (commits || []).find(c => c?.sha && !stateWrite(c))?.sha || '';

  // The material projection a repo's entry hashes to: everything a consumer
  // renders, nothing volatile. CRAWL timestamps (generatedAt/fetchedAt/
  // scannedAt) are excluded so a crawl that found nothing new hashes
  // identically and skips the commit; a COMMIT timestamp like firstDate is
  // content, and belongs here, or a crawl that newly learns one hashes the same
  // as the crawl before it and never commits the field it just found. Recent
  // commits and scan rows reduce to their identifying shas / groups, so a
  // re-fetch of the same content is a no-op.
  function material(entry) {
    if (!entry) return null;
    // pushedAt and state writes stay out (stateWrite, above): every push that
    // matters also moves a recent commit or a scan row, and the cache's own
    // commits move nothing else.
    return {
      defaultBranch: entry.defaultBranch || '',
      counts: entry.counts || {},
      recentCommits: (entry.recentCommits || []).filter(c => !stateWrite(c)).map(c => c.sha),
      openPRs: (entry.openPRs || []).map(p => [p.number, p.updatedAt || '', p.session || '', p.aheadBy ?? '',
                                               p.firstDate || '', (p.pages || []).join(','), pathsKey(p)]),
      // The any-state PR index (gh.branchPulls). It rides the hash because a
      // PR merging changes nothing else here: the branch keeps its sha, its
      // group, and its dates, so a crawl that learned "this branch's PR merged"
      // would hash identically to the crawl before it and never commit the one
      // thing it found. `prReach` rides too, since a row's honesty about an
      // unmatched branch is read off it.
      // `updatedAt` is left out on purpose: it moves on every comment and
      // review, and nothing here renders it, so hashing it would restamp the
      // whole cache for activity the view does not show.
      branchPRs: (entry.branchPRs || []).map(p => [p.head, p.number, p.state || '', p.draft ? 1 : 0, p.count ?? 1, p.title || '']),
      prReach: entry.prReach || '',
      // Every compare-derived field rides the hash, not just the stored row.
      // Without it, the first crawl after a new field ships hashes identically
      // to the field-less cache it replaces (same names, shas, and groups),
      // skips the commit, and leaves the field dark until a branch happens to
      // move. firstDate learned this; sessions is the same case.
      // `pages` rides the hash for the reason the comment above gives and the
      // two fields before it learned the hard way: a crawl that newly stores a
      // field hashes identically to the crawl before it without this line, skips
      // the commit, and leaves the field dark until the branch happens to move.
      scan: (entry.scan?.branches || []).map(b => [b.name, b.sha, b.group, b.aheadBy ?? '',
                                                       b.firstDate || '', (b.sessions || []).join(',') || b.session || '',
                                                       (b.pages || []).join(','), pathsKey(b),
                                                       ...(b.state ? [b.state] : [])]),
      // A list read again with its dates is worth a commit (kits/activity-crawl.js, needsScan).
      ...(entry.scan?.listCapped === null ? { undated: true } : {}),
      // Declared-check FACTS, never verdicts. lib/kits/repo-checks.js splits the two
      // precisely so this line is safe: a fact ("2026-07-18", a count, a hit
      // list) changes only when the repo does, while the verdict it implies
      // ("13d since") changes daily on its own. Hashing verdicts would restamp
      // and recommit this cache on every crawl forever, which is the same trap
      // the crawl-timestamp exclusion above avoids. The declaration rides along
      // because a threshold edit changes what the card should say.
      checks: (entry.checks || []).map(c => [
        JSON.stringify(c.check || null), c.error || '', JSON.stringify(c.fact || null),
      ]),
    };
  }
  // `paths` rides the hash for the reason `pages` does, folded to one short
  // hash per row so the projection stays small.
  function pathsKey(row) {
    return Array.isArray(row?.paths) ? hash([row.paths, !!row.pathsCapped]) : '';
  }
  function hashEntry(entry) { return hash(material(entry)); }

  // Merge freshly-crawled activity for one repo into its prior entry. Recent
  // commits ACCUMULATE (union by sha, newest-first, capped) so the strip keeps
  // history a single crawl's window would drop; every other field is a snapshot
  // that the fresh crawl replaces. A crawl that skipped the scan (summary-only
  // pass) keeps the prior scan rather than dropping it.
  function mergeRepo(prev, fetched, nowISO, commitCap = COMMIT_CAP) {
    const f = fetched || {};
    const recentCommits = mergeCommits(prev?.recentCommits, f.recentCommits, commitCap);
    const scan = f.scan !== undefined ? f.scan : (prev?.scan || null);
    // Counts that DESCRIBE the scan travel with it. A QUICK pass measures
    // branches/active/older/openPRs correctly from the branch list it read, but
    // reports landed/stranded/scanned as zero because it ran no scan. Taking
    // those wholesale would blank the stranded chip on every repo card while
    // the scan rows behind it are still there: a cache reporting less than it
    // holds.
    //
    // Keyed on an explicit `partial` flag, not on the absence of `scan`.
    // Inferring it from the absent field looked equivalent and was not: plenty
    // of callers hand over an entry with no scan and mean it, and treating
    // those as partial rewrote counts they had deliberately set.
    const SCAN_COUNTS = ['landed', 'stranded', 'scanned'];
    const counts = !f.counts ? (prev?.counts || {})
      : f.partial && prev?.counts
        ? { ...f.counts, ...Object.fromEntries(SCAN_COUNTS.map(k => [k, prev.counts[k] ?? 0])) }
        : f.counts;
    const entry = {
      generatedAt: nowISO,
      pushedAt: f.pushedAt || prev?.pushedAt || '',
      defaultBranch: f.defaultBranch || prev?.defaultBranch || 'main',
      counts,
      recentCommits,
      openPRs: Array.isArray(f.openPRs) ? f.openPRs : (prev?.openPRs || []),
      // Snapshot, like openPRs: a crawl that read the index replaces it whole
      // (a PR that merged since must not linger as open), and a crawl that
      // could not read it keeps the prior one rather than blanking every row's
      // PR state. The reach travels with the rows it describes, or the two
      // disagree about what the index covers.
      branchPRs: Array.isArray(f.branchPRs) ? f.branchPRs : (prev?.branchPRs || []),
      prReach: Array.isArray(f.branchPRs) ? (f.prReach || '') : (prev?.prReach || ''),
      scan,
      // Snapshot, like scan: a crawl that skipped checks keeps the prior ones
      // rather than dropping them, but a crawl that ran them and found none
      // (the repo removed its declarations) must clear, or a retired check
      // haunts the card forever.
      checks: f.checks !== undefined ? f.checks : (prev?.checks || []),
    };
    entry.hash = hashEntry(entry);
    return entry;
  }

  // Union two commit lists by sha, newest-first (ISO date string sort), capped.
  // A re-seen sha takes its fresh fields.
  function mergeCommits(prev, fresh, cap = COMMIT_CAP) {
    const seen = new Set();
    const out = [];
    for (const c of [...(fresh || []), ...(prev || [])]) {
      if (!c || !c.sha || seen.has(c.sha)) continue;
      seen.add(c.sha);
      out.push(c);
    }
    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out.slice(0, cap);
  }

  // Build the whole cache from the prior cache and a map of freshly-crawled
  // { "owner/repo": <fetched> }. Membership follows the crawl: a repo absent
  // from `fetched` is dropped, so the cache tracks the current estate.
  // `carry` is the crawl's intended SCOPE: the estate members it set out to
  // cover. A member that is in scope but absent from `fetched` is one the crawl
  // failed to reach, and it keeps the entry it already had rather than being
  // deleted by a pass that never looked at it. A repo outside the scope has
  // genuinely left the estate and is pruned, which is what keeps this
  // self-cleaning; that only works because the scope now comes from a config
  // cache that no longer truncates (see repo-config-cache.buildCache).
  //
  // Without this, one repo failing its crawl removed it from the shared cache
  // outright, and `changedRepos` counted the removal as a change, so the commit
  // went through and the closing toast reported a successful refresh. The
  // failure was already collected in `failed` and warned to the console; what
  // it must not do is take the row with it.
  function buildCache(prev, fetched, nowISO, commitCap = COMMIT_CAP, carry = null) {
    const repos = {};
    for (const [repo, f] of Object.entries(fetched || {})) {
      repos[repo] = mergeRepo(prev?.repos?.[repo], f, nowISO, commitCap);
    }
    for (const repo of (carry || [])) {
      if (repo in repos) continue;
      const was = prev?.repos?.[repo];
      if (was) repos[repo] = was;   // untouched: same hash and crawl stamps, no restamp
    }
    return { generatedAt: nowISO, repos };
  }

  // Which repos differ in substance between two caches, ignoring timestamps:
  // membership changes either way, plus any repo whose material hash moved.
  // Sorted, so a caller can name them. This is the crawl's answer to "did that
  // long refresh find anything", and what lets a no-op crawl skip the commit:
  // buildCache always restamps generatedAt.
  function changedRepos(prev, next) {
    const pr = prev?.repos || {}, nr = next?.repos || {};
    const keys = [...new Set([...Object.keys(pr), ...Object.keys(nr)])].sort();
    return keys.filter(k => !(k in pr) || !(k in nr) || pr[k]?.hash !== nr[k]?.hash);
  }

  // A flat, newest-first cross-repo commit stream for the activity strip: each
  // repo's recentCommits tagged with its repo, merged and capped. Pure, so the
  // Activity view and the landing strip share one projection.
  function recentStream(cache, cap = 40) {
    const out = [];
    for (const [repo, e] of Object.entries(cache?.repos || {})) {
      for (const c of e.recentCommits || []) out.push({ ...c, repo });
    }
    out.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    return out.slice(0, cap);
  }

  // What a pass must write to bring the shards level with `next`: every repo
  // whose entry changed, every repo with no shard yet (`listed` is the shard
  // folder's file paths, so a first pass backfills the estate), every repo
  // `behind` names, and the deletion of each shard whose repo has left the cache.
  function shardPlan(prev, next, listed, behind = []) {
    const have = new Set(listed || []);
    const moved = new Set([...changedRepos(prev, next), ...behind]);
    const repos = Object.keys(next?.repos || {}).sort();
    const want = new Set(repos.map(shardPath));
    return {
      write: repos.filter(r => moved.has(r) || !have.has(shardPath(r))),
      remove: [...have].filter(p => p.endsWith('.json') && !want.has(p)).sort(),
    };
  }
  function shardDoc(repo, entry) { return { repo, ...entry }; }

  // The writes as one commit (gh-transfer.js's commitFiles on `reg`), so a
  // pass that backfills the estate lands one commit rather than one per repo.
  // `ls` lists the shard folder; a missing folder is a first pass. Returns the
  // plan it carried out, or null when nothing needed writing.
  //
  // What a pass moved does not say which shards are level. The whole file is
  // saved first, so once a shard's commit fails, every later pass finds that
  // nothing moved and the shard stays behind. The listing says it: it carries each
  // file's git blob id, compared here with the id of the whole file's entry.
  async function saveShards(reg, prev, next, { via = '', dryRun = false } = {}) {
    const now = { ...(reg.constructor.FRESH || {}), ref: 'main' };
    const found = await reg.ls(SHARD_DIR, now)
      .then(fs => fs.filter(f => f.type === 'file'))
      .catch(e => { if (e?.status === 404) return []; throw e; });
    const shaAt = new Map(found.map(f => [f.path, f.sha]));
    const bytes = (doc, r) => new TextEncoder().encode(JSON.stringify(shardDoc(r, doc.repos[r])));
    const planFor = async (was, doc) => {
      const behind = [];
      for (const r of Object.keys(doc?.repos || {})) {
        const sha = shaAt.get(shardPath(r));
        // A page served without https cannot work out an id, and goes by what moved.
        if (sha && await reg.constructor.gitSha(bytes(doc, r)).catch(() => sha) !== sha) behind.push(r);
      }
      const plan = shardPlan(was, doc, found.map(f => f.path), behind);
      return plan.write.length || plan.remove.length ? plan : null;
    };
    // A pass that moved nothing did not save `next`, and another may have saved
    // since `prev` was read, so its writes are made from the file as it is now.
    const moved = changedRepos(prev, next).length;
    let doc = moved ? next : prev, plan = await planFor(prev, doc);
    if (plan && !moved) {
      doc = JSON.parse((await reg.get(CACHE_PATH, now)).text);
      plan = await planFor(doc, doc);
    }
    if (!plan || dryRun) return plan;
    const files = [
      ...plan.write.map(r => ({ path: shardPath(r), bytes: bytes(doc, r) })),
      ...plan.remove.map(p => ({ path: p, sha: null })),
    ];
    await reg.commitFiles(files, { branch: 'main', message: 'Update activity cache (state/activity/)' + via });
    return plan;
  }

  // ONE REPO'S ENTRY, for a reader that needs no other: its shard, or its entry
  // in the page's copy of the whole file (kits/state-files.js) where the shard is
  // not written yet. `reg` is a GH on the registry; `opts` passes through to get
  // (GH.FRESH for a forced read). Null when neither holds the repo.
  async function readRepo(reg, repo, opts = {}) {
    try {
      const doc = JSON.parse((await reg.get(shardPath(repo), opts)).text);
      const { repo: _, ...entry } = doc || {};
      return entry;
    } catch (e) {
      if (e?.status !== 404) throw e;
    }
    if (!window.StateFiles) await window.gh.load('kits/state-files.js');
    return (await window.StateFiles.read(reg, CACHE_PATH, { fresh: !!opts.cache })).doc?.repos?.[repo] || null;
  }

  window.RepoActivityCache = {
    CACHE_PATH, COMMIT_CAP, SHARD_DIR, shardPath, shardPlan, shardDoc, saveShards, readRepo,
    stateWrite, contentHead, hash, material, hashEntry, mergeRepo, mergeCommits, buildCache, changedRepos, recentStream,
  };
})();
