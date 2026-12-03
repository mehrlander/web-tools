---
id: glossary-4xug5z
title: Keep an estate glossary of terms, their senses and their usage
status: closed
closed: 2026-12-02
initiative: clarify-terminology
program: alignment
opened: 2026-11-30
branch: claude/docs/docs.glossary
---
# Keep an estate glossary of terms, their senses and their usage

Goal: one glossary for the estate (the owner's repositories), listing each term with its senses and usage counts, shown in the Map view's Glossary tab, with a format document that states what earns an entry.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The [Alignment standing session](https://claude.ai/code/session_01Ug8CX9c2PcM1454jNwGA5H): proposed and built the glossary, and filed its two documentation calls.
- The worker [land stalled code B](https://claude.ai/code/session_01Ug8CX8swpLkkLWyBEnZCc7), 2026-11-28: landed the glossary's code and moved its documentation onto a held branch.

## Decisions
- Closed 2026-11-30, superseded, not approved: [⚖️ Add a Glossary row to the Alignment program's Areas table?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-alignment-glossary-row.json). Its note says the row was folded into `c145e062-alignment-readme`, but that call's one edit is the three new processes, not the row.
- Closed 2026-12-01, superseded: [⚖️ Keep the new glossary format document as written?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-glossary-readme.json).
- Open: [⚖️ Keep the new glossary format document as written?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-glossary-format.json), the same README on `claude/docs/docs.glossary`, critic verdict pass.

## Landing
- [web-tools#1483](https://github.com/mehrlander/web-tools/pull/1483): the glossary data and the Map tab. Merged 2026-11-28.
- [web-tools#1557](https://github.com/mehrlander/web-tools/pull/1557): adds the term "inquiry". Merged 2026-11-30.
- [web-tools#1526](https://github.com/mehrlander/web-tools/pull/1526): `docs/glossary/README.md`, held for wording. Closed unmerged 2026-12-01 02:15Z; the README now waits on the folder branch `claude/docs/docs.glossary`, [web-tools#1609](https://github.com/mehrlander/web-tools/pull/1609), open draft.
- The Glossary row of `programs/alignment/README.md`: moved by Alignment on 2026-11-30 from its folder branch, [web-tools#1569](https://github.com/mehrlander/web-tools/pull/1569), to web-tools#1526, beside the README it links.
- Waiting on the owner, read 2026-12-02: `docs/glossary/README.md`, [web-tools#1609](https://github.com/mehrlander/web-tools/pull/1609), open draft, documentation call [⚖️ Keep the new glossary format document as written?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-glossary-format.json), open.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: Root cause of web-tools#1569's failing check: the test `programs-manifest.test.mjs` reports that `programs/alignment/README.md` links `../../docs/glossary/README.md`, a file only web-tools#1526 holds. Until the glossary README is on `main`, Alignment's charter cannot merge alone. Sent to the Alignment standing session.
- 2026-11-30: Alignment moved the Glossary row onto web-tools#1526, so web-tools#1569 no longer depends on it; `programs-manifest.test.mjs` passes locally with the row removed, by Alignment's report. CI on web-tools#1569's new head [`e086a7c9`](https://github.com/mehrlander/web-tools/commit/e086a7c9) was running at 09:36Z.
- 2026-11-30: Next: the owner rules on the glossary README call, which now covers the README and the row on one branch.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: web-tools#1526's state corrected and `branch:` moved to `claude/docs/docs.glossary` (web-tools#1609). The Decisions note on which branch the call names is now stale on both branches; Decisions are left as written. web-tools#1609 holds the README but not the Glossary row of `programs/alignment/README.md`, and this pass did not find the row on `main`, `claude/docs/programs.alignment` or `claude/docs/docs.glossary`. Next: Alignment says where the Glossary row is held; the owner rules on the glossary README call.
- 2026-12-02: A helper of the Sessions standing session answered the 2026-12-01 question. The Glossary row of `programs/alignment/README.md` is held nowhere. It existed only on web-tools#1526 (head `465522b5`), which closed unmerged; web-tools#1609 carried the README alone, and neither `claude/docs/programs.alignment` ([web-tools#1569](https://github.com/mehrlander/web-tools/pull/1569)) nor `claude/docs/programs.alignment.current` holds it. The row's text, from #1526: `| Glossary | the terms of art in the estate's prose and the plain words a reader could confuse them with, in [docs/glossary/](../../docs/glossary/README.md), shown in the Map view's [Glossary tab](https://mehrlander.github.io/web-tools/app/?view=map&tab=glossary) |`. It cannot be staged on #1569 until the README is on main, since `programs-manifest.test.mjs` fails a link to a file main lacks. Close conditions: the owner answers `c145e062-glossary-format`; once #1609 lands the README, Alignment stages the row above on its folder branch with its own call. Next: the owner answers `c145e062-glossary-format`.
- 2026-12-02: Closed by the Sessions standing session under the owner's word of 2026-12-02, "things don't get blocked by document calls", which the close rule staged on [web-tools#1693](https://github.com/mehrlander/web-tools/pull/1693) states. The record has no open question: the glossary data, the Map tab and the term "inquiry" are merged. What remains is documentation: the format document on web-tools#1609, waiting on the open call c145e062-glossary-format and listed under Landing, and the Glossary row of `programs/alignment/README.md`, which Alignment stages on its folder branch with its own call once that README is on `main`. Next: the owner answers c145e062-glossary-format; Alignment then stages the row.
