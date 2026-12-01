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

## Prior discussion

- Owner, [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), 2026-12-01: "I wouldn't want to have to choose the session. I would want you to do that yourself, like to choose the lead session or whatever else to get it rolling. Minimize friction."
- Owner, same session, 2026-12-01: "Yes the opener assigns a lead program. And they can leave it in draft format for the lead to finish it, do we have that? But then we'd like if the session can prompt the lead to take it up. Or we could have it that as part of one of our hooks a session is nagged if it's been sent work and it hasn't addressed it (such as converting to "received" from "sent" status or something like that. We should have a diagram for this inquiry process. That gets to our process diagrams work of late. If we have an inquiry focused on settling the inquiry process it could address that."

## Positions

- The owner, 2026-12-01: the opener assigns a lead program (question 1). Questions 2 to 4 are raised as possibilities.
- Discovery standing session, 2026-12-01: question 1, the program's standing session from `.web-tools.json`, else the opener. Question 2, (B), since a new status needs the test, the Inquiries view and `inquiry_check.py` to learn it. Question 3, (A) now and (B) if a brief goes unanswered in practice; the observed case answered in 15 minutes.

## Related

- [observable-summary](observable-summary-bcozwv.md): the record whose opening raised this question.
- [inquiry-branch](inquiry-branch-f1qjbx.md): another open question about the inquiry process, led by the same session.
- [program-processes](program-processes-xs5vkz.md): one definition of a process for the estate, of which this path is an instance.

## Progress log

- 2026-12-01: Opened by the Discovery standing session at the owner's request. Lead set to the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), which wrote the inquiries skill and governs `skills/hooks/`; brief sent by message the same day. Next: Sessions takes up questions 1 and 2, which settle the change to step 7.
