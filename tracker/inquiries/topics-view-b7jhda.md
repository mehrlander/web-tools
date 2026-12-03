---
id: topics-view-b7jhda
title: Present session topics for exploration
status: open
origin: session_01Ug8CX8pNWnUqVDjwo1PrRi
opened: 2026-11-30
lead: session_01Ug8CX8xBZW2Tc9WYVN3zPH
program: discovery
initiative: settle-labeling
---
# Present session topics for exploration

Goal: a view of every session's topics, built to find patterns, threads and connections across them, and a decision on the current use of topics as the record of unfinished work, which is retired or redesigned.

A **topic** is a thread of one session's work: Gemini names it after the fact from the session record, gives it a kind and an area, and assigns it the stretches of turns it spans. Topics live in one companion file per session record, folded into one rollup, `state/session-topics.json` on the `background` branch of web-tools-private. [`sessions/topics/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md) defines them.

The [Discovery](https://github.com/mehrlander/web-tools/blob/main/programs/discovery/README.md) standing session leads it, and the inquiry launches when its pull request merges. The `origin` is the Testing standing session, where the owner raised it. Under Discovery's charter, the inquiry assesses quality only with the owner's guidance: where a question asks how good something is, it presents the material for the owner to judge.

## Questions

0. **History.** How did topics come to be what they are? Trace them from their start to now: when sessions were first split into topics; each change to how Gemini is asked to name them and divide a session among them; the October decision that the session page comes first and a view across sessions second; the November turn toward topics as the record of unfinished work; the status rules and the correction tool; and the paths tried and given up. Gather it from the owner's prompts in the session records, the commit history of `sessions/tools/` and `sessions/topics/README.md` in web-tools-private, and the commit history of the Sessions view (`lib/alpineComponents/estate.js`, `lib/kits/repo-sessions-cache.js`) and the session page (`lib/alpineComponents/session-brief.js`) in web-tools. Cite each step to the turn or commit it came from, and write it as a dated account, so later answers can check a proposal against what was tried before. Begin with Discovery's Prior work process: list the probes and explorations that already touch topics.
1. **Codebook.** What kinds of topic are there: feature discussion, documentation discussion, a premise or contradiction found, a fix, and so on? Gemini already tags each topic with a kind (new work, improvement, fix, investigation) and an area from [`sessions/tools/topic-areas.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic-areas.csv). Start by laying out how topics fall along those two dimensions, with examples of each value, so the owner can say whether they are the right ones. A proposed codebook is a draft for the owner's ruling.
2. **Qualification.** Can a reader who does not know the session tell what a topic refers to? "Unlanded testing organization work" can be read alone; "Manager.md read-only premise contradiction" cannot. Present a sample of topic names without their sessions, beside the session context, for the owner to judge. Count only what is mechanical, such as names that cite a file or a coinage. The owner's judgment may change how Gemini is asked to name topics.
3. **Identity.** When the same phrase names topics in two sessions, are they the same thread? What would a link between them rest on: wording, shared pull requests, shared files?
4. **Connections.** Which other structures can a topic point to: inquiries, snags, tracker tasks, programs? Which joins are mechanical, such as a topic's pull requests matched against an inquiry's Landing list, and which need judgment? Topics could then suggest inquiries worth opening.
5. **Presentation.** What view of topics across sessions supports exploration and discovery? This is the deliverable, designed after the codebook rather than before it.
6. **Status and the Open filter.** The Sessions view's Open button narrows the list to sessions with an open topic. Retire the topic status and the button, or redesign them, as the answers above direct.

## Starting material

- The owner's prompts that shaped topics, found by a phrase match over prompts only, so leads rather than the full account:
  - 2026-10-02, session [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6), turn 4: "maybe there is some general topic view for assessing all the topics and such and that is good to but real victory is about viewing sessions."
  - 2026-11-14, session [`f701fa79`](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79), turn 89: "What might I call topics entered and not cleanly exited?"
  - 2026-11-19, session [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536), turn 1: "Make session topics the record of unfinished work." This is a brief that session [`3a9763fb`](https://mehrlander.github.io/web-tools/pages/session.html#id=3a9763fb) drafted from the owner's turns 125, 126 and 130 there; the owner pasted it.
- Two sessions found by a session-list scan, not yet read: "Session topics state tracking" ([`session_01Ug8CX7qDabdNiHbV5Jahp6`](https://claude.ai/code/session_01Ug8CX7qDabdNiHbV5Jahp6), 2026-11-19, merged [#1362](https://github.com/mehrlander/web-tools/pull/1362)), which built topic statuses; and "Documentation catalog and codebook" ([`session_01Ug8CX813RpYwPMAGkYio7X`](https://claude.ai/code/session_01Ug8CX813RpYwPMAGkYio7X), 2026-11-20), a precedent for a codebook exercise.
- The [session survey](session-survey-i2lak7.md)'s first run found 16 items whose topic status a merged or closed pull request contradicted.

## Positions

- The owner, in the Testing standing session, 2026-11-30: the current use of topics is not working, and the Open filter is not useful. Topics are most useful for analysis: categorize them, make sense of them, find threads and relationships, and connect them to other structures such as inquiries and snags. So the first focus is presentation for exploration and discovery. Assess whether topics are well qualified, so a topic can be read without knowing its session, and adjust how Gemini makes them if not. Gather the history of how topics developed with thoroughness.

- A worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)), 2026-12-02, on questions 0, 1 and 6. It leaves 2 to 5 to the lead.
  - **0. History.** A first dated account is in [`materials/topics-view-b7jhda/history.md`](materials/topics-view-b7jhda/history.md): twenty steps from 2026-10-01 (the poller and the `sessions/topics/` namespace) through format 5's two-step summary (2026-10-11), format 7's status and the corrections file (2026-11-19), to the owner's verdict on 2026-11-30. It is built from commit subjects and bodies in shallow checkouts, so steps before 2026-10-01 in web-tools-private and before 2026-11-02 in web-tools are missing, and the session records behind the owner's three prompts are not yet read.
  - **1. Codebook.** [`materials/topics-view-b7jhda/codebook.md`](materials/topics-view-b7jhda/codebook.md) lays the 4,126 topics in the rollup along kind (improve 1,485, new 1,356, explore 928, fix 357) and the 48 areas, with an example per value, for the owner to rule on. One reading for the owner: Budget DRS alone holds 828 topics, a fifth of the whole, while the Sessions view holds 86 and the Stage 72: the areas differ in grain by an order of magnitude.
  - **6. Status and the Open filter.** Retire the Open button now, on the owner's word, and decide the status after the codebook. Only 274 of 1,200 companions are format 7 and carry a status, so the button counted the newest quarter of sessions only. [web-tools#1696](https://github.com/mehrlander/web-tools/pull/1696) removed it; an address carrying `status:open` still filters.

- The Discovery standing session, the lead, 2026-12-03, on questions 2, 3 and 4, from material a worker compiled at web-tools-private `background` `73e852f1`. The unit is one distinct pair of session and topic name, 3,488 topics; the codebook's 4,126 counts stretches.
  - **2. Qualification.** [`qualification.md`](materials/topics-view-b7jhda/qualification.md) shows 40 names, ten per kind, first alone and then beside their session's context, for the owner to judge. Mechanical counts only: 152 names (4.4%) cite a file, path, pull request or code token; 396 use a glossary term, 76 of them a term the glossary marks as not general.
  - **3. Identity.** [`identity.md`](materials/topics-view-b7jhda/identity.md): only 20 exact names recur across sessions, and only one such pair shares a pull request. Read the other way, 76 cross-session pairs share a pull request and one of them shares a name. A shared pull request is the only key that links topics in any number; shared files mostly reflect a few busy files, and branches link none.
  - **4. Connections.** [`connections.md`](materials/topics-view-b7jhda/connections.md): 32 topics carry a pull request on an inquiry's Landing list, reaching 19 inquiries; 6 match a tracker task by pull request and 12 by branch; snags join only through busy files. No key joins a topic's area to a program. Of the 1,470 topics with a pull request, 1,059 join nothing, and 83 of those are open; they are candidate seeds for inquiries, unchecked against GitHub. The rollup holds only 16 December sessions, so the topics data lags the Landing lists.
  - The two unread sessions in the starting material are read at the end of `connections.md`. "Session topics state tracking" is `e2518536`, already in the history. "Documentation catalog and codebook" (`4d3c77ad`) defined six documentation kinds and records the owner rejecting agreement statistics as "beside the question" (turn 48, 2026-11-25).

## Decisions

- Owner, 2026-11-30: open this inquiry as a draft for Discovery to revise and launch.

## Landing

- [web-tools#1696](https://github.com/mehrlander/web-tools/pull/1696): merged 2026-12-02 (7ee49acb); retires the Sessions view's Open topics button (question 6, in part).

## Related

- [Dissolve calls and move forward](https://github.com/mehrlander/web-tools/blob/claude/call-buster-inquiry/tracker/inquiries/call-buster-zy5egy.md), opened in the same session. Not on `main`: it waits on [web-tools#1592](https://github.com/mehrlander/web-tools/pull/1592), open draft.
- [Survey the open sessions with a repeatable form](session-survey-i2lak7.md), a reader of topic statuses.
- [session-companion](session-companion-k7rm2q.md): a companion page for one session, which could show its topics.
- [inquiry-view](inquiry-view-44hnm1.md): the Inquiries view; question 4 asks how topics connect to inquiries.

## Progress log

- 2026-11-30: Drafted by the Testing standing session at the owner's request, on its own branch with a draft pull request. Next: Discovery revises it, sets `lead:` and `program:`, and marks the pull request ready; the owner's merge launches it.
- 2026-11-30: Revised by the Discovery standing session, which takes the lead under the Discovery program, with the initiative settle-labeling. Changes: questions 1 and 2 now present material for the owner's judgment, per Discovery's charter; question 0 starts from Discovery's Prior work process; the two leads Testing found are added to the starting material. Next: the owner merges the pull request to launch it.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: [web-tools#1599](https://github.com/mehrlander/web-tools/pull/1599) merged 2026-12-01 05:09Z, which the previous entry's Next awaited, so this record is on `main` and launched; `branch:` removed, since that branch's work has merged. The call-buster link pointed at a file not on `main` and now points at its branch. Next: Discovery, the lead, takes up the questions, starting with question 0.
- 2026-12-02: A worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)) drafted material for questions 0 and 1 under `materials/topics-view-b7jhda/`, read from web-tools-private `background:state/session-topics.json` and the commit history, and opened web-tools#1696 for the Open button. Next: Discovery, the lead, reads the owner's three prompt sessions to complete the history, and puts the codebook to the owner for a ruling on kind and area.
- 2026-12-02: Discovery, the lead, read the owner's prompt sessions `2b330da6`, `f701fa79`, `3a9763fb` and `e2518536` (by a subagent, spot-checked) and folded them into [`history.md`](materials/topics-view-b7jhda/history.md): fourteen added or corrected steps, six paths given up, and the finding that `CONVERSATION.md` and the tend skill still instruct sessions on topic status. Two corrections to the Starting material: `f701fa79` turn 89 is dated 2026-11-14, and the `e2518536` prompt is a brief drafted in `3a9763fb`. Next: the owner rules on the codebook's kind and area (user call `8873f981-topics-codebook`).
- 2026-12-03: Tending by the Sessions standing session: the Landing line for `#1696` now states its merge first, since `inquiry_check.py state` read the button's name "Open" as the pull request's state. Next: the owner rules on the codebook's kind and area (user call `8873f981-topics-codebook`).
- 2026-12-03: The Discovery standing session, the lead, added material and its position on questions 2 to 4, and read the two unread sessions. Next: the owner judges the question 2 sample and rules on the codebook (`8873f981-topics-codebook`); question 5, the view, follows those rulings.
