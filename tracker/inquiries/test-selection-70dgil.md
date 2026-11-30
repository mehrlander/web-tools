---
id: test-selection-70dgil
title: Run only the tests a change can reach, and measure the time saved
status: open
opened: 2026-11-30
---
# Run only the tests a change can reach, and measure the time saved

Goal: between edits, a developer reruns only the test files a change can affect, and the estate records how long checking takes, so the saving is measured rather than assumed. The plan and its history are in the tracker task [Run the tests affected by a change, and measure their time](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md); this record lists the sessions across the effort.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi): governs the task; it waits on the owner for a decision on an errand (a token for private delivery), a floor for the test suite, a wider scope, and a reset of a web-tools-private checkout.
- Codex sessions on the Lenovo laptop (`7976b095`, `0d126b24`, `01ac931e`): built the selection and the timing records; two of them ended 2026-11-28 with the same closing line, and the [session survey of 2026-11-30](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md) (row N10) reads them as duplicates.

## Decisions
- Owner, 2026-11-24: approved the final wording of [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443), per the task's [Progress log](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md#progress-log).
- Waiting on the owner, with no user call found: the four decisions the Testing standing session names above.

## Landing
- [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443): test selection and timing. Merged 2026-11-24.
- [web-tools#1529](https://github.com/mehrlander/web-tools/pull/1529): the history and time-limit repair. Merged 2026-11-28.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: The task lists what remains: 20 varied revisions, a review of the always-included checks, automatic private delivery, a look at past slow runs, and a separate startup experiment. The task names no session.
- 2026-11-30: Next: the Testing standing session files its four pending decisions as user calls and names a session on the task; the owner then answers them.
