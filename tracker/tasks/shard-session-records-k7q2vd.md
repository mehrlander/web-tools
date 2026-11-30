---
id: shard-session-records-k7q2vd
title: Shard session records
status: in-progress
project: sessions
opened: 2026-11-29
session: https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a
size: L
---
# Shard session records

A session record is the JSON file kept for each Claude Code session at `sessions/YYYY/MM/<day>-<short>.json` in web-tools-private ([its README](https://github.com/mehrlander/web-tools-private/blob/main/sessions/README.md)). The portable plugin writes it from Claude Code's Stop hook, which fires each time a session finishes a turn and goes idle (a Stop). Until this task, every Stop replaced the whole record. This task replaces that with one immutable shard per Stop beside a head that keeps the record's path. The owner approved the direction on 2026-11-29. The proposal it comes from, with its option comparison and reader inventory, was [web-tools#1541](https://github.com/mehrlander/web-tools/pull/1541) (`programs/sessions/record-format.md` on branch `claude/sessions-record-format`); this task carries its plan and evidence.

## Evidence

Discovery's measurements of 2026-11-28, in a shallow clone of web-tools-private: `sessions/` was 2.8 GB (GiB, by this task's reading) of a 3.0 GB tree; records reached 50 to 100 MB; `main` took 748 commits in 24 hours, about 390 of them record rewrites; a pull 23 commits behind received about 297,000 objects, and index-pack ran over ten minutes. Discovery's synthetic test, one record growing from 1 MB to 17 MB over 98 Stops:

| Synthetic test (Discovery) | Whole rewrite | Shards |
| --- | --- | --- |
| Push over the wire | 74.5 KiB | 71 KiB |
| Fresh full clone | 10.0 s | 1.3 s |
| Depth-1 clone at Stop 50, then fetch to Stop 98 | 8.9 s, 20 MB | 0.5 s, 3.5 MB |

Measured for the proposal on 2026-11-29 at web-tools-private `435bbacc`: 1,990 records of 4.84 GB, of which 860 Claude Code records (2.84 GB) and 1,130 Lenovo records (953 Codex, 177 Gemini; 2.00 GB). 125 records were over 10 MB. The largest, `2026-10-22-be83ffa6`, was 103.6 MB (98.8 MiB), just under GitHub's 100 MiB push limit and past what the git blobs API serves. One record was published 92 times in 24 hours. Gzip was rejected: of two successive versions of a 14 MB record, git stored the plain second version as a 34,723-byte delta and the gzipped one as 2,972,084 bytes.

What the evidence shows: rewrites cost little in stored bytes and a great deal in object counts and fetch time. Inferred, not measured: index-pack rebuilds each received delta into a full blob, so a small delta of a large record costs that record's size to receive.

## Decisions

- **Format.** The head stays at the record path with every field that is not a row list, plus `format: "sharded/1"`, the full key order, the shard list with each shard's sha256, and `record_sha256`, the hash of the full record's bytes. Shards go under `sessions/shards/YYYY/MM/<day>-<short>/<seq>.json`, so record globs match heads only. A shard holds, per row list, splice operations against the list as the previous shard left it; a changed or late row is an operation like any other, so assembly reproduces the stage's bytes exactly. Spec: [`shards.py`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/shards.py).
- **Rejected:** records or shards in a separate repository (breaks saved `#gh=` links, needs a second attached repository), and whole files pushed less often or gzipped (a reclaimed container loses what was never pushed; gzip defeats deltas).
- **Tree growth.** Bounded in the writer rather than by a later job: 16 trailing shards of one level merge into one shard of the next level while they total under 10 MB, and no shard exceeds 10 MB (larger changes split). This replaces the proposal's idle compaction step in `activity-cache.yml`, because it bounds a session's entries as it grows, with no second writer of records.
- **Partial reads:** none; `turn.html` reads the assembled record.
- **Lenovo writer:** keeps whole records (captured after the session; bulk already in evidence chunks).
- **Old records:** not converted. Converting would add a copy of each to history and change each head's blob id, marking every topics companion stale.
- **Schema:** unchanged at 18. The format is a storage layer named by `format`; the assembled record is a schema 18 record.

## Stages

1. **Readers.** Assemblers in Python and JavaScript, tested to reproduce whole records exactly; every reader of record content assembles; record listings skip `sessions/shards/`.
2. **Writer behind a setting.** `SESSIONS_FORMAT=sharded`, or the first word of `/tmp/.sessions-format`, starts a new session sharded; a session already on `main` keeps its format. Each publish checks before pushing that the head and shards assemble to the stage's bytes, and records its figures in the commit message.
3. **Pilot.** 50 Stops across at least three sessions, with each published head verified on `main` by `shards.py verify`, which assembles it and compares `record_sha256`.
4. **On for new sessions.** The default becomes `sharded`.
5. **Completion check**, seven days after stage 4:
   - Pass: no Claude Code record started after stage 4 is a whole file. Fail: find the checkout running the older tools, update it, restart the seven days.
   - Pass: in a shallow clone like Discovery's, a fetch 23 commits behind completes in under one minute. Fail: turn the default off, report, revisit the inferred cost explanation.
   - Record commits per day, history added per day and the tree's entry count, against the figures above.

## Done when

The completion check has been run and its results recorded here.

## Progress log
- 2026-11-29: Owner approved the direction. Filed from #1541. Writer and Python assembler built on web-tools-private `claude/sessions-shards`; readers in progress.
- 2026-11-30: Stage 1 and 2 merged: writer, Python assembler and Python readers in web-tools-private#243; the app's readers (`lib/kits/session-record.js`) in #1552.
- 2026-11-30: Stage 3, the pilot, passed. Three sessions (`0a3579b1`, `5311f171`, `e2a048ac`) made 52 publishes; `shards.py verify` matched every head at its own commit, with no whole fallback. Measured on `main`: 5.05 MB of shards and heads written, against 37.7 MB for whole rewrites at the same Stops; each session merged 16 shards and ended with 2 or 3 shard files and a head of about 8.5 KB; prepare took a median of 32 ms, at most 59 ms. Synthetic, for comparison: a replay of one 15.5 MB record over 60 Stops wrote 15.4 MB against about 473 MB. No pilot publish was interrupted, so recovery is tested only in `test-sync-shards.sh`.
- 2026-11-30: Stage 4 merged in web-tools-private#245: `DEFAULT_FORMAT` is `sharded`. The completion check falls due on 2026-12-07.
