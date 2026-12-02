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
- The six documentation calls on the instruction files, filed by Codex, as of 2026-12-02:
  - Kept 2026-11-30 22:19Z and applied on the laptop from web-tools-private#249: [the shared AGENTS.md](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a15a0d-workspace-shared-instructions.json), [Codex's AGENTS.md](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a15a0d-workspace-codex-instructions.json) and [Gemini's GEMINI.md](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a15a0d-workspace-gemini-instructions.json).
  - Superseded: web-tools' CLAUDE.md wording, combined into `ed54de6c-root-claude-md` and merged in web-tools#1575 on 2026-11-30; home's CLAUDE.md wording, closed 2026-12-01 because home's main already carries an equivalent sentence, with the one gap left to [⚖️ Define where home's CLAUDE.md looks for the web-tools checkout?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/c145e062-home-showing-checkout-folder.json), open.
  - Open: [⚖️ Keep the workspace references in budget-drs's CLAUDE.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/01a15a0d-workspace-drs-showing.json).

## Landing
- [web-tools#1550](https://github.com/mehrlander/web-tools/pull/1550): repository containers and preservation-first migration. Merged 2026-11-30.
- [web-tools#1555](https://github.com/mehrlander/web-tools/pull/1555): readiness checks on linked checkout families. Merged 2026-11-30.
- [web-tools-private#244](https://github.com/mehrlander/web-tools-private/pull/244): containers throughout the private tools. Merged 2026-11-30.
- [web-tools#1561](https://github.com/mehrlander/web-tools/pull/1561): moving a repository family and creating task worktrees. Merged 2026-11-30.
- [web-tools-private#247](https://github.com/mehrlander/web-tools-private/pull/247): coordinating private writers across managed jobs. Merged 2026-12-02.
- [web-tools#1671](https://github.com/mehrlander/web-tools/pull/1671): reconciling interrupted subagents before an ordinary repository move. Merged 2026-12-02.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives. Codex sessions cannot be messaged from a cloud session, so this record does not reach them.
- 2026-11-30: No key in [`docs/aims-initiatives.csv`](https://github.com/mehrlander/web-tools/blob/main/docs/aims-initiatives.csv) fits; the owner is asked for a new row, `infrastructure-health`, in [⚖️ Add infrastructure-health and decision-rights to aims-initiatives.csv?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/1d2b60e1-initiative-rows.json)
- 2026-11-30: web-tools#1561 merged at 09:25Z. Its guide names the laptop cutover as the step after merge, which the PR does not perform by itself.
- 2026-11-30: Next: the owner rules on the six instruction calls and directs the cutover on the laptop.
- 2026-12-02: Checked by a worker for the Sessions standing session ([session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a)) against GitHub and web-tools-private `main`. web-tools-private#247 and web-tools#1671 merged on 2026-12-02. Of the six instruction calls, three were kept and applied, two superseded, and one, budget-drs's CLAUDE.md, is open; home's remaining gap moved to `c145e062-home-showing-checkout-folder`, open. The cutover has not run: laptop session records from 2026-12-02 still work in flat sibling folders of the laptop's repositories folder, such as `web-tools-activity-package`. No cloud session can run it, since it moves folders on the laptop. Close conditions: the owner answers the two open calls, and directs Codex on the laptop to run the cutover; this record closes when a laptop session reports the repositories in containers. Next: the owner, on both calls and the cutover.
