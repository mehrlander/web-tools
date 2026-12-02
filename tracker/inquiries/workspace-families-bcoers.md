---
id: workspace-families-bcoers
title: Move the laptop's repositories into containers without breaking linked checkouts
status: open
program: alignment
opened: 2026-11-30
---
# Move the laptop's repositories into containers without breaking linked checkouts

Goal: the repositories on the owner's Lenovo laptop move into repository containers, folders that hold a repository's main checkout and its task worktrees together, while each linked checkout keeps working and the private tools and daemon jobs find the new paths.

## Positions
- Codex sessions on the laptop: built the layout, the readiness checks and the migration in the PRs below, and drafted the instruction changes for each agent.
- Gemini, in [web-tools-private#242](https://github.com/mehrlander/web-tools-private/pull/242): proposed dual-layout path compatibility for the daemon tools; closed unmerged 2026-11-30.

## Decisions
- Open, six documentation calls on the instruction files, filed by Codex: [⚖️ Use the proposed wording in the shared AGENTS.md on the laptop?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a15a0d-workspace-shared-instructions.json) and the five other `01a15a0d-workspace-*` calls, for the Codex and Gemini instructions and for the CLAUDE.md files of web-tools, home and budget-drs.

## Landing
- [web-tools#1550](https://github.com/mehrlander/web-tools/pull/1550): repository containers and preservation-first migration. Merged 2026-11-30.
- [web-tools#1555](https://github.com/mehrlander/web-tools/pull/1555): readiness checks on linked checkout families. Merged 2026-11-30.
- [web-tools-private#244](https://github.com/mehrlander/web-tools-private/pull/244): containers throughout the private tools. Merged 2026-11-30.
- [web-tools#1561](https://github.com/mehrlander/web-tools/pull/1561): moving a repository family and creating task worktrees. Merged 2026-11-30.
- [web-tools-private#247](https://github.com/mehrlander/web-tools-private/pull/247): coordinating private writers across managed jobs. Open draft.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives. Codex sessions cannot be messaged from a cloud session, so this record does not reach them.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: web-tools#1561 merged at 09:25Z. Its guide names the laptop cutover as the step after merge, which the PR does not perform by itself.
- 2026-11-30: Next: the owner rules on the six instruction calls and directs the cutover on the laptop.
