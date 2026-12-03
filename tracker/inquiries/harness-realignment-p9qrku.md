---
id: harness-realignment-p9qrku
title: Decide where the files that equip and run a session are governed
status: closed
closed: 2026-12-01
initiative: process-structures
program: sessions
opened: 2026-11-30
---
# Decide where the files that equip and run a session are governed

Goal: settle which program governs the files that equip and run a session (hooks, the default skill, agents, plugin setup), whether by a new Harness program or by an existing one, and leave the estate with one answer.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [Content worker for the Harness program plan](https://claude.ai/code/session_01Ug8CXBF3scR9SjCbqHgbBj): proposed a Harness program with a plan and charter in [web-tools#1535](https://github.com/mehrlander/web-tools/pull/1535).
- Codex, in [web-tools#1538](https://github.com/mehrlander/web-tools/pull/1538): amended the plan so creating Harness and realigning the other programs are adopted together; its exercise write-up is [web-tools-private#241](https://github.com/mehrlander/web-tools-private/pull/241), which concludes the topics stay in Sessions.
- The [Content standing session](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP) and the [Alignment standing session](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H): reviewed the plan and narrowed the change that landed.

## Decisions
- Owner, 2026-11-29: not to create a Harness program; the topics considered for it stay in Sessions, as the guide of [web-tools#1547](https://github.com/mehrlander/web-tools/pull/1547) records.
- Closed after that decision: the calls on the original plan and charter, `15ca9911-harness-plan` and `15ca9911-harness-charter`.
- Still open, though the decision makes them moot (this record's reading): [⚖️ Use this revised Harness plan?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a22477-harness-plan-realignment.json), [⚖️ Use this revised Harness charter?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a22477-harness-charter-realignment.json), and [⚖️ Approve the Harness and Sessions exercise wording?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a20e5b-harness-exercise.json).

## Landing
- [web-tools#1547](https://github.com/mehrlander/web-tools/pull/1547): the Sessions program governs the session files in `.web-tools.json`. Merged 2026-11-29.
- [web-tools#1535](https://github.com/mehrlander/web-tools/pull/1535): the Harness proposal. Closed unmerged 2026-11-29.
- [web-tools#1538](https://github.com/mehrlander/web-tools/pull/1538): Codex's amendment, based on web-tools#1535's branch. Open draft; CI passes.
- [web-tools-private#241](https://github.com/mehrlander/web-tools-private/pull/241): the exercise write-up. Open draft.

## Related

- [environment-in-harness](environment-in-harness-swztcn.md): charts the environment in the Map view's Harness tabs, within the Sessions program this record kept those files in.
- [program-design-2640hf](program-design-2640hf.md): the inquiry opened 2026-12-03 on program design: concerns, areas, standing questions and the manager role.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: The goal is met by web-tools#1547. To close: web-tools#1538 and its two calls are closed as superseded, and the owner keeps or closes web-tools-private#241 as a research record. Those three PRs and calls are Codex's or the owner's to close, not this worker's.
- 2026-11-30: Next: the owner says whether to close web-tools#1538 and keep web-tools-private#241.
- 2026-12-01: Closed by the Sessions standing session on the owner's approval of [⚖️ the six closes](https://mehrlander.github.io/web-tools/pages/session.html#id=5dd73bf0&user-call=inquiry-closes): its goal met by web-tools#1547; the remaining close conditions (web-tools#1538 and its calls, web-tools-private#241) are PR actions.
- 2026-12-02: Tending by a helper of the Sessions standing session: added [environment-in-harness](environment-in-harness-swztcn.md) to Related, returning its link. Next: none; the record is closed.
- 2026-12-03: The Testing standing session linked [program-design-2640hf](program-design-2640hf.md); it cites this record's outcome as a precedent. Next: unchanged.
