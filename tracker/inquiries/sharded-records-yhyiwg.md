---
id: sharded-records-yhyiwg
title: Shard session records so web-tools-private stays fast to fetch
status: closed
closed: 2026-12-01
program: sessions
opened: 2026-11-30
---
# Shard session records so web-tools-private stays fast to fetch

A session record is the JSON file the portable plugin keeps for each Claude Code session in [web-tools-private](https://github.com/mehrlander/web-tools-private), rewritten whole each time the session finishes a turn (Claude Code's Stop hook). Goal: a record is written instead as a small head file plus one unchanging shard file per turn, and fetching web-tools-private stops slowing as records grow. The plan, evidence and five stages are in the tracker task [Shard session records](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/shard-session-records-k7q2vd.md); this record lists the sessions and pull requests across the effort.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [Discovery standing session](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH), 2026-11-28: measured the cost of whole rewrites in a shallow clone (748 commits in 24 hours; a pull 23 commits behind took over ten minutes) and tested shards on synthetic data.
- The [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a): proposed shards in [web-tools#1541](https://github.com/mehrlander/web-tools/pull/1541) and holds the tracker task.
- Three pilot workers, [Shard pilot A](https://claude.ai/code/session_01Ug8CXBDVMyMoYWPiJd6jKV), [B](https://claude.ai/code/session_01Ug8CX91AewqxRHvmHGsv2E) and [C](https://claude.ai/code/session_01Ug8CXC9L7xrne3pQahnziC), 2026-11-30: ran 17 turns each to test the writer on web-tools-private's [`main`](https://github.com/mehrlander/web-tools-private/tree/main).

## Decisions
- The owner approved the direction on 2026-11-29, as the task's [Progress log](https://github.com/mehrlander/web-tools/blob/main/tracker/tasks/shard-session-records-k7q2vd.md#progress-log) records.

## Landing
- [web-tools#1541](https://github.com/mehrlander/web-tools/pull/1541): the proposal. Closed unmerged 2026-11-30; the task holds its plan.
- [web-tools-private#243](https://github.com/mehrlander/web-tools-private/pull/243): the writer, off by default, and the Python readers. Merged 2026-11-30.
- [web-tools#1552](https://github.com/mehrlander/web-tools/pull/1552): the app's readers. Merged 2026-11-30.
- [web-tools-private#245](https://github.com/mehrlander/web-tools-private/pull/245): new sessions start sharded. Merged 2026-11-30 01:49Z.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: One stage remains: the completion check, seven days after new sessions started sharded. It has two pass conditions. First, no Claude Code record started since then is a whole file. Second, a fetch 23 commits behind completes in under one minute.
- 2026-11-30: Early reading of the first condition at web-tools-private [`03c1a14f`](https://github.com/mehrlander/web-tools-private/commit/03c1a14f): three Claude Code records started after 01:49Z, and all three are sharded. The records captured on the Lenovo laptop are whole by design and outside the condition.
- 2026-11-30: Next: the Sessions standing session runs the completion check on 2026-12-07 and records the result in the task.
- 2026-12-01: Closed by the Sessions standing session on the owner's approval of [⚖️ the six closes](https://mehrlander.github.io/web-tools/pages/session.html#id=5dd73bf0&user-call=inquiry-closes): in favor of the task [shard-session-records-k7q2vd](../tasks/shard-session-records-k7q2vd.md), which holds the plan and the 2026-12-07 check.
