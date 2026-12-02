---
id: session-survey-i2lak7
title: Survey the open sessions with a repeatable form
status: open
initiative: process-structures
program: sessions
opened: 2026-11-30
---
# Survey the open sessions with a repeatable form

Goal: a written form, `survey/1` in [`programs/sessions/survey.md`](https://github.com/mehrlander/web-tools/blob/claude/sessions-survey/programs/sessions/survey.md), that any session can follow to list each open session's open items, link the items that touch one another, and rank next steps, with each run graded so the next version of the form improves on it.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The owner proposed the survey and asked that the first run be shaped for grading, as the guide of [web-tools#1554](https://github.com/mehrlander/web-tools/pull/1554) reports.
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a): drafted the form.
- The [first trial](https://claude.ai/code/session_01Ug8CXBv3fA3ZgAFUe3Udi6), a worker given only the draft: ran the survey of 2026-11-30, with 40 sessions and 89 open items, and wrote notes on where the form fell short (session identity, paging).
- The worker [Sessions: survey list-detail page prototype](https://claude.ai/code/session_01Ug8CX9AFr7MTS5C1a7BLiz), started 2026-11-30: a page that shows a survey as a list beside its detail.

## Decisions
- None recorded. The form's wording waits on the owner, and no user call for it was found in web-tools-private `user-calls/` at [`03c1a14f`](https://github.com/mehrlander/web-tools-private/commit/03c1a14f).

## Landing
- [web-tools#1554](https://github.com/mehrlander/web-tools/pull/1554): the form and a Processes row in the Sessions README. Open draft; CI passes.
- [web-tools-private#246](https://github.com/mehrlander/web-tools-private/pull/246): the first trial, [`surveys/sessions/2026-11-30/survey.md`](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md). Open draft.

## Related
- [topics-view](topics-view-b7jhda.md): reads topic statuses, which this survey's first trial found contradicted by merged or closed PRs.
- [session-companion](session-companion-k7rm2q.md): a page for one session in focus; this survey covers all open sessions.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: The trial's next steps assign one to the Sessions standing session (its row N9): append topic-status corrections for the 16 items the trial found contradicted by merged or closed PRs.
- 2026-11-30: Next: the Sessions standing session grades the trial and drafts `survey/2`, and files a documentation call for the form, which the Sessions consolidation worker may fold onto a folder branch. The owner then rules on the wording.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added topics-view and session-companion to Related; web-tools#1554 and web-tools-private#246 are still open drafts. Next: unchanged.
