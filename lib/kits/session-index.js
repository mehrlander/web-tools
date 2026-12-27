// kits/session-index.js — a token index over what sessions SAID, so the
// exhaustive pass stops costing the whole store.
//
// EstateSearch.sessions greps the captured records by opening every one of
// them. Measured 2026-09-11: 372 records, 156 MB, which is a first search
// nobody pays twice on a phone. What that grep actually reads is the prose:
// every prompt and every reply, 22 MB of the 156. An index over those 22 MB is
// 3.3 MB on disk and 0.96 MB over the wire, so the same question is answered
// from a file smaller than the sessions cache beside it.
//
// WHAT IT IS. One shard per month of talk, inverted INSIDE the shard: a term
// maps to the positions of the sessions that said it that month,
// delta-encoded (see "Filing by the month a turn was said" below). Nothing is
// inverted at load time and no global dictionary exists, which is what keeps
// both halves cheap:
//
//   loading      read and JSON.parse, and that is all of it. Measured over the
//                real shards: 89 ms and 20 MB of heap for the whole store. An
//                earlier shape stored a forward index and inverted it in the
//                browser, which cost 166 ms and 49 MB for the same answer.
//   a crawl      rewrites one month. The newest shard is 0.88 MB, against the
//                3.3 MB a single global index would rewrite every pass.
//   doc ids      are the session's own short id, carried in `docs`, so a shard
//                can be replaced without touching any other shard and nothing
//                renumbers when a record lands.
//
// WHAT IT ANSWERS, and the two rules that make the answer EXACT. Both were
// found by measuring against a full text scan over the real store, and both
// were wrong in the first draft.
//
//   1. A QUERY ALWAYS SCANS THE DICTIONARY for its term as a substring. It
//      must never stop at an exact term that happens to exist: `search.js` is
//      a term, and stopping there returned 1 session where the text scan finds
//      12, because it skipped `lib/kits/estate-search.js`. Whole-token
//      matching alone is worse still (`gzip` found 17 against 34).
//   2. THE TOKENIZER KEEPS COMPOUNDS AND THEIR PARTS. `estate-search.js` is
//      indexed whole AND as `estate`, `search`, `js`. Splitting alone makes
//      `search.js` unreachable, since the substring spans a token break. It
//      doubles the vocabulary and the index, from 1.8 MB to 3.3 MB, and that
//      is the whole price of paths and identifiers being findable at all.
//
// With both, the index agreed with a full text scan on every query tested:
// submittal 130, corepam 4, gzip 34, lib/kits 135, search.js 12, row_v 12.
//
// WHAT IT LOSES, and this is not fixable at this size. PHRASE ORDER: `merge
// guide` returns the 278 sessions that used both strings, where only 40 hold
// the phrase. Positions would fix it and would roughly triple the file. The
// useful queries here are rare terms (corepam 4, bakenhus 3), common-word
// pairs are broad in any index, and the pane's chips narrow what the box
// leaves. It also carries no text, so a hit has no quotable fragment; the
// consumer renders the session's own row and the record is opened to read it.
//
// The phone's reply prints, a second index with its own question, are built
// here too; their section below says why.
//
// Pure: no network, no DOM, no Alpine. The shell crawls and writes; this
// builds, merges, decodes and searches. Attaches to window.SessionIndex,
// loaded via gh.load('kits/session-index.js').
(() => {
  const SHARD_DIR = 'state/sessions-index';
  const SHARD_V = 1;

  // Two characters is the floor because a one-character token matches most of
  // the dictionary and answers nothing. The ceiling exists because the real
  // store holds a 6,526-character "term" (a base64 blob in a reply) and one
  // record like it would bloat a shard's dictionary on its own.
  //
  // 120, AND THE NUMBER WAS MEASURED RATHER THAN PICKED. At 80 the index
  // missed 3 of the 135 sessions that mention `lib/kits`, because each of
  // those three mentions it only inside a 97-character GitHub blob URL
  // (`github.com/mehrlander/web-tools/blob/claude/<branch>/lib/kits/<file>`),
  // and a run dropped for length takes every substring of itself with it. Blob
  // URLs run to 114 characters in this corpus, so the ceiling has to clear
  // them; 120 reaches all 135 and still costs only 5% more vocabulary than 80.
  const TERM_MIN = 2;
  const TERM_MAX = 120;

  // A run of word characters that MAY carry the joiners a path or an
  // identifier uses, so `lib/kits/estate-search.js` and `ROW_V` survive whole.
  // It must begin and end on a word character, which is what keeps a trailing
  // sentence period out of the term.
  const RUN = /[a-z0-9][a-z0-9_.\-/]*[a-z0-9]/g;
  const JOINER = /[_.\-/]+/;

  // A RUN PAST THE CEILING IS CUT, NOT DROPPED, and this is the difference
  // between an index that under-returns and one that does not. A run dropped
  // for length takes every substring of itself with it: measured over 600
  // random queries drawn from the corpus, 12 came back short, and every one
  // was a substring living only inside an over-long run (`lob/c`, inside
  // `blob/claude/…`). Overlapping windows at half the ceiling mean any
  // substring up to 60 characters still lands wholly inside one window, which
  // covers everything a person types.
  //
  // It is nearly free. Of 3,115,164 runs in the real store, 1,014 are over the
  // ceiling (0.033%), and windowing them adds 2,116 terms and 2,198 postings,
  // under half a percent of either.
  const WINDOW_STEP = TERM_MAX / 2;
  function windowsOf(run) {
    const out = [];
    for (let i = 0; i < run.length - WINDOW_STEP; i += WINDOW_STEP) {
      out.push(run.slice(i, i + TERM_MAX));
    }
    return out;
  }

  const keep = (w) => w.length >= TERM_MIN && w.length <= TERM_MAX;

  // A QUERY HAS TO BE NORMALIZED THE WAY A RUN IS, or it cannot match at all.
  // RUN begins and ends on a word character, so no stored term starts with a
  // dot or a slash, and `.claude/uploads` typed as-is found 4 sessions where a
  // text scan finds 39. Trimming the joiners off each end is the same rule
  // applied to the other side. It WIDENS two cases and narrows none: `.js`
  // searches as `js`, so it matches any term holding those letters rather than
  // only an extension. Over-returning is the safe direction for a filter; a
  // silent miss is not.
  const EDGE = /^[_.\-/]+|[_.\-/]+$/g;
  const normalize = (term) => String(term || '').toLowerCase().replace(EDGE, '');
  // A query's terms. It parts wherever a run would, so '#1234', '(gzip)' and a
  // pasted address find what they name.
  const queryTerms = (q) => [...new Set(String(q || '').toLowerCase().split(/[^\p{L}\p{M}\p{N}_.\-/]+/u).map(normalize).filter(Boolean))];

  /**
   * Every term in a piece of text, as a Set. Compounds are kept whole AND
   * split, which rule 2 above is the argument for.
   */
  function tokens(text) {
    const out = new Set();
    for (const run of String(text || '').toLowerCase().match(RUN) || []) {
      if (keep(run)) out.add(run);
      else if (run.length > TERM_MAX) for (const w of windowsOf(run)) out.add(w);
      if (!JOINER.test(run)) continue;
      for (const part of run.split(JOINER)) if (keep(part)) out.add(part);
    }
    return out;
  }

  // Prompts the harness wrote, which no session said. session-render's find
  // skips the same ones (FIND_TECHNICAL), so a session listed here has a
  // passage to show there.
  const TECHNICAL = new Set(['guardian_review', 'subagent', 'system', 'developer', 'harness']);

  // The opening ask, unless a kept prompt has the same text. The two agree on
  // every record that keeps its prompts, so filing both counts the words twice.
  const askBeyond = (r, prompts) => {
    const ask = r.opening_ask || '';
    return prompts.some(p => p?.text === ask) ? '' : ask;
  };

  // Search indexes conversation prose. Technical child inputs can quote a
  // parent's entire history; keep those inputs in the record without treating
  // the copied history as another conversation that said the same thing.
  function docText(record) {
    const r = record || {};
    const child = /^local-conversation\/\d+$/.test(r.format || '')
      && ['guardian_review', 'subagent'].includes(r.kind);
    const prompts = child ? [] : (r.prompts || []).filter(p => !TECHNICAL.has(p?.origin?.kind || p?.origin));
    return [child ? '' : askBeyond(r, prompts),
            ...prompts.map(p => p && p.text),
            ...(r.replies || []).map(p => p && p.text)]
      .filter(Boolean).join('\n');
  }

  // The month a session STARTED, read off the same day the store's path is
  // built from. Rows carry it, and a reader without the reach summary below
  // falls back on it to guess which months exist.
  function monthOf(row) {
    const day = String((row && (row.day || row.started)) || '');
    return day.slice(0, 7);
  }
  const shardPath = (month) => SHARD_DIR + '/' + month + '.json';

  // ── Filing by the month a turn was said ────────────────────────────────────
  //
  // A SHARD HOLDS WHAT WAS SAID THAT MONTH, not the sessions that began in it.
  // Filed by start month, a standing session that ran from November into
  // December kept all its December talk in the November shard, so "the newest
  // month" missed the newest talk. Each prompt and reply is filed under the
  // month of its own `at` stamp (UTC, as stored); one session therefore
  // appears in every month it spoke. A turn without a stamp, and the opening
  // ask, fall back to the month of the session's first stamped prompt, then
  // to the start month the caller passes.
  //
  // EXACTNESS HOLDS ACROSS THE SPLIT. A query is an AND of terms, each the
  // union over the shards loaded (hitsFor), so with every month loaded a
  // session that said one term in November and the other in December still
  // matches, exactly as the whole-session text scan does. With fewer months
  // loaded the answer is exact for the talk in those months, which is what
  // the reach chip states.
  const TURN_V = 2;
  const monthAt = (t) => { const at = String((t && t.at) || ''); return /^\d{4}-\d{2}/.test(at) ? at.slice(0, 7) : ''; };
  const wordsIn = (text) => (String(text || '').match(/\S+/g) || []).length;

  /**
   * { month: { text, prompts, replies, words } } for one record, with the same
   * inclusion rules as docText, so the months' texts joined are docText's.
   */
  function turnsByMonth(record, fallback = '') {
    const r = record || {};
    const child = /^local-conversation\/\d+$/.test(r.format || '')
      && ['guardian_review', 'subagent'].includes(r.kind);
    const prompts = child ? [] : (r.prompts || []).filter(p => p && !TECHNICAL.has(p?.origin?.kind || p?.origin));
    const first = prompts.map(monthAt).find(Boolean) || (r.replies || []).map(monthAt).find(Boolean) || fallback;
    const out = {};
    const add = (month, text, kind) => {
      if (!text || !month) return;
      const e = out[month] ||= { parts: [], prompts: 0, replies: 0, words: 0 };
      e.parts.push(text); e.words += wordsIn(text);
      if (kind) e[kind]++;
    };
    if (!child) add(first, askBeyond(r, prompts), '');
    for (const p of prompts) add(monthAt(p) || first, p.text, 'prompts');
    for (const p of r.replies || []) if (p) add(monthAt(p) || first, p.text, 'replies');
    for (const e of Object.values(out)) { e.text = e.parts.join('\n'); delete e.parts; }
    return out;
  }

  /**
   * What a crawl files for one record: { month: { terms, n } }, where `n` is
   * [prompts, replies, words] said that month. The shard stores `n` beside
   * its doc so the reach summary can count a month without the records.
   */
  function fileByMonth(record, fallback = '') {
    const out = {};
    for (const [m, e] of Object.entries(turnsByMonth(record, fallback))) {
      out[m] = { terms: tokens(e.text), n: [e.prompts, e.replies, e.words] };
    }
    return out;
  }

  // ── The encoding ───────────────────────────────────────────────────────────
  // A posting list is ascending positions into `docs`, stored as differences.
  // Positions are small and a term's sessions cluster, so the differences are
  // mostly 1 and gzip has almost nothing left to do afterwards.
  function encode(list) {
    const out = [];
    let prev = 0;
    for (const n of list) { out.push(n - prev); prev = n; }
    return out;
  }
  function decode(deltas, into) {
    let cur = 0;
    for (const d of deltas || []) { cur += d; into(cur); }
  }

  /**
   * A shard from { <session id>: <Set or Array of terms> }, and optionally
   * { <session id>: [prompts, replies, words] }. With counts the shard is a
   * session shard filed by turn month (TURN_V) and carries `n` parallel to
   * `docs`; without them it is the plain encoding the content index shares.
   *
   * Ids are sorted so the file is byte-deterministic: the commit hook's whole
   * refresh model rests on a generator producing identical bytes from identical
   * input, and an order that fell out of insertion would diff on nothing.
   */
  function buildShard(byId, counts = null) {
    const docs = Object.keys(byId || {}).sort();
    const at = new Map(docs.map((id, i) => [id, i]));
    const post = new Map();
    for (const id of docs) {
      for (const term of byId[id] || []) {
        let list = post.get(term);
        if (!list) post.set(term, list = []);
        list.push(at.get(id));
      }
    }
    const out = {};
    for (const term of [...post.keys()].sort()) out[term] = encode(post.get(term));
    return counts
      ? { v: TURN_V, docs, n: docs.map(id => (counts[id] || [0, 0, 0]).slice(0, 3)), post: out }
      : { v: SHARD_V, docs, post: out };
  }

  /**
   * A shard back to { <session id>: Set of terms }. The crawl needs this: it
   * fetches only the records whose blob sha moved, so rewriting a month means
   * replacing those entries and keeping every other one, and the only place
   * the others exist is the shard itself.
   */
  function readShard(shard) {
    const byId = {};
    const docs = (shard && shard.docs) || [];
    for (const id of docs) byId[id] = new Set();
    for (const [term, deltas] of Object.entries((shard && shard.post) || {})) {
      decode(deltas, (i) => { const id = docs[i]; if (id) byId[id].add(term); });
    }
    return byId;
  }
  /** A session shard's counts, { <session id>: [prompts, replies, words] }; zeros for a shard without them. */
  function readCounts(shard) {
    const out = {};
    ((shard && shard.docs) || []).forEach((id, i) => { out[id] = (shard.n && shard.n[i]) || [0, 0, 0]; });
    return out;
  }

  /**
   * The next shard: what it held, with `changed` replacing those entries, and
   * anything outside `keepIds` dropped. `changedCounts` replaces the counts of
   * the same entries; when given, the result is a session shard (TURN_V).
   *
   * `keepIds` is the caller's list of what stays; the sessions crawl keeps an
   * archived session on it (kits/sessions-crawl.js, keptIds). Pass null to keep
   * every prior entry, which is what an incomplete pass wants: the
   * crawl caps how many records it reads, so a month it has not finished
   * reading must not lose the entries it already had.
   */
  function mergeShard(prev, changed, keepIds, changedCounts = null) {
    const byId = readShard(prev);
    const counts = changedCounts ? readCounts(prev) : null;
    for (const [id, terms] of Object.entries(changed || {})) byId[id] = terms;
    if (counts) Object.assign(counts, changedCounts);
    if (keepIds) {
      const keepSet = keepIds instanceof Set ? keepIds : new Set(keepIds);
      for (const id of Object.keys(byId)) if (!keepSet.has(id)) delete byId[id];
    }
    return buildShard(byId, counts);
  }

  // A shard as it is committed: compact JSON. Pretty-printed, a posting list of
  // ones spends a line per delta, and the session shards were 2.3 times their
  // compact size on disk (7.7 MB against 3.4 MB for 2026-11, measured
  // 2026-12-12). A caller's save writes a string as given.
  const shardText = (shard) => JSON.stringify(shard);

  // Substance, for the crawl's no-op gate. The shard IS its content, so this is
  // the whole thing minus nothing; it exists so a caller reads one name rather
  // than deep-comparing by hand.
  function shardChanged(a, b) {
    return JSON.stringify(a || null) !== JSON.stringify(b || null);
  }

  // ── Searching ──────────────────────────────────────────────────────────────
  // `terms` is cached per shard object, because the scan below walks it on
  // every keystroke and Object.keys over 27,000 entries is the one cost that
  // would otherwise repeat. Keyed on the shard object itself, so a replaced
  // shard drops its list with it.
  const TERMS = new WeakMap();
  function terms(shard) {
    let list = TERMS.get(shard);
    if (!list) TERMS.set(shard, list = Object.keys((shard && shard.post) || {}));
    return list;
  }

  /**
   * The sessions matching one term, as a Set of ids.
   *
   * IT SCANS, ALWAYS, and rule 1 above is why: an exact hit on `search.js` is
   * not the answer, it is one twelfth of it. The exact term is found by the
   * scan like any other, so there is no fast path to take and no second
   * behaviour to keep straight.
   */
  function hitsFor(shards, term) {
    const out = new Set();
    const needle = normalize(term);
    if (!needle) return out;
    for (const shard of shards || []) {
      const docs = (shard && shard.docs) || [];
      for (const w of terms(shard)) {
        if (!w.includes(needle)) continue;
        decode(shard.post[w], (i) => { const id = docs[i]; if (id) out.add(id); });
      }
    }
    return out;
  }

  /**
   * Every term present, as a Set of session ids. AND across terms, which is
   * what a person types: "merge guide" means both words are about this
   * session, not that the phrase appears in it (see the note on phrase order
   * in the header).
   */
  function search(shards, query) {
    let acc = null;
    for (const w of queryTerms(query)) {
      const hits = hitsFor(shards, w);
      if (!hits.size) return new Set();
      acc = acc === null ? hits : new Set([...acc].filter(id => hits.has(id)));
      if (!acc.size) return acc;
    }
    return acc || new Set();
  }

  // ── The phone's reply prints: state/reply-prints.json ──────────────────────
  //
  // A SECOND INDEX OVER WHAT SESSIONS SAID, for the one question the token
  // index above cannot answer: which session wrote this copied reply. That
  // index keeps no word order, so a reply's vocabulary matches several
  // sessions; measured over October's 108 records, a whole copied reply
  // narrowed to its own session alone 51% of the time. lib/ops/session-menu.js
  // is the reader, off the double back tap in the Claude app, and it repeats
  // the hashing below character for character, since an op loads nothing;
  // node/test/ops.test.mjs runs the op against a file built here, so the two
  // copies cannot drift without a failure.
  //
  // WINNOWING, TUNED ON THE STORE. Every run of K words is hashed, and the
  // smallest hash in each window of W runs is kept (Schleimer, Wilkerson and
  // Aiken 2003), so any shared passage of K + W - 1 words shares a print
  // wherever the selection starts. Two additions, each measured: a reply's
  // first and last runs are always kept, and a reply of SHORT runs or fewer
  // keeps every run. Over 9,000 sampled copies of the newest 16 sessions
  // (whole replies, selections of 8 to 50 words, Markdown stripped, 5% and
  // 15% of words edited, unrelated words around a selection) the reader found
  // the right session for all but 11, all in the 8-word and 15%-edit cases;
  // without the two additions it missed 26.
  //
  // SCOPED TO THE MENU'S RECENT SESSIONS, which is what keeps it small enough
  // to fetch on a tap: about 200 KB gzipped for 16 sessions, where the whole
  // store at the same settings is 6.2 MB. The scope is the `recent` list of
  // state/session-menu.json, so a match always has a menu entry to draw.
  // Windows are taken over the full 32-bit hashes and the kept ones are cut to
  // BITS: 24 lost nothing against 32 on the same sample.
  //
  // THE FILE IS ONE STRING. Prints are sorted, stored as varint gaps, each
  // followed by its sessions as varint(position * 2 + more), and base64'd
  // through gh-api.js's codec, which every caller of this kit has booted.
  // `docs` is newest first, so a lower position is a more recent session and
  // settles a tie.
  const PRINTS = { PATH: 'state/reply-prints.json', V: 1, K: 4, W: 3, BITS: 24, SHORT: 12 };

  // Lowercased letters and digits, with a Markdown link's address dropped, so
  // punctuation, emphasis and quote styles never decide a match.
  function printWords(text) {
    return String(text || '').replace(/\]\([^)\s]*\)/g, ']').toLowerCase().match(/[a-z0-9]+/g) || [];
  }
  // One 32-bit hash per run of K words: FNV-1a per word, the K combined, then
  // the murmur3 finalizer so a window's minimum is not biased by the combination.
  // A print is a run's hash cut to BITS.
  const cutPrint = (h) => h >>> (32 - PRINTS.BITS);
  // FNV-1a over a string's characters, unsigned.
  const wordHash = (w) => {
    let h = 0x811c9dc5;
    for (let i = 0; i < w.length; i++) { h ^= w.charCodeAt(i); h = Math.imul(h, 0x01000193); }
    return h >>> 0;
  };
  function printRuns(words) {
    const wh = words.map(wordHash);
    const out = [];
    for (let i = 0; i + PRINTS.K <= wh.length; i++) {
      let h = 0;
      for (let j = 0; j < PRINTS.K; j++) h = (Math.imul(h, 0x9e3779b1) + wh[i + j]) >>> 0;
      h ^= h >>> 16; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
      out.push(h >>> 0);
    }
    return out;
  }

  /** A record's prints, as a Set: every reply's winnowed runs, plus the two additions. */
  function printsOf(record) {
    const out = new Set();
    for (const reply of (record && record.replies) || []) {
      const hs = printRuns(printWords(reply && reply.text));
      if (!hs.length) continue;
      if (hs.length <= PRINTS.SHORT) { for (const h of hs) out.add(cutPrint(h)); continue; }
      out.add(cutPrint(hs[0])); out.add(cutPrint(hs[hs.length - 1]));
      for (let i = 0; i + PRINTS.W <= hs.length; i++) {
        let m = hs[i];
        for (let j = i + 1; j < i + PRINTS.W; j++) if (hs[j] <= m) m = hs[j];
        out.add(cutPrint(m));
      }
    }
    return out;
  }

  /**
   * The file, from the session ids newest first and { id: Set of prints }.
   * An id with no prints keeps its place, so a crawl reads it as already
   * printed rather than reading its record again on every pass. An id missing
   * from `byId` is left out. Byte-deterministic for the same input.
   */
  function buildPrints(order, byId) {
    const docs = (order || []).filter(id => byId[id]);
    const owners = new Map();
    docs.forEach((id, d) => { for (const h of byId[id]) { const l = owners.get(h); if (l) l.push(d); else owners.set(h, [d]); } });
    const bytes = [];
    const varint = (n) => { while (n >= 128) { bytes.push((n & 127) | 128); n = Math.floor(n / 128); } bytes.push(n); };
    let prev = 0;
    for (const h of [...owners.keys()].sort((a, b) => a - b)) {
      varint(h - prev); prev = h;
      const l = owners.get(h);
      l.forEach((d, i) => varint(d * 2 + (i < l.length - 1 ? 1 : 0)));
    }
    return { v: PRINTS.V, k: PRINTS.K, w: PRINTS.W, bits: PRINTS.BITS, docs, prints: window.GH.toBase64(Uint8Array.from(bytes)) };
  }

  /**
   * A file back to { id: Set of prints }, which is how a crawl keeps the
   * sessions it did not re-read. A file built with other parameters reads as
   * empty, so a change to K, W or BITS rebuilds rather than mixes.
   */
  function readPrints(doc) {
    const out = {};
    if (!doc || doc.v !== PRINTS.V || doc.k !== PRINTS.K || doc.w !== PRINTS.W || doc.bits !== PRINTS.BITS) return out;
    const docs = doc.docs || [];
    for (const id of docs) out[id] = new Set();
    const bin = window.GH.decodeBytes(doc.prints || '');
    let i = 0, h = 0;
    const varint = () => { let x = 0, m = 1, c; do { c = bin[i++]; x += (c & 127) * m; m *= 128; } while (c & 128); return x; };
    while (i < bin.length) {
      h += varint();
      let x;
      do { x = varint(); const id = docs[Math.floor(x / 2)]; if (id) out[id].add(h); } while (x & 1);
    }
    return out;
  }

  const printsChanged = (a, b) => JSON.stringify(a || null) !== JSON.stringify(b || null);

  // ── The reach summary: state/search-reach.json ─────────────────────────────
  //
  // WHAT A SEARCH WOULD LOAD, BEFORE IT LOADS IT. One small file, kept current
  // by the sessions crawl, that gives each search lane's bulk by month and the
  // bytes a reader pays to load it, so a page can draw the distribution and
  // state a load's cost without reading a shard. Shape:
  //
  //   { v, generatedAt, lanes: {
  //       sessions: { months: { 'YYYY-MM': { sessions, prompts, replies, words, bytes } } },
  //       chats:    { repo, months: { 'YYYY-MM': { chats, bytes, sha } } },
  //       contents: { repos: { 'owner/name': { files, bytes, shards } } },
  //       names:    { bytes } } }
  //
  // A month's `bytes` is the size of the file(s) a search reads for it: the
  // session shard, or a chat month's two catalog layers together. Contents has
  // no month axis, since its index holds each repo's files as they stand.
  // A lane the crawl could not read this pass keeps what the file held.
  const REACH = { PATH: 'state/search-reach.json', V: 1 };

  /** A session-lane month from its shard and the shard's committed bytes. */
  function reachMonth(shard, bytes) {
    const n = (shard && shard.n) || [];
    let prompts = 0, replies = 0, words = 0;
    for (const c of n) { prompts += c[0] || 0; replies += c[1] || 0; words += c[2] || 0; }
    return { sessions: ((shard && shard.docs) || []).length, prompts, replies, words, bytes: bytes || 0 };
  }

  /** The file, from the lanes given and what it held before; months sorted for stable bytes. */
  function buildReach(prev, lanes, nowISO) {
    const sortObj = (o) => Object.fromEntries(Object.keys(o || {}).sort().map(k => [k, o[k]]));
    const p = (prev && prev.v === REACH.V && prev.lanes) || {};
    const pick = (k) => lanes[k] !== undefined && lanes[k] !== null ? lanes[k] : p[k];
    const out = {};
    for (const k of ['sessions', 'chats', 'contents', 'names']) {
      const lane = pick(k);
      if (!lane) continue;
      out[k] = { ...lane };
      if (lane.months) out[k].months = sortObj(lane.months);
      if (lane.repos) out[k].repos = sortObj(lane.repos);
    }
    return { v: REACH.V, generatedAt: nowISO || '', lanes: out };
  }
  // Substance only: a pass that moved nothing but the clock does not commit.
  const reachChanged = (a, b) => JSON.stringify(a?.lanes || null) !== JSON.stringify(b?.lanes || null) || a?.v !== b?.v;

  window.SessionIndex = {
    SHARD_DIR, SHARD_V, TURN_V, TERM_MIN, TERM_MAX,
    tokens, wordHash, docText, TECHNICAL, monthOf, shardPath, normalize, queryTerms, windowsOf,
    monthAt, turnsByMonth, fileByMonth,
    encode, decode, buildShard, readShard, readCounts, mergeShard, shardChanged, shardText,
    REACH, reachMonth, buildReach, reachChanged,
    terms, hitsFor, search,
    PRINTS, printWords, printRuns, cutPrint, printsOf, buildPrints, readPrints, printsChanged,
  };
})();
