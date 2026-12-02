---
id: proposals-view-yynhy3
title: Decide whether to retire the Proposals view and its channel
status: closed
closed: 2026-12-02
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

## Decisions

- Questions 1 to 3, as Sessions proposed: the owner, Sessions standing session, 2026-12-02: "Ok yes retire it."

## Landing

Read 2026-12-02 08:55Z.

- [web-tools#1668](https://github.com/mehrlander/web-tools/pull/1668): the view, kit, tests and scenarios removed. Merged 2026-12-02.
- web-tools-private `7eb857a`: `proposals/` marked retired; `delete-issue-498` declined.
- `docs/APP.md` and `docs/loader.md`: staged on `claude/docs/docs` at `19c7be326`, [web-tools#1572](https://github.com/mehrlander/web-tools/pull/1572), open draft. [⚖️ Drop the Proposals row from APP.md's reference table?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/a141c444-app-drop-proposals.json) was confirmed by the owner at 08:04Z and closed Approved. [⚖️ The loader.md row](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/a141c444-loader-drop-repo-proposals.json) is open.
- `docs/forms/README.md`: staged on `claude/docs/docs.forms`, [web-tools#1580](https://github.com/mehrlander/web-tools/pull/1580), open draft. Its call was replaced by [⚖️ Apply the pending edits to docs/forms/README.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-docs-forms.json), open.
- `docs/manifest.md`: staged on `claude/docs-tickets`, [web-tools#1524](https://github.com/mehrlander/web-tools/pull/1524), open draft. Its call was replaced by [⚖️ Apply the pending edits to docs/manifest.md?](https://mehrlander.github.io/web-tools/pages/user-call.html#src=mehrlander/web-tools-private:user-calls/04ad1bc1-manifest.json), open.

## Progress log

- 2026-12-02: Opened by Sessions at the owner's request.
- 2026-12-02: The owner answered "Ok yes retire it." A worker (session_01Ug8CX8624ztKWfc2QFGGg3) removes the code and files the documentation calls; Sessions closes the record once both land.
- 2026-12-02: Code removed in web-tools#1668 (merged); web-tools-private 7eb857a marks `proposals/` retired and declines `delete-issue-498`. The documentation rows in `docs/APP.md`, `docs/manifest.md`, `docs/loader.md` and `docs/forms/README.md` wait on the doc-route gate change (holders with closed PRs); Sessions closes the record when they land.
- 2026-12-02: Checked by a Sessions worker against GitHub and web-tools-private `main`. All four documentation edits are staged on folder branches, listed under Landing; none is on `main` yet. Closed the APP.md call as Approved, since the owner confirmed it and the edit is already on its branch. Three calls remain open: the loader.md call and the two consolidated calls for forms/README.md and manifest.md. Next: the owner answers those three calls and the folder branches merge; then Sessions closes this record.
- 2026-12-02: Closed by the Sessions standing session under the owner's word of 2026-12-02, "things don't get blocked by document calls", which the close rule staged on [web-tools#1693](https://github.com/mehrlander/web-tools/pull/1693) states. All three questions are decided ("Ok yes retire it.") and the code is removed in web-tools#1668. What remains is documentation wording waiting on the owner, listed under Landing: the loader.md call on web-tools#1572, the forms/README.md call on web-tools#1580 and the manifest.md call on web-tools#1524, all open. Next: the owner answers those three calls on their pages; the folder branches merge without this record.
