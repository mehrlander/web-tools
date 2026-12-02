# How topics came to be what they are, for question 0

A first dated account, read 2026-12-02 from commit subjects and bodies. Both checkouts here are shallow: web-tools-private's reachable history starts 2026-07-15 and web-tools' starts 2026-11-02, so earlier Sessions view work is not cited. Topic companions exist for sessions from 2026-07-29, but the first commit in reach that shapes topics is 2026-10-01. The owner's prompts are the three leads in the record's Starting material; the session records are not yet read for more. Commits are in web-tools-private (wtp) unless marked web-tools (wt).

| Date | Step | Source |
| --- | --- | --- |
| 2026-10-01 | The session follow-up is redesigned: a periodic poller, a quiet period before a session is read, deterministic metrics, and topics in their own namespace, `sessions/topics/`. | wtp `b81c04f8` |
| 2026-10-01 | Topic agendas become "substantive PR-sized" stretches, and the session is segmented by turns. | wtp `4e8beb76` |
| 2026-10-02 | Format 4: an agenda of stretches the session page can draw. | wtp `c3cad9a6` |
| 2026-10-02 | The owner, session `2b330da6` turn 4: "maybe there is some general topic view for assessing all the topics and such and that is good to but real victory is about viewing sessions." The session page comes first; a view across sessions second. | session record |
| 2026-10-06 | Each topic gets an `area` from a closed list, `sessions/tools/topic-areas.csv`, so areas group across sessions; a name off the list becomes null. | wtp `313950a3` |
| 2026-10-11 | Format 5: Gemini first summarizes every exchange (step 1), then finds the title, summary and agenda from those summaries (step 2). Before this, step 2 read each owner message cut to 320 characters and never saw the assistant's prose. | wtp `45e2a515` |
| 2026-10-18 | The daemon reads and writes topics on the `background` branch, not `main`. | wtp `50c39b4b` |
| 2026-10-20 | Format 6: each turn carries facts counted from the record (tool calls, commits, PRs, agents, what arrived unprompted), shown to step 1. | wtp `04be70ca` |
| 2026-10-22 | The poller redoes a session still running past its window. | wtp `c4cc7829` |
| 2026-10-29 | Each turn's time is recorded; a backfill yields to other errands. | wtp `a069dada` |
| 2026-11-09 | The session page: topics lead their tab. | wt `e2702dee` |
| 2026-11-12 | The owner, session `f701fa79` turn 89: "What might I call topics entered and not cleanly exited?" | session record |
| 2026-11-17 | The session page's Overview leads with Gemini's summary, then its topics; Sessions view topic rows default to the short rail. | wt `f061b615`, `f9ffcb3d` |
| 2026-11-18 | The session summary is capped at 30 words; an edit to the summary rules alone keeps each session's title and topics. | wtp `e371b821`, `95e702db` |
| 2026-11-19 | The owner, session `e2518536` turn 1: "Make session topics the record of unfinished work." | session record |
| 2026-11-19 | Format 7: `topic_status` (done, open, dropped, and for open, who it waits on), decided from the record first and from Gemini where the record is silent. Rollup 3 adds the status, an open count and PRs per stretch. | wtp `c2a23f6a`, `938a7b37` |
| 2026-11-19 | A corrections file beside each companion: sessions, tend and the owner rename a topic, move turns or set a status by appending lines, never by editing the companion. | wtp `73b5aab9` |
| 2026-11-19 | The Sessions view and session page show each topic's status, and the Sessions view gains the Open button. | wt `e40fe8f9` |
| 2026-11-21 | The session page's Calls tab groups user calls by topic. | wt `0ae3356a` |
| 2026-11-30 | The owner, in the Testing standing session: the current use of topics is not working and the Open filter is not useful; this inquiry opens. | record |

## Paths given up

- Reading clipped owner messages alone (before 2026-10-11): replaced by the two-step summary.
- Topics on `main` (before 2026-10-18): moved to `background`.
- Status as the record of unfinished work (2026-11-19): the owner judged it not working on 2026-11-30. As of 2026-12-02, 926 of 1,200 companions are still format 6 and carry no status ([codebook.md](codebook.md)).

## Still to read

- The three owner prompts' sessions in full, and the two sessions the record's Starting material lists ("Session topics state tracking", "Documentation catalog and codebook").
- Discovery's Prior work process: the probes that touch topics, starting with wtp `6bcf335d` and `553c1731` (2026-11-18, Gemini summary length).
