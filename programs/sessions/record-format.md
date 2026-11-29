# Proposal: the shape of session records

Status: proposed for the owner, 2026-11-29. Nothing here is built yet.

A session record is the JSON file the portable plugin's Stop hook writes for
each Claude Code session, at `sessions/YYYY/MM/<day>-<short>.json` in
web-tools-private ([its README](https://github.com/mehrlander/web-tools-private/blob/main/sessions/README.md)).
This proposal asks one question: should the writer stop rewriting each record
whole at every Stop? It compares four options, recommends one, and gives a
staged migration that keeps every reader working.

Making the container smaller (clone shape, cleanup, a size report) is the
Alignment program's work and is not part of this proposal.

## The problem

At each Stop, [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh)
runs `record.py`, which rebuilds the whole record from the transcript, unions
it with the previous version, and writes it to a stage outside the checkout.
[`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh)
then commits that file to `main` with git plumbing and pushes it. A record of
size S rewritten N times therefore adds about N×S of blob content to the
history, before git compresses it.

The Discovery session measured the cost on 2026-11-28, in a shallow clone of
web-tools-private:

| Measure | Value |
| --- | --- |
| `sessions/` in the tree | 2.8 GB in 2,596 JSON records, of a 3.0 GB tree |
| Packed history | 3.3 GB |
| Largest records | 50 to 100 MB |
| Commits in 24 hours | 748, of which about 390 rewrite a session record |
| A pull 23 commits behind | about 297,000 objects; index-pack ran over ten minutes |

Discovery also ran a synthetic test: one record growing from 1 MB to 17 MB
over 98 turns, written either as whole rewrites or as per-turn shards.

| Synthetic test (Discovery) | Whole rewrite | Shards |
| --- | --- | --- |
| Push over the wire | 74.5 KiB | 71 KiB |
| Fresh full clone | 10.0 s | 1.3 s |
| Depth-1 clone at turn 50, then fetch to turn 98 | 8.9 s, 20 MB | 0.5 s, 3.5 MB |

Two further readings, taken for this proposal on 2026-11-29 from the tree of
`origin/main` at `d1f921e0`:

- The records matching `sessions/YYYY/MM/<day>-<short>.json` number 1,989 and
  their blob sizes add up to 4.8 GB; 125 are over 10 MB and 8 are over 50 MB.
  These figures differ from Discovery's. The two readings were not reconciled,
  and the difference may come from what each one counted.
- In the 24 hours before that commit, the record `2026-11-26-28cc5a0f` was
  published 88 times, and it is now 12.8 MB. The largest record,
  `2026-10-22-be83ffa6`, is 103.6 MB (98.8 MiB). GitHub refuses a push that
  adds a file over 100 MiB, and the app's reader falls back to the git blobs
  API, which `lib/gh-transfer.js` says serves files up to about 100 MB. A
  whole-file record past that size could not be published or opened.

## Who writes beside a record

| Writer | What it writes | When |
| --- | --- | --- |
| `sessions/tools/record.py` | the record, whole, to the stage | every Stop |
| `sessions/tools/reading.py` | `sessions/reading/YYYY/MM/<stem>.jsonl`, phrase counts per turn | every Stop |
| `sessions/tools/compactions.py` | `sessions/compactions/YYYY/MM/<stem>-<time>.json`, one per summary | every Stop |
| `sessions/tools/usage.py` | `sessions/usage/YYYY/MM/<stem>.json`, tokens per prompt | every Stop |
| `sessions/tools/sync.sh` | one commit holding the record and the three files above | every Stop, in the background |
| web-tools `desktop/worker/local_sessions.py` with `local_session_codec.py` | Codex and Gemini records from the Lenovo, with large technical fields gzipped into `sessions/evidence/<sha256>.json` chunks | the "Capture local session evidence" commits |
| `sessions/tools/import_antigravity.py` | Antigravity records, schema 12 | by hand |

`reading.py`, `compactions.py` and `usage.py` read the record from the stage
by its repo-relative path. The sidecar evidence chunks from web-tools#1461
(landed via #1521) and web-tools-private#234 already move the bulk of a large
local record out of the record file; they apply to the Lenovo writer, not to
`record.py`.

## Who reads a record

Each reader below opens a record's content, finds records by their path, or
keys on a record's blob. The list was built by searching both repositories'
`main` for record paths and record-reading calls; a reader that builds a path
in a way the search did not match could be missing.

**Web Tools pages and kits (web-tools)**

| Reader | How it reads |
| --- | --- |
| `lib/alpineComponents/session-brief.js`, `readRecord` and `window.SessionRecords` | fetches one record by path; lists records with a recursive tree read filtered on `^sessions/\d{4}/\d{2}/`; decodes `evidence_encoding` through `lib/kits/session-evidence.js` |
| `pages/session.html` | through `session-brief.js`; also takes `#gh=…:sessions/…json` and `#gz=` addresses |
| `pages/turn.html` | through `window.SessionRecords`; `lib/kits/turn-views.js` cuts one turn from the whole record |
| `pages/standing.html` | builds the record path for a link; reads topics companions |
| `lib/alpineComponents/estate.js`, `readRecord` | the app's Sessions view; fetches a record by `RepoSessionsCache.pathOf` and decodes evidence |
| `lib/kits/sessions-crawl.js`, run by `node/sessions-crawl.mjs` and `.github/workflows/activity-cache.yml` | lists records by `RECORD_RE` in `lib/kits/repo-sessions-cache.js`, reads each changed one by blob sha, and writes `state/sessions.json`, `state/session-menu.json`, `state/sessions-index/` and `state/reply-prints.json` |
| `lib/kits/session-render.js`, `session-export.js`, `session-usage.js`, `turn-view.js` | take a record object already read |
| `lib/alpineComponents/compactions.js`, `usage.js` | read the sidecars under `sessions/compactions/` and `sessions/usage/`, not the record |

**Scripts and hooks (web-tools)**

| Reader | How it reads |
| --- | --- |
| `python/doc-reads.py` | every record at a git ref, through `git cat-file` |
| `python/doc-catalog.py` | filters paths starting `sessions/20` |
| `skills/hooks/topic-context.py` | finds a record by `ls-tree` of `sessions/YYYY/MM/`, and compares the record's blob oid and log with the topics companion's `source_blob` |
| `skills/doc-audit/scripts/run.py` | runs web-tools-private `sessions/tools/search.py` |
| `desktop/Core/CloudSessions.cs` | builds the record path for a link |
| `desktop/worker/session_usage.py` | reads the `sessions/usage/` sidecars |

**Session tools (web-tools-private `sessions/tools/`)**

| Reader | How it reads |
| --- | --- |
| `record.py` | reads the previous version of its own record (`previous_record`), and the head of other records (`sender_short`, `record_path`) |
| `reading.py`, `compactions.py`, `usage.py` | the record in the stage, or in the checkout |
| `search.py` | globs `YYYY/MM/*.json` in the stage and the checkout |
| `closings.py`, `render_links.py`, `landings.py` | glob `20*/*/*.json`; they build the Sessions measures |
| `segments.py`, `now.py` | glob or name records by short id |
| `topic_correct.py` | finds a record by short id at a ref |
| `poll_followup.py` with `gemini_followup.py` (the Gemini topic reader) | lists records at `origin/main` with `ls-tree`, reads them with `cat-file --batch`, and marks a topics companion stale when its `source_blob` differs from the record's blob |
| `doc_reads.py` | runs web-tools `python/doc-reads.py` |
| `session_evidence.py` | decodes `evidence_encoding` and its chunks |

## The options

### (a) Per-turn shards in a per-session folder

Each Stop writes only the rows that are new since the last published Stop, as
one new file that is never rewritten. A small head file holds the summary
fields and a list of the shards.

- **Writer.** `record.py` keeps building the whole record in the stage, as now,
  so its union logic and the three sidecar writers do not change. A new step
  compares that whole record with the shards already published, using the row
  keys `record.py` already defines in `CARRIED`, and writes the remaining rows
  as the next shard. A row whose key was published before but whose content
  changed, such as a background agent's entry, is written again in the new
  shard, and the later copy wins. `sync.sh` publishes the head and the new
  shard in place of the whole record.
- **Readers.** Each reader that opens a record's content needs one function
  that reads the head and its shards and assembles the same object it reads
  today. There would be one such function in JavaScript (in `session-brief.js`,
  used by `estate.js` and `sessions-crawl.js` as well), and one in Python in
  `sessions/tools/`, used by the session tools and by web-tools'
  `python/doc-reads.py` and `topic-context.py`. Readers that key on a record's
  blob (`poll_followup.py`, `topic-context.py`, `sessions-crawl.js`) would key
  on the head's blob, which changes at every Stop as the record's does now.
  Globs of the form `20*/**/*.json` in `compactions.py` and `usage.py` would
  need narrowing if shards sit under the record's folder.
- **Existing records.** They can stay whole. A reader that finds no shard list
  reads the file as today. Converting old records would not shrink the history
  they already added.
- **Fetch cost.** Discovery's synthetic test measured this option: equal push
  size, a fresh clone in 1.3 s against 10.0 s, and a catch-up fetch of 3.5 MB
  against 20 MB. History grows by about S per session in place of about N×S.
  Each shard is a separate file, so the tree gains one entry per Stop.

### (b) Records in a separate repository

The writer pushes to a new repository that holds only records and their
sidecars.

- **Writer.** `sync.sh` pushes to the new repository. Every session that
  records would need that repository attached with push access, and the
  plugin's Stop hook would need to find it. Today the hook finds the checkout
  whose `.web-tools.json` declares `sessions`.
- **Readers.** Every reader that names `web-tools-private` as the store
  changes its repository: `STORE` in `session-brief.js`, the app's registry in
  `estate.js`, the crawl, the Lenovo daemon's clones, and every saved link of
  the form `#gh=mehrlander/web-tools-private@main:sessions/…`.
- **Existing records.** They would be copied over, and old links would need a
  redirect or would stop resolving.
- **Fetch cost.** web-tools-private's other users (state files, user calls,
  lists, notes, errands) would stop paying for records. The new repository
  would still grow by about N×S, as now. This option was not measured.

### (c) Both

Shards, in a separate repository. The end state has both gains, and the
migration carries both sets of changes at once.

### (d) Whole files, written less often or compressed

- **Less often.** `SESSIONS_SYNC_SECS` already sets the minimum gap between
  pushes. A longer gap lowers N, but `on-stop.sh` explains that a container is
  reclaimed without warning and that what was never pushed is lost, so a longer
  gap widens that loss window. The writer change is one setting; no reader
  changes.
- **Compressed.** A gzipped record is smaller, and the Lenovo writer already
  gzips large technical fields. Each rewrite is still a whole new blob, and git
  cannot store a gzipped file as a small delta of its previous version the way
  it can plain JSON, so the packed history might not shrink in proportion. This
  was not measured. Every reader that greps or parses a record would have to
  decode it first.
- **Fetch cost.** Lower by whatever factor N or S falls; the N×S shape stays.

## Recommendation

Option (a), shards within web-tools-private. Discovery's synthetic test is the
one measurement that compares a format change directly, and it measured
shards. Option (a) also bounds each file's size below GitHub's limit, keeps
every existing address working, and leaves option (b) open: moving append-only
shards to another repository later is simpler than moving whole records.

### Proposed layout

- The head stays at the current path, `sessions/YYYY/MM/<day>-<short>.json`. It
  holds every field that is not a list of rows (counts, `repos`, `tokens`,
  `ended` and the rest), a new `format: "sharded/1"`, and `shards`: for each
  shard its sequence number, path, row count, first and last `at`, and sha256.
- Shards go in a sibling tree, `sessions/shards/YYYY/MM/<day>-<short>/<seq>.json`,
  as `reading/`, `compactions/` and `usage/` already do. The record's own path
  pattern and the globs `20*/*/*.json` then match only heads.
- A shard holds the row lists added since the previous shard, under the same
  field names as a whole record. A `same_as` reference may point into an
  earlier shard, so a reader resolves references after assembling.

### Staged migration

1. **Readers first.** Add the assembling function in JavaScript and in Python,
   with a test that a record split into shards assembles to the same object.
   Point every reader in the list above at it. No sharded record exists yet,
   so every reader keeps working.
2. **Writer behind a setting.** Add the shard step to `on-stop.sh` behind an
   environment variable, for sessions with no record on `main` yet. A test
   checks that the published head and shards assemble to the stage's whole
   record. Run it in a few sessions.
3. **On by default for new sessions.** A session keeps the format it started
   with, so a live session with a whole record continues to rewrite it until it
   ends. A session running an older checkout of `on-stop.sh` keeps writing whole
   records, which the readers from stage 1 still read.
4. **Measure.** Repeat Discovery's measures on the live store after two weeks:
   commits per day, history added per day, and a pull 23 commits behind.
5. **Decide on the rest separately.** A separate repository (option b) and the
   Lenovo writer's format are later decisions. Removing old record versions from
   history would need a history rewrite, which this proposal does not ask for.

## Open questions

- **Tree listings.** At about 300 session commits a day, shards would add
  about 300 tree entries a day. GitHub truncates a recursive tree read past
  100,000 entries, and `session-brief.js` and `sessions-crawl.js` both list
  with one. Those readers could read a head's shard list in place of listing,
  or a daemon could merge a session's shards once it has been idle for a set
  time.
- **Partial reads.** `turn.html` shows one turn but reads the whole record
  today. With shards, it could read only the head and the shards covering the
  turn's window. That is a possible gain, not part of the first stage.
- **The Lenovo writer.** `local_sessions.py` writes its own records, with
  evidence chunks. Whether it moves to shards is not settled here.
- **Discovery's and this proposal's counts** of records and their total size
  differ, as noted under "The problem".
