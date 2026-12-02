---
id: program-processes-xs5vkz
title: Describe each program's processes in its manager.md
status: open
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
- Sessions: [web-tools#1475](https://github.com/mehrlander/web-tools/pull/1475) closed 2026-11-28; its edits waited in [web-tools#1505](https://github.com/mehrlander/web-tools/pull/1505), which closed unmerged 2026-11-30 09:41Z, emptied by the Sessions consolidation; they now wait on the folder branch `claude/docs/programs.sessions`, [web-tools#1578](https://github.com/mehrlander/web-tools/pull/1578), open draft.
- Content: [web-tools#1474](https://github.com/mehrlander/web-tools/pull/1474) closed 2026-11-30; its edits moved to the folder branch [web-tools#1568](https://github.com/mehrlander/web-tools/pull/1568), open draft; `test` passes on its head as of 2026-12-01.
- Alignment: [web-tools#1477](https://github.com/mehrlander/web-tools/pull/1477), open draft; the folder branch [web-tools#1569](https://github.com/mehrlander/web-tools/pull/1569), open draft; `test` passes on its head as of 2026-12-01.
- Discovery: [web-tools#1565](https://github.com/mehrlander/web-tools/pull/1565), folder branch, open draft, CI passes; [web-tools#1551](https://github.com/mehrlander/web-tools/pull/1551), open draft, CI passes.

## Related
- The [documentation-staging inquiry](doc-staging-9v46bw.md): the folder branches named above come from its decision.
- [inquiry-process](inquiry-process-0pwst1.md): the inquiry process, one process this definition should cover.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: Root causes of the two failing checks, both in `programs-manifest.test.mjs`: on web-tools#1568, `programs/content/manager.md` links `../../skills/hooks/doc-route.py`, which only web-tools#1564 adds; on web-tools#1569, `programs/alignment/README.md` links `../../docs/glossary/README.md`, which only web-tools#1526 adds. Each folder branch depends on another branch merging first. Sent to Content and Alignment.
- 2026-11-30: Alignment moved the Glossary row from web-tools#1569 to web-tools#1526 and refiled `c145e062-alignment-readme` with one edit, the Processes rows. web-tools#1568's dependency on web-tools#1564 remains.
- 2026-11-30: Next: the owner rules on the open calls; Content merges web-tools#1568 after web-tools#1564, or drops the forward link until then.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1505's state corrected (closed; edits on web-tools#1578); web-tools#1568 and web-tools#1569 now pass `test`. web-tools#1564 merged 2026-11-30 20:16Z, so web-tools#1568's link to `skills/hooks/doc-route.py` resolves on `main`. Next: the owner rules on the open calls; nothing in this record waits on merge order any longer.
- 2026-12-01: Added [inquiry-process](inquiry-process-0pwst1.md) to Related, by the Discovery standing session. Next: unchanged.
