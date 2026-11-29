# Proposal: the shape of session records

Status: proposal of 2026-11-29, in draft [web-tools#1541](https://github.com/mehrlander/web-tools/pull/1541). The writer and the readers on `main` are unchanged.

A session record is the JSON file kept for each Claude Code session at `sessions/YYYY/MM/<day>-<short>.json` in web-tools-private ([its README](https://github.com/mehrlander/web-tools-private/blob/main/sessions/README.md)). The portable plugin writes it from Claude Code's Stop hook, which fires each time a session finishes a turn and goes idle; this proposal calls each firing a Stop. At each Stop the writer replaces the whole record. This proposal compares four other formats, recommends one, and gives a migration with a completion test.

Making the container smaller (clone shape, cleanup, a size report) belongs to the [Alignment program](https://github.com/mehrlander/web-tools/blob/main/programs/alignment/README.md), which owns how the owner's repositories fit together. It is not part of this proposal, and clone and pull costs beyond the ones measured here are left to that program.

## Terms

| Term | Meaning here |
| --- | --- |
| Discovery | the [Discovery program](https://github.com/mehrlander/web-tools/blob/main/programs/discovery/README.md), the owner's research program; its [standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH) took the measurements credited to it below |
| stage | `/tmp/sessions-stage`, a folder outside the checkout where [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py) writes the record before it is published (`SESSIONS_STAGE` overrides it) |
| sidecar | a file beside the record that a writer derives from the same transcript, under `sessions/reading/`, `sessions/compactions/` or `sessions/usage/` |
| topics companion | a model's summary of one record, written to `sessions/topics/` on the `background` branch by [`poll_followup.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/poll_followup.py); it stores the blob id of the record it summarized as `source_blob` |
| `CARRIED` | the table in [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py) that gives each row list (`calls`, `prompts`, `replies` and the rest) a key; a row read twice under one key is kept once |
| `same_as` | a field a record writes in place of a repeated text: it holds the `at` time of the row with the first copy |
| git plumbing | low-level git commands (`hash-object`, `update-index`, `commit-tree`) that build a commit without touching the checkout |
| index-pack | the git step that checks a received pack of objects and indexes it, rebuilding each object stored as a delta |
| Lenovo | the owner's laptop, where Codex and Gemini run and a daemon captures their sessions ([`docs/machines.md`](https://github.com/mehrlander/web-tools/blob/main/docs/machines.md)) |
| head | in the proposed format, the file at the record's current path that holds the summary fields and a list of shards |
| shard | in the proposed format, the file one Stop adds: the rows that are new since the previous Stop, written once and never rewritten |

## The problem

At each Stop, [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh) runs [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py). That script rebuilds the whole record from the transcript, unions it with the previous version, and writes it to the stage. [`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh) then commits the record to `main` with git plumbing and pushes it. A record of size S rewritten N times adds N blobs of up to S each.

Discovery measured the store on 2026-11-28 in a shallow clone of web-tools-private:

| Measure (Discovery) | Value |
| --- | --- |
| `sessions/` in the tree | 2.8 GB in 2,596 files, of a 3.0 GB tree |
| Packed history | 3.3 GB |
| Largest records | 50 to 100 MB |
| Commits in 24 hours | 748, of which about 390 rewrite a session record |
| A pull 23 commits behind | about 297,000 objects; index-pack ran over ten minutes |

Discovery also ran a synthetic test: one record growing from 1 MB to 17 MB over 98 Stops, written either as whole rewrites or as shards.

| Synthetic test (Discovery) | Whole rewrite | Shards |
| --- | --- | --- |
| Push over the wire | 74.5 KiB | 71 KiB |
| Fresh full clone | 10.0 s | 1.3 s |
| Depth-1 clone at Stop 50, then fetch to Stop 98 | 8.9 s, 20 MB | 0.5 s, 3.5 MB |

### What the cost is

Measured: the rewrites cost little in stored bytes. Discovery's packed history is about the size of its tree (first table above), and its whole-rewrite push was small (second table). The gzip measurement below shows the same for one record: its second version packed as a small delta.

Measured: the cost shows in object counts and in fetch and clone time, as the pull and clone rows of the two tables show.

Inferred, not measured: index-pack rebuilds each received delta into a full blob to hash it. A small delta of a large record would then cost the record's full size in rebuilding and hashing. That cost fits the clone and fetch times above. This proposal did not establish why 23 commits carried that many objects.

### The store as measured for this proposal

Readings of 2026-11-29 at `origin/main` commit [`435bbacc`](https://github.com/mehrlander/web-tools-private/commit/435bbacc7383f0734809ed15d1b67abe735fa128), taken from `git ls-tree -r -l` blob sizes:

| Set | Files | Size |
| --- | --- | --- |
| Records matching `sessions/YYYY/MM/<day>-<short>.json` | 1,990 | 4.84 GB |
| of which an 8-character short id (Claude Code records from [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py), by naming) | 860 | 2.84 GB |
| of which a 16-character short id (Codex 953, Gemini 177, read from each file's `assistant` field) | 1,130 | 2.00 GB |
| Lenovo evidence chunks under `sessions/evidence/` | 37 | 0.72 GB |
| The whole tree | 7,177 | 5.86 GB |

Of the 1,990 records, 125 are over 10 MB and 8 are over 50 MB. The 8 over 50 MB are Claude Code records; the largest Lenovo record is 31.1 MB.

Discovery's 2,596 matches the count of all files under `sessions/` at commit [`2da7c9b5`](https://github.com/mehrlander/web-tools-private/commit/2da7c9b5fde32b2287d3e32bb37f52f63b0da192), 18:57 UTC on 2026-11-28. That count includes non-JSON files; 2,231 of the files are JSON.

At that commit, the `sessions/` files measure 2.93 GB (2.73 GiB) and the tree 3.15 GB (2.94 GiB). Discovery's sizes are close to the GiB values. This proposal infers that Discovery reported GiB.

After that commit, the Lenovo's "Capture local session evidence" commits added records. The Lenovo's records grew from 734 files and 0.03 GB to 1,130 files and 2.00 GB. That growth accounts for most of the difference.

In the 24 hours before [`435bbacc`](https://github.com/mehrlander/web-tools-private/commit/435bbacc7383f0734809ed15d1b67abe735fa128), `main` took 777 commits. Of those, 317 were [`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh) commits ("sessions: …") and 99 were Lenovo captures.

In the same window, the record [`2026-11-26-28cc5a0f`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/2026/11/2026-11-26-28cc5a0f.json) was published 92 times. It is now 14.1 MB.

The largest Lenovo record changed in two commits.

The largest record, [`2026-10-22-be83ffa6`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/2026/10/2026-10-22-be83ffa6.json), is 103.6 MB (98.8 MiB). GitHub refuses a push that adds a file over 100 MiB. The app reads a record through the git blobs API, which [`lib/gh-transfer.js`](https://github.com/mehrlander/web-tools/blob/main/lib/gh-transfer.js) says serves files up to about 100 MB. A whole-file record past that size could not be published or opened.

## Writers

| Writer | Writes | When |
| --- | --- | --- |
| [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py) | the whole record, to the stage | each Stop |
| [`reading.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/reading.py) | `sessions/reading/` sidecar: phrase counts per turn | each Stop |
| [`compactions.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/compactions.py) | `sessions/compactions/` sidecar: one file per summary | each Stop |
| [`usage.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/usage.py) | `sessions/usage/` sidecar: tokens per prompt | each Stop |
| [`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh) | one commit: record and sidecars | each Stop, in the background |
| [`local_sessions.py`](https://github.com/mehrlander/web-tools/blob/main/desktop/worker/local_sessions.py), [`local_session_codec.py`](https://github.com/mehrlander/web-tools/blob/main/desktop/worker/local_session_codec.py) | Lenovo Codex and Gemini records; evidence chunks in `sessions/evidence/` | Lenovo capture commits |
| [`import_antigravity.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/import_antigravity.py) | Antigravity records, schema 12 | by hand |

The three sidecar writers read the record from the stage. The evidence chunks from [web-tools#1461](https://github.com/mehrlander/web-tools/pull/1461) (landed through [web-tools#1521](https://github.com/mehrlander/web-tools/pull/1521)) and [web-tools-private#234](https://github.com/mehrlander/web-tools-private/pull/234) move the bulk of a large Lenovo record into separate files. They apply to the Lenovo writer, not to [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py).

## Readers

The list comes from searching both repositories' `main` for record paths and record-reading calls. A reader that builds a path in a form the search did not match could be missing.

| Reader | Reads |
| --- | --- |
| [`session-brief.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/session-brief.js) | one record by path; record list by recursive tree read |
| [`session.html`](https://github.com/mehrlander/web-tools/blob/main/pages/session.html), [`turn.html`](https://github.com/mehrlander/web-tools/blob/main/pages/turn.html) | through [`session-brief.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/session-brief.js) |
| [`turn-views.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/turn-views.js) | one turn, cut from the whole record |
| [`standing.html`](https://github.com/mehrlander/web-tools/blob/main/pages/standing.html), [`CloudSessions.cs`](https://github.com/mehrlander/web-tools/blob/main/desktop/Core/CloudSessions.cs) | record path, for a link |
| [`estate.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/estate.js) | one record by path (Sessions view) |
| [`sessions-crawl.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/sessions-crawl.js), run by [`sessions-crawl.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/sessions-crawl.mjs) and [`activity-cache.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/activity-cache.yml) | changed records by blob id; pattern from [`repo-sessions-cache.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/repo-sessions-cache.js) |
| [`session-evidence.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/session-evidence.js), [`session_evidence.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/session_evidence.py) | Lenovo evidence chunks |
| [`session-render.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/session-render.js), [`session-export.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/session-export.js), [`session-usage.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/session-usage.js), [`turn-view.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/turn-view.js) | a record object already read |
| [`compactions.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/compactions.js), [`usage.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/usage.js), [`session_usage.py`](https://github.com/mehrlander/web-tools/blob/main/desktop/worker/session_usage.py) | sidecars only |
| [`doc-reads.py`](https://github.com/mehrlander/web-tools/blob/main/python/doc-reads.py) (run by [`doc_reads.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/doc_reads.py)) | each record at a ref, by `git cat-file` |
| [`doc-catalog.py`](https://github.com/mehrlander/web-tools/blob/main/python/doc-catalog.py) | paths starting `sessions/20` |
| [`topic-context.py`](https://github.com/mehrlander/web-tools/blob/main/skills/hooks/topic-context.py) | one record by `ls-tree`; blob id against `source_blob` |
| [`run.py`](https://github.com/mehrlander/web-tools/blob/main/skills/doc-audit/scripts/run.py) | through [`search.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/search.py) |
| [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py) | its own previous version; other records' summary fields |
| [`search.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/search.py) | glob in stage and checkout |
| [`closings.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/closings.py), [`render_links.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/render_links.py), [`landings.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/landings.py) | glob `20*/*/*.json` (Sessions measures) |
| [`segments.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/segments.py), [`now.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/now.py), [`topic_correct.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic_correct.py) | one record by short id |
| [`poll_followup.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/poll_followup.py), [`gemini_followup.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/gemini_followup.py) | records by `ls-tree` and `cat-file --batch`; blob id against `source_blob` |

## The options

### (a) One shard per Stop, in a sibling tree

Each Stop writes one shard; the head lists the shards.

- **Writer.** [`record.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/record.py) keeps building the whole record in the stage. The sidecar writers keep reading it there. A new step compares that record with the published shards by the `CARRIED` row keys. It writes the remaining rows as the next shard. A published row whose content changed, such as a background agent's entry, goes into the new shard; the later copy wins. [`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh) publishes the head and the new shard in place of the whole record.
- **Readers.** One assembling function per language, JavaScript and Python, reads the head and its shards. It returns the object readers get today. The readers in the table above that open record content call it. Readers that compare a blob id with `source_blob` compare the head's blob id. That id changes at each Stop, as the record's does now.
- **Existing records.** They stay whole (see the completion step).
- **Cost.** Discovery's synthetic test measured this option (second table under "The problem").

### Rejected

- **(b) Records in a separate repository.** Each recording session would need a second repository attached with push access. Saved `#gh=mehrlander/web-tools-private@main:sessions/…` links would break. The new repository would still take whole rewrites.
- **(c) Shards in a separate repository.** It carries (b)'s breakage for a gain that (a) followed by (b) later would also reach.
- **(d) Whole files, pushed less often or gzipped.** `SESSIONS_SYNC_SECS` already sets the gap between pushes (default 1 s). [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh) notes that a container is reclaimed without warning and that what was never pushed is lost. Gzip measured worse (below).

### The gzip measurement

Two successive published versions of [`2026-11-26-28cc5a0f`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/2026/11/2026-11-26-28cc5a0f.json) (commits [`80c9b6ff`](https://github.com/mehrlander/web-tools-private/commit/80c9b6ff33a242aecdba2f860e455aa1f673a057) and [`435bbacc`](https://github.com/mehrlander/web-tools-private/commit/435bbacc7383f0734809ed15d1b67abe735fa128)), 14.0 MB and 14.1 MB, were each written with `git hash-object` into an empty repository. They were packed with `git pack-objects --window=10 --depth=50`:

| Pack contents | Plain JSON | `gzip -9` |
| --- | --- | --- |
| first version only | 2,976,923 bytes | 2,939,190 bytes |
| both versions | 3,011,646 bytes | 5,911,274 bytes |
| cost of the second version | 34,723 bytes | 2,972,084 bytes |

Git stored the plain second version as a delta. It could not delta the gzipped second version, which cost about 86 times as much (table above).

## Recommendation

Option (a). Discovery's synthetic test is the one measurement that compares formats directly. It measured shards. Each shard holds one Stop's rows. That keeps files well under GitHub's 100 MiB limit. The head keeps the record's address. Saved links keep working. If (b) is ever wanted, shards that are never rewritten are simpler to move than whole records.

### Layout

- The head stays at `sessions/YYYY/MM/<day>-<short>.json`. It holds the fields that are not row lists (counts, `repos`, `tokens`, `ended` and the rest), a new `format: "sharded/1"`, and `shards`: for each shard its sequence number, path, row count, first and last `at`, and sha256.
- Shards go in a sibling tree, `sessions/shards/YYYY/MM/<day>-<short>/<seq>.json`, beside `reading/`, `compactions/` and `usage/`. The record path pattern and the `20*/*/*.json` globs then match heads only.
- A shard holds the row lists added since the previous shard, under the field names a whole record uses. A `same_as` value can point into an earlier shard; a reader resolves it after assembling.

### Tree size

At 317 [`sync.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/sync.sh) commits a day, shards add about 317 tree entries a day to a tree of 7,177. GitHub truncates a recursive tree read past 100,000 entries, and [`session-brief.js`](https://github.com/mehrlander/web-tools/blob/main/lib/alpineComponents/session-brief.js), [`sessions-crawl.js`](https://github.com/mehrlander/web-tools/blob/main/lib/kits/sessions-crawl.js) and other estate readers list web-tools-private that way. At that rate the tree reaches 100,000 entries in about 290 days (inferred from one day's rate).

Decision: compact a session's shards once its head's `ended` is more than seven days old and no Stop has touched it since. A step in [`activity-cache.yml`](https://github.com/mehrlander/web-tools/blob/main/.github/workflows/activity-cache.yml) merges the shards into files of up to 10 MB each. It then rewrites the head's list. Reason: the job already reads each changed record on an hourly pass. The 10 MB bound brings the entry count back to about one per 10 MB of record. That is close to today's one per session. Compaction writes each session's rows once more, a one-time cost of about S per session.

### Partial reads

Decision: [`turn.html`](https://github.com/mehrlander/web-tools/blob/main/pages/turn.html) keeps reading the assembled record. Reason: a turn's rows can depend on shards outside its time window, through `same_as` values and through rows a later shard replaced. A read of the window's shards alone could then show stale or incomplete rows.

### The Lenovo writer

Decision: the Lenovo writer keeps whole records. Reason: its records are captured after the session rather than at each Stop. Its records change rarely, as the counts above show, and their bulk already sits in evidence chunks.

## Migration

1. **Readers.** Add the assembling function in JavaScript and in Python, with a test that a record split into shards assembles to the same object. Point the readers above that open record content at it. A file with no `shards` field is read whole, as today.
2. **Writer behind a setting.** Add the shard step to [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh) behind an environment variable, for sessions with no record on `main` yet. A test checks at each Stop that the published head and shards assemble to the stage's record. Pass: 50 Stops across at least three sessions with the check passing at each Stop.
3. **On for new sessions.** Turn the setting on by default. A session keeps the format it started with. A session running an older [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh) keeps writing whole records, which the stage 1 readers read.
4. **Completion.** Seven days after stage 3, check:
   - Pass: no Claude Code record whose `started` is after the stage 3 commit is a whole file. Fail: find the checkout running the older [`on-stop.sh`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/on-stop.sh) and update it, then restart the seven days.
   - Pass: in a shallow clone like Discovery's, a fetch 23 commits behind completes in under one minute, against Discovery's ten minutes. Fail: turn the setting off, report the measures, and revisit the inferred cost explanation above.
   - Record commits per day, history added per day and the tree's entry count, for comparison with the figures above.

After completion, the readers' whole-file path stays. Its dependents are the 860 Claude Code records written before stage 3, the 1,130 Lenovo records, and the Lenovo and Antigravity writers.

Old records are not converted. Converting would add a sharded copy of each to history. The whole versions already in history would stay. Converting would also change each converted head's blob id. Each changed id would mark that record's topics companion stale. Gemini would then summarize each of the 860 records again.
