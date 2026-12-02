---
id: proposals-view-yynhy3
title: Decide whether to retire the Proposals view and its channel
status: open
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
program: sessions
origin: session_01Ug8CX9xPk1ZyngCSXmxb2a
opened: 2026-12-02
---
# Decide whether to retire the Proposals view and its channel

Goal: keep or remove the Web Tools app's Proposals view, the code behind it and the `proposals/` folder in web-tools-private. If removed, resolve the one live proposal first.

The owner found the view on 2026-12-01 and did not know how it got there.

## Where things stand

- **What it addresses.** A session can write only to the repositories in its scope. The channel let a session leave an edit for another repository as `proposals/pending/<id>.json` in web-tools-private. The view, using the owner's token, shows the exact write and commits it on a two-tap confirm, recording the outcome in `proposals/applied/`. The record format and checks are in [`lib/kits/repo-proposals.js`](../../lib/kits/repo-proposals.js); the view is [`lib/alpineComponents/proposals.js`](../../lib/alpineComponents/proposals.js). [docs/manifest.md](../../docs/manifest.md#proposals) describes it as the write-side counterpart to errands. The tracker task [cross-repo-edit-proposals](../tasks/cross-repo-edit-proposals-evo1ml.md) closed it as done on 2026-07-28.
- **Use.** Six records sit in `pending/`. Five of them (`inbox-home` and four `scope-*` descriptions of other repositories' `.web-tools.json`) were applied on 2026-07-28, with outcomes in `applied/`. The sixth, `delete-issue-498`, dated 2026-08-25, proposes deleting web-tools issue #498, and its own note recommends declining it, because six files cite that issue as evidence. Nothing has been filed since August.
- **What changed since.** Sessions can now attach another repository with the `add_repo` tool and write to it directly, which covers the case the channel was built for.
- **Size.** The view and kit total about 1,100 lines. Two tests (`node/test/repo-proposals.test.mjs`, `node/test/proposals-view.test.mjs`), five render scenarios under `node/render/scenarios/proposals-*`, the app shell's nav entry and about 50 references in `app/index.html`, `waiting.js` and `estate.js` depend on them. Documentation rows in `docs/APP.md` and `docs/manifest.md` describe them.

## Questions

1. **Keep or retire.** Does any session still need a write path to a repository it cannot attach? If none does, retire the view, the kit, its tests and scenarios, and the folder.
2. **The live proposal.** Decline `delete-issue-498` (leave issue #498 closed), as its own note recommends?
3. **The record.** On retirement, delete `proposals/` from web-tools-private, or keep it with a README line saying the channel is retired?

## Prior discussion

- Owner, Sessions standing session, 2026-12-01: "We have a Proposals view, but I'm not sure how it got there, in the Web Tools Repo. Would it make sense just to remove this? Please assess what it addresses. You could create an inquiry for it also just so we are sure to resolve it."

## Positions

- **Sessions (lead), 2026-12-02:** Retire it. `add_repo` covers the need, the channel has carried no new edit since August, and its one live proposal recommends its own refusal. Decline `delete-issue-498`, remove the code in one PR with the documentation rows going to the owner as documentation calls, and keep `proposals/` with a README line marking it retired so the July outcomes stay readable.

## Progress log

- 2026-12-02: Opened by Sessions at the owner's request.
- 2026-12-02: The owner answered "Ok yes retire it." A worker (session_01Ug8CX8624ztKWfc2QFGGg3) removes the code and files the documentation calls; Sessions closes the record once both land.
- 2026-12-02: Code removed in web-tools#1668 (merged); web-tools-private 7eb857a marks `proposals/` retired and declines `delete-issue-498`. The documentation rows in `docs/APP.md`, `docs/manifest.md`, `docs/loader.md` and `docs/forms/README.md` wait on the doc-route gate change (holders with closed PRs); Sessions closes the record when they land.
