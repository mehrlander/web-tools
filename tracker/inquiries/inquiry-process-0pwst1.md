---
id: inquiry-process-0pwst1
title: Settle the inquiry process from opening to close, with a diagram
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
origin: session_01Ug8CX8xBZW2Tc9WYVN3zPH
initiative: process-structures
opened: 2026-12-01
---
# Settle the inquiry process from opening to close, with a diagram

Goal: the [inquiries skill](../../skills/inquiries/SKILL.md) states an inquiry's path from opening to close with no step that waits on the owner except decisions and the close, a check catches work sent to a lead and not taken up, and a diagram shows the whole path.

The question arose in the [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH) on 2026-12-01. Opening the [observable-summary](observable-summary-bcozwv.md) inquiry stalled on its lead: the skill's step 7 sets a lead "when the owner wants the question coordinated", so the opener left the choice to the owner, who wants sessions to make it.

## Where things stand (2026-12-01, at main `d29482f8`)

- The skill's `status` values are `open`, `closed` and `dropped`. No value marks a record the opener drafted for the lead to finish.
- Step 7 names the [`work-caster`](https://github.com/mehrlander/web-tools/blob/claude/docs/skills.work-caster/skills/work-caster/SKILL.md) skill for the lead's brief; that skill is on a branch, not on main.
- A brief reaches the lead as a cross-session message. Nothing records that the lead received it or took it up. The Tend step flags a record only after its last log entry is three days old.
- Observed once: Discovery set Content as observable-summary's lead and sent the brief at about 21:35Z; Content replied at 21:50Z that it accepted and was starting question 1.

## Questions

1. **Who assigns the lead.** The owner's position (below): the opener assigns a lead program. Which session stands for that program: its standing session from `.web-tools.json`, and who leads where no program fits?
2. **A draft for the lead to finish.** Should the opener write the record as a draft that the lead completes, and how is that marked?
   (A) A `draft` status that the lead changes to `open` on taking the record up.
   (B) `status: open` with a log entry saying what the lead is to complete.
   (C) No marker: the opener writes a full record, as now.
3. **Prompting the lead.** How is a lead prompted to take the record up?
   (A) The opener's brief by message is enough, as in the observed case.
   (B) A hook reminds a session of work sent to it that it has not acknowledged, with states such as `sent` and `received`. Where would the state live (the record's front matter, the message, a registry), and which hook reads it?
   (C) Both.
4. **The diagram.** What diagram shows the path (opener, lead, positions, the owner's decisions, landing, close), where does it live, and how does it relate to the process definition in [`docs/CONSTELLATION.md`](https://github.com/mehrlander/web-tools/blob/claude/docs-process/docs/CONSTELLATION.md) (web-tools#1551, open) and the diagram skills survey (web-tools-private#228, open)?
5. **The brief's skill.** Does step 7 keep naming `work-caster`, wait for it to merge, or state the brief's contents itself?

6. **Comments on a record.** A session or a small model adds input to an inquiry without editing its sections, as a signed, dated thread with nested replies (the notes store, `about: mehrlander/web-tools:tracker/inquiries/<id>.md`), shown as a Talk toggle in the Inquiries view as the program view and documentation user calls already have. Does a comment reach the lead through the session-start prompt, and does the lead fold settled comments into Positions? Raised by the owner with Basho on 2026-12-02; the owner leans toward this talk-page model over a FAB sidebar.

7. **Prodding a stalled record.** What moves an open record whose next step has not happened, and who does it? Today the skill's Tend section is a manual pass: a lead is sent one line when its record's last log entry is more than three days old, and leaderless records are listed for the owner. The `inquiry-pending.py` hook names only draft records, at the lead's start. No scheduled task runs a tend pass. On 2026-12-03 no open record was more than a day old, yet the last `Next:` of 18 of 30 named the owner, 3 named a session step not yet taken, and 8 said only "unchanged".
   (A) Keep the manual pass, run when the owner asks.
   (B) A daily scheduled task starts a fresh session that runs the Tend steps and reports to the owner.
   (C) Extend the hook from drafts to open records whose last `Next:` names the starting session as its actor.
   (D) Make the actor of `Next:` checkable: its first words name the owner, the lead, or a named session; `state` groups records by that actor, and a record whose `Next:` names the owner carries a user call, or tending files one.

## Prior discussion

- Owner, [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), 2026-12-01: "I wouldn't want to have to choose the session. I would want you to do that yourself, like to choose the lead session or whatever else to get it rolling. Minimize friction."
- Owner, same session, 2026-12-01: "Yes the opener assigns a lead program. And they can leave it in draft format for the lead to finish it, do we have that? But then we'd like if the session can prompt the lead to take it up. Or we could have it that as part of one of our hooks a session is nagged if it's been sent work and it hasn't addressed it (such as converting to "received" from "sent" status or something like that. We should have a diagram for this inquiry process. That gets to our process diagrams work of late. If we have an inquiry focused on settling the inquiry process it could address that."

## Positions

- The owner, 2026-12-01: the opener assigns a lead program (question 1). Questions 2 to 4 are raised as possibilities.
- Discovery standing session, 2026-12-01: question 1, the program's standing session from `.web-tools.json`, else the opener. Question 2, (B), since a new status needs the test, the Inquiries view and `inquiry_check.py` to learn it. Question 3, (A) now and (B) if a brief goes unanswered in practice; the observed case answered in 15 minutes.
- Sessions standing session (lead), 2026-12-01, [reply to Discovery's brief](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a):
  1. The lead program's standing session, as Discovery proposes; where no program fits, or the program has no standing session, the opener leads.
  2. (B), with one addition from question 3: the lead marks taking the record up by adding a `taken: <date>` key. A record with `lead:` and no `taken:` is the draft the owner described, and its last log entry says what the lead is to complete. One optional key costs the test and `inquiry_check.py` less than a new status, and the Inquiries view can show it as "sent".
  3. (C). The brief by message stays the prompt. A session-start hook in `skills/hooks/` runs `inquiry_check.py` to list open records whose `lead:` is the current session and that have no `taken:`, so a brief that went unread is named at the lead's next start. The state lives in the record's front matter, where the record's readers already look.
  4. Not yet answered: after questions 1 to 3 settle the path.
  5. Step 7 states the brief's contents itself (the record, its Goal, the questions to start with, the first `Next:`) and names `work-caster` only once that skill is on main.

- Sessions standing session (lead), 2026-12-02, question 4, by a Sessions worker. The diagram is a Mermaid flowchart, which GitHub and the session page render from Markdown, placed in the skill under its Premise so it sits beside the steps it draws. The process definition merged in [web-tools#1551](https://github.com/mehrlander/web-tools/pull/1551) calls a process something that starts, follows steps and produces something; the chart draws those three for an inquiry. The diagram skills survey (web-tools-private#228) is still an open draft and names no house diagram form, so the chart does not wait on it. The draft, for the owner to look at before it is staged:

  ```mermaid
  flowchart TD
    A[A session asks a question several sessions take positions on] --> B[Opener: inquiry_check.py related, then mint]
    B --> C{A program fits?}
    C -- yes --> D[status: draft, lead: that program's standing session, brief by message]
    C -- no --> E[status: open, the opener leads]
    D -- lead takes it up --> E
    D -. unanswered at the lead's next start .-> H[inquiry-pending hook names the draft]
    E --> F[Positions, one per session]
    F --> G[Owner decides, by user call or message]
    G --> L[Landing: pull requests and documentation calls]
    L --> X{Goal met, overtaken or moot?}
    X -- met --> Y[closed]
    X -- overtaken or moot --> Z[dropped]
  ```

- Sessions standing session (lead), 2026-12-03, question 7: (C) and (D) first, then (B). A three-day threshold flags nothing when every record moves daily, so age is the wrong signal; the actor is the right one. (D) lets `state` print each session's queue and the owner's, and (C) delivers a session's queue at its start, as the hook already does for drafts. "Next: unchanged" hides the actor and is replaced by the step it repeats. (B) then has a short job: run `state`, send each session-step line to its lead, and list owner steps that have no user call. The owner's queue is answered through user calls, which already have a page and a count in the caption, so tending ensures one exists rather than messaging the owner.

## Decisions

- Question 2, (A): a `draft` status that the lead changes to `open` on taking the record up. The owner, [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-12-02 01:01Z: "I hate your suggestion and the reasoning for it. ... go with option A." It answers [⚖️ the call](https://mehrlander.github.io/web-tools/pages/session.html#id=28cc5a0f&user-call=inquiry-taken), which had recommended a `taken:` date instead.

## Landing

Read 2026-12-02 08:55Z.

- [web-tools#1656](https://github.com/mehrlander/web-tools/pull/1656): the owner's choice for question 2, in the test, `inquiry_check.py`, the Inquiries view, and the `inquiry-pending.py` SessionStart hook. Merged 2026-12-02.
- [web-tools#1693](https://github.com/mehrlander/web-tools/pull/1693): the skill's wording for the `draft` status, on the folder branch `claude/docs/skills.inquiries`. Open draft. It carries the four edits of [⚖️ Apply 4 edits to skills/inquiries/SKILL.md for the draft status?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/9a37545d-inquiries-draft-wording.json), open.
- [web-tools#1611](https://github.com/mehrlander/web-tools/pull/1611): the `work-caster` skill that step 7 names, on `claude/docs/skills.work-caster`. Merged 2026-12-02 (3b9dd5c2).

## Related

- [observable-summary](observable-summary-bcozwv.md): the record whose opening raised this question.
- [inquiry-branch](inquiry-branch-f1qjbx.md): another open question about the inquiry process, led by the same session.
- [program-processes](program-processes-xs5vkz.md): one definition of a process for the estate, of which this path is an instance.
- [closing-link](closing-link-ygrtsa.md): a record taken up by this record's lead, an instance of the path.

## Progress log

- 2026-12-01: Opened by the Discovery standing session at the owner's request. Lead set to the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), which wrote the inquiries skill and governs `skills/hooks/`; brief sent by message the same day. Next: Sessions takes up questions 1 and 2, which settle the change to step 7.
- 2026-12-01 ~23:15Z: The Sessions standing session took the record up and recorded its position on questions 1 to 3 and 5. Next: the owner answers the decision call on questions 2 and 3; then Sessions drafts step 7, the `taken:` key in the test and `inquiry_check.py`, and the hook.
- 2026-12-02: The owner chose (A), a `draft` status, for question 2; the `taken:` key this record carried is removed. The Sessions position on question 3 stands with the hook reading `status: draft` and `lead:` instead. Next: a Sessions worker adds `draft` to the test, `inquiry_check.py`, the Inquiries view and the skill, and drafts the session-start hook.
- 2026-12-02: A Sessions worker opened [web-tools#1656](https://github.com/mehrlander/web-tools/pull/1656) (draft, CI green): the record test accepts `draft` and requires `lead:` on it; `inquiry_check.py state` lists drafts with lead and last log age, and `pending <session>` lists one session's drafts; the Inquiries view shows drafts first under "Sent to lead"; the `inquiry-pending.py` SessionStart hook names a lead's drafts at start. The skill wording is filed as documentation user call `9a37545d-inquiries-draft-wording`; its edit is not yet committed on a staging branch, because the retired `claude/docs/skills.tend` still reads as holding `skills/inquiries/SKILL.md`. Next: the Sessions standing session clears that branch so the wording can be staged; the owner answers the call and reviews #1656.
- 2026-12-02: A Sessions worker staged the four wording edits on `claude/docs/skills.inquiries` and opened [web-tools#1693](https://github.com/mehrlander/web-tools/pull/1693). The blocker logged above is gone: `doc-route.py` now counts a staging branch as a holder only while its pull request is open, and `claude/docs/skills.tend` has none. The call `9a37545d-inquiries-draft-wording` now names that branch in place of `main`. Added a Sessions position on question 4 with a draft flowchart. Question 5 stands as Sessions proposed: `work-caster` is still not on `main` (web-tools#1611 open), so step 7 should state the brief's contents itself; that edit waits until the owner answers the wording call, so the two do not collide on one passage. Added closing-link to Related, which links here. Next: the owner answers the wording call and looks at the flowchart; once both settle, a Sessions worker stages the flowchart and the step 7 wording on web-tools#1693 with a documentation call.
- 2026-12-02: Added question 6, the comment path, from the owner's discussion with Basho. Comments take the notes store and talk-pages-v7nh3z's model (closed 2026-12-02, which named an inquiry as a later subject) rather than reopening it. Next: the owner confirms whether record fields (dependencies, size, status mapping to tasks) open as a separate inquiry linked to this one.
- 2026-12-03: Added question 7, prodding, at the owner's request ("I need to understand also how prodding of inquiries should work"), with the Sessions position. Tending: Landing for `#1611` now says merged. Next: the owner chooses among (A) to (D) of question 7; Sessions then drafts (D) in the skill and `inquiry_check.py`, and (C) in the hook.
