# What a topic can point to, for question 4

Read 2026-12-03. Topics from web-tools-private `background` at `73e852f1` (the rollup and its 1,200 companions); snags from web-tools-private `main:lists/snag.json` at `d2aa7cd9`; session records from the same `main`, for their `agent_session` field only; inquiries, tracker tasks and `.web-tools.json` from web-tools `main` at `12f61fec`. Counts re-derive with [`topics_q24.py`](topics_q24.py). The unit is a topic as [qualification.md](qualification.md) defines it: 3,488 topics, of which 1,470 carry a pull request, 1,073 an edited file and 877 a pushed branch ([identity.md](identity.md) says how each is taken).

## The keys on each side

| Structure | Key it carries | Key a topic carries | Join |
| --- | --- | --- | --- |
| Inquiry | PR links under `## Landing` (34 of 48 records; 100 distinct PRs) | PRs | mechanical |
| Inquiry | PR links anywhere in the record | PRs | mechanical, wider |
| Inquiry | session ids: `claude.ai/code/session_…` and `session.html#id=…` anywhere in the record (36 Claude Code ids, 33 with a record) | its session, through the record's `agent_session` | mechanical, but names a whole session, not a topic |
| Tracker task | PR links and `repo#n` in the file (9 of 109 tasks) | PRs | mechanical |
| Tracker task | a bare `#n` (98 of 109 tasks) | PRs, if `#n` is read as web-tools | needs a reading: the repository is not stated |
| Tracker task | frontmatter `session:`, a branch name in 71 tasks and a session URL in 1 | pushed branches; its session | mechanical |
| Snag | `targets`, as `owner/repo:path` (204 of 217) | edited files | mechanical |
| Snag | a session short id after the word "session" in `text` or `note` (23 snags) | its session | mechanical text match; names a session |
| Snag | a PR link or `repo#n` in `text` or `note` (27 snags) | PRs | mechanical text match |
| Program | `governs`, web-tools paths, a trailing `/` meaning a folder | edited web-tools files | mechanical |
| Program | `session`, its standing session (all 5 have a record) | its session | mechanical; names a session |
| Program | `areas`: these are the program's Map view tabs, not topic areas | `area` | not found: no shared key |

Agenda stretches carry no inquiry id, task id or snag id: not found. Every join above goes through a PR, a file, a branch or a session.

## Join counts

| Join | Topics | Reached on the other side |
| --- | ---: | --- |
| A topic's PR is on an inquiry's Landing list | 32 | 19 inquiries |
| A topic's PR appears anywhere in an inquiry record | 47 | |
| The topic's session is named in an inquiry | 232 | 34 sessions in the rollup |
| A topic's PR is a qualified PR in a task | 6 | |
| A topic's PR matches a bare `#n` in a task, read as web-tools | 100 | |
| A topic's pushed branch is a task's `session:` | 12 | 5 tasks |
| The topic's session is a task's `session:` | 46 | 1 task, `shard-session-records-k7q2vd`, naming the Sessions standing session |
| A topic edited a snag target | 347 | 184 snags |
| The topic's session is named in a snag | 212 | 23 snags |
| A topic's PR is named in a snag | 43 | |
| A topic edited a file a program governs | 295 | sessions 153, testing 137, alignment 24, content 24, discovery 16 |
| The topic is in a program's standing session | 142 | 5 programs |

Of the 100 Landing PRs, 42 appear on some topic. 57 of the 100 sit on Landing lines that say they merged on 2026-12-01 or 2026-12-02, while the rollup holds only 16 sessions from December, so part of the gap is likely the rollup trailing the inquiries (inference, not checked PR by PR).

Examples of the Landing join:

- "Harness program plan" (`15ca9911`): web-tools#1535 on [harness-realignment-p9qrku](../../harness-realignment-p9qrku.md).
- "Probe lifecycle field design" (`0e5536e0`): web-tools#1468 on [probe-lifecycle-w5ty1b](../../probe-lifecycle-w5ty1b.md) and [doc-staging-9v46bw](../../doc-staging-9v46bw.md).
- "Session survey page list-detail prototype" (`c7ec3317`): web-tools#1573 on [session-survey-i2lak7](../../session-survey-i2lak7.md).
- "Session detail caption glyphs" (`28cc5a0f`): web-tools#1533 on [caption-turn-links-f3li7v](../../caption-turn-links-f3li7v.md).

## What each join is worth, as the data shows it

- **PR to Landing** is the narrowest join: one change, listed by the inquiry as its own. It reaches 32 topics.
- **Session to inquiry, snag, task or program** names a whole session. A session averages 2.9 topics, and a long one holds dozens, so the join says the topic sat in a session the structure cites, not that the topic is what it cites. Choosing the topic within the session needs judgment, or a turn number, which the inquiries and snags do not carry: not found.
- **File to snag target** is the widest: 347 topics reach 184 of the 204 targeted snags. The same busy files lead here as in [identity.md](identity.md), so most of these joins say two things touched one file.
- **File to program** maps 295 topics onto the five programs' governed files. It is a join to a program's scope, not to a piece of its work.
- **Bare `#n` in tasks** gives 100 topics only if each number is a web-tools PR; a task can cite an issue or another repository's PR, so this row is a reading, not a key.

Joins that need judgment because no shared key exists: a topic to an inquiry whose question it bears on but whose Landing list does not hold its PR; a topic to a snag about the same behavior without a shared file; a topic's `area` to a program; a topic's status to a task's status.

