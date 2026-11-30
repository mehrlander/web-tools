---
id: topics-view-b7jhda
title: Present session topics for exploration
status: open
origin: session_01Ug8CX8pNWnUqVDjwo1PrRi
opened: 2026-11-30
branch: claude/topics-view-inquiry
---
# Present session topics for exploration

Goal: a view of every session's topics, built to find patterns, threads and connections across them, and a decision on the current use of topics as the record of unfinished work, which is retired or redesigned.

A **topic** is a thread of one session's work: Gemini names it after the fact from the session record, gives it a kind and an area, and assigns it the stretches of turns it spans. Topics live in one companion file per session record, folded into one rollup, `state/session-topics.json` on the `background` branch of web-tools-private. [`sessions/topics/README.md`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/topics/README.md) defines them.

This record is a draft. Its branch's pull request is open as a draft, and the inquiry launches when that pull request merges. The [Discovery](https://github.com/mehrlander/web-tools/blob/main/programs/discovery/README.md) standing session revises it first and sets `lead:` and `program:`. The `origin` is the Testing standing session, where the owner raised it.

## Questions

0. **History.** How did topics come to be what they are? Trace them from their start to now: when sessions were first split into topics; each change to how Gemini is asked to name them and divide a session among them; the October decision that the session page comes first and a view across sessions second; the November turn toward topics as the record of unfinished work; the status rules and the correction tool; and the paths tried and given up. Gather it from the owner's prompts in the session records, the commit history of `sessions/tools/` and `sessions/topics/README.md` in web-tools-private, and the commit history of the Sessions view (`lib/alpineComponents/estate.js`, `lib/kits/repo-sessions-cache.js`) and the session page (`lib/alpineComponents/session-brief.js`) in web-tools. Cite each step to the turn or commit it came from, and write it as a dated account, so later answers can check a proposal against what was tried before.
1. **Codebook.** What kinds of topic are there: feature discussion, documentation discussion, a premise or contradiction found, a fix, and so on? Gemini already tags each topic with a kind (new work, improvement, fix, investigation) and an area from [`sessions/tools/topic-areas.csv`](https://github.com/mehrlander/web-tools-private/blob/main/sessions/tools/topic-areas.csv). Start by testing whether those two dimensions are the right ones.
2. **Qualification.** Can a reader who does not know the session tell what a topic refers to? "Unlanded testing organization work" can be read alone; "Manager.md read-only premise contradiction" cannot. The answer may change how Gemini is asked to name topics.
3. **Identity.** When the same phrase names topics in two sessions, are they the same thread? What would a link between them rest on: wording, shared pull requests, shared files?
4. **Connections.** Which other structures can a topic point to: inquiries, snags, tracker tasks, programs? Which joins are mechanical, such as a topic's pull requests matched against an inquiry's Landing list, and which need judgment? Topics could then suggest inquiries worth opening.
5. **Presentation.** What view of topics across sessions supports exploration and discovery? This is the deliverable, designed after the codebook rather than before it.
6. **Status and the Open filter.** The Sessions view's Open button narrows the list to sessions with an open topic. Retire the topic status and the button, or redesign them, as the answers above direct.

## Starting material

- The owner's prompts that shaped topics, found by a phrase match over prompts only, so leads rather than the full account:
  - 2026-10-02, session [`2b330da6`](https://mehrlander.github.io/web-tools/pages/session.html#id=2b330da6), turn 4: "maybe there is some general topic view for assessing all the topics and such and that is good to but real victory is about viewing sessions."
  - 2026-11-12, session [`f701fa79`](https://mehrlander.github.io/web-tools/pages/session.html#id=f701fa79), turn 89: "What might I call topics entered and not cleanly exited?"
  - 2026-11-19, session [`e2518536`](https://mehrlander.github.io/web-tools/pages/session.html#id=e2518536), turn 1: "Make session topics the record of unfinished work."
- The [session survey](session-survey-i2lak7.md)'s first run found 16 items whose topic status a merged or closed pull request contradicted.

## Positions

- The owner, in the Testing standing session, 2026-11-30: the current use of topics is not working, and the Open filter is not useful. Topics are most useful for analysis: categorize them, make sense of them, find threads and relationships, and connect them to other structures such as inquiries and snags. So the first focus is presentation for exploration and discovery. Assess whether topics are well qualified, so a topic can be read without knowing its session, and adjust how Gemini makes them if not. Gather the history of how topics developed with thoroughness.

## Decisions

- Owner, 2026-11-30: open this inquiry as a draft for Discovery to revise and launch.

## Landing

## Related

- [Dissolve calls and move forward](call-buster-zy5egy.md), opened in the same session.
- [Survey the open sessions with a repeatable form](session-survey-i2lak7.md), a reader of topic statuses.

## Progress log

- 2026-11-30: Drafted by the Testing standing session at the owner's request, on its own branch with a draft pull request. Next: Discovery revises it, sets `lead:` and `program:`, and marks the pull request ready; the owner's merge launches it.
