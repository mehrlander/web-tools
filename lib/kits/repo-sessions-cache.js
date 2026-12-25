// Sessions aggregate for the web-tools ecosystem. The private registry holds one
// JSON record per Claude Code session under `sessions/YYYY/MM/`, written by the
// Stop hook while the session runs (web-tools-private/sessions/README.md). This
// folds them into one small cache file (state/sessions.json) that the estate's
// Sessions view renders.
//
// It exists for the same reason state/activity.json does, only more sharply. The
// store is 4.6 MB across 40 records and grows by about six records a day, and a
// single record runs to half a megabyte because it carries every tool call. No
// view can read that on open. Measured on the first live crawl (2026-08-05, 42
// records): the whole cache is 135 KB, about 1 KB a row, so it is smaller than
// the largest single record and 34x smaller than the store. The full record is
// fetched only when a reader opens one.
//
// The crawl is incremental in a way the config and activity crawls cannot be: a
// published record is addressed by a git blob sha, so a crawl re-summarizes only
// the records whose sha moved. In steady state that is the day's handful plus the
// live session's own record, which rewrites on every Stop.
//
// Three rollups ride the cache, all folded from the rows so a reader pays for
// none: `attention` (the busiest files across sessions, the Sessions pane's
// panel), `docAttention` (the same fold over the docs/ slice, which the Map
// view's Docs tab renders as each document's readership), and
// `startupAttention` (what was in context before the conversation began,
// which is presence rather than access and is folded separately for that
// reason: the two must never be summed).
//
// The fold takes a SECOND input beside the records: a dated export of the
// claude.ai/code sidebar, which is the only place a session's real title exists
// in a form the estate can read. See "The real title, joined from a dated
// export" below, and web-tools-private sessions/README.md for why a record can
// never carry one itself.
//
// Pure builders live here so they can be unit-tested; the network crawl and the
// throttle that drive them live in the app (refreshSessionsCache),
// exactly as repo-activity-cache.js splits pure fold from shell crawl. Attaches
// to window.RepoSessionsCache, loaded via gh.load('kits/repo-sessions-cache.js').
(() => {
  const CACHE_PATH = 'state/sessions.json';
  const ROW_CAP = 400;      // summary rows kept, newest first
  const TOOLS_KEPT = 6;     // busiest tools named per row
  const FILES_KEPT = 8;     // busiest files named per row
  const ASK_CHARS = 240;
  // The closing reply is carried WHOLE. It was capped at 600, and the cap was
  // wrong for the one turn the card is opened for: a reader asking how a
  // session ended wants the answer, not its first paragraph.
  //
  // Whole is safe because the RECORD already bounds it. The recorder caps
  // prose at 8 KB a turn, and measured over the 233 replies on file
  // 2026-08-27 the longest is 7,453 characters with nine over 5,000 and none
  // over 10,000. Median 746, which is why the 600 cap was cutting half of them
  // by a sentence or two and buying almost nothing. Carrying every one whole
  // costs 231 KB across the store.
  // The summarizer's own version, carried on every row. A crawl refetches a
  // record whose row was built by an older summarizer, so adding a field here
  // heals the cache on the next pass instead of leaving the new field empty for
  // every record whose blob sha never moves again. Bump it when summarize()
  // starts reading something it did not read before.
  //
  // 5, NOT 4, and the reason is worth keeping. Two branches added fields at the
  // same time (docShell on one, reply on the other) and each bumped 3 to 4, so
  // the merge produced one summarizer reading both and a version that only says
  // ONE of them was added. A row is stale against a new field and its record's
  // sha will never move again to say so, which makes this number the only
  // signal there is; two independent additions sharing it defeats it silently.
  // The rule the collision teaches: on a merge, take a number NEITHER side
  // used, and never assume an identical bump on both sides is agreement.
  //
  // 6 adds `turns`. It landed before the store had finished healing to 5, so
  // the two fields arrive together on one pass rather than costing two: a
  // crawl reads SESSIONS_MAX_FETCH records and a row behind on either version
  // is refetched by the same check.
  //
  // 9 is the first bump for a CAP rather than a field: PROMPT_HEAD went from
  // 120 to 240 (see the cap notes below), so an old row's user turns are cut
  // shorter than a new one's with nothing in the text to say which. That is
  // exactly what this number is for, and the card already reports it: a row
  // behind the current version renders its `staleV` note.
  //
  // 10 adds `state`, and it is the one bump so far that a reader can SEE
  // waiting: the row draws a glyph for its closing state, so an unhealed row
  // draws an empty slot beside rows that carry one, and until the pass lands
  // that reads as "this session said nothing" rather than "not summarised
  // yet". One crawl of the store settles it.
  //
  // 11 adds `states` and `statesCut`, the sequence behind that one glyph. It
  // rides in the SAME crawl as 10 if the store has not finished healing, which
  // is why the two are one pass apart rather than one release apart: a row
  // behind on either version is refetched by the same check.
  //
  // 12 adds `gap` to each state, the prompts between it and the one before.
  // Same pass again: nothing has crawled since 10, so a store healing now
  // picks up all three at once.
  //
  // 13 widens `startup` from `[path, basis]` to
  // `[path, basis, via, delivered, sent]`, which is what lets
  // the startup helpers answer whether session start delivered what it was
  // built to deliver. The unhealed case is visible and honest rather than
  // wrong: a row at 12 carries no `via`, so it counts toward the sessions
  // scanned and contributes no document, and the fold reports both numbers.
  //
  // 14 adds `startupCut`, from record schema 7, and it is the sharpest of the
  // set: every field above reports what the injector SUPPLIED, and this reports
  // whether the session got it. Same pass as 13 for a store healing now.
  //
  // 15 adds `skillCalls`, the one channel above that is not a file. Every field
  // to here counts a document being OPENED, and a skill is not opened: the
  // harness loads its body on invocation, leaving no entry in `files` at all.
  // Reading a skill's readership out of `files` therefore measures sessions
  // that EDITED it, which is the wrong number wearing the right label: measured
  // 2026-08-30, html-style's SKILL.md showed one session and zero reads,
  // while the skill had actually fired in four. Invocation is recorded, just
  // somewhere else, so this reads it from there. No record is re-instrumented
  // and nothing is captured that was not already stored.
  // 16: a docs path cut by the pre-schema-5 arg cap is dropped (shellDocsOf).
  // 17 adds `at`, the turn's instant, carried whole by fullTurns below.
  // 18 adds `attached` (record schema 8), the container's repo list beside the
  // transcript's. Bumped rather than left, per the rule below: a row built by an
  // older summarizer will never see its record's sha move again, so the version
  // is the only thing that can heal it. It is 18 and not 17 because two
  // branches spent 17 at once, on `at` and on `attached`; a row cached by
  // either one is missing the other's field, and only a number past both
  // invalidates it.
  //
  // 19 adds `agents`, the fan-out weight, and is 19 for the reason 18 was 18: a
  // THIRD branch also spent 17, on this field, so a row cached by any of the
  // three is missing the other two's. It reads schema 8's `agents_total` where
  // there is one and falls back to the `tools` tally, which is present from
  // schema 4: the accurate field answers on 1 of the store's 341 records and
  // the tally on 30, so the union is the only reading that is both precise and
  // present. A row that says nothing and a row that says none are the same
  // pixel, which is the mistake bump 10 was already written about.
  //
  // 20 adds `agentCalls` and `agentsRefused`, which 19 needed and did not have.
  // 19 shipped only on an unmerged branch, so no row on main carries it, but a
  // preview link crawls like any other reader and a browser can hold one.
  //
  // 21 adds `attachments` and CHANGES `ask`, which is why it is a bump rather
  // than a display fix. See askParts below: an ask that opened with attached
  // files spent the whole ASK_CHARS budget on machine-written upload paths, so
  // the rows that need healing are ones whose `ask` is already wrong, and only
  // a re-summarize can put the question in it.
  //
  // 22 adds `beats`, the minute offsets of every user turn from the row's own
  // `started`. It is the first bump made FOR A DRAWING rather than for a fact:
  // the Activity list draws a rail per session across a shared span, and until
  // now the row could say only how long a session ran.
  //
  // An unhealed row is MARKED rather than left blank. A row at 21 still knows
  // when it ran, so the list draws its extent and dashes it: an empty rail
  // among full ones reads as "this session said nothing", where a dashed one
  // says the detail is missing and the note names the refresh that fills it.
  // Healing is four crawls at SESSIONS_MAX_FETCH records apiece.
  //
  // It is ONE field where the draft carried two. A companion `stateBeats` was
  // written, measured and cut before any of this shipped; beatsOf below records
  // the measurement, since the argument for it is good and the numbers are what
  // defeat it.
  //
  // 23 carries each repo's position against main, `base`, `behind_main` and
  // `ahead_base` (record schema 13, 2026-09-29), which the scope strip's tip
  // reads. Records before 13 gain nothing from the refetch; the rows the bump
  // heals are the ones a summarizer at 22 built from a schema-13 record,
  // dropping the keys, after which the record's sha may never move again.
  //
  // 24 reads `pushed` (record schema 15, 2026-10-12) into `branches`, so a row
  // names every branch its session pushed rather than one per checkout.
  //
  // 26 adds `launched`, set on a session another Claude session started
  // (launchedBy). The rows on screen heal first, since a crawl reads the
  // newest stale records first: four passes for the 400 rows the cache keeps.
  //
  // 27 CHANGES what `state` and `states` mean rather than adding a field.
  // kits/closing-state.js reads ⚪ as `standby` and ⚫ as `clean` from
  // 2026-11-25, so a row built at 26 holds `clean` for a ⚪ and `done` for a ⚫.
  // Left alone, the first would draw ⚫ and the second no state at all.
  //
  // 28 adds `spawned`, the sessions this one started with create_session (see
  // spawnedOf), so a reader can walk parent to child without opening records.
  //
  // 29 carries local capture format, thread relationships and usage coverage.
  // 30 distinguishes packed call evidence from an observed empty call list.
  const ROW_V = 30;
  // Paths under any repo's docs/ directory. The docs registry's readership
  // column reads these, and it needs the WHOLE set rather than the busiest few:
  // a doc opened once in a session that touched forty files is exactly the
  // reading the column is counting, and `files` below would have dropped it.
  const DOC_RE = /(^|\/)docs\//;
  // Guides (pages/guides/*.html), the same uncapped treatment as docs/ and for
  // a sharper version of the same reason. A guide's authorship was derivable
  // only through its branch's open PR, which says a branch CONTAINS the file
  // rather than that anyone wrote it, and which goes dark the moment the PR
  // merges: the one guide in the estate showed no session at all, though the
  // record of the session that wrote it names the path outright. This is the
  // edge that is exact and permanent, so it is the one the row carries.
  const GUIDE_RE = /(^|\/)pages\/guides\/[^/]+\.html?$/i;

  // ── The shell channel ──────────────────────────────────────────────────────
  // A doc read with `cat`, `sed -n` or `grep` leaves no trace in `files`, which
  // the recorder builds from file-tool inputs alone. That caveat was written
  // down when the readership column shipped and left open on the grounds that
  // closing it meant new instrumentation. It does not: every record already
  // carries `calls`, and a Bash call carries the command it ran. Measured
  // 2026-08-26 over 53,270 calls in 186 records: Bash is 74% of all tool calls,
  // and counting it takes the docs registry's coverage from 19 rows of 68 to
  // 61. The column was undercounting threefold, which on a readership column
  // reads as "nobody opens this" rather than as "this instrument cannot see".
  //
  // Deliberately conservative, because a false attribution is worse here than a
  // missing one: a row that overstates its readership argues for keeping a doc
  // nobody reads. A hit counts only when the command looks like a read, the
  // path is not being written, and the checkout it belongs to is unambiguous.
  const CMD_SPLIT_RE = /[;\n]|&&|\|\||\|/;
  const READS_RE = /\b(cat|sed|head|tail|less|more|wc|grep|rg|awk|jq|diff|python3?|node|git)\b/;
  const CHECKOUT_RE = /(?:\bcd\s+|-C\s+)\/home\/user\/([A-Za-z0-9_.-]+)/g;
  const ABS_DOC_RE = /\/home\/user\/([A-Za-z0-9_.-]+)\/((?:[A-Za-z0-9_.-]+\/)*docs\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/g;
  const REL_DOC_RE = /(?:^|[\s'"=(])((?:[A-Za-z0-9_.-]+\/)*docs\/[A-Za-z0-9_./-]+\.[A-Za-z0-9]+)/g;

  function matchAll(re, s) {
    const out = []; let m;
    re.lastIndex = 0;
    while ((m = re.exec(s)) !== null) { out.push(m); if (m.index === re.lastIndex) re.lastIndex++; }
    return out;
  }

  // Docs a session read through a shell command, as {path: count}, keyed in the
  // same "<checkout>/<repo-relative>" space as `files` so the two fold together.
  //
  // A relative path (`docs/CONVERSATION.md`) names no checkout, so it is attributed
  // only when exactly one candidate exists: a checkout named in the same command
  // by `cd` or `git -C`, or failing that a session that touched exactly one repo.
  // A session spanning three checkouts and typing a bare path is dropped, which
  // is the honest answer rather than a guess spread across three registries.
  function shellDocsOf(rec) {
    const out = {};
    const repos = (rec?.repos || []).map(r => r?.name).filter(Boolean);
    for (const call of rec?.calls || []) {
      if (call?.name !== 'Bash') continue;
      const cmd = String(call.arg || '');
      if (!cmd.includes('docs/')) continue;
      // Records before schema 5 cut `arg` at 200 characters with no marker, so
      // a path the cap landed on reads as a shorter name (docs/SNAGS.m for
      // docs/SNAGS.md: three such rows in the Docs tab's unresolved strip on
      // 2026-09-03). A match that runs to the end of a capped arg is not a
      // read of that name and is dropped; the record cannot say what it was.
      const capped = !/^local-conversation\/\d+$/.test(rec.format || '')
        && (rec.schema || 0) < 5 && cmd.length === 200;
      const cut = (seg, m) => capped && cmd.endsWith(seg) && m.index + m[0].length === seg.length;
      // Checkouts the command itself names, read across the whole command: a
      // `cd` in the first segment governs the ones after it.
      const named = new Set([
        ...matchAll(CHECKOUT_RE, cmd).map(m => m[1]),
        ...matchAll(ABS_DOC_RE, cmd).map(m => m[1]),
      ]);
      const fallback = named.size ? named : new Set(repos);
      for (const seg of cmd.split(CMD_SPLIT_RE)) {
        if (!READS_RE.test(seg)) continue;
        const hits = new Set();
        for (const m of matchAll(ABS_DOC_RE, seg)) if (!cut(seg, m)) hits.add(m[1] + '/' + m[2]);
        if (fallback.size === 1) {
          const only = [...fallback][0];
          for (const m of matchAll(REL_DOC_RE, seg)) if (!cut(seg, m)) hits.add(only + '/' + m[1]);
        }
        for (const path of hits) {
          // A redirect onto the path, an in-place edit, or a delete is not a
          // read, and counting it would make writing a doc look like reading it.
          const rel = path.slice(path.indexOf('/') + 1);
          if (seg.includes('sed -i') || new RegExp('>\\s*\\S*' + rel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(seg)) continue;
          out[path] = (out[path] || 0) + 1;
        }
      }
    }
    return out;
  }

  // Same deterministic short hash as the other two caches, so all three read
  // alike and a reviewer comparing them is comparing like with like.
  function hash(value) {
    const s = value == null ? ' null' : JSON.stringify(value);
    let h = 5381;
    for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }

  // The busiest N entries of a {key: count} map, as [key, count] pairs, ties by
  // key so the output is stable across runs. Set iteration order is not a sort:
  // this store's own board generator shipped a nondeterministic artifact by
  // assuming it was, and the fix was to sort explicitly rather than to hope.
  function topN(counts, n) {
    return Object.entries(counts || {})
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]))
      .slice(0, n);
  }

  // Agent dispatches, from the record's tool tally. `Task` is the dispatch
  // tool's older name, counted as a fallback rather than as a case anyone has
  // seen: all 341 records in the store today use `Agent` and none use `Task`,
  // so the term costs nothing and stops an imported older record from reading
  // as zero, which is a row that silently hides rather than one that is wrong.
  function agentsOf(r) {
    const t = r?.tools || {};
    return (t.Agent || 0) + (t.Task || 0);
  }

  // Total accesses of a file across its kinds ({read: 2, edit: 1} -> 3).
  function fileWeight(kinds) {
    if (typeof kinds === 'number') return kinds;       // tolerate a flat count
    return Object.values(kinds || {}).reduce((a, b) => a + (b || 0), 0);
  }

  // Every docs/ path a session touched, weighted and sorted, uncapped.
  //
  // Uncapped is the whole point, and it is why this is a second slice rather
  // than a larger FILES_KEPT. `files` answers "what was this session working
  // on," which a top-N answers well and a full list would answer worse. The
  // registry column asks the opposite question, one file at a time and across
  // every session, so a top-N answers it wrong in a way nothing on screen would
  // reveal: a doc simply reads zero. The set is small enough to carry whole
  // (this repo's docs/ is 43 files, and a session opens a handful).
  function docFilesOf(files) {
    return filesMatching(files, DOC_RE);
  }

  // Every guide path a session touched. Uncapped for the same reason docFiles
  // is: `files` keeps the busiest eight, and a session that opened a guide once
  // among forty files would drop it, which reads on screen as "this session
  // wrote no guide" rather than as a truncation. The set is tiny (one flat
  // list per repo), so carrying it whole costs nothing.
  function guideFilesOf(files) {
    return filesMatching(files, GUIDE_RE);
  }

  // ── The skill channel ──────────────────────────────────────────────────────
  // Skills a session INVOKED, as {name: count}. Not a file channel: a skill's
  // body is loaded by the harness on invocation and never passes through a file
  // tool, so `files` sees a skill only when a session opened its SKILL.md to
  // edit it. Those are opposite facts and the file one is the misleading half,
  // since a skill nobody invokes and somebody edits reads as used.
  //
  // The Skill call carries `{skill}` and sometimes `{skill, args}`; older
  // records store the argument as a JSON string rather than an object, so both
  // are accepted and anything else is dropped rather than guessed at.
  //
  // A plugin skill is invoked as `portable:tasks` and the same skill locally as
  // `tasks`, one library reached two ways. The prefix is stripped so both land
  // on one row: the question is which skill fired, not which install served it.
  function skillCallsOf(rec) {
    const out = {};
    for (const call of rec?.calls || []) {
      if (call?.name !== 'Skill') continue;
      let arg = call.arg;
      if (typeof arg === 'string') { try { arg = JSON.parse(arg); } catch { continue; } }
      const name = arg && typeof arg === 'object' ? arg.skill : null;
      if (typeof name !== 'string' || !name) continue;
      const key = name.split(':').pop();
      out[key] = (out[key] || 0) + 1;
    }
    return out;
  }

  // The plugin commit of the session's last load of the default skill. The
  // harness opens each skill load with "Base directory for this skill: <dir>",
  // the record keeps that line at the head of the `injected` entry, and for the
  // plugin the directory names the commit: …/portable/<commit>/default. The
  // Sessions rows compare that commit's skills/default/ with main's, to mark a
  // session holding an older copy; skills/hooks/default-files-hint.py tells the
  // session itself at its next prompt.
  //
  // Not behind ROW_V. A live session rewrites its record at every Stop, so its
  // row picks this up on the next crawl without re-reading the store; a
  // finished session never gets it, and has no next prompt for it to matter to.
  const DEFAULT_LOAD_RE = /\/portable\/([0-9a-f]{7,40})\/default(?![\w/.-])/;
  function defaultAtOf(rec) {
    let at = '';
    for (const x of rec?.injected || []) {
      if (x?.kind !== 'skill') continue;
      const m = DEFAULT_LOAD_RE.exec(String(x.head || ''));
      if (m) at = m[1];
    }
    return at;
  }

  // [path, weight] pairs from a {path: count} map, sorted like filesMatching.
  function pairs(counts) {
    return Object.entries(counts || {})
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  }

  // A [path, weight] list plus a {path: count} map, as one sorted list. The
  // same document reached both ways counts once per access on each channel,
  // which is what `count` has always meant; `sessions`, the number the column
  // actually renders, is unaffected either way.
  function mergeCounts(list, counts) {
    const by = {};
    for (const [path, n] of list || []) by[path] = (by[path] || 0) + n;
    for (const [path, n] of Object.entries(counts || {})) by[path] = (by[path] || 0) + n;
    return pairs(by);
  }

  function filesMatching(files, re) {
    return Object.entries(files || {})
      .filter(([path]) => re.test(path))
      .map(([path, kinds]) => [path, fileWeight(kinds)])
      .sort((a, b) => (b[1] - a[1]) || a[0].localeCompare(b[0]));
  }

  // ── How the session ENDED ──────────────────────────────────────────────────
  // The ask on a row says how a session opened. This says how it closed, and
  // the pair is the session in two lines: what was wanted, what came of it.
  //
  // `replies` (schema 4) is the assistant's own prose, one entry per turn, so
  // the closing one is the last by timestamp. A schema-1 through -3 record has
  // no `replies` at all and `last_message` is the only assistant text it kept,
  // which is the tail of the final turn at 500 characters; 52 of the 224
  // records on file are in that state and would otherwise have nothing to say.
  // Both are the same claim at different fidelity, so they share one field and
  // the consumer is told which it got by `replyPartial`.
  //
  // Sorted by `at` rather than taken off the end: the recorder appends in
  // order and nothing has ever reordered the list, but the deck's own turn
  // merge sorts for the same reason and a row that disagreed with the reader
  // it feeds would be worse than the sort costs.
  const sourceOrder = (a, b) => ((a.at || '') < (b.at || '') ? -1 : (a.at || '') > (b.at || '') ? 1 : 0)
    || (Number.isFinite(a.ordinal) && Number.isFinite(b.ordinal) ? a.ordinal - b.ordinal : 0);
  const localChild = r => /^local-conversation\/\d+$/.test(r?.format || '')
    && ['guardian_review', 'subagent'].includes(r.kind);
  const technicalPrompt = (r, p) => localChild(r)
    || ['guardian_review', 'subagent', 'system', 'developer', 'harness'].includes(p?.origin?.kind || p?.origin);

  function closingText(r) {
    const kept = (r?.replies || []).filter(x => x && x.text);
    return kept.length
      ? String(kept.reduce((a, b) => (sourceOrder(b, a) > 0 ? b : a)).text)
      : String(r?.last_message || '');
  }
  // No head, no cap: the whole of it. Every OTHER turn is an opening, because
  // the card is a scan; this one is the thing being scanned for.
  function closingReply(r) { return closingText(r).trim(); }
  // When the closing reply was said. Same reduce as closingReply, so the two
  // cannot pick different turns; a schema-3 record has no per-turn time at all
  // and gets none rather than the session's end stamp standing in for one.
  function closingAt(r) {
    const kept = (r?.replies || []).filter(x => x && x.text);
    return kept.length ? kept.reduce((a, b) => (sourceOrder(b, a) > 0 ? b : a)).at || '' : '';
  }
  // Whether the string above is the whole of what the record holds. Two ways to
  // be partial and they are not the same: this cut it, or the recorder did.
  // One remaining way to be partial, and this cache is not the one doing it.
  // A schema-1 through -3 record has no `replies`, so `last_message` is the
  // recorder's own 500-character tail of the final turn: lower fidelity, and
  // the consumer is entitled to know which it got. The 'cut' case went with
  // the cap.
  function replyPartial(r) {
    return (r?.replies || []).some(x => x && x.text) ? '' : (r?.last_message ? 'tail' : '');
  }

  // ── What the session said it left behind ──────────────────────────────────
  // The conventions close a reply with exactly one CLOSING STATE (CONVERSATION.md,
  // "Closing state"): a marker glyph and a bold lead saying what posture the
  // session is in. It is the session's own claim, and it is the one thing on a
  // row that answers "does this still need me" without opening anything.
  //
  // A DIFFERENT AXIS from the outcome rail, which rolls up what became of the
  // session's BRANCHES. A session can leave every branch merged and still close
  // 🟢 with work named for the next go, or finish having opened no PR at all and
  // close ⚫, every workstream trivially merged or closed.
  // The rail reads GitHub; this reads the session.
  //
  // THE NEWEST REPLY THAT CARRIES ONE, not the last reply, and the difference
  // is most of the signal. A session subscribed to its own PR wakes on the
  // merge and answers the event, so the final reply is routinely "nothing to
  // act on" plus the post-merge footer, with the state one or two turns above
  // it. Measured 2026-08-28 over the 238 records on file: the last reply alone
  // finds 148, scanning back finds 183, and over the ten days to 2026-08-28 the
  // scan finds one on every record (102 of 102). The 55 misses are July, before
  // the convention, and schema-1-to-3 records that kept only a 500-character
  // tail of the final turn.
  //
  // LINE START AND A BOLD LEAD, which is what keeps a session that EDITED the
  // conventions from reading its own quotation as its state: the vocabulary is
  // published as a bulleted list, and a list marker fails this pattern. Four of
  // the 183 carry more than one candidate line and the LAST wins, which is
  // where a closing state sits (median 84% of the way into its reply).
  // The pattern and the glyph-to-key table now live in kits/closing-state.js,
  // which this loads ahead of. They were here because this was the first thing
  // to need them, and the renderer's glyph-and-gloss half was in estate.js for
  // the same reason: two owners of one vocabulary, neither able to see the
  // other, so a marker added to the conventions would be added twice and found
  // once. This file's own note already asked for one parser and one answer.
  const CS = () => window.ClosingState;
  // ── The closing states, as a sequence ─────────────────────────────────────
  // A session does not close once. It closes at the end of every stretch of
  // work, and the glyph on a row is the LAST frame of that sequence. Measured
  // 2026-08-28 over the 183 records that carry any: median 12 states each,
  // mean 14, max 56, and 180 of the 183 CHANGE state at least once. So the
  // history is the substance and the single value is its tip, which is why
  // this returns the list and closingState reads the end of it rather than
  // scanning on its own. One parser, one answer.
  //
  // A state's MESSAGE is the passage from its marker line to the end of that
  // reply, which is what the convention writes: a marker, a bold lead, and the
  // sentences that say what it means here. Everything above it in that reply
  // is the work being reported, and the card that renders these is not a
  // transcript of the session.
  //
  // CARRIED WHOLE, which is the one place this parts company with `turns`, and
  // the numbers are why. A closing state is a marker, a bold lead and two or
  // three sentences: measured over the 1,703 passages the cap keeps, median
  // 333 characters and p90 622. Heading the priors at TURN_HEAD cut 68% of
  // them, so two thirds of the card was a teaser for text that would have
  // fit. Whole costs 675 KB across the store against 431 KB headed, and a cap
  // anywhere useful saves nothing: 1200 still costs 656 KB.
  //
  // So one cap, at 2000, and it is a SAFETY BOUND rather than a head. It
  // leaves 99% untouched and exists for the tail (the longest on file is
  // 5,093), where one entry would otherwise be a wall inside a card of twelve.
  // What it cuts is reported on the turn, as every other cut here is.
  //
  // Newest STATES_KEPT survive; `statesCut` says when the front was dropped.
  //
  // ── AND WHAT HAPPENED BETWEEN TWO OF THEM ────────────────────────────────
  // Each entry carries `gap`, the number of USER PROMPTS between the previous
  // kept state and this one, which is the one fact that tells two identical
  // pairs of glyphs apart: a session that closed twice inside one turn and a
  // session that closed, was answered, and closed again are the same two
  // markers and completely different shapes.
  //
  // Measured 2026-08-28 over the 2,411 consecutive pairs in the store: 15% sit
  // at ZERO prompts (two states in one turn, nobody spoke between them), 73%
  // at one, which is the ordinary rhythm, and 12% at two or more. 99 of the
  // 182 records carrying more than one state show BOTH shapes, so the
  // distinction is live in more than half of them rather than being an edge.
  //
  // The first kept entry gets 0 and no divider above it: there is no previous
  // state for it to be a gap from, and prompts before the first state belong
  // to the run-up rather than to an interval.
  const STATES_KEPT = 12;
  const STATE_CAP = 2000;
  function closingStates(r) {
    const kept = (r?.replies || []).filter(x => x && x.text)
      .sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
    const src = kept.length ? kept
                            : (r?.last_message ? [{ at: '', text: r.last_message }] : []);
    const all = [];
    for (const x of src) {
      const hits = [...String(x.text).matchAll(CS().RE)];
      if (!hits.length) continue;
      const m = hits[hits.length - 1];
      const key = CS().MARK[m[1]];
      if (!key) continue;
      all.push({ key, text: String(x.text).slice(m.index).trim(), at: x.at });
    }
    // Prompt times, sorted, so a gap is a count over a half-open interval
    // rather than a scan of the record per entry.
    const asks = (r?.prompts || []).map(x => String(x?.at || '')).filter(Boolean).sort();
    const seq = all.slice(-STATES_KEPT);
    return seq.map((e, i) => {
      const h = e.text.length <= STATE_CAP ? { text: e.text, dropped: 0 }
                                           : head(e.text, STATE_CAP);
      const prev = i ? String(seq[i - 1].at || '') : '';
      const at = String(e.at || '');
      const gap = i && prev && at
        ? asks.filter(t => t > prev && t <= at).length : 0;
      // `dropped` stays last and stays optional, as priorTurns has it; `gap` is
      // always present because this list runs to twelve rather than sixty, so a
      // zero on every entry costs nothing and an absent one would be read as
      // "unknown" rather than "same turn".
      return h.dropped ? [e.key, h.text, clock(e.at), gap, h.dropped]
                       : [e.key, h.text, clock(e.at), gap];
    });
  }
  // Whether anything was dropped off the FRONT of that sequence, counted before
  // the cap so the note cannot disagree with the list it describes.
  function statesPartial(r) {
    const n = (r?.replies || []).filter(x => x && x.text)
      .reduce((c, x) => c + ([...String(x.text).matchAll(CS().RE)].length ? 1 : 0), 0);
    return n > STATES_KEPT ? 'cut' : '';
  }
  // The tip: what the row's glyph draws and what the chips filter on. Off the
  // list, so a change to the recognition cannot make the two disagree.
  function closingState(r) {
    const st = closingStates(r);
    return st.length ? st[st.length - 1][0] : '';
  }

  // ── WHEN the session spoke, as minutes off its own start ─────────────────
  // The one field on the lean row that carries a session's INTERNAL shape. The
  // row has held `started`, `ended` and `mins` since the beginning, which draws
  // a session as a bar: it can say a session ran for nine hours and never that
  // eight of them were one burst at midnight and a single question at dawn.
  //
  // MINUTES, AND WHY THAT IS ENOUGH. The Activity list draws these against a
  // span the reader picks, the widest being 30 days across roughly 1,200
  // pixels, where one pixel is 36 minutes; the narrowest, 24 hours, still gives
  // 1.2 minutes to the pixel. So a minute is already finer than any span can
  // draw, and a second would cost the digits to render the same mark.
  //
  // OFFSETS, NOT INSTANTS, for the same reason: an ISO instant is 20 characters
  // and repeats the row's own `started` on every entry. Measured over the 389
  // records on file 2026-09-13, the 6,815 user turns in them cost 26 KB as
  // offsets against 154 KB as instants, on a cache file of 1.33 MB. So the
  // field is 2% of the file where the honest-looking version would be 11%.
  //
  // NEGATIVES ARE LEFT ALONE. `started` and the first prompt agree on 194 of
  // 225 records (see clock above), so a handful of sessions have a prompt
  // before their own recorded start. Clamping those to zero would invent a
  // burst at the origin; the renderer drops anything outside its window
  // anyway, which is the honest treatment of a stamp that disagrees.
  //
  // This is the PROSE CUT's counter-example and stays out of PROSE_KEYS
  // deliberately: `turns` left the row because the list never drew it and the
  // cards fetch the record. The list draws this on every visible row, so
  // fetching it per row is 298 record reads to paint one pane.
  const beatOf = (t0, at) => {
    const t = Date.parse(at || '');
    return Number.isFinite(t) && t0 ? Math.round((t - t0) / 60000) : null;
  };
  // One beat per USER TURN, which is what `exchanges` counts and what the
  // session card's rail already draws. A beat per assistant message would draw
  // the same conversation at twice the density and say nothing more about when
  // it happened, since a reply lands within a minute of the turn it answers.
  //
  // IT IS COUNTED OFF `prompts`, NOT OFF `exchanges`, and the two can disagree:
  // checked against all 389 records on file 2026-09-13, they agree on 388 and
  // one (fb30b17a) stores 16 prompts under an `exchanges` of 8, every prompt a
  // distinct question with its own stamp. The stored list is the one that can
  // be drawn, so the rail draws it and its tooltip counts the same list rather
  // than reaching for the counter beside it. Nothing here corrects
  // `exchanges`: that number is the recorder's and this file does not own it.
  function beatsOf(r) {
    const t0 = Date.parse(r?.started || '');
    if (!Number.isFinite(t0)) return [];
    return (r?.prompts || [])
      .filter(p => !technicalPrompt(r, p))
      .map(p => beatOf(t0, p?.at))
      .filter(n => n !== null)
      .sort((a, b) => a - b);
  }
  // AND NOT THE CLOSING STATES, which this field was drafted carrying. The
  // case for them was that a state is a different KIND of event from a turn: it
  // is where a stretch of work came to rest, so a second channel on the rail
  // would show a reader scanning a week where things actually landed.
  //
  // Measured before drawing any, over all 389 records on file 2026-09-13:
  // 5,145 states against 6,815 user turns, 0.75 to the turn, and 132 records
  // carry MORE states than turns. So a state is not a sparse punctuation of the
  // conversation, it is very nearly the reply to each turn, and a second
  // channel at that density would double the marks on the rail to say "the
  // assistant answered", which the turn already implies. The rail's one rule is
  // that time and density are its only variables; a channel that tracks the
  // channel beside it spends a variable on nothing.
  //
  // The measurement is the durable part. A later session proposing state marks
  // on this rail should re-run it rather than re-argue it, and note that the
  // last state of all is at the session's own end, which the rail draws as the
  // right edge of the row's segment.

  // ── The scroll back: what was said on the way here ────────────────────────
  // `reply` is how the session closed. This is everything before it that a
  // reader would have read, so the card scrolls back through the conversation
  // instead of showing one paragraph and stopping.
  //
  // WHICH TURNS, and this is where the card parts company with the deck on
  // purpose. An assistant turn immediately followed by tool calls is work in
  // progress: the sentence that announces a step, or the running report between
  // two of them. The deck keeps the longer ones of those, because a deck is a
  // READING surface and a 400-character progress note is worth reading in a
  // slide with room for it. This is a SCAN surface, two or three lines a turn,
  // and there a progress note is noise: measured on one real record, seven of
  // the fourteen turns the deck expanded were narration clustered just over the
  // deck's own threshold (309, 317, 330, 359, 387, 412, 677 characters), and
  // cut to a card's width they read as seven fragments.
  //
  // So the rule here is the simpler one: followed by calls means in progress,
  // whatever its length. Across the store that drops 765 turns the deck keeps,
  // and what survives has a 10th percentile of 518 characters, meaning even the
  // shortest tenth of it is a real answer. The card's set is a strict SUBSET of
  // the deck's, never a turn the deck folds, which is what
  // node/test/session-main-turns.test.mjs holds.

  // The two caps, and each answers a different question.
  //
  // TURN_HEAD is the opening of a turn, not the turn. Whole sentences while
  // they fit, so an entry ends where a thought does rather than mid-word; a
  // first sentence longer than the cap is cut at a word boundary and marked
  // with an ellipsis. 240 is two or three lines at the card's width.
  //
  // PROMPT_HEAD was 120 on the argument that an ask here is STRUCTURE, not
  // content: it separated one exchange from the next and the full opening ask
  // was on the row anyway. That was true of a column of replies and stopped
  // being true when the card became a transcript, where the ask is the half a
  // reader scans for and a truncated one is the half that costs them the
  // thread. Measured 2026-08-28 over the 3,186 user turns in 235 records:
  // 120 cut 56% of them, 240 cuts 36% for 159 KB across the store, and 320
  // buys only 7 points more for another 88 KB. So 240, which is also
  // TURN_HEAD: the two ends of an exchange are now cut to one length.
  //
  // THERE IS NO THIRD CAP, and the one there was is worth the paragraph.
  // TURNS_KEPT bounded the scroll back at 60 entries, newest first, and
  // reported the drop as `turnsCut` so the card could say the front was gone.
  // The number was measured against a COMMITTED cost: `turns` rode in
  // state/sessions.json, so a 144-entry session paid for itself in every
  // reader's first fetch of the whole store.
  //
  // That cost went away on 2026-09-02, when leanRow started stripping every
  // PROSE_KEY on the way into the cache: all 345 rows on file carry no `turns`
  // at all, and the field is now rebuilt by summarize() from a record the card
  // has already read whole (estate.js, ensureProse). So the cap was charging
  // the reader for a saving nobody banks. Removed 2026-09-08. Measured over
  // the same 345 records: 32 of them (9%) were being cut, the worst is a
  // 206-turn session whose card grows from 9.6 KB to 32.1 KB, and the other
  // 313 are unchanged because they never reached 60. One card, in memory,
  // built from bytes already on the page.
  //
  // The other half of the cost is drawing them, since the card renders every
  // turn through chat-render on mount. Timed in Chromium against a 110-exchange
  // record: 0.1 ms a turn, so 220 turns spend 21-30 ms inside the renderer
  // against 5-11 ms for 62. The mount as a whole runs 70-180 ms either way,
  // dominated by the renderer's own load and Alpine rather than by the count.
  //
  // What is left of the honesty rule the cap owed: nothing to report, because
  // nothing is dropped. `turnsCut` went with it rather than staying as a field
  // that is structurally always empty. STATES_KEPT is a different cap on a
  // different field and still stands.
  const TURN_HEAD = 240;
  const PROMPT_HEAD = 240;

  // A turn's opening, ending where a sentence does: a cut at a character count
  // lands mid-word and reads as damage, where a sentence boundary reads as a
  // summary.
  //
  // The lead filter is NARROWER than session-render's, and the difference is
  // the point. That one titles an outline ROW, where a heading or a bold run is
  // formatting standing in front of the sentence you want. This is a PREVIEW,
  // where the same run is usually the answer. Measured over 13,921 assistant
  // turns: the wide filter fired on 717 and 641 of those were content, among
  // them "**95 of 95 match exactly.**", "**VERIFY: PASS.**" and 368 turns
  // opening on a code span. Skipping those showed the second sentence of a turn
  // whose first sentence was the finding. What is left is what is genuinely an
  // address rather than a claim.
  const NOISE_LEAD = /^\s*(?:working branch\b|https?:\/\/|\/[a-z])/i;
  function sentences(text) {
    const out = [];
    for (const para of String(text || '').split(/\n\s*\n/)) {
      const t = para.replace(/\s+/g, ' ').trim();
      if (!t) continue;
      for (const x of t.split(/(?<=[.!?])\s+/)) { const y = x.trim(); if (y) out.push(y); }
    }
    return out;
  }
  // Returns the opening AND how much was left behind, because a reader deciding
  // whether to open the session wants to know whether this is most of the turn
  // or a tenth of it. An ellipsis alone says "there is more" and nothing about
  // how much, which is the difference between a summary and a teaser.
  function head(text, cap) {
    const ss = sentences(text);
    let i = 0;
    while (i < ss.length - 1 && NOISE_LEAD.test(ss[i])) i++;
    // What the reader is not seeing, counted in SENTENCES rather than as a
    // difference of two string lengths. The difference is not the same number:
    // joining sentences with one space normalises the paragraph breaks between
    // them, so a turn carried whole still measured a few characters short and
    // reported itself trimmed. A false "trimmed" is worse than none, and this
    // is exactly the silent-bound failure the store's schema-5 note warns
    // about, inverted.
    const left = (from) => ss.slice(0, i).concat(ss.slice(from))
      .reduce((n, x) => n + x.length, 0);
    let out = '';
    for (let j = i; j < ss.length; j++) {
      const next = out ? out + ' ' + ss[j] : ss[j];
      if (next.length > cap) {
        // Whole sentences already gathered win over a cut one. Only a FIRST
        // sentence longer than the cap is cut, and then at a word boundary.
        if (out) return { text: out, dropped: left(j) };
        const t = ss[j].slice(0, cap).replace(/\s+\S*$/, '') + '…';
        return { text: t, dropped: left(j + 1) + (ss[j].length - t.length + 1) };
      }
      out = next;
    }
    return { text: out, dropped: left(ss.length) };
  }

  // The record's three lists interleaved on `at`, which is the same merge
  // session-render.js does and for the same reason: an assistant turn and the
  // calls it issued carry the SAME timestamp, since both are read from one
  // transcript message, so a rank has to break the tie or the calls sort above
  // the sentence that introduced them. Only the roles are needed here, so a
  // call contributes its timestamp and nothing else.
  const RANK = { user: 0, assistant: 1, tool: 2 };
  function mergedTurns(r) {
    const out = [];
    for (const p of r?.prompts || []) if (!technicalPrompt(r, p))
      out.push({ role: 'user', md: p.text || '', at: p.at || '', ordinal: p.ordinal });
    for (const x of r?.replies || []) out.push({ role: 'assistant', md: x.text || '', at: x.at || '', ordinal: x.ordinal });
    for (const c of r?.calls || []) out.push({ role: 'tool', md: '', at: c.at || '', ordinal: c.ordinal });
    out.forEach((t, i) => { t._i = i; });
    return out.sort((a, b) =>
      sourceOrder(a, b)
      || (RANK[a.role] - RANK[b.role])
      || (a._i - b._i));
  }

  // [role, text] pairs, chronological, role as one character because this list
  // runs to twenty entries a row and the key is half the JSON otherwise.
  //
  // BOTH ENDS ARE DROPPED, and for the same reason: the row already has them.
  // The closing reply is on the row whole, so carrying its
  // first 120 characters here would print the same sentence twice, once
  // truncated. The opening ask is on the row at ASK_CHARS, and it IS the first
  // prompt: checked against all 225 records on file 2026-08-27, `opening_ask`
  // and `prompts[0]` agree every time. Keeping it made the card open on the
  // same question twice over, once quiet and once as its own separator.
  //
  // A truncated session is unaffected, since its first surviving entry is
  // somewhere in the middle and was never the opener.
  // A prompt that is ONE ATTACHMENT and no words. The harness records an
  // attached image as a prompt whose whole text is its own placeholder, which
  // is not prose and must not be read as any: 653 of the 3,895 prompts on file
  // (17%) are these, every one of them placeholder-only, never a placeholder
  // beside a sentence. Left to the sentence splitter the opening half is
  // discarded as a noise lead (it starts with a bracket) and the SECOND half
  // survives, so a turn rendered as "Multiply coordinates by 1.50 to map to
  // original image.]" and read as gibberish. Reported 2026-08-27.
  const IMAGE_ONLY = /^\s*\[image\b[^\]]*\]\s*$/i;

  // ── The same scroll back, WHOLE ──────────────────────────────────────────
  // The merge, the drops and the image-run collapse of priorTurns, with
  // nothing headed. priorTurns is this list headed, entry for entry, so entry i
  // of `row.turns` is entry i of fullTurns(record) and a card turn can be
  // traded for its full text by index rather than matched on a timestamp.
  // They were only the same length from the tail while the cap stood; now they
  // are the same list, which is what makes the index a safe key.
  //
  // SPLIT OUT RATHER THAN REDERIVED, which is the whole point: the rule for
  // WHICH turns the card keeps (no first prompt, no narration followed by
  // calls, no final assistant turn, a run of attachments as one) is subtle
  // enough that a second implementation would drift, and the drift would show
  // up as a reader tapping one turn and being handed another's text.
  function fullTurns(r) {
    const seq = mergedTurns(r);
    const out = [];
    let firstPrompt = true;
    for (let i = 0; i < seq.length; i++) {
      const t = seq[i];
      if (t.role === 'user') {
        if (firstPrompt) { firstPrompt = false; continue; }
        if (IMAGE_ONLY.test(t.md || '')) { out.push({ k: 'u', img: 1, ts: clock(t.at), at: t.at }); continue; }
        out.push({ k: 'u', md: t.md, ts: clock(t.at), at: t.at });
        continue;
      }
      if (t.role !== 'assistant') continue;
      if (seq[i + 1]?.role === 'tool') continue;      // work in progress
      out.push({ k: 'a', md: t.md, ts: clock(t.at), at: t.at });
    }
    for (let i = out.length - 1; i >= 0; i--) {
      if (out[i].k === 'a') { out.splice(i, 1); break; }
    }
    // A RUN of attachments is one turn. They arrive in runs because a person
    // drops several screenshots into one message: 653 attachments across the
    // store fall into 299 runs, 142 of which hold two or more and the longest
    // 13. Rendered one apiece that is thirteen identical lines saying nothing.
    // The count is what the reader actually wants, and the FIRST timestamp,
    // because that is when the run began.
    const merged = [];
    for (const e of out) {
      const last = merged[merged.length - 1];
      if (e.img && last?.img) { last.img += 1; continue; }
      merged.push({ ...e });
    }
    // `at` rides along, whole, and priorTurns drops it. A ROW keeps `ts`, the
    // UTC clock with no date on it, which is all a card needed while it only
    // printed the number; a card that wants LOCAL time, or a position on a
    // rail, needs the instant, and a session can run past midnight UTC (one on
    // file spans 27 hours), so the date cannot be inferred from the row's day.
    // Free here: every row in the store is lean, so this list is built from the
    // record on the reader's own machine every time a card opens.
    // The empty ones go HERE rather than after the head, so the two lists
    // cannot disagree about how many entries there are. Dropped downstream, a
    // blank turn would shorten `turns` and leave every index past it pointing
    // one turn early.
    return merged.filter(e => e.img || String(e.md || '').trim());
  }

  function priorTurns(r) {
    // A fourth element where something was left behind, absent where nothing
    // was. Absent rather than zero, because this list runs to a couple of
    // hundred entries on a long session and a zero on every whole turn is pure
    // weight.
    return fullTurns(r)
      .map(e => {
        if (e.img) return ['u', e.img === 1 ? '[image]' : '[' + e.img + ' images]', e.ts];
        const h = head(e.md, e.k === 'u' ? PROMPT_HEAD : TURN_HEAD);
        return h.dropped ? [e.k, h.text, e.ts, h.dropped] : [e.k, h.text, e.ts];
      });
  }

  // The turn's UTC clock, HH:MM:SS. Estate's localClock prints the reader's
  // time instead once the record's instants are read. Carried per entry rather than
  // inferred from the row's own `started` and `ended`: those agree with the
  // first prompt on 194 of 225 records and with the last reply on 168 of 172,
  // so inferring would print a wrong time on one row in seven and there would
  // be nothing on screen to say which.
  const clock = (at) => String(at || '').slice(11, 19);

  // ── Startup context (record schema 6) ────────────────────────────────────
  // What was in context BEFORE the conversation began, against `files`, which
  // is what a tool deliberately opened. The two must not be added together: a
  // document present in forty sessions and opened in three has not been read
  // forty-three times, and until this landed the docs registry rendered that
  // difference as the hard-coded word "injected" on two rows, because a count
  // would have ranked the estate's two most-read files last.
  //
  // `basis` rides along per path. `receipt` means the injecting hook named what
  // it supplied; `reconstructed` means a static walk stood in for a loader with
  // no hook to observe it. A consumer that shows a number should be able to say
  // which kind it is, so the distinction survives the fold instead of being
  // resolved here.
  //
  // The tuple is positional and grew from two to four. `via` names the CHANNEL
  // (`session_hook` for the injector, `project_instructions` for the harness's
  // own walk) and `delivered` is the hook's own verdict on what it managed to
  // supply (`full`, `primitives_only`, and whatever a later rung reports);
  // neither is knowable from the path, and the injection fold below is the
  // whole reason they survive. A two-element consumer destructures the first
  // two and is unaffected.
  //
  // `sent` is the fifth and the one a container measurement cannot supply: how
  // many bytes of that document actually went onto the channel. It is
  // absent on a receipt written before the injector reported it, and on a
  // reconstructed entry, which knows the file and not the delivery; absent
  // stays absent rather than becoming the file size, since that is the exact
  // conflation the field was added to end.
  function startupOf(rec) {
    return (rec.startup_context || [])
      .filter(e => e && e.path)
      .map(e => [
        e.path,
        e.basis === 'receipt' ? 'receipt' : 'reconstructed',
        e.via || '',
        e.delivered || '',
        Number.isFinite(e.sent) ? e.sent : null,
      ])
      .sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1]));
  }

  // Presence, not frequency. `fileAttention` sums a per-row count, which is the
  // right shape for tool calls and the wrong one here: a file is in a session's
  // startup context or it is not, so the only honest number is how many
  // sessions. Hence its own fold rather than a fourth call to that one.
  function startupAttention(rows) {
    const by = new Map();
    for (const row of rows || []) {
      // One session counts once per path, and where it holds BOTH bases for one
      // file the receipt wins. That happens for real: docs/CONVENTIONS.md is
      // fetched from main by the conventions hook and @-imported from a local
      // checkout by web-tools/CLAUDE.md, so a session legitimately knows it two
      // ways. Resolving here rather than letting sort order decide, because
      // "receipt" sorting before "reconstructed" is an accident of the alphabet
      // and this is a judgment: a receipt is the stronger claim, so a session
      // that has one is counted as having one.
      const best = new Map();
      for (const [path, basis] of row.startup || []) {
        if (basis === 'receipt' || !best.has(path)) best.set(path, basis);
      }
      for (const [path, basis] of best) {
        let e = by.get(path);
        if (!e) by.set(path, (e = { path, sessions: 0, receipt: 0, reconstructed: 0, last: '' }));
        e.sessions += 1;
        e[basis] += 1;
        if ((row.started || '') > e.last) e.last = row.started || '';
      }
    }
    return [...by.values()]
      .sort((a, b) => (b.sessions - a.sessions) || a.path.localeCompare(b.path));
  }

  // Whether the session-start payload actually LANDED, which every receipt above
  // is blind to by construction. Past a size threshold the harness saves a
  // hook's stdout to a file and passes the session a ~2 KB preview, and the
  // receipts are printed last, so they ride in the discarded half: a cut
  // session's `startup` is identical to a delivered session's. Record schema 7
  // added `startup_delivery`, read from the harness's own wrapper, and this
  // folds it to the one fact a row needs.
  //
  // Absent for a record written before schema 7, and `null` rather than `false`
  // says so: unmeasured is not the same as fine, and on this field the
  // difference is the whole finding.
  function startupCutOf(rec) {
    const d = rec.startup_delivery;
    if (!Array.isArray(d) || !d.length) return null;
    return d.some(e => e && e.truncated === true);
  }
  // ── The row ────────────────────────────────────────────────────────────────
  // One session's record reduced to what a scan needs. Everything here is either
  // a filter axis, a sort key, or the one line that says what the session was
  // about; anything a reader wants beyond this is a reason to open the record.
  //
  // `agent` is the harness session URL (schema 3's `agent_session`), and it is
  // the field that makes this view join to the Open view: a branch names its
  // sessions by that URL from its commit trailers, and until schema 3 a record
  // carried only the transcript uuid, so the two could not be matched.
  //
  // It is empty for every schema-1 and schema-2 record, which is why `branches`
  // below stays the fallback join. Among schema-3 records it is empty only for
  // those written before 2026-08-07, when the recorder could reach the id only
  // through a session's own commit trailers and so had nothing to say about a
  // read-only session. It now reads the id from the environment first, so a
  // record written after that names its session whether or not it committed.
  // Records are never revisited, so the older empties are permanent.
  // ── An attached file, as the prompt carries it ─────────────────────────────
  //
  // Claude Code writes one `@"<absolute upload path>"` at the head of the
  // prompt per file the person attached, so a prompt opening with three
  // attachments opens with about 300 characters nobody typed. `ask` is capped
  // at ASK_CHARS, and the cap was landing inside those paths: measured
  // 2026-09-10 across the 372 rows on file, 7 asks open with an upload mention
  // and on 3 of them the budget was spent before the question began. Row
  // d657f526 is the worked case. Its record holds 444 characters and the
  // question starts at 301 ("Please review the attached documents with the drs
  // budget app submittal view"); its row held 240 characters of UUID and did
  // not hold the question at all. The row drew two clamped lines of path, the
  // phone menu's ask line drew the same, and the search box added those UUIDs
  // to the corpus in place of what was asked.
  //
  // SO THIS IS A CACHE TRANSFORM, and it is the exception the ask's markdown
  // stripper argues against one screen down. That one is a DISPLAY transform on
  // the stated ground that stripping in `summarize` would cost every consumer
  // the ability to search for what was typed. The ground does not hold here,
  // twice over: nobody typed these paths, and stripping at render time cannot
  // reach the three rows whose 240 characters are paths and nothing else, since
  // there is no question left in them to reveal. The RECORD is untouched, as
  // always, so EstateSearch.sessions still greps the prompt exactly as sent.
  //
  // ANCHORED ON THE UPLOADS DIRECTORY, never on the `@` sigil, which is the
  // distinction that makes this safe to run over every ask: `@docs/CONVERSATION.md`
  // is a reference somebody typed on purpose and must stay in the ask and in
  // the search corpus, while `/root/.claude/uploads/<session>/<hash>-<name>` is
  // a path the harness wrote and no one would ever search for. The bare form is
  // read beside the quoted one because only the quoted one has been observed
  // and a path with no spaces has no need of quotes.
  const UPLOAD_MENTION = /@(?:"([^"]*\/\.claude\/uploads\/[^"]*)"|(\S*\/\.claude\/uploads\/\S*))/g;

  // What survives of the path: the last segment below the uploads directory,
  // minus the eight hex characters the harness prefixes so two uploads of one
  // name cannot collide.
  //
  // THE FLOOR IS STRUCTURAL, and it is what makes failing open mean anything.
  // The harness writes `<uploads>/<session id>/<hash>-<name>`, so a path with
  // nothing beneath the session directory is a shape this does not know and is
  // left where it stands. Taking "the last segment" on its own does not fail
  // open at all: it reads `@"…/uploads/"` as an attachment called `uploads` and
  // deletes the mention, which is the worse of the two wrong answers.
  //
  // Requiring exactly eight lowercase hex AND a hyphen for the prefix is what
  // leaves a real name intact: `0e001840-02.02DecisionPackageReduction.docx`
  // loses the prefix and keeps the `02.02`, because the test is the shape of
  // the prefix rather than "leading digits". A genuine `deadbeef-report.docx`
  // would lose its head, a cosmetic loss on a name nobody has yet uploaded.
  const UPLOADS_DIR = '/.claude/uploads/';
  const UPLOAD_PREFIX = /^[0-9a-f]{8}-/;
  function attachName(path) {
    const p = String(path || '');
    const at = p.lastIndexOf(UPLOADS_DIR);
    if (at < 0) return '';
    const segs = p.slice(at + UPLOADS_DIR.length).split('/').filter(Boolean);
    if (segs.length < 2) return '';
    return segs[segs.length - 1].replace(UPLOAD_PREFIX, '');
  }

  // Names kept per row. The observed maximum is 4 and this is not a budget
  // anyone is near; it is here so a paste of forty files cannot put forty
  // strings on a row that every pane reads on mount.
  const ATTACH_KEPT = 12;

  // The ask with its attachments lifted off it. Returns the prose and the
  // names, and rewrites nothing else: whitespace inside what was typed is left
  // exactly as typed, and only the ends are trimmed, since every observed
  // mention sits at the head of the prompt and leaves its gap there.
  //
  // FAIL OPEN. A mention whose path yields no filename is left where it stands,
  // so an upload shape this has not seen degrades to the old behaviour (the
  // path in the ask) rather than to a silently emptied one.
  function askParts(text) {
    const files = [];
    const ask = String(text || '').replace(UPLOAD_MENTION, (whole, quoted, bare) => {
      const name = attachName(quoted || bare);
      if (!name) return whole;
      files.push(name);
      return '';
    }).trim();
    return { ask, files };
  }

  // A session another Claude session started with the create_session tool,
  // rather than one the owner started. The record says so on its first prompt,
  // whose line names the client the turn arrived from: `claude_code_mcp_seed`
  // for that tool, where the owner's own sessions arrive from `ios`,
  // `web_claude_ai` and the like. Measured 2026-11-20: 73 of 1,404 records,
  // 69 of them batches of reader and test sessions on 2026-11-08 and 09. A
  // record whose first prompt carries no line cannot say, and reads as not
  // launched.
  const LAUNCH_CLIENT = 'claude_code_mcp_seed';
  function launchedBy(rec) {
    return (rec?.prompts || [])[0]?.line?.clientPlatform === LAUNCH_CLIENT;
  }

  // The sessions this one started with the create_session tool, as
  // [session id, title, tags, at]. A session's parent is not in its own record;
  // the parent's call names the child, its title and its tags, and the call's
  // result carries the id the platform gave it. A call whose result names no id
  // (refused, or its body cut before the id) is left out. Present only where
  // non-empty, on `launched`'s contract.
  const SPAWN_CALL = /(^|__)create_session$/;
  const SPAWN_ID = /"id"\s*:\s*"(session_[A-Za-z0-9]+)"/;
  function spawnedOf(rec) {
    const out = [];
    for (const c of rec?.calls || []) {
      if (!SPAWN_CALL.test(String(c?.name || ''))) continue;
      const id = String(c.body || '').match(SPAWN_ID)?.[1];
      if (!id) continue;
      const input = c.input && typeof c.input === 'object' ? c.input : {};
      out.push([id, String(input.title || ''), Array.isArray(input.tags) ? input.tags.map(String) : [], c.at || '']);
    }
    return out;
  }

  function recordForCache(record) {
    if (!record?.evidence_encoding) return record;
    const encoding = { ...record.evidence_encoding };
    delete encoding.payload;
    // This temporary projection is never a full-detail reader's record.
    // Keep source identity and availability metadata without retaining a large
    // payload string through the rest of a multi-record crawl.
    return { ...record, evidence_encoding: encoding };
  }

  function summarize(rec, sha) {
    const r = rec || {};
    const packed = new Set(r.evidence_encoding?.fields || []);
    // Before the cap, deliberately: see askParts for what the cap was spending
    // itself on when it ran over the prompt as sent.
    const opening = askParts(localChild(r)
      ? (r.kind === 'guardian_review' ? 'Approval review' : 'Subagent brief') : r.opening_ask);
    const repos = (r.repos || []).map(x => ({
      name: x.name, branch: x.branch || '', lines: x.lines || 0,
      // Where the checkout sat against main (record schema 13): the merge base
      // and the commit counts either side of it. Carried only where the record
      // has the keys, and carried as they are, null included, because the
      // recorder gives the two absences different meanings: a missing key is a
      // record older than 13, and a null is git asked and unable to answer (a
      // shallow clone whose fork point predates its depth, most often). Folding
      // the null into a missing key would make the row say "not recorded" of a
      // session that was.
      ...('base' in x ? {
        base: x.base ?? null, behind_main: x.behind_main ?? null, ahead_base: x.ahead_base ?? null,
      } : {}),
    }));
    const files = r.files || {};
    const row = {
      id: r.short || (r.session_id || '').slice(0, 8),
      ...(r.assistant ? { assistant: r.assistant, engine: r.engine || '', venue: r.venue || '',
        title: r.title || '', capture: r.capture || null } : {}),
      ...(r.format ? { format: r.format } : {}),
      ...(r.kind ? { kind: r.kind } : {}),
      ...(r.parent ? { parent: r.parent } : {}),
      ...(r.models ? { models: r.models } : {}),
      ...(r.usage ? { usage: r.usage } : {}),
      agent: r.agent_session || '',
      // Launched by another session (launchedBy above). Present only where
      // true, on `attachments`' contract: an absent key reads as a session the
      // owner started, which is also what every row built before 26 says.
      ...(launchedBy(r) ? { launched: true } : {}),
      ...(spawnedOf(r).length ? { spawned: spawnedOf(r) } : {}),
      day: r.day || (r.started || '').slice(0, 10),
      started: r.started || '',
      ended: r.ended || '',
      mins: durationMins(r.started, r.ended),
      ask: opening.ask.slice(0, ASK_CHARS),
      // The files the prompt arrived with, by name. Present only where there
      // were some, on `title`'s contract rather than on the rest of the row's:
      // 365 of 372 rows would otherwise carry an empty array saying nothing,
      // and an absent key reads as "none attached" without a reader having to
      // know the difference between that and "not captured" (every record that
      // can carry a prompt can carry this, so there is no second case).
      ...(opening.files.length ? { attachments: opening.files.slice(0, ATTACH_KEPT) } : {}),
      // How it ended, beside how it began. See closingReply above for why
      // one field carries two fidelities and `replyCut` says which.
      reply: closingReply(r),
      replyCut: replyPartial(r),
      // And the posture it closed in: the conventions' closing-state marker,
      // as a key. It is the tip of `states` below, kept as its own scalar
      // because the chips filter on it and the histogram counts it, and
      // reaching into a nested array on every pass over 400 rows to read one
      // character is worse than carrying it.
      state: closingState(r),
      // The whole sequence, which is what the row's glyph opens: every state
      // this session closed a stretch of work in, chronological, newest last.
      // See closingStates for the caps and why the newest is the fat one.
      states: closingStates(r),
      statesCut: statesPartial(r),
      // The two ends' own clock times. The card draws the ask, the scroll back
      // and the reply as one transcript, and a turn without a time is the only
      // one in that column missing its chrome.
      askAt: clock((r?.prompts || []).find(p => !technicalPrompt(r, p))?.at),
      replyAt: clock(closingAt(r)),
      // And what was said before it. See priorTurns: the deck's own main
      // turns, all of them, each cut to its opening sentence.
      turns: priorTurns(r),
      // WHEN it spoke, and where it came to rest. See beatsOf: minute offsets
      // from `started`, the one shape-of-the-session field the lean row keeps,
      // because the Activity list draws it on every visible row.
      beats: beatsOf(r),
      repos,
      // SCOPE, beside where the work happened. Record schema 8: the checkouts
      // the session HAD, names only, read off the container rather than the
      // transcript. `repos` above is narrower and says so in the recorder's own
      // docstring, since an absolute-path Read and `git -C` never move the cwd.
      //
      // Carried as [] for every record written before schema 8, and a consumer
      // must read the empty as "this record cannot say" rather than as "nothing
      // was attached". Records are never revisited, so those stay empty
      // permanently and `repos` is the only answer they will ever have; the
      // estate falls back to it rather than showing a session no scope at all.
      attached: Array.isArray(r.attached) ? r.attached.slice() : [],
      // Branch names alone, deduped: the join key to the Open view for any
      // record too old to carry `agent`, and the cheapest thing to filter on.
      // From schema 15 also every branch the session pushed (`pushed`).
      branches: [...new Set([...repos, ...(r.pushed || [])].map(x => x.branch)
        .filter(b => b && b !== 'main'))],
      exchanges: r.exchanges || 0,
      messages: r.assistant_messages || 0,
      calls: r.calls_total || 0,
      failures: r.failures || 0,
      tools: topN(r.tools, TOOLS_KEPT),
      // Agents dispatched: the OTHER body of work a session did, which on a
      // fan-out dwarfs its own. `calls` above counts what this session ran;
      // this counts the runs it started, whose own calls and returns are not
      // in any figure beside it. It is what makes a fan-out findable in a list
      // that otherwise shows it as an ordinary session: the store's largest run
      // reads as 8 asks and 269 calls without it.
      //
      // SCHEMA 8 FIRST, WITH THE TALLY BEHIND IT, which is a union rather than
      // a choice: `agents_total` is the accurate count and exists on 1 of the
      // store's 341 records, the tally is approximate and answers on 30, so
      // leading with the accurate one loses no row and gains precision where
      // there is any. Reading only `agents_total` would draw one row and leave
      // 29 fan-outs indistinguishable from sessions that ran none; reading only
      // the tally would count attempts on the one record that can do better.
      //
      // They differ by the refusals. On that record the tally is 126 and
      // `agents_total` is 124, and record.py accounts for every one: 126
      // attempted, 2 refused at the concurrency cap (`agents_refused`), 124
      // launched (`agents_dispatched`), 124 captured. `agents_unaccounted` is
      // 0 and correct, since it reconciles against the launches rather than
      // the attempts. A refused launch did no work, so what ran is the truer
      // weight.
      //
      // Kept out of `tools` even though the fallback reads it from there:
      // `tools` keeps only the busiest six, so a one-agent session drops out of
      // it while a 126-agent session does not, and a figure that appears only
      // above a threshold is worse than no figure.
      agents: r.agents_total || agentsOf(r) || 0,
      // The tally on its own, because the tools card states its note about the
      // CALL LIST and the call list counts attempts. Above they are the same
      // number on every record but the one, and that record is the reason the
      // note may not reach for `agents`.
      agentCalls: agentsOf(r),
      tokens: r.tokens || null,
      // Agent spend, the refusals and the silent drop: all schema 8, none
      // derivable from the tally. Refusals and unaccounted runs are counted
      // apart because one is visible in the tool result and the other is not,
      // which record.py makes the case for. Spend stays a separate field for
      // the reason the record keeps it separate, that one total cannot be
      // split back apart afterwards.
      agentTokens: r.agent_tokens || null,
      agentsRefused: r.agents_refused || 0,
      agentsUnaccounted: r.agents_unaccounted || 0,
      // File attention, the reason schema 3 exists. `filesTotal` is the honest
      // count and `files` the busiest few, which is what a scan of the session
      // wants. `docFiles` is the complete docs/ slice, for the one consumer
      // that reads by file rather than by session; see docFilesOf above.
      //
      // `files` stays tool-only on purpose. It answers "what was this session
      // working on", and a shell channel over every path a command mentions
      // would flood that with greps and listings. The docs slice is the one
      // place the shell channel belongs, because there the question is whether
      // a file was ever opened at all.
      filesTotal: r.files_total || Object.keys(files).length || 0,
      files: Object.entries(files)
        .sort((a, b) => (fileWeight(b[1]) - fileWeight(a[1])) || a[0].localeCompare(b[0]))
        .slice(0, FILES_KEPT)
        .map(([path, kinds]) => [path, fileWeight(kinds)]),
      // Two channels, folded into one list because the consumer asks one
      // question: did anybody open this document. `docShell` keeps the shell
      // half on its own so the column can say how much of a number it owes to
      // a channel that reads commands rather than tool inputs.
      docFiles: mergeCounts(docFilesOf(files), shellDocsOf(r)),
      docShell: pairs(shellDocsOf(r)),
      // The skills this session invoked, keyed by name rather than by path.
      // Folded like the file lists so one derivation serves both, but never
      // merged with them: a skill firing and a skill's file being opened are
      // different events, and only this one says the skill was used.
      skillCalls: pairs(skillCallsOf(r)),
      // The plugin commit of the default skill files this session last read.
      defaultAt: defaultAtOf(r),
      // The guides this session wrote or read. Paths are checkout-prefixed
      // ("web-tools/pages/guides/x.html"), as every key in `files` is, so a
      // consumer that wants to link one resolves the repo from the row's own
      // `repos` exactly as the branch links do.
      guides: guideFilesOf(files),
      // Startup context (record schema 6), uncapped: the set is a handful of
      // instruction files per session, and it is the whole point of the field
      // that a document present but unopened still shows up.
      startup: startupOf(r),
      startupCut: startupCutOf(r),
      v: ROW_V,
      schema: r.schema || 1,
      bytes: r.transcript_bytes || 0,
      sha: sha || '',
    };
    if (packed.size) row.evidence = { state: 'packed', fields: [...packed] };
    if (packed.has('calls')) {
      row.docShell = null;
      row.skillCalls = null;
      row.defaultAt = null;
      row.spawned = null;
      row.evidenceUnavailable = ['docShell', 'skillCalls', 'defaultAt', 'spawned'];
      // Direct file attention remains known; the additional shell channel does
      // not. Keep that distinction beside the combined document measure.
      row.docFilesPartial = true;
    }
    return row;
  }

  function durationMins(a, b) {
    const t0 = Date.parse(a || ''), t1 = Date.parse(b || '');
    if (!Number.isFinite(t0) || !Number.isFinite(t1) || t1 < t0) return 0;
    return Math.round((t1 - t0) / 60000);
  }

  // WHEN A ROW LAST DID ANYTHING, and the one key every ordering and every
  // time scope in the Sessions view reads. Defined here, beside the row shape,
  // and exported, so the cache's own sort and the view's tree sort cannot
  // disagree about what "newest" means: they did until 2026-09-04, when both
  // read `started` and the pane put a session that began earlier and was still
  // running below one that had opened later and stopped.
  //
  // `ended` is the record's last recorded turn, so it advances on every Stop
  // while a session is live. `started` is the fallback for a row too old or too
  // partial to carry one, and the empty string sorts last, which is where a row
  // that can say nothing about its own time belongs.
  //
  // ISO-8601 in Z, so a string compare IS a time compare, and no Date.parse is
  // needed to order. The scopes below parse because they measure a distance.
  function lastAt(r) { return String(r?.ended || r?.started || ''); }

  // ── Cross-session rollup: which files the estate is actually working ────────
  // The aggregate the read-tracking task wants, computed here so both the
  // Sessions view and anything later (the Docs registry's readership column)
  // read one derivation instead of two. Per path: total accesses, how many
  // DISTINCT sessions touched it, and when it was last touched.
  //
  // Distinct sessions is the number that resists a single session's habits: one
  // session editing a file forty times says the session was busy, while ten
  // sessions opening it says the file is load-bearing.
  //
  // `field` picks which slice of the row to fold: `files` for the estate's
  // busiest-files panel, `docFiles` for the docs registry's readership column.
  // One derivation with two inputs rather than two derivations, so the two
  // numbers cannot come to mean different things.
  function fileAttention(rows, cap = 200, field = 'files') {
    const by = new Map();
    for (const row of rows || []) {
      for (const [path, n] of row[field] || []) {
        let e = by.get(path);
        if (!e) by.set(path, (e = { path, count: 0, sessions: 0, last: '' }));
        e.count += n;
        e.sessions += 1;
        if ((row.started || '') > e.last) e.last = row.started || '';
      }
    }
    return [...by.values()]
      .sort((a, b) => (b.sessions - a.sessions) || (b.count - a.count) || a.path.localeCompare(b.path))
      .slice(0, cap);
  }

  // ── Fold ───────────────────────────────────────────────────────────────────
  // `fetched` is { "<repo path>": {record, sha} } for the records this crawl
  // actually read; every other row carries forward from `prev` unchanged. The
  // scope is the full path list the crawl saw, so a record DELETED from the
  // store leaves the cache, while a record the crawl simply did not re-read
  // stays. That distinction is the same one buildCache draws in the activity
  // cache, and for the same reason: a pass that never looked at something must
  // not be able to delete it.
  // `titles` is the second input: { at, path, byId } from the dated export, or
  // null when the crawl could not read one. Null carries the previous fold's
  // titles and its `titlesAt` forward untouched, so a missing export never
  // blanks a title that was already known.
  // The previous fold's rows keyed by store path. A row carries the blob sha
  // and the row version, which is all the next crawl diffs on, so the file no
  // longer stores a second copy of every row under `byPath`: that copy was
  // byte-identical to `rows` and was 2.9 MB of a 7.4 MB file on 2026-09-02,
  // read whole by every pane that mounted. A file written before that date
  // still carries one, and is read through it when it has no rows.
  function priorRows(prev) {
    if (Array.isArray(prev?.rows) && prev.rows.length) return prev.rows.map(r => [pathOf(r), r]);
    return Object.entries(prev?.byPath || {});
  }

  // THE PROSE LEAVES THE ROW. A row used to carry the session's scroll back
  // (`turns`), its closing states and its closing reply whole, which made the
  // file mostly transcript: 2.4 MB of the 4.5 MB that remained on 2026-09-02
  // after the `byPath` copy went, read by every pane that mounted Sessions or
  // Branches. What reads that prose is the reply and states cards, one row at
  // a time, and the session brief, which already fetches the record on open.
  // So summarize() still derives it (the browser runs the same summarizer on
  // the record a card opens) and the fold strips it before the row is stored,
  // carried rows included, so an existing file thins on its next commit with
  // no record re-read. `state` (the closing state scalar), `ask` and `askAt`
  // stay: the list and the Sessions tabs draw them.
  const PROSE_KEYS = ['turns', 'states', 'statesCut', 'reply', 'replyAt', 'replyCut'];
  function leanRow(row) {
    if (!row || typeof row !== 'object') return row;
    const out = { ...row };
    for (const k of PROSE_KEYS) delete out[k];
    if (OPENS.test(out.ask || '')) out.ask = unwrapped(out);
    return out;
  }

  // An ask stored before 2026-12-24 opens with Antigravity's <USER_REQUEST>
  // wrapper (kits/session-record.js, requestText), and a carried row's record
  // is not read again. ASK_CHARS usually cut the closing tag off, so it is put
  // back for the rule to match.
  const OPENS = /^\s*<USER_REQUEST>/;
  function unwrapped(row) {
    const whole = /<\/USER_REQUEST>/.test(row.ask) ? row.ask : row.ask.replace(/<\/?[A-Z_]*$/, '') + '</USER_REQUEST>';
    return window.SessionRecord?.requestText(row, whole) ?? row.ask;
  }

  function buildCache(prev, fetched, paths, nowISO, titles) {
    const priorByPath = new Map(priorRows(prev));
    const scope = paths ? new Set(paths) : null;
    const byPath = {};
    for (const [path, row] of priorByPath) {
      if (scope && !scope.has(path)) continue;   // gone from the store
      byPath[path] = leanRow(row);
    }
    for (const [path, hit] of Object.entries(fetched || {})) {
      if (!hit) continue;
      // A refetched record is summarized fresh and so arrives with no title.
      // withTitles below re-joins it; where the export is unread, the previous
      // row's title is carried across explicitly, since the record cannot
      // supply one and losing it on a refetch would blank exactly the rows a
      // reader is most likely to be looking at.
      const row = summarize(hit.record, hit.sha);
      const priorTitle = priorByPath.get(path)?.title;
      if (priorTitle && !row.assistant) row.title = priorTitle;
      byPath[path] = leanRow(row);
    }
    // Newest by LAST ACTIVITY, not by start, and the cap is taken off that
    // order. A session runs for hours here (median well past one, and 154 of
    // 304 rows end on a later calendar day than they began), so the two orders
    // are genuinely different lists: 258 of 304 rows land in a different slot.
    // Start time is also the wrong key for a cap, since it would drop a
    // long-running session that is still being worked in favour of a short one
    // that opened later and finished first.
    //
    // The id breaks a tie, because the fallback would otherwise be the order
    // `byPath` was populated in, and that differs between a cold crawl and an
    // incremental one. This file is COMMITTED, so an order that flaps on
    // nothing is a diff on nothing, every crawl.
    const ordered = Object.entries(byPath)
      .sort(([, a], [, b]) => lastAt(b).localeCompare(lastAt(a))
                           || String(a.id || '').localeCompare(String(b.id || '')));
    const rows = withTitles(ordered.slice(0, ROW_CAP).map(([, r]) => r), titles);
    // PAST THE CAP, and remembered, or read again on every pass. A record this
    // fold read and did not keep has no row, so stalePaths could not tell it
    // from a new one, and every crawl re-read the whole overflow to drop it
    // again. Measured 2026-10-05: 525 records, 125 of them past the cap,
    // against 120 reads a pass, so no pass was ever complete, the app's
    // listing gate never tripped, and each check read 120 records for nothing.
    // So the overflow is kept as path to blob sha, and a record whose sha still
    // matches is not stale. Carried only while the cache is full: a cache with
    // room left must read its capped records to fill it, and dropping them
    // here is what makes stalePaths report them. Keyed to ROW_V, since a new
    // summarizer may order rows differently.
    const capped = {};
    if (ordered.length >= ROW_CAP) {
      const prior = prev?.cappedV === ROW_V ? (prev?.capped || {}) : {};
      for (const [path, sha] of Object.entries(prior))
        if ((!scope || scope.has(path)) && !(path in byPath)) capped[path] = sha;
      for (const [path, row] of ordered.slice(ROW_CAP)) capped[path] = row.sha || '';
    }
    const cappedOut = Object.fromEntries(Object.entries(capped).sort(([a], [b]) => a.localeCompare(b)));
    return {
      generatedAt: nowISO,
      count: rows.length,
      ...(Object.keys(cappedOut).length ? { capped: cappedOut, cappedV: ROW_V } : {}),
      // The export's own date, top level because it is a fact about the whole
      // title column rather than about any one row. A surface that shows a
      // title has to be able to say how old it is: a dated snapshot behind a
      // live view is exactly the case that reads as current.
      titlesAt: titles ? (titles.at || '') : (prev?.titlesAt || ''),
      titlesFrom: titles ? (titles.path || '') : (prev?.titlesFrom || ''),
      rows,
      attention: fileAttention(rows),
      // The docs/ rollup, uncapped for the same reason docFiles is: a registry
      // row that renders nothing must mean nobody opened the file, never that
      // the file fell off the end of a list.
      docAttention: fileAttention(rows, Infinity, 'docFiles'),
      // Invocation rather than access, and uncapped for the same reason: the
      // library is small and a skill that fired once must not fall off a list,
      // since "never invoked" is the answer this rollup exists to give.
      // `path` on each row is a skill name, not a path; the fold is shared and
      // the key space is not.
      skillAttention: fileAttention(rows, Infinity, 'skillCalls'),
      // Presence rather than access, so it is folded by its own function and
      // must never be summed with either rollup above.
      startupAttention: startupAttention(rows),
    };
  }

  // The store path a row came from, rebuilt from its own fields. Records are
  // named sessions/YYYY/MM/YYYY-MM-DD-<short>.json by record.py; deriving it
  // rather than storing it keeps the row from carrying the same string twice.
  function pathOf(row) {
    const day = row.day || (row.started || '').slice(0, 10);
    return `sessions/${day.slice(0, 4)}/${day.slice(5, 7)}/${day}-${row.id}.json`;
  }

  // The session's name, derived from the branch the harness opened for it.
  //
  // A record has no title and cannot get one: measured 2026-08-10, the string
  // shown in Claude is generated server-side and reaches the container through
  // no channel at all (web-tools-private sessions/README.md, "The third name,
  // and why the record cannot have it"). What the harness does put in the
  // container is a branch whose slug it built from that same title, so this is
  // the title after slugification and truncation. `FAB naming convention` is on
  // file as `claude/fab-naming-todqvq`, which is why callers present it as a
  // derived name and never as the title.
  //
  // Derived here rather than stored on the row on purpose. The row already
  // carries `branches`, so computing it costs nothing, and a new stored field
  // would bump ROW_V and force a full re-crawl of the store to populate a string
  // that was already sitting in the row.
  const CLAUDE_BRANCH_RE = /^claude\/(.+?)-[a-z0-9]{6}$/;

  function nameOf(row) {
    const branches = (row && row.branches) || [];
    for (const b of branches) {
      const m = CLAUDE_BRANCH_RE.exec(String(b || ''));
      if (m) return m[1];
    }
    // A hand-named branch has no uniquifier to strip, and mangling one would be
    // worse than showing it whole. `branches` already excludes main.
    return String(branches[0] || '');
  }

  // ── The real title, joined from a dated export ─────────────────────────────
  // The name above is the title after slugification; this is the title itself.
  // It cannot be captured, but it CAN be fetched somewhere else: a Dispatch
  // session running on the desktop where the browser login lives scrapes the
  // claude.ai/code sidebar and commits one dated CSV per capture to
  // mehrlander/chat-histories under claude-code-web/ (title, url, session_id,
  // status). This is the join back.
  //
  // Three properties are load-bearing and are the reason the join sits here
  // rather than in summarize():
  //
  // - **It is a SECOND input, not a record field.** A record is captured and
  //   never revisited; a title is fetched later and can change again. Putting
  //   it on the derived row keeps the captured layer untouched, which is what
  //   web-tools task session-titles-from-export-4vgu4x asked for.
  // - **It is applied to every row on every fold**, not only to the records a
  //   pass re-read. A row's blob sha never moves again once its session ends,
  //   so a title joined inside summarize() would reach only the handful of
  //   records the crawl happened to refetch and would need a ROW_V bump and a
  //   full re-crawl to reach the rest. Applied here it costs nothing and no
  //   version bump.
  // - **A missing export costs accuracy, not function.** `titles` of null
  //   leaves every row's `title` exactly as the previous cache had it, so a day
  //   the desktop slept shows yesterday's titles rather than a page of blanks.
  //   Every consumer falls back per ROW to nameOf(), never per surface.
  const TITLES_REPO = 'mehrlander/chat-histories';
  const TITLES_DIR = 'claude-code-web';
  const TITLES_FILE_RE = /(?:^|\/)(\d{4}-\d{2}-\d{2})-sessions\.csv$/;

  // The bare id inside a harness session URL. The record stores `agent_session`
  // whole ("https://claude.ai/code/session_01…") and the export's `session_id`
  // column is the bare "session_01…", so one side has to be reduced to the
  // other; reducing the URL is the safe direction, since the export carries
  // both forms and the record carries only one.
  function sessionIdOf(agent) {
    const m = /(session_[A-Za-z0-9]+)/.exec(String(agent || ''));
    return m ? m[1] : '';
  }

  // The newest export in a directory listing, by the date in its own filename.
  // Entries are GitHub contents rows ({name, path}); anything not matching the
  // dated-CSV shape is ignored, so the folder's README costs nothing.
  //
  // The filename's date is what the surface shows as "titles as of". It is the
  // export's own declared convention (claude-code-web/README.md) and it is what
  // a person reads off the file. It is NOT cross-checked against the contents,
  // which is worth knowing: the first snapshot on file, 2026-08-04-sessions.csv,
  // contains sessions through 2026-08-09 and was committed 2026-08-10, so its
  // name understates it by five days. A misnamed export makes this claim older
  // than the truth, which is the safe direction to be wrong in; the fix belongs
  // in the export, and renaming the file there corrects the display here with no
  // change to this code.
  function newestExport(entries) {
    let best = null;
    for (const e of entries || []) {
      const m = TITLES_FILE_RE.exec(String(e?.path || e?.name || ''));
      if (!m) continue;
      if (!best || m[1] > best.at) best = { at: m[1], path: e.path || e.name };
    }
    return best;
  }

  // { "session_01…": "The title" } from one export's CSV text. Header-driven
  // through the shared CSV kit, because a title carries commas ("Session title
  // capture in history, adjusted" is on file) and a split on comma would cut it
  // in half and shift every later column.
  function parseTitles(text) {
    const out = {};
    for (const r of window.Csv?.rows?.(text) || []) {
      const id = sessionIdOf(r.session_id || r.url || '');
      const title = String(r.title || '').trim();
      if (id && title) out[id] = title;
    }
    return out;
  }

  // Rows with `title` set where the export names them. Returns new row objects
  // rather than mutating: the carried-forward rows are the SAME objects the
  // previous cache holds, and cacheChanged() compares this fold against that
  // one afterwards, so mutating in place would edit the thing being compared
  // and a new export would read as no change at all.
  function withTitles(rows, titles) {
    if (!titles) return rows;              // export unread: rows keep what they had
    const by = titles.byId || {};
    return (rows || []).map(row => {
      if (row.assistant) return row;
      const t = by[sessionIdOf(row.agent)] || (titles.partial ? row.title : '') || '';
      if (t === (row.title || '')) return row;
      const next = { ...row };
      if (t) next.title = t; else delete next.title;
      return next;
    });
  }

  // ── Titles seen in the records ────────────────────────────────────────────
  // The export is a manual capture and goes stale: from 2026-08-23 to
  // 2026-12-24 there was none, and no session on file carried a title. But a
  // session that lists, reads, starts or renames sessions through the
  // claude-code-remote tools gets each one's title in the answer, and its
  // record keeps the answer. On 2026-12-24 those answers named all 201 Claude
  // sessions in the cache. So the crawl takes titles from the records it reads
  // anyway and keeps them in SEEN_PATH, { at, titles: { id: [title, at] } },
  // where `at` is when the title was seen. The file covers sessions the cache
  // has no row for, which sessions/tools/search.py names from it too.
  const SEEN_PATH = 'state/session-titles.json';
  const TITLE_CALL = /claude[-_]code[-_]remote__(?:list_sessions|get_session|create_session|set_session_title)$/i;
  const TITLED = /"id"\s*:\s*"(session_[A-Za-z0-9]+)"\s*,\s*"title"\s*:\s*("(?:[^"\\]|\\.)+")/g;

  // { id: [title, at] } from one record's calls and its agents', the latest
  // sighting of each.
  function titlesIn(rec) {
    const out = {};
    for (const calls of [rec?.calls, ...(rec?.agents || []).map(a => a?.calls)]) {
      for (const c of calls || []) {
        if (c?.ok === false || !TITLE_CALL.test(String(c?.name || ''))) continue;
        const text = typeof c.saved === 'string' ? c.saved : String(c.body || '');
        for (const [, id, quoted] of text.matchAll(TITLED)) {
          let title = '';
          try { title = JSON.parse(quoted).trim(); } catch { /* cut mid-escape */ }
          if (title && (!out[id] || (c.at || '') >= out[id][1])) out[id] = [title, c.at || ''];
        }
      }
    }
    return out;
  }

  // The kept file with new sightings added; `prev` itself when they say nothing
  // new. A title's own time moves only when the title does, and `at`, the
  // newest sighting of any, counts as news once a day.
  function mergeSeen(prev, found) {
    const titles = { ...(prev?.titles || {}) };
    let at = prev?.at || '', moved = false;
    for (const seen of found) for (const [id, [title, when]] of Object.entries(seen)) {
      if (when > at) at = when;
      const had = titles[id];
      if (had && (had[0] === title || when < had[1])) continue;
      titles[id] = [title, when]; moved = true;
    }
    if (!moved && at.slice(0, 10) === String(prev?.at || '').slice(0, 10)) return prev || null;
    return { at, titles: Object.fromEntries(Object.entries(titles).sort(([a], [b]) => a.localeCompare(b))) };
  }

  // The export and the sightings as one `titles` input for withTitles. For a
  // session both name, a sighting on or after the export's day wins. `partial`
  // says the export was not read, so a row it may have named keeps its title.
  function joinTitles(exported, seen) {
    const sightings = Object.entries(seen?.titles || {});
    if (!sightings.length) return exported;
    const since = exported?.at || '', day = String(seen.at || '').slice(0, 10);
    const byId = { ...(exported?.byId || {}) };
    for (const [id, [title, at]] of sightings) if (!byId[id] || at.slice(0, 10) >= since) byId[id] = title;
    return { ...(day >= since ? { at: day, path: SEEN_PATH } : { at: since, path: exported.path }),
             byId, partial: !exported };
  }

  // ── Topics, joined from the follow-up's rollup ────────────────────────────
  // web-tools-private's sessions/tools/poll_followup.py, run on the Lenovo,
  // writes a companion per record under sessions/topics/ and folds them into
  // one file, TOPICS_PATH: per short id, a title, topics and a summary written
  // by Gemini, plus two counts computed from the record. This joins the first
  // three onto rows.
  //
  // ON READ, BY THE PANE, NOT IN buildCache, which is the other half of the
  // titles join above and the opposite choice. The titles export lives in
  // another repo and is folded into the cache so search.py can read titles off
  // the cache; the topics rollup sits in the cache's own repo and is already
  // one small derived file, so copying it into state/sessions.json would add a
  // second owner and a cache commit per follow-up publish, for nothing a reader
  // could not get by reading the rollup. It also lands without a crawl.
  //
  // FOUR FIELDS, PREFIXED, so a row says where each came from: `topics`,
  // `topicTitle`, `topicSummary`, and `topicAgenda`, the session as stretches
  // of turns (see topicStretches). From rollup 3, `topicStatus` and
  // `topicOpen` too (see topicStatuses). A row the rollup does not name loses any it
  // carried, so a re-join with a newer rollup never leaves a stale summary
  // standing. New objects only where something changed, as withTitles does.
  // On the registry's `background` branch, where the daemon writes it, the
  // same branch as the errands (kits/errands.js BRANCH).
  const TOPICS_PATH = 'state/session-topics.json';
  const TOPICS_REF = 'background';
  const TOPIC_KEYS = ['topics', 'topicTitle', 'topicSummary', 'topicAgenda', 'turn_count', 'topicStatus', 'topicOpen', 'topicInquiries'];

  // ── The list's slim copy of the rollup ────────────────────────────────────
  // The rollup is 4.5 MB as committed (1,407 sessions on 2026-12-14), and the
  // Sessions list read and parsed all of it on every open. The list needs
  // only what withTopics joins and what a row's topic card reads (`path`,
  // `analyzed_at`); a status's `evidence`, and the record's
  // bookkeeping (engine, model, prompt_sha, counts the row does not show),
  // stay in the rollup and in the per-session companion the session page
  // reads when a session opens. Kept fields are copied as they are, so
  // withTopics reads a slim entry exactly as it reads a full one.
  //
  // DERIVED IN THE BROWSER, KEPT BY BLOB SHA. No generator writes a slim
  // file, and the rollup's writer (poll_followup.py) runs on the Lenovo, so
  // the first read of a rollup sha in a browser downloads it whole, slims it
  // and keeps the slim text in IndexedDB under that sha (the user-calls
  // shaStore). Every later open reads the rollup's metadata (one contents
  // call, no body), finds its sha kept, and parses the slim text alone.
  const SLIM_ENTRY = ['day', 'path', 'analyzed_at', 'title', 'topics', 'turn_count', 'summary', 'inquiries'];
  const SLIM_STRETCH = ['topic', 'kind', 'area', 'minor', 'turns', 'at', 'state', 'prs'];
  const SLIM_STATUS = ['topic', 'status', 'waits_on', 'waiting', 'basis'];
  const pick = (o, keys) => {
    const out = {};
    for (const k of keys) if (o[k] != null && o[k] !== '') out[k] = o[k];
    return out;
  };
  function slimTopics(doc) {
    const out = {};
    for (const [id, t] of Object.entries((doc && doc.sessions) || {})) {
      if (!t || typeof t !== 'object') continue;
      const e = pick(t, SLIM_ENTRY);
      if (Array.isArray(t.agenda)) e.agenda = t.agenda.map(s => (s && typeof s === 'object' ? pick(s, SLIM_STRETCH) : s));
      if (Array.isArray(t.topic_status)) e.topic_status = t.topic_status.map(s => (s && typeof s === 'object' ? pick(s, SLIM_STATUS) : s));
      out[id] = e;
    }
    return { version: doc?.version ?? null, count: doc?.count ?? Object.keys(out).length, slim: true, sessions: out };
  }
  const TOPICS_STORE = 'wt-session-topics-slim';
  const topicsStore = () => {
    try { return window.UserCalls?.shaStore?.(TOPICS_STORE) || null; } catch { return null; }
  };
  // `gh` reads the registry at TOPICS_REF. Resolves to the slim document and
  // how it was had: 'kept' (IndexedDB), 'read' (downloaded and slimmed) or
  // 'whole' (no sha to key by, so slimmed without keeping). A failed read
  // rejects, as the full read did.
  async function readSlimTopics(gh, { store = topicsStore() } = {}) {
    let sha = '';
    try {
      const meta = await gh.req('contents/' + TOPICS_PATH + '?ref=' + encodeURIComponent(TOPICS_REF));
      sha = meta && !Array.isArray(meta) && typeof meta.sha === 'string' ? meta.sha : '';
    } catch {}
    if (sha && store) {
      try {
        const text = (await store.getMany([sha])).get(sha);
        if (text) return { doc: JSON.parse(text), sha, how: 'kept' };
      } catch {}
    }
    const slim = slimTopics(JSON.parse((await gh.get(TOPICS_PATH)).text));
    if (!sha || !store) return { doc: slim, sha, how: 'whole' };
    try {
      await store.putMany([[sha, JSON.stringify(slim)]]);
      await store.keep(new Set([sha]));
    } catch {}
    return { doc: slim, sha, how: 'read' };
  }
  function withTopics(rows, doc) {
    const by = (doc && doc.sessions) || {};
    return (rows || []).map(row => {
      if (!row) return row;
      const t = by[row.id];
      const had = TOPIC_KEYS.some(k => k in row);
      if (!t && !had) return row;
      const next = { ...row };
      for (const k of TOPIC_KEYS) delete next[k];
      if (!t) return next;
      const topics = Array.isArray(t.topics) ? t.topics.filter(x => typeof x === 'string' && x) : [];
      if (topics.length) next.topics = topics;
      if (typeof t.title === 'string' && t.title) next.topicTitle = t.title;
      if (typeof t.summary === 'string' && t.summary) next.topicSummary = t.summary;
      if (typeof t.turn_count === 'number' && t.turn_count) next.turn_count = t.turn_count;
      const agenda = topicStretches(t.agenda);
      if (agenda.length) next.topicAgenda = agenda;
      const status = topicStatuses(t.topic_status);
      if (status.length) {
        next.topicStatus = status;
        next.topicOpen = status.filter(x => x.status === 'open').length;
      }
      // The inquiry records the session addressed (rollup 4's `inquiries`),
      // by id only: the Topics tab joins on the id and nothing else.
      const inq = t.inquiries && typeof t.inquiries === 'object' && !Array.isArray(t.inquiries)
        ? Object.keys(t.inquiries).filter(Boolean).sort() : [];
      if (inq.length) next.topicInquiries = inq;
      return next;
    });
  }

  // ── The agenda, as the session page draws it ──────────────────────────────
  // One entry per STRETCH of the session, in order: the topic it worked on and
  // the user turns it spans, numbered from 0 as the record's `prompts` are. A
  // topic may own several stretches, which is a return to earlier work, and
  // that is the shape this exists to carry; the chips above are one per topic
  // and cannot.
  //
  // TWO SHAPES IN, ONE OUT. Format 4 (web-tools-private sessions/topics/
  // README.md) gives each stretch `kind`, `minor`, `at` (when its first turn
  // was sent) and `state` (the last closing state said inside it), and its
  // stretches are contiguous by construction. Format 3 gave a topic and a turn
  // range and nothing else; those pass with the rest null, and the page places
  // them by turn index instead of by instant.
  const KINDS = ['new', 'improve', 'fix', 'explore'];
  function topicStretches(agenda) {
    if (!Array.isArray(agenda)) return [];
    const out = [];
    for (const e of agenda) {
      const topic = typeof e?.topic === 'string' ? e.topic.trim() : '';
      const turns = Array.isArray(e?.turns) ? e.turns.map(Number) : [];
      if (!topic || turns.length !== 2 || !turns.every(Number.isInteger) || turns[1] < turns[0]) continue;
      const st = e.state && typeof e.state === 'object' && typeof e.state.glyph === 'string' ? e.state : null;
      out.push({
        topic, start: turns[0], end: turns[1],
        kind: KINDS.includes(e.kind) ? e.kind : null,
        area: typeof e.area === 'string' && e.area.trim() ? e.area.trim() : null,
        minor: e.minor === true,
        at: typeof e.at === 'string' ? e.at : '',
        state: st && { glyph: st.glyph, name: String(st.name || ''), line: String(st.line || ''), at: String(st.at || '') },
        prs: Array.isArray(e.prs) ? e.prs.filter(x => typeof x === 'string' && x) : [],
      });
    }
    return out.sort((a, b) => a.start - b.start);
  }

  // ── A topic's status: done, open or dropped ───────────────────────────────
  // Rollup 3 (web-tools-private sessions/topics/README.md, format 7) gives each
  // topic a status, decided from the record first and by Gemini where the
  // record is silent (`basis`), and for an open one who moves next
  // (`waits_on`: owner, session, external) and a short phrase (`waiting`).
  // Anything off those lists reads as no status rather than as a guess.
  const STATUSES = ['done', 'open', 'dropped'];
  const WAITS_ON = ['owner', 'session', 'external'];
  function topicStatuses(list) {
    if (!Array.isArray(list)) return [];
    const out = [];
    for (const e of list) {
      const topic = typeof e?.topic === 'string' ? e.topic.trim() : '';
      if (!topic || !STATUSES.includes(e.status)) continue;
      const open = e.status === 'open';
      out.push({
        topic, status: e.status,
        waits_on: open && WAITS_ON.includes(e.waits_on) ? e.waits_on : null,
        waiting: open && typeof e.waiting === 'string' ? e.waiting : '',
        basis: typeof e.basis === 'string' ? e.basis : '',
        evidence: typeof e.evidence === 'string' ? e.evidence : '',
      });
    }
    return out;
  }

  // The session's topics as a LIST, which is the head of the session page:
  // each distinct topic once, in the order the session first reached it, with
  // every stretch it owns, how many turns those cover, and the state its LAST
  // stretch ended on, which is the honest answer to "did this get finished".
  // `first` is the index of its first stretch, which is what a tap jumps to.
  // Minor asides are kept and flagged; the page decides whether to show them.
  // A status as one line to the owner, who is "you": '' for done or none,
  // since a done topic's closing glyph already says it.
  const WAITS_WORDS = { owner: 'Waits on you', session: 'Waits on the session', external: 'Waits on someone outside' };
  function statusNote(st) {
    if (!st || st.status === 'done') return '';
    if (st.status === 'dropped') return 'Dropped';
    return (WAITS_WORDS[st.waits_on] || 'Open') + (st.waiting ? ': ' + st.waiting : '');
  }

  // The mark an open topic carries for who moves next, the same in the
  // Sessions list and on the session page, with the words its tip gives.
  const WAITS_MARKS = {
    owner: { icon: 'ph-user-circle', tip: 'Waits on you' },
    session: { icon: 'ph-terminal-window', tip: 'Waits on the session' },
    external: { icon: 'ph-globe-simple', tip: 'Waits on someone outside' },
  };
  function statusMark(st) {
    return st && st.status === 'open' ? (WAITS_MARKS[st.waits_on] || { icon: 'ph-hourglass-medium', tip: 'Open' }) : null;
  }

  function topicList(stretches, statuses) {
    const by = new Map();
    const status = new Map(topicStatuses(statuses).map(x => [x.topic.toLowerCase(), x]));
    (stretches || []).forEach((s, i) => {
      const key = s.topic.toLowerCase();
      let t = by.get(key);
      if (!t) {
        t = { topic: s.topic, kind: s.kind, area: s.area || null, minor: s.minor, first: i, spans: [], turns: 0, state: null,
              status: status.get(key) || null };
        by.set(key, t);
      }
      t.spans.push([s.start, s.end]);
      t.turns += s.end - s.start + 1;
      t.kind = t.kind || s.kind;
      t.area = t.area || s.area || null;
      t.minor = t.minor && s.minor;
      // The LAST stretch's state, even when that is none: a topic that ended
      // on 🟣 and was then reopened without closing again is not merged.
      t.state = s.state;
    });
    return [...by.values()];
  }

  // ── Areas: the topics grouped across sessions ─────────────────────────────
  // Each topic carries an area from a closed list (web-tools-private
  // sessions/tools/topic-areas.csv), which is what lets topics with unique
  // names group at all. One entry per area: how many sessions worked in it,
  // how many topics, those topics by kind, and the newest day. Minor asides
  // are left out, as everywhere topics are counted. Busiest first.
  function areaCounts(rows) {
    const by = new Map();
    for (const r of rows || []) {
      const here = new Map();                  // area -> Map(topic key -> kind)
      for (const s of (r && r.topicAgenda) || []) {
        if (!s || !s.area || s.minor) continue;
        const topics = here.get(s.area) || new Map();
        const key = String(s.topic || '').toLowerCase();
        if (!topics.has(key)) topics.set(key, s.kind || null);
        here.set(s.area, topics);
      }
      for (const [area, topics] of here) {
        const e = by.get(area) || { area, sessions: 0, topics: 0, kinds: {}, last: '' };
        e.sessions += 1;
        e.topics += topics.size;
        for (const kind of topics.values()) if (kind) e.kinds[kind] = (e.kinds[kind] || 0) + 1;
        if ((r.day || '') > e.last) e.last = r.day || '';
        by.set(area, e);
      }
    }
    return [...by.values()].sort((a, b) => (b.sessions - a.sessions) || a.area.localeCompare(b.area));
  }

  // ── Topics across sessions: the Sessions view's Topics tab ───────────────
  // The view inquiry topics-view-b7jhda asked for in question 5: every
  // session's topics, laid out to find patterns (area by month), threads
  // (topics in different sessions that share a pull request, the only key
  // its identity study found linking topics in any number) and connections
  // (recurring names, and the inquiries a topic's session addressed).
  //
  // THE UNIT is one topic of one session: a distinct pair of session and
  // topic name, the unit the inquiry's qualification and identity material
  // counted. Minor asides are left out, as the Areas tab leaves them out. A
  // topic's kind and area are its first stretch's; its pull requests are the
  // union over its stretches; its day is its first stretch's.
  //
  // THE BUDGET DRS SPLIT IS A DRAFT, applied here and nowhere else. User
  // call 8873f981-topics-drs-split asks the owner whether to adopt these
  // eight sub-areas; adopting them means rows in web-tools-private's
  // sessions/tools/topic-areas.csv, after which Gemini assigns them and this
  // list retires. Until then a Budget DRS topic is placed by the first rule
  // whose pattern its name matches, case-insensitive, copied from
  // inquiries/materials/topics-view-b7jhda/budget_drs_split.py.
  const DRS_AREA = 'Budget DRS';
  const DRS_DRAFT_SPLIT = [
    ['DRS packages', 'decision package|package|\\bCORE\\b|CORE-PAM|\\bPAM\\b|Portals|OneWA|\\bIT pool|gated|WaTech'
      + '|IT addend|Appendix B|Voya|\\bTAP\\b|recordkeep|record keeper|\\bfees?\\b'
      + '|reductions? (decision|package|memo|question|workbook|table|submittal)|budget reduction|DRS reduction'
      + '|Agency 740|accessibility (package|budget|requirements|tab)|Digital accessibility'
      + '|\\b9[A-Z]\\b|9[A-Z]-\\d|Prioritization|Packet \\d|PT-\\d+|CC-\\d'],
    ['DRS research', '\\bCEM\\b|Costs tab|probes?\\b|job posting|LEAP|State HR|Workforce|position description|Roles sheet'
      + '|Org view|Proactive Planner|CRM 360|Wayback|Research dive|Budget offices|news'
      + '|Personnel fiscal impact'],
    ['DRS submittal', 'submittal|checklist|\\bABS\\b|ABS\\d|\\bOFM\\b|\\bRPM\\b|measures|transmittal|one-pager'
      + '|open[ -]loops|\\bfiled\\b|Gate 12|cover letter|Requirements tab|\\bTALS\\b|To do tab'
      + '|Budget instructions|Reader guidance|Round four'],
    ['DRS pensions and ACFR', 'ACFR|PEFI|Benefits|Trends|Actuar|CPI|covered comp|payroll|pension|Plan 1|UAAL'
      + '|contribution|GASB|NAGDCA|WSIB|INPRS|SEIU|Returns view|Landscape tab|DPML8Y'
      + '|NAMES row|Small account balance|PFC'],
    ['DRS bills and law', '\\bbills?\\b|fiscal notes?\\b|\\bnotes?\\b|note-sides|Note\\.js|Law view|proviso|\\bHB \\d|ESSB'
      + '|\\bWSL\\b|Legislative|legal liabilit|budget-wa|WA budget landscape|bargaining'],
    ['DRS ledgers and spend', 'AEF05|WebI|AFRS|monthly|\\bfunds?\\b|Fund 600|600-[16]|Fund 888|funding|allotments?'
      + '|Desk guide|\\bspend|reversions?|projection|recipe|Workbench|Load tab|paste|expenditure'
      + '|\\bEA\\b|\\bcash\\b|ledger|backup|workbook|Power Query|M queries|checkbook|vendor'
      + '|\\bCSM\\b|Drivers tab|\\bitem|reserve|Headroom|fiscal\\.wa\\.gov|Built view|Budget build'
      + '|outflow|receipt|PowerShell|New-\\w+|\\.ps1|Excel|xlsx|pivot|Named range|\\bcells?\\b'
      + '|Withheld sheets|Stacked bar|Revenue|account|Program index|Fiscal details|GWI'],
    ['DRS data and upkeep', 'schema|lineage|catalog|Data view|register|crosswalk|\\bCross\\b|vocabular|dictionary'
      + '|\\bdim_|item_id|table name|authored|frozen|README|documentation|LAYERS|tracker'
      + '|repository|repo split|cutover|repoint|fn-data|manifests|verif|PR #|pull requests?'
      + '|cleanup|\\breview|assessment|work status|unlanded|Parked|declarations|consistency'
      + '|Source (bundle|README|capability)|dependency|Pinned|data gaps|Data explorer|dataset'
      + '|Data and|Data organization|amount_k|Derived tables|\\bjoin|Entity cards|kit development'
      + '|Pasted data|Windows path|Screenshot tool|Python|archive|loader|Project jots'
      + '|Prototype|conversation summary|claims matrix|Claim-count|divergence|Orchestration'
      + '|Folder-local|triage|Static blurbs'],
    ['DRS app interface', 'sidebar|dock|splitter|split|swipe|deck|mobile|touch|iOS|tooltip|search|PDF|viewer'
      + '|navigation|breadcrumb|hamburger|icon|layout|\\btabs?\\b|pills?\\b|chips|card|view|links?\\b'
      + '|style|Tailwind|daisyUI|render|route|header|pane\\b|scroll|chart|appendix|rail|banner'
      + '|overflow|preview|drawer|table of contents|addressing|parameter|form|rendition|diagram|shading'],
    ['DRS other', '.'],
  ].map(([name, src]) => ({ name, rx: new RegExp(src, 'i') }));
  const DRS_SUB_AREAS = DRS_DRAFT_SPLIT.map(r => r.name);
  function drsSubArea(topic) {
    const t = String(topic || '');
    for (const r of DRS_DRAFT_SPLIT) if (r.rx.test(t)) return r.name;
    return '';
  }

  // Every row's topics as items, newest first. A row with no agenda gives none.
  function topicItems(rows) {
    const out = [];
    for (const r of rows || []) {
      if (!r) continue;
      const by = new Map();
      for (const s of r.topicAgenda || []) {
        if (!s || s.minor || !s.topic) continue;
        const key = s.topic.toLowerCase();
        let it = by.get(key);
        if (!it) {
          const day = (s.at || r.day || '').slice(0, 10);
          it = { key: r.id + '|' + key, sid: r.id, topic: s.topic, name: key, day, month: day.slice(0, 7),
                 kind: s.kind || null, area: s.area || null, sub: '', start: s.start, prs: [],
                 inquiries: r.topicInquiries || [], title: r.topicTitle || r.title || '' };
          if (it.area === DRS_AREA) it.sub = drsSubArea(s.topic);
          by.set(key, it);
        }
        if (!it.kind && s.kind) it.kind = s.kind;
        if (!it.area && s.area) { it.area = s.area; if (it.area === DRS_AREA) it.sub = drsSubArea(s.topic); }
        for (const p of s.prs || []) if (!it.prs.includes(p)) it.prs.push(p);
      }
      out.push(...by.values());
    }
    return out.sort((a, b) => (b.day || '').localeCompare(a.day || '') || a.topic.localeCompare(b.topic));
  }

  // Areas by month: one row per area, largest first, with a count per month
  // and per kind; Budget DRS carries its draft sub-areas as `subs`.
  function topicAreaMonths(items) {
    const months = [...new Set((items || []).map(i => i.month).filter(Boolean))].sort();
    const row = (area) => ({ area, total: 0, cells: months.map(() => 0), kinds: {} });
    const by = new Map(), subs = new Map();
    const add = (e, i) => {
      e.total += 1;
      const m = months.indexOf(i.month);
      if (m >= 0) e.cells[m] += 1;
      if (i.kind) e.kinds[i.kind] = (e.kinds[i.kind] || 0) + 1;
    };
    for (const i of items || []) {
      const area = i.area || 'No area';
      if (!by.has(area)) by.set(area, row(area));
      add(by.get(area), i);
      if (i.sub) {
        if (!subs.has(i.sub)) subs.set(i.sub, row(i.sub));
        add(subs.get(i.sub), i);
      }
    }
    const areas = [...by.values()].sort((a, b) => b.total - a.total || a.area.localeCompare(b.area));
    const drs = by.get(DRS_AREA);
    if (drs) drs.subs = DRS_SUB_AREAS.filter(n => subs.has(n)).map(n => subs.get(n))
      .sort((a, b) => (a.area === 'DRS other') - (b.area === 'DRS other') || b.total - a.total);
    const max = Math.max(0, ...areas.flatMap(a => a.cells));
    return { months, areas, max };
  }

  // Threads: topics of different sessions joined by a pull request they
  // share, transitively. A pull request that only one session touched joins
  // nothing. Largest first by sessions, then newest.
  function topicThreads(items) {
    const byPr = new Map();
    for (const i of items || []) for (const p of i.prs) {
      if (!byPr.has(p)) byPr.set(p, []);
      byPr.get(p).push(i);
    }
    const parent = new Map();
    const find = (k) => { while (parent.get(k) !== k) { parent.set(k, parent.get(parent.get(k))); k = parent.get(k); } return k; };
    const shared = [...byPr].filter(([, its]) => new Set(its.map(i => i.sid)).size > 1);
    for (const [, its] of shared) for (const i of its) if (!parent.has(i.key)) parent.set(i.key, i.key);
    for (const [, its] of shared) for (const i of its.slice(1)) parent.set(find(i.key), find(its[0].key));
    const groups = new Map();
    for (const [pr, its] of shared) for (const i of its) {
      const root = find(i.key);
      if (!groups.has(root)) groups.set(root, { items: new Map(), prs: new Set() });
      const g = groups.get(root);
      g.items.set(i.key, i);
      g.prs.add(pr);
    }
    return [...groups.values()].map(g => {
      const its = [...g.items.values()].sort((a, b) => (a.day || '').localeCompare(b.day || ''));
      return { key: its[0].key, items: its, prs: [...g.prs].sort(), sessions: new Set(its.map(i => i.sid)).size,
               first: its[0].day, last: its[its.length - 1].day };
    }).sort((a, b) => b.sessions - a.sessions || (b.last || '').localeCompare(a.last || ''));
  }

  // Names that recur: one topic name, as written but for case, in two or
  // more sessions. Most recurring first.
  function recurringTopics(items) {
    const by = new Map();
    for (const i of items || []) {
      if (!by.has(i.name)) by.set(i.name, []);
      by.get(i.name).push(i);
    }
    return [...by.values()].filter(its => new Set(its.map(i => i.sid)).size > 1)
      .map(its => ({ key: its[0].name, topic: its[0].topic, items: its.slice().sort((a, b) => (a.day || '').localeCompare(b.day || '')),
                     sessions: new Set(its.map(i => i.sid)).size }))
      .sort((a, b) => b.sessions - a.sessions || a.topic.localeCompare(b.topic));
  }

  // Inquiries: each inquiry record and the topics of the sessions that
  // addressed it. The join is the session's, not the topic's: the rollup
  // says which inquiries a session addressed, not which of its topics did.
  function topicInquiries(items) {
    const by = new Map();
    for (const i of items || []) for (const id of i.inquiries) {
      if (!by.has(id)) by.set(id, []);
      by.get(id).push(i);
    }
    return [...by].map(([id, its]) => ({ key: id, id, items: its.slice().sort((a, b) => (b.day || '').localeCompare(a.day || '')),
                                          sessions: new Set(its.map(i => i.sid)).size }))
      .sort((a, b) => b.sessions - a.sessions || a.id.localeCompare(b.id));
  }

  // Whether a row answers the `&topic=` filter, which takes a topic's name, an
  // area (the Areas tab narrows the list through it), or a status:
  // `status:open` for a session with any open topic, `status:open:owner` (or
  // `:session`, `:external`) for one whose open topic waits on that party, and
  // `status:done` or `status:dropped` likewise.
  function statusSpec(t) {
    const m = /^status:(done|open|dropped)(?::(owner|session|external))?$/.exec(String(t || ''));
    return m ? { status: m[1], waits_on: m[2] || null } : null;
  }
  function carriesTopic(row, t) {
    if (!t) return true;
    const want = statusSpec(t);
    if (want) return (row?.topicStatus || []).some(x => x.status === want.status
      && (!want.waits_on || x.waits_on === want.waits_on));
    return (row?.topics || []).includes(t)
      || (row?.topicAgenda || []).some(s => s && s.area === t);
  }

  // The name to SHOW for a session: the exported title where one is known,
  // Gemini's title where the rollup has one, the branch-derived name
  // otherwise. The export outranks Gemini because it is the name the owner
  // gave the session; Gemini's outranks the slug because a slug is a cut
  // prefix of that name. The fallback is per row rather than per surface, so a
  // view never goes blank for the 44 records that predate `agent_session`
  // while showing titles for the ones beside them.
  // `?showhidden=` lets an address show what the registry's hide list keeps
  // out of the session views: `showhidden=1` every hidden repo, and
  // `showhidden=fun,drop` the repos it names, by short or full name. It is
  // not a view key, so the shell keeps it across view changes, and it changes
  // no stored list. Takes the hidden names and returns the ones still hidden.
  function unhide(names, search = (typeof location !== 'undefined' ? location.search : '')) {
    const v = new URLSearchParams(search).get('showhidden');
    if (v == null) return names;
    if (v === '' || v === '1' || v === 'all') return new Set();
    const short = (n) => String(n).split('/').pop();
    const shown = new Set(v.split(',').map(x => short(x.trim())).filter(Boolean));
    return new Set([...names].filter(n => !shown.has(short(n))));
  }

  function labelOf(row) {
    return (row && (row.title || row.topicTitle)) || nameOf(row);
  }

  // ── What a ROW says, as searchable segments ────────────────────────────────
  //
  // The Sessions pane's text box matches on this, and it reaches exactly as far
  // as the row does, which is the one thing a consumer has to be able to state.
  // THE PROSE LEFT THE ROW on 2026-09-02 (see PROSE_KEYS above), so a phrase
  // said in the middle of a session is not here and no filter over these rows
  // can find it. What is here is the opening ask at ASK_CHARS, the two names,
  // and the work's own vocabulary: repos, branches, files, docs, skills, tools.
  // The exhaustive pass is EstateSearch.sessions, which opens every record and
  // costs the whole store; the pane routes to it rather than pretending to it.
  //
  // LABELLED, like nameSegs in kits/estate-search.js and searchSegs in
  // kits/chat-archive.js: one box searches a dozen fields, so the matched
  // segment can become a hit's note line and say which field answered.
  //
  // A PATH IS A SEGMENT OF ITS OWN, never folded into a run of paths, because
  // the terms-are-ANDed rule below is applied across the joined text: two
  // terms that each match a different file are a real answer here, since the
  // question is about the SESSION rather than about one path.
  function searchSegs(row) {
    const r = row || {};
    const segs = [];
    const push = (label, text) => { if (text) segs.push(label + ': ' + text); };
    push('title', r.title);
    // The follow-up's three, once withTopics has joined them; a row it has not
    // reached simply has none.
    push('title', r.topicTitle);
    for (const t of r.topics || []) {
      push('topic', t);
      if (t.includes('-')) push('topic', t.replace(/-/g, ' '));
    }
    push('summary', r.topicSummary);
    const name = nameOf(r);
    if (name) {
      push('name', name);
      // The hyphenated slug as it is stored AND as it is remembered. Same
      // courtesy nameSegs pays: "fab naming" has to find "fab-naming".
      if (name.includes('-')) push('name', name.replace(/-/g, ' '));
    }
    push('ask', r.ask);
    // The attached files, by name, and kept apart from the ask for the reason
    // askParts lifted them out of it: "COREPAM_Decision_Package.docx" is worth
    // finding a session by and the UUID directory above it is not.
    for (const a of r.attachments || []) push('attachment', a);
    push('id', r.id);
    push('day', r.day);
    for (const x of r.repos || []) {
      push('repo', x && x.name);
      push('branch', x && x.branch);
    }
    for (const nm of r.attached || []) push('attached', nm);
    for (const b of r.branches || []) push('branch', b);
    for (const f of r.files || []) push('file', Array.isArray(f) ? f[0] : f);
    for (const f of r.docFiles || []) push('doc', Array.isArray(f) ? f[0] : f);
    for (const g of r.guides || []) push('guide', Array.isArray(g) ? g[0] : g);
    for (const k of r.skillCalls || []) push('skill', Array.isArray(k) ? k[0] : k);
    for (const t of r.tools || []) push('tool', Array.isArray(t) ? t[0] : t);
    return segs;
  }

  // Every term present somewhere in the row. AND across terms, OR across
  // fields, which is what a person types: "home merge guide" means all three
  // words are about this session, not that one field holds the phrase.
  function matches(row, q) {
    const terms = String(q || '').toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return true;
    const hay = searchSegs(row).join(' ').toLowerCase();
    return terms.every(t => hay.includes(t));
  }

  // ── The pointer ────────────────────────────────────────────────────────────
  //
  // One session as a block of text, for pasting somewhere the session is not.
  //
  // Two readers want this and they cannot use the same line. A PERSON, later,
  // wants something tappable plus enough label to know which session it is
  // before tapping. Another SESSION cannot open a browser page at all: what it
  // can do is read the record out of the store checkout, or run search.py
  // against it.
  //
  // They do not fork, because the short id is already the join key across all
  // three surfaces: it is the record's own filename stem, the argument
  // `search.py --show` takes, and the address pages/session.html accepts as
  // `#id=`. So one block serves both readers, and everything past the id is
  // legibility.
  //
  // The ask is a LABEL, not a summary, and the block is written so it reads as
  // one. It is the OPENING ask, capped at 240 characters by the summarizer, and
  // a long session routinely ends up somewhere else entirely; the derived name
  // and the repos ride on the first line rather than behind it for exactly that
  // reason.
  //
  // Nothing here is fetched or stored: every value is already on the row, which
  // is what makes this a fold rather than a feature. The duration is the one
  // exception, passed in as a label, because how long a session reads as is a
  // display decision and the shell already owns it (estate.js durLabel).
  const STORE = 'mehrlander/web-tools-private';
  const SESSION_PAGE = 'https://mehrlander.github.io/web-tools/pages/session.html';

  function pointerOf(row, opts = {}) {
    const r = row || {};
    const store = opts.store || STORE;
    const checkout = store.split('/').pop();
    const page = opts.page || SESSION_PAGE;
    const name = nameOf(r);
    const repos = (r.repos || []).map(x => x && x.name).filter(Boolean).join(', ');
    const paren = [[r.day, opts.dur].filter(Boolean).join(', '), repos].filter(Boolean).join(' · ');
    const ask = String(r.ask || '').replace(/\s+/g, ' ').trim();
    const lines = [
      'Session ' + (r.id || '?') + (name ? ' · ' + name : '') + (paren ? ' (' + paren + ')' : ''),
    ];
    if (ask) lines.push('Ask: ' + ask);
    // The store path and the page address are the same record by two routes,
    // and the third line is the one an agent runs. `search.py` resolves the
    // store from its own location, so the command works from any directory a
    // checkout of the store is visible from.
    lines.push('Record: ' + store + ':' + pathOf(r));
    lines.push('Read: ' + page + '#id=' + (r.id || ''));
    lines.push('Query: python3 ' + checkout + '/sessions/tools/search.py --show ' + (r.id || ''));
    // The only route to the real transcript rather than the bounded record, and
    // empty on anything written before 2026-08-07, so it is stated when the
    // record has it and left out rather than faked when it does not.
    if (r.agent) lines.push('In Claude: ' + r.agent);
    return lines.join('\n');
  }

  // Which store paths this crawl must fetch: everything whose blob sha differs
  // from the cached row's, plus everything not cached at all. `listing` is
  // [{path, sha}] from the trees API.
  //
  // The live session's own record is why this matters more than it looks: it is
  // rewritten and republished on every Stop, so its sha moves constantly while
  // every other record in the store is frozen. Sha-keyed refetch tracks that for
  // free, with no special case for "the current one".
  //
  // A sha is not the only thing that goes stale, though: a row built by an older
  // summarizer is stale against a NEW FIELD, and its record's sha will never
  // move again to say so. So the row version is a second staleness axis, and one
  // pass after a summarizer change re-reads the store once and heals it.
  //
  // A record past the cap (buildCache, "past the cap") is not stale while its
  // sha matches the one the fold recorded for it.
  //
  // A row from before `defaultAt` existed is stale too, for a session active in
  // the last week: those are the rows the Sessions row's "!" reads, and an idle
  // session's record never moves to bring the field in. Without a ROW_V bump,
  // so the rest of the store is not re-read for it. Once per row: the re-read
  // writes the field ('' for a session that never loaded the skill), and a week
  // on, no row that lacks it is recent enough to ask.
  const DEFAULT_AT_WEEK = 7 * 864e5;
  function stalePaths(prev, listing, now = Date.now()) {
    const have = Object.fromEntries(priorRows(prev));
    const capped = prev?.cappedV === ROW_V ? (prev?.capped || {}) : {};
    const lacksDefaultAt = (row) => !!row && !('defaultAt' in row)
      && now - Date.parse(lastAt(row)) < DEFAULT_AT_WEEK;
    return (listing || [])
      .filter(e => e && e.path && capped[e.path] !== e.sha
                && (have[e.path]?.sha !== e.sha || have[e.path]?.v !== ROW_V
                    || lacksDefaultAt(have[e.path])))
      .map(e => e.path);
  }

  // Substance, ignoring the crawl stamp: the row set by id and content hash,
  // plus the export's date. Same contract as the other two caches, so a no-op
  // crawl skips the commit.
  //
  // `titlesAt` is the one top-level key inside the comparison, and it is the
  // deliberate exception to the rule that made `runs` sit outside it. `runs` is
  // a fact about the crawl and must never be able to cause a commit by itself.
  // `titlesAt` is a claim shown on screen — "titles as of 2026-08-04" — so a
  // fresher export that happens to rename nothing still has to land, or the
  // surface understates its own currency indefinitely. It moves once per
  // capture, so it cannot reintroduce the per-run commits the gate prevents.
  function material(cache) {
    return {
      titlesAt: cache?.titlesAt || '',
      rows: (cache?.rows || []).map(r => [r.id, hash({ ...r, sha: '' })]),
      // Material so the first fold that learns the overflow commits it, rather
      // than re-reading it until some row happens to move. It changes only when
      // a record falls past the cap, which moves a row in the same pass.
      capped: cache?.cappedV ? [cache.cappedV, Object.entries(cache?.capped || {})] : null,
    };
  }
  function cacheChanged(prev, next) {
    return JSON.stringify(material(prev)) !== JSON.stringify(material(next));
  }

  // ── The phone's copy: state/session-menu.json ──────────────────────────────
  //
  // A SECOND, PURPOSE-BUILT FILE, not a view of the one above. The phone's
  // Claude menu (lib/ops/session-menu.js, run after a double back tap) needs
  // three facts about a session and nothing else: its id, when it was last
  // active, and one line of its ask. Reading the full cache to get them cost
  // 1.16 MB over cellular, and then a filter and a sort on a phone, to draw at
  // most thirteen rows. This is 46 KB, 16 KB on the wire, and answers a branch
  // with one dictionary lookup.
  //
  // KEYED BY BRANCH, because one branch is one session. Measured over the 341
  // rows on file 2026-09-08: 331 distinct `claude/…` branches, 331 sessions,
  // none with two. The harness mints a branch per session, so a map loses
  // nothing a list would keep, and `buildCache`'s ROW_CAP bounds this file's
  // growth for free.
  //
  // Written by the same crawl that writes the cache and stamped with the same
  // `generatedAt`, so the two can never disagree about their own freshness.
  // The op shows that stamp whenever a branch matched nothing, which is the one
  // case where a reader cannot otherwise tell "no such session" from "the crawl
  // has not run since this one started".
  const MENU_PATH = 'state/session-menu.json';
  const MENU_ASK = 56;      // characters of the ask a phone row carries
  const MENU_RECENT = 16;   // recent entries kept, enough to fill a 12-row menu after dedupe

  // An ask is markdown and a menu row is not: fences, link brackets and URLs,
  // emphasis and heading marks go. Done here rather than on the phone so the
  // op receives a string it can put straight on a row.
  function menuAsk(md) {
    const s = String(md || '').replace(/```[\s\S]*?```/g, ' ')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[*_`#>]+/g, '')
      .replace(/\s+/g, ' ').trim();
    return s.length > MENU_ASK ? s.slice(0, MENU_ASK - 1) + '\u2026' : s;
  }

  function buildMenuIndex(cache) {
    const rows = [...(cache?.rows || [])].sort((a, b) => lastAt(b).localeCompare(lastAt(a)));
    // FIELD 3 IS THE claude.ai SESSION ID, and it is the field that lets the
    // back tap reach the conversation rather than a page about it. The whole
    // join already existed and stopped one hop short: the record carries
    // `agent_session`, the cache row carries it as `agent`, and session.html
    // renders an "Open this session in Claude Code" button from it, so the
    // menu was the only surface that had to spend a page load and two taps on
    // an address the index could have handed over. Measured 2026-09-19 on the
    // live store: 384 of 400 rows carry it, and all 13 menu branches missing it
    // are from 2026-08 and an older schema, so the op offers the row only where
    // the field is there rather than promising an address it may not have.
    //
    // It costs about 34 bytes a branch, near 14 KB on a 57 KB payload. The bare
    // id is stored whole rather than with its constant `session_` prefix
    // stripped: three of those kilobytes are not worth a stored value that is
    // no longer the identifier it claims to be.
    //
    // The branch moves to field 4 and only `recent` needs it: in `branches` the
    // key already is one. A row's label leads with the branch slug, which is
    // the ask already reduced to a topic and short enough to read on a phone,
    // so without that field the recent rows fall back to clipped prose.
    const entry = r => [r.id, lastAt(r), menuAsk(r.ask), sessionIdOf(r.agent),
                        (r.branches || []).find(b => String(b).includes('/')) || ''];
    const branches = {};
    for (const r of rows)
      for (const b of (r.branches || []))
        // A slash is what the op's branchOf requires before it will call a
        // string a branch, so a name without one could never be looked up here
        // and carrying it is dead weight. `branches` already excludes `main`.
        // Four fields here, five in `recent`: the key already names the branch,
        // so repeating it costs about a third of the file across 381 of them
        // for nothing a reader gains.
        if (String(b).includes('/') && !(b in branches)) branches[b] = entry(r).slice(0, 4);
    return {
      generatedAt: cache?.generatedAt || '',
      recent: rows.slice(0, MENU_RECENT).map(entry),
      branches,
    };
  }
  // Same gate as the cache's, and for the same reason: the crawl stamps
  // `generatedAt` on every pass whether or not anything moved, so comparing
  // whole documents would commit on every crawl.
  function menuChanged(prev, next) {
    const bare = d => JSON.stringify({ recent: d?.recent || [], branches: d?.branches || {} });
    return bare(prev) !== bare(next);
  }

  // Only the records under YYYY/MM count. sample-record.json sits at the store
  // root precisely so it is not one, and tools/ holds the recorder.
  const RECORD_RE = /^sessions\/\d{4}\/\d{2}\/\d{4}-\d{2}-\d{2}-[0-9a-f]+\.json$/;
  function isRecordPath(p) { return RECORD_RE.test(String(p || '')); }

  window.RepoSessionsCache = {
    CACHE_PATH, ROW_CAP, TOOLS_KEPT, FILES_KEPT, ROW_V, ASK_CHARS, STATES_KEPT,
    TURN_HEAD, PROMPT_HEAD,
    TITLES_REPO, TITLES_DIR,
    hash, topN, fileWeight, docFilesOf, shellDocsOf, skillCallsOf, defaultAtOf, guideFilesOf, pairs, mergeCounts,
    startupOf, startupCutOf, startupAttention,
    summarize, leanRow, PROSE_KEYS, durationMins, lastAt, fileAttention, closingReply, replyPartial,
    closingState, closingStates, statesPartial,
    priorTurns, fullTurns, closingAt, head, IMAGE_ONLY,
    buildCache, pathOf, nameOf, labelOf, unhide, searchSegs, matches, pointerOf, stalePaths, material,
    askParts, attachName, ATTACH_KEPT, spawnedOf, recordForCache,
    SEEN_PATH, titlesIn, mergeSeen, joinTitles,
    cacheChanged, isRecordPath,
    MENU_PATH, MENU_ASK, MENU_RECENT, menuAsk, buildMenuIndex, menuChanged,
    sessionIdOf, newestExport, parseTitles, withTitles,
    TOPICS_PATH, TOPICS_REF, slimTopics, readSlimTopics, withTopics, topicStretches, topicStatuses, statusSpec, statusNote, statusMark, topicList, areaCounts, carriesTopic,
    DRS_AREA, DRS_SUB_AREAS, drsSubArea, topicItems, topicAreaMonths, topicThreads, recurringTopics, topicInquiries,
  };
})();