## Topics whose PR joins nothing, as possible inquiry seeds

A seed here is a topic with at least one PR where none of its PRs appears in an inquiry record (Landing or elsewhere), a task (qualified or bare `#n`) or a snag; none of its pushed branches is a task's `session:`; its session is not a task's `session:`; and no file it edited is a snag target. 1,059 of the 1,470 topics with a PR qualify. 83 of those are non-minor and carry status `open` (format 7 only). The twelve most recent of the 83:

| Day | Session | Topic | Area | PRs |
| --- | --- | --- | --- | --- |
| 2026-11-28 | `cf0c4d10` | FAB bottom panel tabs | App shell | web-tools#1514 |
| 2026-11-28 | `56054c08` | Picture-based Impostor game in fun | Other | fun#16 |
| 2026-11-27 | `98ef6a5c` | Standing-sessions front page | Sessions view | web-tools#1491 |
| 2026-11-27 | `4c8f949e` | Calls tab launch turn and origin fixes | Session page | web-tools#1490, web-tools-private#229 |
| 2026-11-27 | `1dcc1e90` | Marriage pyramid compassion and dialogue ideas | Other | fun#15 |
| 2026-11-27 | `1c408131` | Orienting notes skill and critic agent | Portable plugin and skills | web-tools#1489 |
| 2026-11-26 | `c145e062` | Recap links in check-in hook | Environment and hooks | web-tools#1499 |
| 2026-11-26 | `c145e062` | Link-in-place rule in CONVERSATION.md | Conventions and writing rules | web-tools#1512 |
| 2026-11-26 | `91d9d386` | UI unit definitions and HTML style rule | Docs and registries | web-tools#1474, web-tools#1480 |
| 2026-11-26 | `8873f981` | Diagram skills ecosystem survey | Other | web-tools#1486, web-tools-private#228 |
| 2026-11-26 | `8873f981` | Call form answer buttons | Other Web Tools pages | web-tools#1492, web-tools#1498 |
| 2026-11-26 | `39b6c9ca` | Owner-proxy fit step | Portable plugin and skills | web-tools#1493 |

The status is Gemini's or the record's as of the companion, not checked against GitHub; a topic open here may have closed since. Whether any of these is worth an inquiry is the owner's call.

## Unread sessions

Both sessions the record's Starting material lists as unread have records on web-tools-private `main`, found by their `agent_session` field. They were read from those records, not through `list_events`.

**"Session topics state tracking"** (`session_01Ug8CX7qDabdNiHbV5Jahp6`) is record [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536), which [history.md](history.md) already cites for 2026-11-19; it was not a second session. Five turns, 2026-11-19 22:36Z to 2026-11-20 00:58Z. What it adds:

| Date | Step | Source |
| --- | --- | --- |
| 2026-11-19 | Before any edit, the session measured 507 major topics in November's format 6 companions: 156 (31%) had no closing state on their last stretch, 105 closed on a done glyph, about 160 on an owner ask, 42 on Ready to continue, 15 on 🟡 and 2 on 🔴. It reported that the prompt change would make every companion stale once, and that the daemon's 7-day floor limited the immediate redo to about 113 records. | `e2518536` turn 1 |
| 2026-11-20 | The owner approved the `sessions/topics/README.md` edits; the session then reported they had not been through a doc-craft review or a peeves run before that approval, ran both (four peeves runs to pass, 16 trips in the first three), and turned the status rules into the table the README now holds, on web-tools-private #197. | `e2518536` turn 4 |
| 2026-11-20 | web-tools#1362 merged, about 00:58Z. | `e2518536` turn 5 |

The 7-day floor bears on history.md's reading that the `--since all` backfill never ran: the session named the limit when it built the status.

**"Documentation catalog and codebook"** (`session_01Ug8CX813RpYwPMAGkYio7X`) is record [`4d3c77ad`](https://mehrlander.github.io/web-tools/pages/session.html#id=4d3c77ad), 73 turns from 2026-11-20 to 2026-11-28, touching web-tools#1393, #1395, #1396, #1425, #1469 and web-tools-private #213 and #227. It is a precedent for question 1, not a step in the topics' history:

| Date | Step | Source |
| --- | --- | --- |
| 2026-11-20 | A brief opens the session: an earlier session, `d7b6501a` (2026-11-18), found six partial schemes for the documentation and no codebook, proposed position, folder kind and function, and stopped on whether to sort mechanically first or draft the codes first. | `4d3c77ad` turn 1 |
| 2026-11-20 | A blind reader labels 43 sampled files by role; the session recommends classifying every file by role, mostly from its path, and opens draft web-tools#1393 to make `governing-docs.py` the single approval test. | turns 2 to 4 |
| 2026-11-25 | The owner rejects the agreement figures: "Your science is all bs it lacks a sound premise as you always neglect to notice, jumping into statistical measures that are all beside the question." | turn 48 |
| 2026-11-25 | The owner holds that README is a kind of its own; the session then defines six kinds by what each stays true to and how it drifts (domain, guidance, reference, README, record, generated). | turns 51, 52 |
| 2026-11-25 | Policies become a list in the Lists view, on the owner's go. | turn 56 |
| 2026-11-26 | A matrix page of the kinds is built on web-tools-private #227. | turns 69 to 73 |

Inference for this inquiry: the owner's turn 48 objection is to scoring a classification by agreement before asking whether the classification is the right one, which is the line Discovery's charter draws for questions 1 and 2: present the material, and leave the verdict to the owner.
