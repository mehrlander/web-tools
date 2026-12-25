// The estate's search calls, in one place, with one cache.
//
// Two consumers ask the same questions: the sidebar finder (a dispatcher whose
// deeper lanes are tap-gated) and the floor panel's Search page (fab.js).
// Each search existed first inside the finder component; extracting them here
// is what lets the view exist without a second implementation, and what makes
// the caches shared, so a tree the finder fetched is a tree the view never
// re-fetches. Pure fetch-and-match: no Alpine, no DOM, no rendering opinions.
// Consumers own reactivity by copying results into their own state.
//
// The calls, and what each honestly covers:
//
//   tree(repo, ref)    one recursive git/trees call per (repo, ref), cached
//                      for the session (the stage's Browse/Search economy).
//                      A FAILED fetch is not cached as an empty tree; it backs
//                      off briefly and retries, so a blip does not kill the
//                      file lanes until reload.
//   names(...)         substring match over tree paths, any ref, any repos,
//                      optionally scoped to a folder (`under`). Recursive and
//                      flat: it answers "which paths match".
//   level(...)         one level of one repo's tree, folders and files, off the
//                      same cache. It answers "what is in here", which has
//                      folders in it and is the question a recursive match
//                      cannot fold back into.
//
// Every file a caller gets back carries its SIZE IN BYTES, from the same
// recursive read: the trees API reports a blob's size on the entry, so nothing
// is fetched for it. This is the one thing the retired per-repo explorer had
// that the cached walk did not, and it turned out to cost nothing to keep.
//   contents(...)      the estate's text files, by word, from the content index
//                      the crawl writes into the registry
//                      (kits/content-index.js: a manifest and each repo's
//                      shards, default branches). Not GitHub's code-search
//                      API, which a page cannot read: its answers carry no
//                      CORS header (the kit's header has the measurement).
//                      Shards are read once per registry and credential, like
//                      the session shards. snippet(...) reads one hit's text
//                      for the line a row quotes.
//   files(...)         names or contents behind one call, with the line that
//                      says what the answer could not cover: the floor
//                      panel's Search page asks both for its Files group.
//   policies(...)      the house policies' names and titles, from the hub's
//                      docs/house-policies.md headings, for the finder's
//                      Policies section.
//   sessionsById(...)  a session by short id, Codex thread id or claude.ai link
//   commitSessions(...) the session that made a commit, by sha across repos:
//                      { hits, unread }
//   sessions(...)      a client-side grep of the captured session records
//                      (web-tools-private sessions/, via state/sessions.json):
//                      what was SAID across every stored prompt and reply,
//                      answered from kits/session-index.js's monthly shards
//                      rather than by opening the records. Unioned with what the ROW says (searchSegs: the two
//                      names, the opening ask, attachments, repos, files),
//                      because those are two halves of one question and the
//                      rows are already in hand. A hit says which side
//                      answered; the index holds terms rather than text, so a
//                      match on the conversation has no fragment to quote.
//   chats(...)         the chat archive's CHEAP PASS: the catalog month shards
//                      in mehrlander/chat-histories (hand entries and machine
//                      summaries merged), matched on title, tags and summary.
//                      Read through kits/chat-archive.js, which owns the shard
//                      memo, so this lane adds no cache of its own. It is the
//                      sibling of sessions(...) and deliberately the opposite
//                      trade: about 10 MB of model-written summaries across 41
//                      months against 156 MB of verbatim records, so it finds a
//                      chat you can DESCRIBE where the session lane finds words
//                      that were SAID. Neither reaches the chat snapshots' full
//                      text, which stays CLI-only (chat-histories
//                      tools/search_chats.py, whose docstring names the split:
//                      --catalog is the cheap semantic pass, full text the
//                      exhaustive one).
//
// WHAT DID NOT READ. A search that could not read all it asks says so: `unread`
// is [{ id, error }], as GH.readEach gives it, and `note` the line a caller
// shows beside the hits, with `noteTip` for its reasons. "Nothing matched" is
// true only where `note` is ''.
//
// Attaches to window.EstateSearch, loaded via gh.load('kits/estate-search.js').
(() => {
  const WHERE = 'kits/estate-search.js';
  const TREE_RETRY_MS = 30_000;   // a failed read may be tried again after this
  const trees = {};               // "repo@ref" -> { paths, sizes, truncated }
  const treeFailedAt = {};        // "repo@ref" -> epoch ms of the last failure
  const treeInFlight = {};        // "repo@ref" -> Promise
  // Each registry keeps only its current credential's cache. Requests retain
  // their cache object, so changing credentials or clearing caches detaches
  // unfinished old reads. Tokens never enter a cache key or statistics.
  const sessionCaches = new Map();
  let sessionCache = null;
  let readAnew = false;           // the next search asks GitHub for the session cache, whatever its age
  // The registry's file-name index (state/files.json, lib/kits/file-index.js),
  // read once per page and kept: the crawl rewrites it at most once per push to
  // a default branch.
  const FILES_PATH = 'state/files.json';
  let fileBox = {};               // { registry, token } and what keep() holds
  // Months the chats lane has folded. The ROWS live in chat-archive's own memo
  // (immutable shards, never re-fetched once read), so this is a count for the
  // State view rather than a second copy of anything.
  const chatMonthsRead = new Set();
  const CHAT_POOL = 4;            // shard reads in flight at once
  // Successful session shards stay in the active cache. Failed months remain
  // retryable on the next query, and overlapping readers share their promises.
  const SHARD_POOL = 4;
  // When these caches were last emptied, which the State view says.
  let clearedAt = 0;   // never

  // ~one line of context around the first case-insensitive hit.
  // `lead` is how much comes before the hit; a narrow row wants it short, or
  // the hit itself is what truncation cuts.
  function clip(text, q, lead = 35) {
    const s = String(text || '').replace(/\s+/g, ' ').trim();
    const i = s.toLowerCase().indexOf(String(q || '').toLowerCase());
    if (i < 0) return s.slice(0, 110);
    const from = Math.max(0, i - lead);
    return (from > 0 ? '…' : '') + s.slice(from, from + 120) + (from + 120 < s.length ? '…' : '');
  }

  // A registry file's text in one read whatever its size (GH.rawText), else
  // through get(): the index shards and state files read here are mostly over
  // the contents API's 1 MB body cap, which get() pays for with a second read.
  const textOf = async (gh, path) => gh.rawText ? gh.rawText(path) : (await gh.get(path)).text;

  // Runs an exported search in a job of its own, which Traffic names.
  const inJob = (what, fn) => (o) => window.__job ? window.__job('Search: ' + what, () => fn(o)) : fn(o);

  // ONE FILE KEPT in `box`, its read shared while it runs. A failure answers
  // null, with its reason in `box.error`, and is kept for TREE_RETRY_MS, so a
  // burst of keystrokes asks once. So is a file that is not there, with no error.
  async function keep(box, why, read) {
    if (box.value !== undefined) return box.value;
    if (box.failedAt && Date.now() - box.failedAt < TREE_RETRY_MS) return null;
    return box.flight ||= (async () => {
      box.error = '';
      try {
        const got = await window.GH.found(read());
        if (got == null) box.failedAt = Date.now(); else box.value = got;
        return got;
      } catch (e) {
        box.failedAt = Date.now(); box.error = window.GH.why(e);
        window.__note?.(e, { where: WHERE, why });
        return null;
      } finally { box.flight = null; }
    })();
  }
  const jsonOf = async (gh, path) => JSON.parse(await textOf(gh, path));

  // The blob paths of a repo at a ref ('' or 'HEAD' both mean the default
  // branch, resolved server-side), plus `sizes`, the same entries' byte counts
  // keyed by path. Throws on failure so a caller can say so; the failure is
  // remembered only long enough to stop a keystroke loop from hammering a dead
  // endpoint.
  async function tree(repo, ref, token) {
    const key = repo + '@' + (ref || 'HEAD');
    if (trees[key]) return trees[key];
    if (treeInFlight[key]) return treeInFlight[key];
    if (treeFailedAt[key] && Date.now() - treeFailedAt[key] < TREE_RETRY_MS) {
      throw new Error('tree fetch for ' + key + ' recently failed; retrying shortly');
    }
    treeInFlight[key] = (async () => {
      try {
        const gh = new window.GH({ token, repo });
        const t = await gh.req('git/trees/' + encodeURIComponent(ref || 'HEAD') + '?recursive=1');
        const blobs = (t.tree || []).filter(e => e.type === 'blob');
        const sizes = Object.create(null);
        for (const e of blobs) if (typeof e.size === 'number') sizes[e.path] = e.size;
        trees[key] = {
          paths: blobs.map(e => e.path),
          sizes,
          truncated: !!t.truncated,
        };
        delete treeFailedAt[key];
        return trees[key];
      } catch (e) {
        treeFailedAt[key] = Date.now();
        throw e;
      } finally { delete treeInFlight[key]; }
    })();
    return treeInFlight[key];
  }

  // File-name search: substring over the trees of the given repos, each at its
  // own ref. Unreachable trees are reported, not thrown, so one bad ref does
  // not empty the whole answer.
  //
  // `under` is a FOLDER SCOPE, applied before the substring match so the cap
  // counts scoped hits rather than spending itself outside the scope. It is
  // what makes an EMPTY query useful: with no q every path matches, so
  // `{ q: '', under: 'lib/kits' }` is a listing of that folder and the search
  // and the browse are one call. Leading and trailing slashes are forgiving.
  async function names({ q, repos, token, cap = 50, under = '' }) {
    const ql = String(q || '').toLowerCase();
    const scope = String(under || '').replace(/^\/+|\/+$/g, '');
    const inScope = (p) => !scope || p === scope || p.startsWith(scope + '/');
    const hits = [], errors = [];
    let truncated = false;
    await Promise.all((repos || []).map(async ({ repo, ref }) => {
      try {
        const t = await tree(repo, ref, token);
        truncated = truncated || t.truncated;
        for (const p of t.paths) {
          if (!inScope(p)) continue;
          if (p.toLowerCase().includes(ql)) hits.push({ repo, ref: ref || '', path: p, size: t.sizes[p] });
        }
      } catch (e) { errors.push(repo + (ref ? '@' + ref : '') + ': ' + window.GH.why(e)); }
    }));
    hits.sort((a, b) => a.repo.localeCompare(b.repo) || a.path.localeCompare(b.path));
    return { hits: hits.slice(0, cap), total: hits.length, truncated, errors };
  }

  // ONE LEVEL of one repo's tree: the folders and files sitting directly under
  // `under`, rather than everything below it. Same cached tree as names(), so
  // browsing a folder costs no fetch after the first read of the repo, and
  // descending never costs another one.
  //
  // This is the browse half, and it is a different question from names() rather
  // than a narrower one: names() answers "which paths match", which is
  // recursive and flat by nature, while this answers "what is in here", which
  // is one level and has folders in it. A consumer that folded folders out of a
  // recursive match would be answering neither.
  //
  // A folder carries the count of blobs BELOW it, not in it, since that is what
  // the one recursive read knows and what says whether a folder is worth
  // opening. A file carries its own size, off the same entries.
  async function level({ repo, ref, under, token }) {
    const t = await tree(repo, ref, token);
    const scope = String(under || '').replace(/^\/+|\/+$/g, '');
    const prefix = scope ? scope + '/' : '';
    const dirs = new Map();
    const files = [];
    for (const p of t.paths) {
      if (prefix && !p.startsWith(prefix)) continue;
      const rest = p.slice(prefix.length);
      if (!rest) continue;
      const cut = rest.indexOf('/');
      if (cut < 0) files.push({ path: p, size: t.sizes[p] });
      else {
        const name = rest.slice(0, cut);
        dirs.set(name, (dirs.get(name) || 0) + 1);
      }
    }
    return {
      dirs: [...dirs.entries()]
        .map(([name, n]) => ({ name, path: prefix + name, n }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      files: files.sort((a, b) => a.path.localeCompare(b.path)),
      truncated: t.truncated,
    };
  }

  // Session search, over two sources. The INDEX answers what was said, across
  // every prompt and reply (kits/session-index.js); the ROW answers what the
  // session is: its names, its opening ask, its attachments, the repos and files
  // it worked (RepoSessionsCache.searchSegs). Each hit says which side answered.
  // The index holds terms and not text, so a match on what was said has nothing
  // to quote.
  // Capped summaries still leave a path and source blob in the cache. Those
  // identities can place an indexed hit without guessing its assistant, thread
  // kind, activity time, or work. Conflicting identities are not projected.
  function overflowRows(capped) {
    const byId = new Map(), conflicts = new Set();
    for (const [path, sha] of Object.entries(capped || {})) {
      const m = path.match(/^sessions\/(\d{4})\/(\d{2})\/(\d{4}-\d{2}-\d{2})-([a-f0-9]{8}(?:[a-f0-9]{8})?)\.json$/);
      if (!m || !/^[a-f0-9]{40}$/.test(String(sha)) || m[1] !== m[3].slice(0, 4) || m[2] !== m[3].slice(5, 7)) continue;
      const at = Date.parse(m[3] + 'T00:00:00Z');
      if (!Number.isFinite(at) || new Date(at).toISOString().slice(0, 10) !== m[3]) continue;
      if (byId.has(m[4])) conflicts.add(m[4]);
      byId.set(m[4], { id: m[4], day: m[3], path, sha, light: true });
    }
    for (const id of conflicts) byId.delete(id);
    return byId;
  }

  // The same identities for ARCHIVED sessions. The index keeps what they said
  // after their records leave main (kits/sessions-crawl.js, keptIds), and the
  // cache lists main's records alone, so an archived hit is placed from the
  // archive's file tree (SessionRecord.archived, one read per page), asked only
  // when a hit needs it.
  async function archivedRows(cache, registry) {
    return await keep(cache.archived, 'Search leaves out archived sessions', async () => {
      if (!window.SessionRecord) await window.gh.load('kits/session-record.js');
      const R = window.SessionRecord;
      const held = registry === R.STORE ? await R.archived() : new Map();
      return overflowRows(Object.fromEntries([...held].map(([path, place]) => [path, place.sha])));
    }) || new Map();
  }

  // What a search holds beside the page's copy of the session cache
  // (state/sessions.json, kits/state-files.js), shared by sessions() and
  // sessionsById(). Another copy starts it over, since it can name months these
  // shards lack. One that did not refresh is searched as last read, and `stale`
  // says so.
  async function sessionRows(registry, token) {
    // Pinned to main: the session store is live shared state written there.
    const reg = new window.GH({ token, repo: registry, ref: 'main' });
    if (!window.StateFiles) await window.gh.load('kits/state-files.js');
    const fresh = readAnew;
    readAnew = false;
    const { doc, at, why } = await window.StateFiles.read(reg, 'state/sessions.json', { fresh }).catch((e) => { if (e.at) return e; throw e; });
    let cache = sessionCaches.get(registry);
    if (!cache || cache.token !== token || cache.doc !== doc) {
      cache = { token, doc, rows: Array.isArray(doc?.rows) ? doc.rows : [], overflow: overflowRows(doc?.capped), shards: new Map(), flights: new Map(), failed: new Map(),
                topics: cache?.token === token ? cache.topics : {}, reach: {}, archived: {}, joined: null };
      sessionCaches.set(registry, cache);
    }
    cache.stale = why ? { id: 'any session since ' + window.GH.ago(at), error: why } : null;
    return { cache: sessionCache = cache, reg };
  }

  // A session BY ITS ID, in any spelling a reader holds: the archive's short
  // id or a prefix of it (`3485aecb`), a Codex thread id or its prefix (a
  // user call's `session` field holds one, `01a15a0d`, while the archive
  // files that session as 85faa92e37d6379a), or a claude.ai session link or
  // id (`session_01Ug…`). Rows answer for the newest sessions; the capped
  // paths answer by short id for the rest. Returns { id, day, title }.
  const threadOf = (r) => String(r?.capture?.sources?.history?.projection?.thread_id || '');
  async function sessionsById({ id, registry, token, cap = 5 } = {}) {
    const raw = String(id || '').trim();
    const link = raw.match(/session_[A-Za-z0-9]+/)?.[0] || '';
    const hex = link ? '' : raw.toLowerCase();
    if (!link && !/^[0-9a-f][0-9a-f-]{5,}$/.test(hex)) return [];
    const { cache } = await sessionRows(registry, token);
    const out = [], seen = new Set();
    const add = (r) => { if (!seen.has(r.id) && out.length < cap) { seen.add(r.id); out.push({ id: r.id, day: r.day, title: r.title || '' }); } };
    for (const r of cache.rows) {
      if (link ? String(r.agent || '').endsWith(link)
               : String(r.id).startsWith(hex) || threadOf(r).startsWith(hex)) add(r);
    }
    if (!link) for (const r of cache.overflow.values()) if (r.id.startsWith(hex)) add(r);
    return out;
  }

  // The session that made a COMMIT, found by its sha in every repo given.
  // A Claude commit names its session in a `Claude-Session:` trailer and a
  // Codex commit in a `Codex-Session:` one; either resolves through
  // sessionsById. A commit without one (an older Codex commit or a hand
  // commit) still answers with its repo, subject and author, so the reader
  // learns where it is and why no session is named. One read per repo, in
  // parallel; `unread` names each that did not answer.
  async function commitSessions({ sha, repos = [], registry, token } = {}) {
    const want = String(sha || '').trim().toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(want)) return { hits: [], unread: [] };
    const { got: hits, unread } = await window.GH.readEach(repos, async (repo) => {
      let c;
      try { c = await new window.GH({ token, repo }).req('commits/' + want, { quiet: true }); }
      // 422 for a sha the repo does not hold, 409 for a repo with no commit.
      catch (e) { if ([404, 409, 422].includes(e?.status)) return null; throw e; }
      if (!c?.sha) return null;
      const msg = String(c.commit?.message || '');
      // Claude names its session by link; Codex by its thread id
      // (CODEX_THREAD_ID, AGENTS.md), which sessionsById also resolves.
      const link = msg.match(/^Claude-Session:\s*(\S+)/m)?.[1]
        || msg.match(/^Codex-Session:\s*(\S+)/m)?.[1] || '';
      const coauthor = msg.match(/^Co-Authored-By:\s*([^<\n]+)/mi)?.[1]?.trim() || '';
      return { repo, sha: c.sha, subject: msg.split('\n')[0], date: c.commit?.author?.date || '',
               author: coauthor || c.commit?.author?.name || '', link };
    }, { where: WHERE, what: 'commits of' });
    const named = await window.GH.readEach(hits.filter((h) => h.link), async (h) => {
      h.session = (await sessionsById({ id: h.link, registry, token }))[0] || null;
    }, { where: WHERE, what: 'session of', id: () => 'the list of sessions' });
    for (const h of hits) h.sessionUnread = !!h.link && h.session === undefined;
    return { hits, unread: [...unread, ...named.unread] };
  }

  // The reach summary, or null where the crawl has not written one.
  const sessionReach = (cache, reg) => keep(cache.reach, 'Search reads the months its sessions began in', () => jsonOf(reg, window.SessionIndex.REACH.PATH));

  async function sessions({ q, registry, token, onProgress, includeIds = [], summaries = true, older = false, recent = 0, hidden = [] } = {}) {
    const { cache, reg } = await sessionRows(registry, token);
    const X = window.SessionIndex;
    // THE ROWS A QUERY RUNS OVER. The cache keeps the newest ROW_CAP sessions,
    // and its rows do not carry the follow-up's title, topics and summary
    // (RepoSessionsCache.withTopics says why they are joined, not folded in).
    // So the rollup is read beside the cache, once, and does two jobs: it
    // joins those three onto the cached rows, and for a session the cache has
    // dropped it supplies a LIGHT ROW (id, day, title, topics, summary), which
    // is enough to match on, to name the hit, and to open its record. Measured
    // 2026-11-16: 400 cached rows back to 2026-10-17, 916 rollup entries, and
    // 565 of the 616 indexed sessions outside the cache have one.
    // `summaries: false` declines the rollup join. Indexed hits outside the
    // summaries still carry an identity-only row for the Activity pane.
    // Asked for together: neither needs the other's answer.
    const [rows, reach] = await Promise.all([summaries ? joinedRows(cache, registry, token) : cache.rows, X ? sessionReach(cache, reg) : null]);
    // THE MONTHS THERE ARE, from the reach summary (SessionIndex.REACH) when
    // the crawl has written one. A shard holds the talk of its month
    // (kits/session-index.js, "Filing by the month a turn was said"), so the
    // summary's months are the honest list, the current month included even
    // when every session talking in it began earlier. Without the summary,
    // the months the rows began in stand in, as they did before the shards
    // were filed by turn.
    const startMonths = X
      ? [...new Set([...rows, ...cache.overflow.values()].map(r => X.monthOf(r)).filter(Boolean))].sort().reverse()
      : [];
    const reachMonths = Object.keys(reach?.lanes?.sessions?.months || {}).sort().reverse();
    const everyMonth = reachMonths.length ? reachMonths : startMonths;
    // The default is the months the cached rows span, oldest cached start on,
    // since those shards are what a search has always cost; `older` reads
    // every month, which is the whole index. `recent: n` narrows the default
    // to the newest n months of talk, for a caller that would rather answer
    // fast: each month's shard is megabytes (the reach summary states each).
    const oldestCached = X ? cache.rows.map(r => X.monthOf(r)).filter(Boolean).sort()[0] || '' : '';
    const cachedMonths = everyMonth.filter(m => m >= oldestCached);
    const months = older ? everyMonth : recent > 0 ? everyMonth.slice(0, recent) : cachedMonths;
    const pending = months.filter(m => !cache.shards.has(m));
    let done = 0, next = 0;
    const tick = () => { try { onProgress?.({ done: ++done, total: pending.length }); } catch {} };
    const worker = async () => {
      while (next < pending.length) {
        const m = pending[next++];
        let flight = cache.flights.get(m);
        if (!flight) {
          flight = (async () => {
            try {
              cache.failed.delete(m);
              const shard = await window.GH.found(jsonOf(reg, X.shardPath(m)));
              if (shard && typeof shard === 'object') cache.shards.set(m, shard);
            } catch (e) {   // asked for again by the next query
              cache.failed.set(m, window.GH.why(e));
              window.__note?.(e, { where: WHERE, why: 'Search leaves out what was said in ' + m });
            }
          })().finally(() => { if (cache.flights.get(m) === flight) cache.flights.delete(m); });
          cache.flights.set(m, flight);
        }
        await flight;
        tick();
      }
    };
    await Promise.all(Array.from({ length: Math.min(SHARD_POOL, pending.length) }, worker));

    const shards = months.map(m => cache.shards.get(m)).filter(Boolean);
    const missing = months.filter(m => !cache.shards.has(m));
    const said = X ? X.search(shards, q) : new Set();
    const have = new Set(rows.map(row => row.id));
    const outside = [...said].filter(id => !have.has(id));
    const archive = outside.some(id => !cache.overflow.has(id)) ? await archivedRows(cache, registry) : new Map();
    let light = outside.map(id => cache.overflow.get(id) || archive.get(id)).filter(Boolean).map(row => ({ ...row }));
    if (summaries && window.RepoSessionsCache?.withTopics) light = window.RepoSessionsCache.withTopics(light, cache.topics.value);
    const candidates = rows.concat(light);
    const searched = new Set(rows.map(row => row.id));
    const indexedIds = new Set(shards.flatMap(shard => shard.docs || []));
    for (const id of indexedIds) searched.add(id);
    const match = window.RepoSessionsCache?.matches;
    const segsOf = window.RepoSessionsCache?.searchSegs;
    // Activity can also match joined branch metadata that is absent from the
    // session row cache. Carry those known matches for this one query, so its
    // inspection list has the same membership after a cold link or refresh.
    const included = new Set(includeIds);
    const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    const hits = [];
    for (const row of candidates) {
      const onRow = match ? match(row, q) : false;
      const onDiscussion = said.has(row.id);
      const onActivity = included.has(row.id) && !onRow && !onDiscussion;
      if (!onRow && !onDiscussion && !onActivity) continue;
      const segs = onRow && segsOf ? segsOf(row) : [];
      // The quoted segment where the ROW answered, and a plain label where
      // only the conversation did, since there is nothing to quote.
      const seg = segs.find(x => matchesEvery(x, q)) || '';
      // WHERE it matched, one entry per kind of field, each with the fragment
      // that answered. A consumer facets on `in` and quotes `text`; the
      // conversation and the pane's own join have no text to quote.
      const where = [], seen = new Set();
      for (const s of segs) {
        const cut = s.indexOf(': ');
        const label = s.slice(0, cut), text = s.slice(cut + 2), low = text.toLowerCase();
        const term = terms.find(t => low.includes(t));
        const kind = SEG_KIND[label] || 'other';
        if (!term || seen.has(kind)) continue;
        seen.add(kind);
        // A short lead: these are read in a list column, where a long run-up
        // pushes the term itself past the row's edge.
        where.push({ in: kind, label, text: clip(text, term, 16) });
      }
      if (onDiscussion) where.push({ in: 'said', label: 'conversation', text: '' });
      if (onActivity) where.push({ in: 'branch', label: 'branch', text: '' });
      hits.push({
        id: row.id, day: row.day || '', ask: row.ask || '',
        ...(row.light ? { light: true, path: row.path, sha: row.sha } : {}),
        title: window.RepoSessionsCache?.labelOf?.(row) || '',
        frag: seg ? clip(seg, firstTerm(q)) : onDiscussion ? 'said in the conversation' : onRow ? 'Session details match' : 'Activity details match',
        onRow: !!onRow, onDiscussion, onActivity,
        matchNote: onRow ? (seg ? clip(seg, firstTerm(q)) : 'Session details match') : onActivity ? 'Activity details match' : '',
        where,
        repos: [...new Set((row.repos || []).map(x => x && x.name).filter(Boolean))],
      });
    }
    hits.sort((a, b) => (b.day || '').localeCompare(a.day || ''));
    // `hidden`: the repositories the registry hides (`hidden` in its
    // .web-tools.json), or a promise of them. A session that worked in one is
    // left out, as the Sessions pane leaves it out, `?showhidden=` heeded.
    const short = (n) => String(n).split('/').pop(), names = new Set((await hidden || []).map(short));
    const veiled = window.RepoSessionsCache?.unhide?.(names) || names;
    if (veiled.size) hits.splice(0, hits.length, ...hits.filter(h => !h.repos.some(n => veiled.has(short(n)))));
    // `missing` are the months with no shard in hand, and `unread` what GitHub
    // did not give: the ones of those that are there, and the two files beside
    // the shards. `indexed` is how many shards answered.
    const unread = [...(cache.stale ? [cache.stale] : []), ...missing.filter(m => cache.failed.has(m)).map(id => ({ id, error: cache.failed.get(id) })),
      ...[['the session summaries', summaries && cache.topics.error], ['the list of months', cache.reach.error], ['the list of archived sessions', cache.archived.error]]
        .filter(([, error]) => error).map(([id, error]) => ({ id, error }))];
    const absent = missing.filter(m => !cache.failed.has(m));
    const note = [window.GH.leftOut(unread)?.text, !X ? 'The conversation index did not load: session details only' : absent.length
      ? shards.length ? absent.length + ' month' + (absent.length === 1 ? ' is' : 's are') + ' not indexed' : !unread.length && 'No conversation index yet: session details only' : '']
      .filter(Boolean).join('. ');
    // `searched` and `from` are the reach, for a consumer to state: how many
    // sessions the query ran over, and the oldest month whose conversations
    // it read. `fromAll` is the oldest month `older` would reach.
    return { hits, lightRows: light, total: hits.length, indexed: shards.length, months: months.length, missing, unread,
             note: note && note + '.', noteTip: window.GH.leftOut(unread)?.tip || '',
             searched: searched.size, from: months[months.length - 1] || '',
             fromAll: everyMonth[everyMonth.length - 1] || '', older: !!older,
             // What was loaded and what the rest would cost, from the summary:
             // { month: bytes } for every month there is, and the months read.
             read: months.slice(), bytes: Object.fromEntries(everyMonth.map(m => [m, reach?.lanes?.sessions?.months?.[m]?.bytes || 0])) };
  }

  // A row segment's label (RepoSessionsCache.searchSegs), as the kind of field
  // a reader would name: the facet a results surface offers. Anything unlisted
  // (id, day, skill, tool) is 'other'.
  const SEG_KIND = {
    title: 'title', name: 'title', summary: 'summary', topic: 'summary',
    ask: 'ask', attachment: 'ask', file: 'files', doc: 'files', guide: 'files',
    repo: 'branch', branch: 'branch', attached: 'branch',
  };

  // The follow-up's rollup. Without it the rows stand as the cache drew them.
  const sessionTopics = (cache, registry, token) => keep(cache.topics, 'Search leaves out the session summaries', async () => {
    const S = window.RepoSessionsCache;
    return S && (await S.readSlimTopics(new window.GH({ token, repo: registry, ref: S.TOPICS_REF }))).doc;
  });
  async function joinedRows(cache, registry, token) {
    const doc = await sessionTopics(cache, registry, token);
    const join = window.RepoSessionsCache?.withTopics;
    if (!doc || !join) return cache.rows;
    if (cache.joined && cache.joined.of === cache.rows) return cache.joined.rows;
    const have = new Set(cache.rows.map(r => r.id));
    const light = [];
    for (const [id, t] of Object.entries(doc.sessions || {}))
      if (t && t.day && !have.has(id)) light.push(cache.overflow.get(id) || { id, day: String(t.day), light: true });
    cache.joined = { of: cache.rows, rows: join(cache.rows, doc).concat(join(light, doc)) };
    return cache.joined.rows;
  }

  // Chat grep, over the archive's catalog layers. `repo` is the chat archive
  // (mehrlander/chat-histories); the shards load once per session through
  // chat-archive's memo and later queries match in memory.
  //
  // WHOLE-ARCHIVE BY DEFAULT, which is what makes this a search rather than
  // the pane's filter. The Chats pane pages one month at a time on purpose and
  // its box narrows only what is loaded; this reads every month the frontier
  // names, about 10 MB across 41 shards, so it is a deliberate act and the
  // caller is expected to gate it. `months` caps the walk from the newest end
  // for a caller that wants a cheaper answer.
  //
  // PROGRESS RATHER THAN A SPINNER. Forty shard reads is tens of seconds on a
  // cold pass, so `onProgress({ done, total })` fires per shard and the view
  // can say how far along it is. The crawl bars in the estate make the same
  // bargain for the same reason.
  //
  // A MISSING SHARD IS NOT AN ERROR. Most months have exactly one of the two
  // layers, and chat-archive's loadMonth throws only when BOTH are absent,
  // which for a month the frontier named means the archive is inconsistent
  // rather than that the search failed. `missing` lists those months, and with
  // them the ones that did not read, which `unread` names with the reason.
  async function chats({ q, repo, token, ref, months = 0, onProgress } = {}) {
    const A = window.chatArchive;
    if (!A) throw new Error('The chat archive kit has not loaded (kits/chat-archive.js).');
    const frontier = await A.loadFrontier({ repo, token, ref });
    const all = A.monthsDesc(frontier);
    const take = months > 0 ? all.slice(0, months) : all;
    const rowsByMonth = {};
    const missing = [], unread = [];
    let done = 0, next = 0;
    const tick = () => { try { onProgress?.({ done: ++done, total: take.length }); } catch {} };
    const worker = async () => {
      while (next < take.length) {
        const m = take[next++];
        try {
          rowsByMonth[m] = await A.loadMonth({ repo, token, ref, month: m });
          chatMonthsRead.add(repo + ':' + m);
        } catch (e) {
          missing.push(m);
          if (!e?.noShard) {
            unread.push({ id: m, error: window.GH.why(e) });
            window.__note?.(e, { where: WHERE, why: 'Search leaves out the chats of ' + m });
          }
        }
        tick();
      }
    };
    await Promise.all(Array.from({ length: Math.min(CHAT_POOL, take.length) }, worker));

    const hits = [];
    for (const m of take) {
      for (const row of rowsByMonth[m] || []) {
        if (!A.matches(row, q)) continue;
        // Which field answered, for the note line. Same precedence the segments
        // are built in (title, summary, tags), so a hit whose title matched
        // says so rather than quoting a summary that happens to repeat it.
        const seg = A.searchSegs(row).find(x => matchesEvery(x, q));
        hits.push({
          url: row.url, open: row.open, title: row.title, date: row.date,
          month: row.month, provider: row.provider, hand: row.hand,
          frag: clip(seg || row.summary || row.title, firstTerm(q)),
        });
      }
    }
    // The shards are already newest-first inside a month and `take` is
    // newest-first across months, so this is only a tiebreak for rows whose
    // dates disagree with their shard.
    hits.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    const absent = missing.filter(m => !unread.some(u => u.id === m)).sort().reverse(), left = window.GH.leftOut(unread);
    return { hits, total: hits.length, months: take.length, of: all.length, missing, unread, noteTip: left?.tip || '',
             note: [left && left.text + '.', absent.length && 'No catalog shard for ' + absent.join(', ') + '; those months were not searched.'].filter(Boolean).join(' ') };
  }

  // One segment holding every term. The per-row test is chat-archive's
  // `matches`, which joins the segments; this narrower one exists only to pick
  // WHICH segment to quote, and a segment holding all the terms is the honest
  // one to show. Nothing is quoted when the terms are spread across fields.
  function matchesEvery(text, q) {
    const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const hay = String(text || '').toLowerCase();
    return terms.every(t => hay.includes(t));
  }
  // What `clip` should centre on. It takes one needle, and a multi-term query
  // has no single one, so the first term stands in: it is the one the reader
  // typed first and the window is a courtesy rather than a claim.
  function firstTerm(q) {
    return String(q || '').trim().split(/\s+/)[0] || '';
  }

  // The index document, or null when the registry has none yet (a crawl has
  // not written it) or it cannot be read. Never throws: the callers fall back
  // to the live tree reads above.
  async function fileIndex({ registry, token }) {
    if (fileBox.registry && (fileBox.registry !== registry || fileBox.token !== token)) fileBox = {};
    Object.assign(fileBox, { registry, token });
    return keep(fileBox, 'File names are read from each repository', () => jsonOf(new window.GH({ token, repo: registry, ref: 'main' }), FILES_PATH));
  }
  // A crawl that just wrote the index hands it here, so this page sees what it
  // committed without reading it back.
  function setFileIndex(doc) { if (doc?.repos) fileBox = { value: doc }; }

  // File-name search over the index: every indexed repo, default branches, in
  // one pass with no network after the first read. `repos` narrows it (the
  // estate's visible members, so a hidden repo stays hidden). Same row shape as
  // names(), plus `folders`, the capped folders whose path matched, and `at`,
  // the index's own age for the caller to show.
  async function indexNames({ q, registry, token, repos = null, preferRepo = '', cap = 50 }) {
    const doc = await fileIndex({ registry, token });
    if (!doc || !window.FileIndex) return null;
    const keep = repos ? new Set(repos) : null;
    const scoped = keep
      ? { repos: Object.fromEntries(Object.entries(doc.repos || {}).filter(([r]) => keep.has(r))) }
      : doc;
    const res = window.FileIndex.search(scoped, q, { preferRepo, cap });
    const truncated = Object.values(scoped.repos || {}).some(e => e.truncated);
    return {
      hits: res.hits.map(h => ({ repo: h.repo, ref: '', path: h.path })),
      total: res.total, folders: res.folders, truncated, errors: [],
      at: doc.generatedAt || '', indexed: Object.keys(scoped.repos || {}),
    };
  }

  // Contents, over the content index. Like sessions(), each registry keeps
  // only its current credential's reads, so a token change cannot reuse
  // another identity's shards. `kinds` (the kit's kind ids, such as ['md'])
  // narrows the answer and reads only the shards those kinds live in; each
  // hit says its `kind`, and `coverage` is the manifest's statement of what
  // the index covers.
  const contentCaches = new Map();
  async function contents({ q, repos = [], registry, token, under = '', kinds = null } = {}) {
    // `repos: null` asks over every repo the manifest indexes.
    const CI = window.ContentIndex;
    if (!CI || !window.SessionIndex) throw new Error('The content index kit has not loaded (kits/content-index.js).');
    let cache = contentCaches.get(registry);
    if (!cache || cache.token !== token) contentCaches.set(registry, cache = { token, manifest: null, shards: new Map() });
    const reg = new window.GH({ token, repo: registry, ref: 'main' });
    if (!cache.manifest) {
      cache.manifest = reg.get(CI.MANIFEST).then(r => JSON.parse(r.text))
        .catch(e => { cache.manifest = null; if (e?.status === 404) return null; throw e; });
    }
    const man = await cache.manifest;
    if (!repos) repos = Object.keys(man?.repos || {});
    const shard = (p) => {
      if (!cache.shards.has(p)) {
        const f = textOf(reg, p).then(t => JSON.parse(t));
        f.catch(() => cache.shards.delete(p));
        cache.shards.set(p, f);
      }
      return cache.shards.get(p);
    };
    const scope = String(under || '').replace(/^\/+|\/+$/g, '');
    const inScope = (p) => !scope || p === scope || p.startsWith(scope + '/');
    const order = new Map(repos.map((r, i) => [r, i]));
    const hits = [], missing = [], unread = [];
    let pending = 0;
    await Promise.all(repos.map(async (repo) => {
      const e = man?.repos?.[repo];
      if (!e) { missing.push(repo); return; }
      try {
        const found = CI.search(await Promise.all((CI.shardsFor ? CI.shardsFor(e, kinds) : e.shards || []).map(shard)), q);
        pending += e.pending || 0;
        for (const p of found) {
          const kind = CI.kindOf ? CI.kindOf(p) : '';
          if (inScope(p) && (!kinds?.length || kinds.includes(kind))) hits.push({ repo, ref: '', path: p, kind });
        }
      } catch (e) {
        unread.push({ id: repo, error: window.GH.why(e) });
        window.__note?.(e, { where: WHERE, why: 'Search leaves out the words of ' + repo });
      }
    }));
    hits.sort((a, b) => order.get(a.repo) - order.get(b.repo) || a.path.localeCompare(b.path));
    missing.sort((a, b) => order.get(a) - order.get(b));
    // `indexed` says whether a manifest exists at all, `missing` the repos it
    // does not hold, and `unread` those whose shards did not read.
    return { hits, total: hits.length, indexed: !!man, missing, unread, pending, at: man?.generatedAt || '', coverage: man?.coverage || null };
  }
  // ── Files: the Names and Contents lanes as one call ─────────────────────
  // The floor panel's Search page (fab.js) asks the same
  // two questions of a file corpus, so the choice between readings and the
  // words that say what an answer could not cover live here once.
  //
  //   names      every repo at its default branch is one read of the file
  //              index (indexNames); a single repo, a ref or a folder scope,
  //              or a registry with no index yet, is a live tree read (names).
  //   contents   the content index (contents). The caller loads
  //              kits/session-index.js and kits/content-index.js first, as
  //              contents() needs them.
  //
  // `repo` is a single chosen repo, `repos` the estate's list it narrows
  // (null: every repo the index holds, for a page with no estate list);
  // `note` is the one line the caller shows above the hits, '' when the
  // answer covers everything it was asked over.
  async function files({ mode = 'names', q, repo = '', repos = [], ref = '', under = '', registry, token, cap = 50, kinds = null } = {}) {
    const list = repo ? [repo] : repos;
    const short = (r) => String(r || '').split('/')[1] || r;
    // The lanes are reached through the exported object, so a lane replaced
    // there (a test's stub) is the one this call asks.
    const ES = window.EstateSearch;
    if (mode === 'contents') {
      const res = await ES.contents({ q, repos: list, registry, token, under, kinds });
      const SKIP = window.ContentIndex.SKIP || {};
      const unbuilt = res.missing.filter(r => !SKIP[r]);
      const left = window.GH.leftOut(res.unread, 'index');
      const note = !res.indexed ? 'No contents index yet. The hourly crawl builds it.'
        : left ? left.text + '.'
        : unbuilt.length ? 'Not indexed yet: ' + unbuilt.map(short).join(', ') + '.'
        : res.pending ? 'Index still filling: ' + res.pending.toLocaleString() + ' files to read.'
        : repo && SKIP[repo] ? short(repo) + ' is left out of the contents index.' : '';
      return { ...res, truncated: false, errors: [], note, noteTip: left?.tip || '' };
    }
    const estateWide = !repo && !ref && !under;
    const res = (estateWide && await ES.indexNames({ q, registry, token, repos: list, cap }))
      || await ES.names({ q, repos: (list || []).map(r => ({ repo: r, ref })), token, cap, under });
    return { ...res, note: [res.errors.length && 'Some trees could not be read: ' + res.errors.join('; '),
                            res.truncated && 'GitHub truncated a tree; deep paths may be missing.'].filter(Boolean).join(' ') };
  }

  // One hit's quoted line: the file at its default branch, clipped around the
  // query's first term.
  async function snippet({ repo, path, q, token }) {
    const gh = new window.GH({ token, repo });
    gh.ref = '';
    return clip((await gh.get(path)).text, firstTerm(q).replace(/["'\u2018\u2019\u201c\u201d]/g, ''), 12);
  }

  // ── House policies: the entries of the hub's docs/house-policies.md ───────
  // One read per page, for the finder's Policies section. Only the headings
  // are parsed, `### Title · \`h:name\`` under a `## Group`, which is the same
  // heading grammar node/build/policy-skills.mjs and the Map's Policy tab
  // read; the body stays theirs. Null when the file cannot be read.
  const POLICIES_PATH = 'docs/house-policies.md';
  let policyBox = {};
  function policyHeadings(text) {
    const out = [];
    let group = '';
    for (const line of String(text || '').split('\n')) {
      if (line.startsWith('## ')) { group = line.slice(3).trim(); continue; }
      if (!line.startsWith('### ')) continue;
      const [title, ...rest] = line.slice(4).split(' · ');
      const names = [...rest.join(' ').matchAll(/`h:([^`]+)`/g)].map(m => m[1]);
      if (names.length) out.push({ id: names[0], names, title: title.trim(), group });
    }
    return out;
  }
  const policies = ({ hub, ref = 'main', token } = {}) => keep(policyBox, 'The finder names no house policies',
    async () => policyHeadings((await new window.GH({ token, repo: hub, ref }).get(POLICIES_PATH)).text));

  // Forget everything fetched, so the next search reads fresh.
  function reset() {
    fileBox = {};
    policyBox = {};
    contentCaches.clear();
    for (const k of Object.keys(trees)) delete trees[k];
    for (const k of Object.keys(treeFailedAt)) delete treeFailedAt[k];
    sessionCache = null;
    sessionCaches.clear();
    readAnew = true;
    // The chat shards never change once committed: chat-archive keeps them, and
    // forgets its failures.
    chatMonthsRead.clear();
    window.chatArchive?.forget?.();
    clearedAt = Date.now();
  }

  function stats() {
    return {
      trees: Object.keys(trees).length,
      fileIndex: !!fileBox.value,
      fileIndexError: fileBox.error || '',
      rows: sessionCache?.rows?.length || 0,
      shards: sessionCache?.shards.size || 0,
      chatMonths: chatMonthsRead.size,
      contentShards: [...contentCaches.values()].reduce((n, c) => n + c.shards.size, 0),
      clearedAt,
    };
  }

  window.EstateSearch = { clip, tree, names: inJob('file names', names), level, sessions: inJob('sessions', sessions), sessionsById,
    commitSessions: inJob('a commit', commitSessions), chats: inJob('chats', chats), contents: inJob('words in files', contents), files, snippet, reset, stats, TREE_RETRY_MS, fileIndex, setFileIndex, indexNames, FILES_PATH, policies, policyHeadings, POLICIES_PATH };
})();
