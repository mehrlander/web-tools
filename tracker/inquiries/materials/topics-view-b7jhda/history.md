# How topics came to be what they are, for question 0

A first dated account, read 2026-12-02 from commit subjects and bodies. Both checkouts here are shallow: web-tools-private's reachable history starts 2026-07-15 and web-tools' starts 2026-11-02, so earlier Sessions view work is not cited. Topic companions exist for sessions from 2026-07-29, but the first commit in reach that shapes topics is 2026-10-01. The owner's prompts come from four session records read 2026-12-02: [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6), [`f701fa79`](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79), [`3a9763fb`](https://mehrlander.github.io/web-tools/pages/session.html#id=3a9763fb) and [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536). Turns count from 1. Steps that cite web-tools #860, #863, #885 and `ea286f6` rest on those sessions' replies, since the web-tools checkout does not reach them. Commits are in web-tools-private (wtp) unless marked web-tools (wt).

| Date | Step | Source |
| --- | --- | --- |
| 2026-10-01 | The session follow-up is redesigned: a periodic poller, a quiet period before a session is read, deterministic metrics, and topics in their own namespace, `sessions/topics/`. | wtp `b81c04f8` |
| 2026-10-01 | The Sessions view gains topic chips, a `&topic=` filter and a Topics lens across sessions. | wtp #77, wt #860, per [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6) turn 1 |
| 2026-10-01 | Topics are held to 24 canonical tags. The same night, format 3 drops the list for one to three topics phrased like bill titles, with turn ranges, capped at four. Agendas become "substantive PR-sized" stretches. | wtp `b0b3c964`, `4e8beb76` |
| 2026-10-02 | The owner, [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6) turn 2: single-word tags were "not really what we were going for"; topics are for looking at one session and seeing "the topics that it addresses", and are "supposed to be helpful for checking in on stranded work". The session reports `pull-requests` on 35 of 50 sessions under the tags, and 80 format 3 topics never shared between sessions. | session record |
| 2026-10-02 | The owner, [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6) turn 3: "1 topic would be nice for a session probably 2-3 might be a norm and then like 5+ would be a mega session." | session record |
| 2026-10-02 | Format 4: an agenda of stretches the session page can draw. The prompt states no expected count; stretches may return to an earlier topic; each topic gets a `kind`; each stretch's closing state comes from the record; a rerun is shown the previous agenda. | wtp `c3cad9a6` (#83) |
| 2026-10-02 | The owner, session `2b330da6` turn 4: "maybe there is some general topic view for assessing all the topics and such and that is good to but real victory is about viewing sessions." The same turn asks for a Gemini errand to rerun topics. | session record |
| 2026-10-02 | The session page lists each topic with the glyph its last stretch closed on, and groups the Outline under sticky topic headers. Gemini errands, `topics-redo` among them, land. | wt #863; wtp #82, wt #862 |
| 2026-10-02 | The owner, [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6) turn 11, on the old tags: "it provided a more general set of categories." The session proposes an area per topic in their place. | session record |
| 2026-10-03 | Naming rules: a topic name is a headline with no articles that begins with the thing, not a verb. Sessions view rows show one line per topic. | wtp `cef57d81`, `535785dc`, `8ae6f8fd`; wt `ea286f6` |
| 2026-10-04 | The digest is cut to 22,000 characters after the laptop's Windows command line overflowed. | wtp `e1222a51`, `6e3e3dd2` |
| 2026-10-06 | Each topic gets an `area` from a closed list, `sessions/tools/topic-areas.csv`, so areas group across sessions; a name off the list becomes null. On the owner's go ([`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6) turn 13), the Topics lens becomes the Areas lens, which `estate.js` still draws, and Gemini's competing web-tools #861 is closed. | wtp `313950a3` (#91); wt #885 |
| 2026-10-11 | Format 5: Gemini first summarizes every exchange (step 1), then finds the title, summary and agenda from those summaries (step 2). Before this, step 2 read each owner message cut to 320 characters and never saw the assistant's prose. | wtp `45e2a515` |
| 2026-10-18 | The daemon reads and writes topics on the `background` branch, not `main`. | wtp `50c39b4b` |
| 2026-10-20 | Format 6: each turn carries facts counted from the record (tool calls, commits, PRs, agents, what arrived unprompted), shown to step 1. | wtp `04be70ca` |
| 2026-10-22 | The poller redoes a session still running past its window. | wtp `c4cc7829` |
| 2026-10-29 | Each turn's time is recorded; a backfill yields to other errands. | wtp `a069dada` |
| 2026-11-09 | The session page: topics lead their tab. | wt `e2702dee` |
| 2026-11-14 | The owner, [`f701fa79`](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79) turn 62, asks whether the session's open items match Gemini's topics. They do, but an agenda keeps only each stretch's last closing state, so it cannot tell a resolved ask from an open one. | session record |
| 2026-11-14 | The owner, [`f701fa79`](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79) turns 89 and 90: "What might I call topics entered and not cleanly exited?", then "in flight" for work done and "on deck" for the rest. A `CONVERSATION.md` bullet on "on deck" is drafted and never approved. | session record |
| 2026-11-17 | The session page's Overview leads with Gemini's summary, then its topics; Sessions view topic rows default to the short rail. | wt `f061b615`, `f9ffcb3d` |
| 2026-11-18 | The session summary is capped at 30 words; an edit to the summary rules alone keeps each session's title and topics. | wtp `e371b821`, `95e702db` |
| 2026-11-19 | The owner, [`3a9763fb`](https://mehrlander.github.io/web-tools/pages/session.html#id=3a9763fb) turns 125, 126 and 130: an open thread "should actually be an unresolved topic"; Claude should be able to revise a topic in a way "that doesn't clobber"; topic state should be "maintained as data", since "using the PR guide for this has always been awkward." That session drafts the brief "Make session topics the record of unfinished work", which opens [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536). | session record; wt #1359 |
| 2026-11-19 | Format 7: `topic_status` (done, open, dropped, and for open, who it waits on), decided from the record first and from Gemini where the record is silent: the record settles 308 of 509 November topics. The field is `status` because `agenda[].state` already holds a stretch's closing glyph. Rollup 3 adds the status, an open count and PRs per stretch. Sessions older than a week get a status only from a `--since all` run on the laptop, left to the owner. | wtp `c2a23f6a`, `938a7b37` (#197) |
| 2026-11-19 | A corrections file beside each companion: sessions, tend and the owner rename a topic, move turns or set a status by appending lines, never by editing the companion. | wtp `73b5aab9` |
| 2026-11-19 | The Sessions view and session page show each topic's status, and the Sessions view gains the Open button. `CONVERSATION.md` (Topic status) and the tend skill tell sessions to correct a status with `topic_correct.py`, wording the owner approved at [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536) turn 3. | wt `e40fe8f9` (#1362) |
| 2026-11-21 | The session page's Calls tab groups user calls by topic. | wt `0ae3356a` |
| 2026-11-30 | The owner, in the Testing standing session: the current use of topics is not working and the Open filter is not useful; this inquiry opens. | record |

## Paths given up

- Reading clipped owner messages alone (before 2026-10-11): replaced by the two-step summary.
- A controlled list of 24 tags (2026-10-01): dropped the same night for phrased topics.
- An expected topic count in the prompt (2026-10-02): removed in format 4.
- A Topics lens of unique phrases (2026-10-06): no phrase recurred across sessions, so it became the Areas lens.
- Topics on `main` (before 2026-10-18): moved to `background`.
- "On deck" as session vocabulary for open topics (2026-11-14): drafted, never approved.
- Mixed topics within a turn, and corrections by errand to Gemini (2026-11-19): rejected for one topic per turn and a corrections file.
- Status as the record of unfinished work (2026-11-19): the owner judged it not working on 2026-11-30. As of 2026-12-02, 926 of 1,200 companions are still format 6 and carry no status ([codebook.md](codebook.md)), which suggests the `--since all` backfill never ran. Retiring status would also mean editing `docs/CONVERSATION.md` (Topic status) and `skills/tend/SKILL.md`, which still instruct sessions to use it.

## Still to read

- The session behind wtp #77 and wt #860, where topics were first made on 2026-10-01.
- [`b2664d00`](https://mehrlander.github.io/web-tools/pages/session.html#id=b2664d00) turns 46 to 50 (2026-11-21), on grouping calls by topic, likely behind wt `0ae3356a`.
- "Documentation catalog and codebook" (2026-11-20), a precedent for question 1.
- Discovery's Prior work process: the probes that touch topics, starting with wtp `6bcf335d` and `553c1731` (2026-11-18, Gemini summary length).
