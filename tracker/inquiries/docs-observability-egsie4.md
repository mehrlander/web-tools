---
id: docs-observability-egsie4
title: Show the state of every document in the Activity view's Docs tab
status: closed
closed: 2026-12-01
lead: session_01Ug8CX9xPk1ZyngCSXmxb2a
initiative: process-structures
program: content
opened: 2026-11-30
---
# Show the state of every document in the Activity view's Docs tab

Edits to governed documents wait on folder staging branches until the owner approves their wording ([doc-staging](doc-staging-9v46bw.md)), so a document's current state is spread over `main` and those branches. Goal: the Activity view's Docs tab shows each document once, with the branches that hold edits to it.

## Positions
- The owner, in the [Sessions standing session](https://claude.ai/code/session_01Ug8CX9xPk1ZyngCSXmxb2a), 2026-11-30 about 15:40Z, as that session reports: one row per document, with the branches that hold it highlighted too; group headers per branch, with filter pills per path.
- The worker [Docs tab](https://claude.ai/code/session_01Ug8CX8AXwJXceSydgGEBJX): building the tab. Its branch was not found among the open PRs at 2026-11-30, so this record names none yet.

## Decisions

## Landing
- [web-tools#1586](https://github.com/mehrlander/web-tools/pull/1586): the Activity view's Docs tab for held documentation edits, by the Docs tab worker. Merged 2026-11-30 20:34Z.

## Related
- [inquiry-branch](inquiry-branch-f1qjbx.md): the Docs tab worker reads the inquiry tag on documentation calls.
- [unclaimed-docs](unclaimed-docs-i3r4dt.md): documents no program governs, which a per-document view would show with no owner.
- [inquiry-view](inquiry-view-44hnm1.md): took over this record's first open question on 2026-12-01.
- [environment-in-harness](environment-in-harness-swztcn.md): restructures `docs/environment/`, which the Docs tab will show.
- [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md): open; reworks what the Docs tab this record built shows on each row.

## Open questions
- The app has no view for inquiry records (`tracker/inquiries/*.md`), as the owner noted at 16:15Z. Whether the Docs tab, another view or a new one shows them is open.
- Name collision: [`pages/inquiry.html`](https://github.com/mehrlander/web-tools/blob/main/pages/inquiry.html) renders an `inquiry/1` surface, a self-addressed envelope, which is unrelated to an inquiry record. One word names two things, which peeve P12 (one name per thing) counts against. One of the two needs another name before an inquiry view is built.

## Progress log
- 2026-11-30: Opened by a Sessions worker at the Sessions standing session's request.
- 2026-12-01: The inquiry view moved to its own record, [inquiry-view](inquiry-view-44hnm1.md), and the `inquiry.html` name to [shortcut-steps](shortcut-steps-6mfhvn.md), at the owner's request in the Testing standing session. The owner ruled the name does not block the view.
- 2026-12-01: Tending pass by a [Sessions worker](https://claude.ai/code/session_01Ug8CX83Yjr2ry2YtzzntLj), checked against GitHub at `main` `3615e517`: recorded web-tools#1586 under Landing (the Positions line still reads as of 2026-11-30). The Goal reads as met by that merge, in this pass's reading, and both open questions have moved to other records. Next: the owner closes this record, or names what the Docs tab still lacks.
- 2026-12-01: Closed by the Sessions standing session on the owner's approval of [⚖️ the six closes](https://mehrlander.github.io/web-tools/pages/session.html#id=5dd73bf0&user-call=inquiry-closes): its goal met by web-tools#1586; both open questions moved to inquiry-view and shortcut-steps.
- 2026-12-02: The Content standing session linked [calls-docs-list-2cdqyz](calls-docs-list-2cdqyz.md). Next: none here; this record is closed.
