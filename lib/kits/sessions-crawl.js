// The sessions crawl as a kit: the pass that folds the per-session records under
// sessions/ in the private registry into state/sessions.json, its phone copy
// state/session-menu.json, the monthly search shards under
// state/sessions-index/, the phone's state/reply-prints.json and
// state/session-titles.json. Lifted out of the app on 2026-10-05 for the reason
// activity-crawl.js was: a caller outside a browser can load a kit and cannot
// load the shell, and one reader of these files is not the app at all, the
// phone's Claude menu (lib/ops/session-menu.js).
//
// Two callers. The app's _crawlSessions keeps what only a browser has: the
// listing gate (this browser's record, in localStorage, of the listing it last
// folded completely), the progress ticks and the call log. node/sessions-crawl.mjs
// makes the same calls from Node, on the hourly activity-cache Action.
//
// What the caller supplies, none of it read off a global: `reg`, a GH client on
// the registry at main; `S`, the RepoSessionsCache kit; `readFold(path)` and
// `saveFold(path, doc, message, base)`, which read and write with whatever
// conflict handling the caller has; `readTitles()`; and `loadIndex()`, which
// resolves to the SessionIndex kit. Optional: `tick(patch)` for progress,
// `onBuilt({ complete })`, called after the fold is built and before the cache
// is written, `onFailure({ phase, error, path? })` for derived output failures,
// `runs` (the CrawlRuns kit), `via` for the run record, `readChats(prev)` for
// the reach summary's chats lane (readChatReach below), `reindex` to rebuild
// the search shards from nothing, and the two budgets, which default to BUDGET below. The shell's constants are held to
// BUDGET by node/test/sessions-crawl.test.mjs, so CI and a browser read the
// same number of records a pass.
//
// Attaches to window.SessionsCrawl, loaded via gh.load('kits/sessions-crawl.js').
(() => {
  const BUDGET = {
    maxFetch: 120,   // records read per pass; the rest wait for the next
    pool: 6,         // record blobs read at once
  };

  // The registry's file tree. GitHub cuts a recursive one short past 100,000
  // entries or 7 MB, and a record missing from the list would be dropped as if
  // it were gone; so a cut tree is read folder by folder, of the two this kit
  // reads, and one folder too large to list whole fails the pass.
  async function wholeTree(reg, at = 'main', base = '') {
    const all = await reg.req('git/trees/' + at + '?recursive=1');
    if (!all?.truncated) return (all?.tree || []).map(e => ({ ...e, path: base + e.path }));
    const top = await reg.req('git/trees/' + at);
    if (top?.truncated) throw new Error('GitHub cut the list of files short at ' + (base || 'the top'));
    const out = [];
    for (const e of top.tree) {
      if (!base && !/^(sessions|state)$/.test(e.path)) continue;
      out.push(...(e.type === 'tree' ? await wholeTree(reg, e.sha, base + e.path + '/') : [{ ...e, path: base + e.path }]));
    }
    return out;
  }

  // Every record's path and blob sha, from one recursive tree read, which is
  // the whole basis of the incremental crawl: no per-file HEAD, no guessing
  // from dates. A sharded record is listed by its head, whose blob moves at
  // every Stop as a whole record's does, so change detection is unchanged.
  // Its shard files (sessions/shards/) are never rows: S.isRecordPath refuses
  // them, and the same read keeps their blob shas, off the array's elements,
  // so a head assembles from the tree it was listed in.
  async function listRecords(reg, S) {
    const blobs = (await wholeTree(reg)).filter(e => e.type === 'blob');
    const listing = blobs.filter(e => S.isRecordPath(e.path)).map(e => ({ path: e.path, sha: e.sha }));
    const shards = new Map(blobs.filter(e => e.path.startsWith('sessions/shards/')).map(e => [e.path, e.sha]));
    Object.defineProperty(listing, 'shardShas', { value: shards });
    // The sizes of the derived files under state/, from the same read, so the
    // reach summary can state what each search lane costs to load without a
    // read per file. A tree without sizes leaves the map empty.
    const sizes = new Map(blobs.filter(e => e.path.startsWith('state/') && Number.isFinite(e.size)).map(e => [e.path, e.size]));
    Object.defineProperty(listing, 'stateSizes', { value: sizes });
    return listing;
  }

  // The chats lane of the reach summary: per month, how many chats the
  // archive's catalog holds and the bytes of the two layers a search reads
  // (kits/chat-archive.js, loadMonth). One tree read; a month whose layer
  // shas match what `prev` recorded keeps its count, so a pass reads only the
  // months that moved. `gh` is a client on the archive repo. Null on any
  // failure, which the summary reads as "keep the lane you had".
  const CHAT_LAYERS = /^(summaries|catalog)\/by-month\/(\d{4}-\d{2})\.json$/;
  async function readChatReach(gh, prev, warn = console.warn) {
    try {
      const tree = await gh.req('git/trees/main:annotations?recursive=1');
      const byMonth = {};
      for (const e of tree?.tree || []) {
        const m = e.type === 'blob' && String(e.path).match(CHAT_LAYERS);
        if (!m) continue;
        const b = byMonth[m[2]] ||= { files: [], bytes: 0 };
        b.files.push({ path: 'annotations/' + e.path, sha: e.sha }); b.bytes += e.size || 0;
      }
      const months = {};
      for (const [month, b] of Object.entries(byMonth)) {
        const sha = b.files.map(f => f.sha.slice(0, 12)).sort().join('+');
        const was = prev?.months?.[month];
        if (was && was.sha === sha) { months[month] = was; continue; }
        const urls = new Set();
        for (const f of b.files) {
          const rows = JSON.parse(gh.decode((await gh.req('git/blobs/' + f.sha)).content));
          for (const r of Array.isArray(rows) ? rows : []) urls.add(r?.url || JSON.stringify(r));
        }
        months[month] = { chats: urls.size, bytes: b.bytes, sha };
      }
      return { repo: gh.repo || '', months };
    } catch (e) { warn('chat reach:', e?.message || e); return null; }
  }

  // One record whole, from its blob sha. A whole record costs the one blob
  // read it always did; a sharded head (kits/session-record.js) reads its
  // shards by the shas the listing kept, and a shard the listing lacks fails
  // the record, which then stays stale for the next pass.
  // An Antigravity prompt comes back without its wrapper, so the wrapper is
  // neither a row's ask nor a search term.
  async function recordKit() {
    if (!window.SessionRecord && window.gh?.load) await window.gh.load('kits/session-record.js');
    return window.SessionRecord;
  }
  async function readRecord(reg, sha, shardShas) {
    const record = JSON.parse(reg.decode((await reg.req('git/blobs/' + sha)).content));
    if (record?.engine === 'antigravity') return (await recordKit())?.ownerText(record) || record;
    if (record?.format !== 'sharded/1') return record;
    const R = await recordKit();
    if (!R) throw new Error('sharded record needs kits/session-record.js');
    return R.assemble(record, async (p) => {
      const s = shardShas?.get(p);
      return s ? reg.decode((await reg.req('git/blobs/' + s)).content) : null;
    });
  }

  // One of the title join's two inputs; the other is what the records show
  // (repo-sessions-cache.js, "Titles seen in the records"). A session's own
  // title does not reach its container, so a Dispatch session scrapes the claude.ai/code sidebar and
  // commits one dated CSV per capture to the titles repo. Two calls: list the
  // folder, read the newest file. `gh` is a client on S.TITLES_REPO; a browser
  // passes one that honours its selection, and readRef() answers it.
  //
  // Every failure returns null, which the fold reads as "carry the titles you
  // already have." A repo the token cannot see, a missing folder and a
  // malformed CSV are all the same answer, and none may cost the crawl its
  // records. An export that parses to nothing is a broken export, not an empty
  // one: treating it as empty would blank every title on the next fold.
  async function readTitles(gh, S, warn = console.warn) {
    try {
      const ref = typeof gh.readRef === 'function' ? gh.readRef(S.TITLES_DIR + '/') : 'main';
      const pick = S.newestExport(await gh.req('contents/' + S.TITLES_DIR + '?ref=' + encodeURIComponent(ref)));
      if (!pick) return null;
      const byId = S.parseTitles((await gh.get(pick.path)).text);
      return Object.keys(byId).length ? { at: pick.at, path: pick.path, byId } : null;
    } catch (e) { warn('session titles export:', e?.message || e); return null; }
  }

  // A save may hand back the string it wrote (a shard is committed as compact
  // text), so a read in the same pass can see either shape.
  const asDoc = (d) => typeof d === 'string' ? JSON.parse(d) : (d || null);
  // One record's filing for a month, added to what that month holds for the
  // id. Two records can share a short id (2026-08-12 and 2026-08-14 both end
  // in e901e06a), and the second must not erase the first's terms.
  function addFiled(c, id, f) {
    const had = c.terms[id];
    if (had) { for (const t of f.terms) had.add(t); c.counts[id] = c.counts[id].map((x, i) => x + (f.n[i] || 0)); }
    else { c.terms[id] = new Set(f.terms); c.counts[id] = f.n.slice(); }
  }
  const monthOf = (path) => (path.match(/sessions\/(\d{4})\/(\d{2})\//) || []).slice(1).join('-');
  // A record's short id: 8 hex characters for a cloud session, 16 for one
  // captured on the Lenovo (Codex or Gemini). Matching 8 only kept the Lenovo's
  // 212 records of prose out of the search index (counted 2026-11-16) while the
  // cache listed them, so their conversations could not be searched.
  const idOf = (path) => (path.match(/-([0-9a-f]{8}(?:[0-9a-f]{8})?)\.json$/) || [])[1];

  // AN ARCHIVED SESSION KEEPS ITS TERMS. Older records move to
  // mehrlander/session-histories, and a crawl reads main alone, so a month
  // rebuilt from main's records would lose every session that left it (2026-10
  // went from 354 sessions to 2 that way). So a session with no record on main
  // keeps what the shard holds for it, as sessions/tools/kept.py does for the
  // daily measures. One on main takes its current entry, and is dropped from a
  // month before it started, since a session cannot speak before it starts.
  // Returns the ids `prev` may keep for `month`; `starts` is [month, id] per
  // record on main.
  function startsOf(listing) {
    return listing.map(e => [monthOf(e.path), idOf(e.path)]).filter(([m, id]) => m && id);
  }
  function keptIds(prev, starts, month) {
    const onMain = new Set(starts.map(([, id]) => id));
    const keep = new Set(starts.filter(([m]) => m <= month).map(([, id]) => id));
    for (const id of prev?.docs || []) if (!onMain.has(id)) keep.add(id);
    return keep;
  }

  // One month's shard with the records just read merged in, saved where that
  // changes it. `starts` is given when every record has been read, and drops
  // what the month should not hold.
  async function saveMonth({ X, month, c, starts, readFold, saveFold }) {
    const path = X.shardPath(month), base = await readFold(path), held = asDoc(base?.doc);
    const shard = X.mergeShard(held, c.terms, starts && keptIds(held, starts, month), c.counts), text = X.shardText(shard);
    if (X.shardChanged(held, shard))
      await saveFold(path, text, 'Update session search index (' + path + ')', base);
    return { shard, bytes: text.length };
  }

  // One pass over a listing the caller already holds (the shell gates on it
  // before calling, so it reads the tree once). Returns the summary the shell
  // reports: { total, requested, read, deferred, complete, checkpointed,
  // committed, titlesAt, doc, sha }. `checkpointProgress` opts a bounded
  // caller into saving successful source reads before the next pass.
  async function fold(o) {
    const { reg, S, listing, readFold, saveFold, readTitles: titlesOf, loadIndex,
            tick = () => {}, onBuilt = () => {}, onFailure = () => {}, runs = null, via = '',
            maxFetch = BUDGET.maxFetch, pool = BUDGET.pool, checkpointProgress = false,
            readChats = null, warn = console.warn } = o;
    const t0 = Date.now();
    const nowISO = new Date().toISOString();

    // This read decides which records are stale AND supplies the sha the save
    // rides on, so a copy that is behind both under-reads the store and writes
    // with a dead sha. The caller's readFold is where that is handled.
    const base = await readFold(S.CACHE_PATH);
    const prev = base?.doc || null;

    // Newest first, so a capped pass reads the records a reader is most likely
    // to want and the older tail catches up on later passes.
    const stale = S.stalePaths(prev, listing).sort().reverse();
    const take = stale.slice(0, maxFetch);
    const shaByPath = new Map(listing.map(e => [e.path, e.sha]));

    // The denominator is the records this pass will read, not the whole store,
    // since the cap defers the rest.
    const fetched = {}, sightings = {};
    let i = 0, done = 0;
    const active = [];
    tick({ verb: 'Reading records', total: take.length, done: 0, active: [] });
    const readOne = async () => {
      while (i < take.length) {
        const path = take[i++];
        active.push(path);
        tick({ done, total: take.length, active });
        try {
          // By blob sha, not by path: the sha is already in hand from the tree,
          // and a blob read cannot race a push that moves the path.
          const record = await readRecord(reg, shaByPath.get(path), listing.shardShas);
          fetched[path] = { record: S.recordForCache(record), sha: shaByPath.get(path) };
          sightings[path] = S.titlesIn(record);
        } catch (e) { onFailure({ phase: 'records', error: e, path }); warn('sessions crawl', path, e?.message || e); }
        active.splice(active.indexOf(path), 1);
        tick({ done: ++done, total: take.length, active });
      }
    };
    await Promise.all(Array.from({ length: Math.min(pool, take.length) }, readOne));
    const deferred = Math.max(0, stale.length - take.length);
    const readAll = !deferred && Object.keys(fetched).length === take.length;
    // A record whose titles or terms could not be saved is stored without its
    // sha, so the next pass reads it again. `owed` holds the last pass's.
    const again = new Set();
    const owed = new Set([...(prev?.rows || []).filter(r => !r.sha).map(r => S.pathOf(r)),
                          ...Object.entries(prev?.capped || {}).filter(([, sha]) => !sha).map(([path]) => path)]);

    // Read after the records, so a slow or missing titles repo cannot delay the
    // part of the crawl that matters.
    const exported = await titlesOf();
    // Titles other sessions saw (repo-sessions-cache.js, "Titles seen in the
    // records"). A failed read costs this pass its titles and writes nothing.
    let titles = exported;
    try {
      const tbase = await readFold(S.SEEN_PATH);
      const had = asDoc(tbase?.doc), seen = S.mergeSeen(had, Object.values(sightings));
      if (seen !== had) await saveFold(S.SEEN_PATH, seen, 'Update session titles (' + S.SEEN_PATH + ')', tbase);
      titles = S.joinTitles(exported, seen);
    } catch (e) {
      for (const [path, seen] of Object.entries(sightings)) if (Object.keys(seen).length) again.add(path);
      onFailure({ phase: 'titles', error: e }); warn('session titles:', e?.message || e);
    }

    // The search index, one shard per month of talk, outside the cache's
    // `changed` gate: a record's sha can be unchanged while a ROW_V bump
    // rewrites its row, and a month can need its shard on a pass where nothing
    // about the cache moved. The records are already in hand, so tokenizing
    // costs no network. A record is filed under every month it spoke in
    // (kits/session-index.js, "Filing by the month a turn was said"). Merged
    // rather than rebuilt, and the keep-set (keptIds) is applied only on a pass
    // that read every record it had to. Saved before the cache, whose new shas
    // say a record has been read.
    const written = {}, X = await loadIndex(), starts = startsOf(listing), byMonth = {};
    for (const [path, hit] of Object.entries(fetched)) {
      const id = idOf(path);
      if (!id || !hit.record) continue;
      for (const [m, f] of Object.entries(X.fileByMonth(hit.record, monthOf(path)))) {
        const c = byMonth[m] ||= { terms: {}, counts: {}, paths: [] };
        addFiled(c, id, f);
        c.paths.push(path);
      }
    }
    for (const [month, c] of Object.entries(byMonth)) {
      try { written[month] = await saveMonth({ X, month, c, starts: readAll ? starts : null, readFold, saveFold }); }
      catch (e) {
        for (const path of c.paths) again.add(path);
        onFailure({ phase: 'search', error: e }); warn('session search index:', e?.message || e);
      }
    }
    for (const path of again) fetched[path].sha = '';

    // The scope is the FULL listing, never `take`: a record the cap deferred
    // must keep its row, and only a record genuinely gone from the store loses
    // one.
    await recordKit();   // buildCache takes the wrapper off an ask it carries
    const next = S.buildCache(prev, fetched, listing.map(e => e.path), nowISO, titles);
    // COMPLETE only when this pass left nothing behind, in the cache or beside
    // it. A caller that records "the store has not moved since" must do it only
    // on a complete pass, or what was left would never be read again.
    const complete = readAll && !again.size;
    onBuilt({ complete });

    const changed = S.cacheChanged(prev, next);
    // A bounded caller must remember successful reads before it continues.
    // The semantic cache gate ignores source SHAs, so a partial pass with only
    // new native evidence would otherwise select the same records next time; and
    // so would any caller, of a record owed from the last pass.
    const checkpointed = !changed && (Object.keys(fetched).some(path => owed.has(path) && fetched[path].sha)
      || (checkpointProgress && !complete && S.stalePaths(next, listing).length < stale.length));
    // The blob sha of the copy main now holds for what this pass hands over:
    // the base it matched, or the commit below.
    let sha = base?.sha || '';
    if (changed || checkpointed) {
      next.runs = runs?.push(prev?.runs, {
        at: new Date().toISOString(), ms: Date.now() - t0,
        checked: listing.length, read: Object.keys(fetched).length, deferred,
        ...(via ? { via } : {}),
      }) ?? prev?.runs;
      sha = (await saveFold(S.CACHE_PATH, next, 'Update sessions cache (state/sessions.json)', base))?.content?.sha || sha;
      // THE PHONE'S COPY, written only when the cache itself moved, with its
      // own change gate: the cache moves for things this file does not carry.
      try {
        const menu = S.buildMenuIndex(next);
        const mbase = await readFold(S.MENU_PATH);
        if (S.menuChanged(mbase?.doc || null, menu))
          await saveFold(S.MENU_PATH, menu, 'Update session menu index (state/session-menu.json)', mbase);
      } catch (e) { onFailure({ phase: 'menu', error: e }); warn('session menu index:', e?.message || e); }
    }

    // Only on a pass that read records: a pass over an unmoved store reads
    // nothing and writes nothing, and the summary's other lanes wait for the
    // next pass with news, which in practice is the next hour.
    if (Object.keys(fetched).length)
      await writeReach({ X, listing, written, readFold, saveFold, readChats, nowISO, onFailure, warn });

    // The phone's reply prints (kits/session-index.js, "The phone's reply
    // prints"), for the same sessions as the menu's `recent` list and in its
    // order. A session read this pass is printed from its record; one that was
    // not keeps the prints the file already holds. A recent session in neither
    // (the file's first build, or one whose prints were lost) is read here,
    // which costs at most one blob per recent session, once.
    try {
      const order = S.buildMenuIndex(next).recent.map(e => e[0]);
      const pbase = await readFold(X.PRINTS.PATH);
      const kept = X.readPrints(pbase?.doc || null);
      const read = {};
      for (const [path, hit] of Object.entries(fetched)) if (hit?.record) read[idOf(path)] = hit.record;
      const byId = {};
      for (const id of order) {
        if (read[id]) { byId[id] = X.printsOf(read[id]); continue; }
        if (kept[id]) { byId[id] = kept[id]; continue; }
        const e = listing.find(x => idOf(x.path) === id);
        if (!e) continue;
        try { byId[id] = X.printsOf(await readRecord(reg, e.sha, listing.shardShas)); }
        catch (err) { onFailure({ phase: 'reply-prints', error: err, path: e.path }); warn('reply prints', e.path, err?.message || err); }
      }
      const prints = X.buildPrints(order, byId);
      if (X.printsChanged(pbase?.doc || null, prints))
        await saveFold(X.PRINTS.PATH, prints, 'Update reply prints (' + X.PRINTS.PATH + ')', pbase);
    } catch (e) { onFailure({ phase: 'reply-prints', error: e }); warn('reply prints:', e?.message || e); }

    // `doc` rides the summary because the caller is holding a megabyte it would
    // otherwise re-read, and because its stamp says when the store was checked:
    // a pass that changes nothing does not commit, so the stored file keeps the
    // previous pass's `generatedAt`.
    return { total: listing.length, requested: take.length, read: Object.keys(fetched).length,
             deferred, complete, checkpointed,
             committed: changed || checkpointed, titlesAt: next.titlesAt || '', doc: next, sha };
  }

  // The reach summary (kits/session-index.js, "The reach summary"), written by
  // fold() after its shards and by reindex() after a rebuild. `written` is
  // { month: { shard, bytes } } for the shards this pass wrote; `rebuilt`
  // says every month was rebuilt, so no count is carried from the old file. The
  // sessions lane counts each month from its shard: a month written above
  // from the shard in hand, any other from what the summary held, and a
  // month the summary lacks (its first build), or whose shard is no longer the
  // size it was counted at (a file restored by hand), from one read of its shard.
  // Bytes come from the listing's tree sizes, or the text just written.
  async function writeReach({ X, listing, written = {}, readFold, saveFold, readChats = null, nowISO, rebuilt = false, onFailure = () => {}, warn = console.warn }) {
    try {
      const sizes = listing.stateSizes || new Map();
      const rbase = await readFold(X.REACH.PATH);
      const prevReach = asDoc(rbase?.doc);
      const prevMonths = (!rebuilt && prevReach?.v === X.REACH.V && prevReach.lanes?.sessions?.months) || {};
      const shardMonths = new Set(Object.keys(written));
      for (const p of sizes.keys()) { const m = p.match(/^state\/sessions-index\/(\d{4}-\d{2})\.json$/); if (m) shardMonths.add(m[1]); }
      const months = {};
      for (const m of [...shardMonths].sort()) {
        const path = X.shardPath(m);
        if (written[m]) { months[m] = X.reachMonth(written[m].shard, written[m].bytes); continue; }
        const was = prevMonths[m];
        if (was && (sizes.get(path) ?? was.bytes) === was.bytes) { months[m] = was; continue; }
        const sb = await readFold(path);
        const doc = asDoc(sb?.doc);
        if (doc) months[m] = X.reachMonth(doc, sizes.get(path) ?? JSON.stringify(doc).length);
      }
      const lanes = { sessions: { months } };
      try {
        const man = asDoc((await readFold('state/content-index.json'))?.doc);
        if (man?.repos) {
          const repos = {};
          for (const [repo, e] of Object.entries(man.repos)) {
            const shards = e.shards || [];
            repos[repo] = { files: e.docs || 0, shards: shards.length,
              bytes: shards.reduce((a, p) => a + (sizes.get(p) || 0), 0) };
          }
          lanes.contents = { repos };
        }
      } catch (e) { warn('content reach:', e?.message || e); }
      if (sizes.has('state/files.json')) lanes.names = { bytes: sizes.get('state/files.json') };
      lanes.chats = readChats ? await readChats(prevReach?.lanes?.chats || null) : null;
      const reach = X.buildReach(prevReach, lanes, nowISO);
      if (X.reachChanged(prevReach, reach))
        await saveFold(X.REACH.PATH, reach, 'Update search reach (' + X.REACH.PATH + ')', rbase);
    } catch (e) { onFailure({ phase: 'reach', error: e }); warn('search reach:', e?.message || e); }
  }

  // THE MIGRATION, and any later rebuild: every month's shard from the records
  // on main, plus what the shard held for archived sessions (keptIds),
  // reading each record once and keeping only its terms and counts, so the
  // pass holds the index and never the store (12 GB of records, 2026-12-12,
  // which fold()'s `fetched` would hold whole). Then the reach summary, with
  // every count taken again. Writes every month that has talk on main; a month
  // that held an old shard and has none now is reported in `stale`, not deleted.
  async function reindex(o) {
    const { reg, listing, readFold, saveFold, loadIndex, readChats = null,
            tick = () => {}, onFailure = () => {}, pool = BUDGET.pool, warn = console.warn } = o;
    const X = await loadIndex();
    const nowISO = new Date().toISOString();
    const byMonth = {};
    const paths = listing.map(e => e.path).sort();
    const byPath = new Map(listing.map(e => [e.path, e]));
    let i = 0, done = 0, failed = 0;
    tick({ verb: 'Reindexing records', total: paths.length, done: 0, active: [] });
    const one = async () => {
      while (i < paths.length) {
        const path = paths[i++], id = idOf(path), e = byPath.get(path);
        try {
          const record = await readRecord(reg, e.sha, listing.shardShas);
          if (id) for (const [m, f] of Object.entries(X.fileByMonth(record, monthOf(path)))) {
            const c = byMonth[m] ||= { terms: {}, counts: {} };
            addFiled(c, id, f);
          }
        } catch (err) { failed++; onFailure({ phase: 'reindex', error: err, path }); warn('reindex', path, err?.message || err); }
        tick({ done: ++done, total: paths.length, active: [] });
      }
    };
    await Promise.all(Array.from({ length: Math.min(pool, paths.length) }, one));
    if (failed) throw new Error('reindex: ' + failed + ' record(s) unreadable; nothing written');
    const written = {};
    const starts = startsOf(listing);
    for (const m of Object.keys(byMonth).sort())
      written[m] = await saveMonth({ X, month: m, c: byMonth[m], starts, readFold, saveFold });
    const stale = [...(listing.stateSizes || new Map()).keys()]
      .map(p => (p.match(/^state\/sessions-index\/(\d{4}-\d{2})\.json$/) || [])[1]).filter(m => m && !written[m]);
    await writeReach({ X, listing, written, readFold, saveFold, readChats, nowISO, rebuilt: true, onFailure, warn });
    return { total: paths.length, months: Object.keys(written), stale };
  }

  window.SessionsCrawl = { BUDGET, listRecords, readRecord, readTitles, readChatReach, fold, reindex, writeReach };
})();
