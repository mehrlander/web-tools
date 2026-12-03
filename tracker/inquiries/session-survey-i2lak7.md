---
id: session-survey-i2lak7
title: Survey the open sessions with a repeatable form
status: open
initiative: process-structures
program: sessions
opened: 2026-11-30
---
# Survey the open sessions with a repeatable form

Goal: a written form, `survey/1` in [`programs/sessions/survey.md`](https://github.com/mehrlander/web-tools/blob/claude/docs/programs.sessions/programs/sessions/survey.md), that any session can follow to list each open session's open items, link the items that touch one another, and rank next steps, with each run graded so the next version of the form improves on it.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The owner proposed the survey and asked that the first run be shaped for grading, as the guide of [web-tools#1554](https://github.com/mehrlander/web-tools/pull/1554) reports.
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a): drafted the form.
- The [first trial](https://claude.ai/code/session_01Ug8CXBv3fA3ZgAFUe3Udi6), a worker given only the draft: ran the survey of 2026-11-30, with 40 sessions and 89 open items, and wrote notes on where the form fell short (session identity, paging).
- The worker [Sessions: survey list-detail page prototype](https://claude.ai/code/session_01Ug8CX9AFr7MTS5C1a7BLiz), started 2026-11-30: a page that shows a survey as a list beside its detail.

## Decisions
- None yet. Open, filed 2026-12-02 08:22Z: [⚖️ Add survey.md, the Sessions program's session survey form?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-sessions-survey-form.json), on `claude/docs/programs.sessions`. Two companion calls on the same branch carry the survey's rows in the charter and the manager brief: [⚖️ charter](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-sessions-charter-survey.json) and [⚖️ manager brief](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-programs-sessions-manager-survey.json), both open.

## Landing
Read 2026-12-02 08:55Z.
- [web-tools#1578](https://github.com/mehrlander/web-tools/pull/1578): the folder branch `claude/docs/programs.sessions`, which now holds the form. Open draft; GitHub reports a conflict with `main`.
- [web-tools#1554](https://github.com/mehrlander/web-tools/pull/1554): the form's first branch. Closed unmerged 2026-12-02, in favour of web-tools#1578.
- [web-tools#1573](https://github.com/mehrlander/web-tools/pull/1573): the list-detail survey page. Open draft; conflicts with `main`.
- [web-tools-private#246](https://github.com/mehrlander/web-tools-private/pull/246): the first trial, [`surveys/sessions/2026-11-30/survey.md`](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md). Open draft.

## Related
- [topics-view](topics-view-b7jhda.md): reads topic statuses, which this survey's first trial found contradicted by merged or closed PRs.
- [session-companion](session-companion-k7rm2q.md): a page for one session in focus; this survey covers all open sessions.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: The trial's next steps assign one to the Sessions standing session (its row N9): append topic-status corrections for the 16 items the trial found contradicted by merged or closed PRs.
- 2026-11-30: Next: the Sessions standing session grades the trial and drafts `survey/2`, and files a documentation call for the form, which the Sessions consolidation worker may fold onto a folder branch. The owner then rules on the wording.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: added topics-view and session-companion to Related; web-tools#1554 and web-tools-private#246 are still open drafts. Next: unchanged.
- 2026-12-02: Checked by a Sessions worker against GitHub and web-tools-private `main`. The form moved to the folder branch `claude/docs/programs.sessions` (web-tools#1578), web-tools#1554 closed in its favour, and the documentation call for the form is filed, so the 2026-11-30 Next is done except the grading. A second trial run by another Sessions helper is under way; this worker did not run the survey. web-tools#1578 conflicts with `main` and needs a merge of `main` before it can land. Next: the trial helper reports its grading to the Sessions standing session; the owner answers the form call; Sessions then brings web-tools#1578 up to date with `main`.
- 2026-12-02: Sessions checked web-tools#1578 on GitHub: it no longer conflicts with `main` (mergeable state clean), so the last step of the previous Next is not needed for now. Next: the owner answers the form call; the trial helper's grading reaches the Sessions standing session.
