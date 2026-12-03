---
id: program-processes-xs5vkz
title: Describe each program's processes in its manager.md
status: closed
closed: 2026-12-02
initiative: process-structures
program: alignment
opened: 2026-11-30
---
# Describe each program's processes in its manager.md

A program is a declared area of ongoing work with a charter (`programs/<name>/README.md`) and a manager brief (`programs/<name>/manager.md`) that a standing session follows. Goal: every program's manager.md describes each process its charter's Processes table lists, which the test [`programs-manifest.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/programs-manifest.test.mjs) checks, and the estate has one definition of a process.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [session finder standing session](https://claude.ai/code/session_01Ug8CXCS3CGVgL8iNWTPTHw), 2026-11-25: started the five program standing sessions and their first processes PRs, web-tools#1473 to #1477.
- The [Testing](https://claude.ai/code/session_01Ug8CX8pNWnUqVDjwo1PrRi), [Content](https://claude.ai/code/session_01Ug8CX8EkCAFrqStmn38YoP), [Alignment](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H), [Sessions](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a) and [Discovery](https://claude.ai/code/session_01Ug8CX8xBZW2Tc9WYVN3zPH) standing sessions: each drafted its own program's processes.
- Discovery, in [web-tools#1551](https://github.com/mehrlander/web-tools/pull/1551): a recursive definition of a process in `docs/CONSTELLATION.md`.

## Decisions
- Approved and merged: Testing's processes, [web-tools#1476](https://github.com/mehrlander/web-tools/pull/1476), 2026-11-27.
- Open: [⚖️ Apply 2 edits to programs/sessions/manager.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-sessions-manager-processes.json) and [the README row](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-sessions-readme-processes.json).
- Open: [⚖️ Apply 2 edits to Content's manager.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/39b6c9ca-content-manager-processes.json) and [the Processes table](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/39b6c9ca-content-charter-processes.json).
- Open: [⚖️ Apply 1 edit to programs/alignment/manager.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-alignment-manager.json) and [the README](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-alignment-readme.json).
- Open: [⚖️ Apply 1 edit to docs/CONSTELLATION.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/8873f981-process-definition.json), the definition of a process.

## Landing
Read 2026-12-02 08:55Z.
- On `main`: each of the five programs (Alignment, Content, Discovery, Sessions, Testing) has a `## Processes` table in its charter and a matching heading per process in its manager.md, which [`programs-manifest.test.mjs`](https://github.com/mehrlander/web-tools/blob/main/node/test/programs-manifest.test.mjs) checks. The definition of a process is in [`docs/CONSTELLATION.md`](https://github.com/mehrlander/web-tools/blob/main/docs/CONSTELLATION.md), from [web-tools#1551](https://github.com/mehrlander/web-tools/pull/1551), merged 2026-12-02. Its call, `8873f981-process-definition`, closed Dropped, since `main` had rewritten the passage it anchored on.
- Further processes waiting on folder branches, each under its own documentation calls:
  - Sessions: [web-tools#1578](https://github.com/mehrlander/web-tools/pull/1578), open draft; the earlier calls were replaced by [⚖️ manager brief](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-programs-sessions-manager-survey.json) and [⚖️ charter](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/28cc5a0f-sessions-charter-survey.json), open.
  - Content: [web-tools#1568](https://github.com/mehrlander/web-tools/pull/1568), open draft; [⚖️ manager](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c7a60459-content-manager-consolidated.json) and [⚖️ charter](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/84a39b3f-content-charter.json), open.
  - Alignment: [web-tools#1569](https://github.com/mehrlander/web-tools/pull/1569), open draft; [⚖️ manager](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-alignment-manager.json) and [⚖️ README](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-alignment-readme.json), open. [web-tools#1477](https://github.com/mehrlander/web-tools/pull/1477) is still an open draft though its calls moved to web-tools#1569.
  - Discovery: [web-tools#1565](https://github.com/mehrlander/web-tools/pull/1565), open draft; [⚖️ README](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-programs-discovery.json), open.

## Related
- The [documentation-staging inquiry](doc-staging-9v46bw.md): the folder branches named above come from its decision.
- [inquiry-process](inquiry-process-0pwst1.md): the inquiry process, one process this definition should cover.
- [program-design-2640hf](program-design-2640hf.md): the inquiry opened 2026-12-03 on program design: concerns, areas, standing questions and the manager role.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: Root causes of the two failing checks, both in `programs-manifest.test.mjs`: on web-tools#1568, `programs/content/manager.md` links `../../skills/hooks/doc-route.py`, which only web-tools#1564 adds; on web-tools#1569, `programs/alignment/README.md` links `../../docs/glossary/README.md`, which only web-tools#1526 adds. Each folder branch depends on another branch merging first. Sent to Content and Alignment.
- 2026-11-30: Alignment moved the Glossary row from web-tools#1569 to web-tools#1526 and refiled `c145e062-alignment-readme` with one edit, the Processes rows. web-tools#1568's dependency on web-tools#1564 remains.
- 2026-11-30: Next: the owner rules on the open calls; Content merges web-tools#1568 after web-tools#1564, or drops the forward link until then.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1505's state corrected (closed; edits on web-tools#1578); web-tools#1568 and web-tools#1569 now pass `test`. web-tools#1564 merged 2026-11-30 20:16Z, so web-tools#1568's link to `skills/hooks/doc-route.py` resolves on `main`. Next: the owner rules on the open calls; nothing in this record waits on merge order any longer.
- 2026-12-01: Added [inquiry-process](inquiry-process-0pwst1.md) to Related, by the Discovery standing session. Next: unchanged.
- 2026-12-02: Closed by a Sessions worker; the Goal is met on `main`. Every program's manager.md describes each process in its charter's Processes table, the test enforces it, and `docs/CONSTELLATION.md` holds the one definition of a process. The processes still on folder branches add to programs that already meet the Goal; each lands through its own documentation calls and folder branch, listed under Landing, and the test checks each as it merges. Next: none for this record; Alignment closes web-tools#1477, whose edits moved to web-tools#1569.
- 2026-12-03: The Testing standing session linked [program-design-2640hf](program-design-2640hf.md); its question 4 reopens the README and manager.md split. Next: unchanged.
