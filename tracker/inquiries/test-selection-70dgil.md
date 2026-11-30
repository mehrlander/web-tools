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
- The [Testing standing session](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi): governs the task. It filed the token for automatic private delivery as the errand `registry-write-token-2026-11-30` on web-tools-private's `background` branch ([`5027959`](https://github.com/mehrlander/web-tools-private/commit/5027959)). Three owner decisions remain: a floor for the test suite, a wider scope, and a reset of a web-tools-private checkout.
- Codex sessions on the Lenovo laptop (`7976b095`, `0d126b24`, `01ac931e`): built the selection and the timing records; two of them ended 2026-11-28 with the same closing line, and the [session survey of 2026-11-30](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md) (row N10) reads them as duplicates.

## Decisions
- Owner, 2026-11-24: approved the final wording of [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443), per the task's [Progress log](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/test-selection-by-reach-p2xtc5.md#progress-log).
- Waiting on the owner, not yet filed as user calls: the three decisions the Testing standing session names above. Testing reports, 2026-11-30 09:33Z, that it is filing them.

## Landing
- [web-tools#1443](https://github.com/mehrlander/web-tools/pull/1443): test selection and timing. Merged 2026-11-24.
- [web-tools#1529](https://github.com/mehrlander/web-tools/pull/1529): the history and time-limit repair. Merged 2026-11-28.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: The task lists what remains: 20 varied revisions, a review of the always-included checks, automatic private delivery, a look at past slow runs, and a separate startup experiment. The task names no session.
- 2026-11-30: Correction from the Testing standing session: the token errand was already filed. Testing reads the task as claimed by Codex on 11-28 (branch `codex/test-cost-and-selection`) and leaves naming a session to the owner; the task file on `main` has no `session:` field.
- 2026-11-30: Next: the owner answers Testing's three calls and says which session holds the task.
