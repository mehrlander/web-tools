---
id: probe-lifecycle-w5ty1b
title: Give research probes a lifecycle field in place of a status
status: open
initiative: settle-labeling
program: discovery
opened: 2026-11-30
---
# Give research probes a lifecycle field in place of a status

A probe is a research declaration, an entry in a research registry described by [`docs/probes.md`](https://github.com/mehrlander/web-tools/blob/main/docs/probes.md). Goal: each probe carries one lifecycle value, from a small named set, in place of the status field added on 2026-11-23, in web-tools, web-tools-private and home alike.

The sessions below are named as [Sessions program](https://github.com/mehrlander/web-tools/blob/main/programs/sessions/README.md) records name them: a standing session runs one program over many days, and a worker is a session a standing session starts for one job.

## Positions
- The session [Probes: a status instead of a dated record](https://claude.ai/code/session_01Ug8CXBoJrUBkDZ7rjKj1xJ): added the status field on 2026-11-23, then drafted the lifecycle field across three repositories. It waits on the owner to choose between two sets of values: planning, investigating, maintaining, revising; or planning, gathering, drafting, maintenance.
- The [session survey of 2026-11-30](https://github.com/mehrlander/web-tools-private/blob/claude/survey-2026-11-30/surveys/sessions/2026-11-30/survey.md) (row N8) recommends the first set.

## Decisions
- Merged 2026-11-25: [home#1005](https://github.com/mehrlander/home/pull/1005), where "standing" becomes a local verdict rather than a field.
- Open: [⚖️ Which lifecycle values: planning, investigating, maintaining, revising?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/0e5536e0-lifecycle-values.json), a decision call filed 2026-11-30 that recommends the first set. It replaces the question asked only in the session's chat.
- Open: [⚖️ Apply 2 edits to docs/probes.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/0e5536e0-lifecycle-probes-doc.json), on `claude/probe-lifecycle`.
- Closed 2026-12-02, Replaced: [⚖️ Apply 1 edit to docs/manifest.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/0e5536e0-lifecycle-manifest-doc.json). The owner kept another call's sentence for that passage over the lifecycle rewrite, in [⚖️ Apply the pending edits to docs/manifest.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-manifest.json). web-tools#1468 still changes that line of `docs/manifest.md`, so its edit there must be dropped when the branch is brought up to date.

## Landing
Read 2026-12-02 08:55Z.
- [web-tools#1431](https://github.com/mehrlander/web-tools/pull/1431), [web-tools-private#216](https://github.com/mehrlander/web-tools-private/pull/216) and [home#1001](https://github.com/mehrlander/home/pull/1001): the status field. Merged 2026-11-23.
- [web-tools#1468](https://github.com/mehrlander/web-tools/pull/1468): lifecycle replaces status. Open draft; CI passed on its head of 2026-11-26, and GitHub now reports a conflict with `main`.
- [web-tools-private#226](https://github.com/mehrlander/web-tools-private/pull/226): lifecycle for three probes. Open draft.
- [home#1012](https://github.com/mehrlander/home/pull/1012): status dropped from home's research declarations. Open draft.

## Progress log
- 2026-11-30: Opened by a [Sessions worker](https://claude.ai/code/session_01Ug8CXA7m4Nx7b8BRygkWEB) at the owner's request to write up the week's unfinished initiatives.
- 2026-11-30: Next: the owner picks a set of values; the probes session then applies it to the three drafts, and the owner rules on the two documentation calls.
- 2026-12-02: Checked by a Sessions worker against GitHub and web-tools-private `main`, home included. The choice of values now has a decision call; the manifest.md edit was set aside by the owner in favour of another sentence; all three drafts are still open, and web-tools#1468 conflicts with `main`. Nothing here can move before the owner picks the values. Next: the owner answers the values call and the probes.md call; then a Discovery worker applies the values to web-tools#1468, web-tools-private#226 and home#1012, merges `main` into web-tools#1468 and drops its `docs/manifest.md` change.
